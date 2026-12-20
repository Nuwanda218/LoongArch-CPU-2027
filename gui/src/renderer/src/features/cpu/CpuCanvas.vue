<script setup lang="ts">
import { computed } from 'vue'
import { BASE, DATA, hex, stages } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import IconButton from '../../workbench/IconButton.vue'
import Datapath from './Datapath.vue'
import SelectionDetails from './SelectionDetails.vue'
import { useViewport } from './useViewport'
import StageDetails from './StageDetails.vue'
import ViewTabs from '../../workbench/ViewTabs.vue'

const { state, program, image, showPanel, historic, layout, snapshot, observation, selectNode } =
  useWorkbench()
const views = [
  { id: 'system', label: 'System' },
  { id: 'datapath', label: 'Datapath' }
] as const

//定义system图中每个内存区域所需要的数据
interface SystemMemoryRegion {
  id: 'TEXT' | 'DATA'
  label: string //图上展示的名字
  start: number //起始地址，包含这个地址
  endExclusive: number //结束边界，不包含这个地址
}

function selectBlock(id: SystemMemoryRegion['id']): void {
  selectNode(id)
  if (!state.real) return
  state.memoryAddress =
    id === 'TEXT' ? observation.value.event.pc : (observation.value.access?.address ?? DATA)
  showPanel('memory')
}
//初始化指令部分和数据部分
const systemRegions: SystemMemoryRegion[] = [
  {
    id: 'TEXT',
    label: '.text',
    start: BASE,
    endExclusive: DATA
  },
  {
    id: 'DATA',
    label: '.data',
    start: DATA,
    endExclusive: DATA + 0x10000
  }
]

function regionSizeKiB(region: SystemMemoryRegion): number {
  //用结束边界减去起始地址，再把字节换算成KiB
  return (region.endExclusive - region.start) / 1024
}

const {
  scale,
  viewportSize,
  dragging,
  magnification,
  fit,
  resetView,
  zoomBy,
  down,
  move,
  up,
  click
} = useViewport()
const compactSystem = computed(() => {
  const { width, height } = viewportSize.value
  return width < 510 && height > width * 0.8
})
// On short, narrow canvases keep the accessed word legible before adding its neighbours.
const rowCount = computed(() => (compactSystem.value && viewportSize.value.height < 342 ? 1 : 3))
const firstRowY = 47
const rowGap = 24
const regionHeight = computed(() => 64 + rowCount.value * rowGap)
const systemCPU = computed(() =>
  compactSystem.value
    ? { x: 44, y: 12, width: 300, height: 60 }
    : { x: 12, y: 124, width: 128, height: 108 }
)
const systemMemory = computed(() =>
  compactSystem.value ? { x: 44, y: 122, width: 300 } : { x: 248, y: 52, width: 300 }
)
const systemViewBox = computed(() =>
  compactSystem.value
    ? `0 0 356 ${systemMemory.value.y + 2 * regionHeight.value + 28}`
    : '0 0 560 352'
)

//根据内存区域信息，计算绘制所需的数据
const systemBlocks = systemRegions.map((region) => {
  //内存区域的节点
  return {
    ...region,
    sizeKiB: regionSizeKiB(region)
  }
})

const textStart = computed(() => {
  const index = observation.value.event.index
  return Math.max(
    0,
    Math.min(index - Math.floor(rowCount.value / 2), program.value.length - rowCount.value)
  )
})
const mappedAddress = computed(
  () => observation.value.access?.address ?? observation.value.event.pc
)
const systemLinks = computed(() => {
  const { event, access } = observation.value
  const cpu = systemCPU.value
  const memory = systemMemory.value
  const start = compactSystem.value ? cpu.x : cpu.x + cpu.width
  const end = memory.x
  const fetchBend = compactSystem.value ? 28 : start + 16
  const dataBend = compactSystem.value ? 12 : start + 16
  const fetchPort = cpu.y + (compactSystem.value ? 42 : 30)
  const dataPort = cpu.y + (compactSystem.value ? 18 : 82)
  const fetchY = memory.y + firstRowY + (event.index - textStart.value) * rowGap
  const dataY = memory.y + regionHeight.value + firstRowY
  const store = access?.write
  return [
    {
      label: 'Fetch · 4 B',
      active: true,
      y: fetchY,
      path: `M ${start} ${fetchPort} H ${fetchBend} V ${fetchY} H ${end}`
    },
    {
      label: access ? (store ? 'Store' : 'Load') + ' · ' + access.size + ' B' : 'Load / Store',
      active: !!access,
      y: dataY,
      path:
        access && !store
          ? `M ${end} ${dataY} H ${dataBend} V ${dataPort} H ${start}`
          : `M ${start} ${dataPort} H ${dataBend} V ${dataY} H ${end}`
    }
  ]
})
const systemRows = computed(() => {
  const { event, access } = observation.value
  const dataBase = state.real && access ? (access.address & ~3) >>> 0 : DATA
  return {
    TEXT: program.value.slice(textStart.value, textStart.value + rowCount.value).map((item) => {
      const [mnemonic, ...operands] = item.asm.trim().split(/\s+/)
      return {
        address: item.pc,
        mnemonic,
        value: operands.join(' '),
        active: item.pc === event.pc
      }
    }),
    DATA: [0, 4, 8].slice(0, rowCount.value).map((offset) => ({
      address: dataBase + offset,
      mnemonic: '',
      value: offset === 0 ? hex(snapshot.value.memory) : '—',
      active: state.real ? !!access && offset === 0 : access?.address === DATA + offset
    }))
  }
})
const mappedKiB = systemBlocks.reduce((sum, block) => sum + block.sizeKiB, 0)

const keySignal = computed(() => {
  const o = observation.value
  const val = (n?: number): string => (n === undefined ? '—' : hex(n))
  if (state.stage === 0 || (state.real && o.preview)) return 'Inst  ' + hex(o.event.word)
  if (!o.spec) return '未知指令'
  if (state.stage === 1)
    return [
      o.format,
      o.spec.control.rs1_use ? 'r' + o.rj : '',
      o.spec.control.rs2_use ? 'r' + o.ra2 : '',
      o.imm !== undefined ? 'imm ' + val(o.imm) : ''
    ]
      .filter(Boolean)
      .join('  ·  ')
  if (state.stage === 2)
    return o.branch
      ? 'taken ' + Number(o.branch.taken) + '  →  ' + hex(o.after.pc)
      : o.operation + '  →  ' + val(o.result)
  if (state.stage === 3)
    return o.access
      ? (o.access.write ? 'W' : 'R') + '  ' + hex(o.access.address) + '  ·  ' + val(o.access.value)
      : '无数据访存'
  return o.write ? 'r' + o.rd + '  ←  ' + hex(o.write.value) : 'PC  →  ' + hex(o.after.pc)
})
</script>
<template>
  <section class="cpu-canvas" data-testid="cpu-canvas" aria-label="CPU 视图">
    <!--根元素 整个组件渲染后成为一个元素-->
    <div class="canvas-header">
      <ViewTabs v-model="state.canvasView" :tabs="views" prefix="view" label="CPU 视图" />
      <span
        v-if="state.canvasView === 'datapath'"
        class="model"
        title="指令级数据通路 · 非周期采样"
        >{{ historic ? '历史观察' : 'LoongArch32' }}</span
      >
      <IconButton
        data-testid="maximize-cpu"
        :icon="layout.focus === 'cpu' ? 'screen-normal' : 'expand'"
        label="最大化 / 还原 CPU 画布"
        :active="layout.focus === 'cpu'"
        @click="layout.focus = layout.focus === 'cpu' ? '' : 'cpu'"
      />
    </div>
    <div
      id="view-content"
      ref="viewport"
      :class="{ dragging, zoomed: state.zoom > 1 }"
      class="canvas-viewport"
      role="tabpanel"
      :aria-labelledby="`view-${state.canvasView}`"
      tabindex="0"
      @wheel.prevent="zoomBy($event.deltaY < 0 ? 1 : -1, $event)"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @lostpointercapture="up"
      @click.capture="click"
    >
      <div
        ref="paper"
        class="paper"
        :style="{ width: magnification, height: magnification }"
        :class="{ 'system-paper': state.canvasView === 'system' }"
      >
        <Datapath v-if="state.canvasView === 'datapath'" :scale="scale" />
        <svg
          v-else
          class="diagram"
          :viewBox="systemViewBox"
          role="group"
          aria-label="可选择的参考 CPU 部件图。按空格或回车检查部件，双击 CPU CORE 进入数据通路。"
        >
          <defs>
            <marker
              id="wire-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10z" fill="context-stroke" />
            </marker>
          </defs>
          <g
            v-for="link in systemLinks"
            :key="link.label"
            class="system-link"
            :class="{ lit: link.active }"
          >
            <path
              :d="link.path"
              class="wire"
              :class="{ active: link.active }"
              :marker-end="link.active ? 'url(#wire-arrow)' : undefined"
            />
            <text v-if="!compactSystem" :x="systemMemory.x - 10" :y="link.y - 8" text-anchor="end">
              {{ link.label }}
            </text>
          </g>
          <!-- CPU核心 -->
          <g
            class="system-cpu"
            role="button"
            tabindex="0"
            aria-label="CPU CORE，双击进入 Datapath"
            data-testid="node-CPU CORE"
            :class="{ selected: state.selectedNode === 'CPU CORE' }"
            :transform="`translate(${systemCPU.x} ${systemCPU.y})`"
            @click="selectNode('CPU CORE')"
            @dblclick="state.canvasView = 'datapath'"
            @keydown.enter.prevent="state.canvasView = 'datapath'"
            @keydown.space.prevent="selectNode('CPU CORE')"
          >
            <rect
              x="0"
              y="0"
              :width="systemCPU.width"
              :height="systemCPU.height"
              rx="3"
              class="shape"
            />
            <text
              :x="compactSystem ? 16 : systemCPU.width / 2"
              :y="compactSystem ? 26 : 29"
              :text-anchor="compactSystem ? 'start' : 'middle'"
              class="cpu-title"
            >
              CPU CORE
            </text>
            <text
              :x="compactSystem ? 16 : systemCPU.width / 2"
              :y="compactSystem ? 45 : 49"
              :text-anchor="compactSystem ? 'start' : 'middle'"
              class="signal-label cpu-caption"
            >
              LoongArch32
            </text>
            <!--分隔线-->
            <path :d="compactSystem ? 'M144 12V48' : 'M12 65H116'" class="divider" />

            <!--PC名称-->
            <text
              :x="compactSystem ? 161 : 12"
              :y="compactSystem ? 34 : 90"
              class="signal-label cpu-caption"
            >
              PC
            </text>
            <!-- 当前架构 PC 和取指观察地址可不同 -->
            <text
              :x="systemCPU.width - 12"
              :y="compactSystem ? 34 : 90"
              text-anchor="end"
              class="signal-label"
            >
              <title>当前架构 PC · 下一条指令地址</title>
              {{ hex(snapshot.pc) }}
            </text>
          </g>
          <!-- 整个内存空间 -->
          <g class="system-memory" :transform="`translate(${systemMemory.x} ${systemMemory.y})`">
            <text x="0" y="-16" class="memory-title">MEMORY</text>
            <text :x="systemMemory.width" y="-16" text-anchor="end" class="memory-caption">
              {{ state.real ? '128 MiB · TEMU' : mappedKiB + ' KiB · 映射区域' }}
            </text>
            <!--两个内存块的位置-->
            <g
              v-for="(block, index) in systemBlocks"
              :key="block.id"
              class="memory-block"
              :class="{
                lit: block.id === 'TEXT' || !!observation.access,
                selected: state.selectedNode === block.id
              }"
              role="button"
              tabindex="0"
              :aria-label="block.label"
              :data-testid="`node-${block.id}`"
              :transform="`translate(0 ${index * regionHeight})`"
              @click="selectBlock(block.id)"
              @keydown.enter.prevent="selectBlock(block.id)"
              @keydown.space.prevent="selectBlock(block.id)"
            >
              <rect x="0" :y="0" :width="systemMemory.width" :height="regionHeight" class="shape" />
              <!--内存块的标签-->
              <text x="12" y="22" class="memory-title">
                {{ block.label }}{{ state.real && block.id === 'DATA' ? ' / RAM' : '' }}
              </text>

              <text :x="systemMemory.width - 12" y="22" text-anchor="end" class="memory-caption">
                {{
                  state.real
                    ? (block.id === 'TEXT' ? program.length * 4 : image?.dataSize) + ' B 装载'
                    : block.sizeKiB + ' KiB'
                }}
              </text>
              <g
                v-for="(row, i) in systemRows[block.id]"
                :key="row.address"
                class="memory-row"
                :class="{ lit: row.active }"
                :transform="`translate(0 ${firstRowY + i * rowGap})`"
              >
                <foreignObject
                  x="1"
                  :y="-rowGap / 2"
                  :width="systemMemory.width - 2"
                  :height="rowGap"
                >
                  <div
                    class="word"
                    :title="
                      hex(row.address) + ' · ' + [row.mnemonic, row.value].filter(Boolean).join(' ')
                    "
                  >
                    <span class="word-address">{{ hex(row.address).slice(2) }}</span>
                    <span v-if="row.mnemonic" class="mnemonic">{{ row.mnemonic }}</span>
                    <span class="word-value" :class="{ unknown: row.value === '—' }">{{
                      row.value
                    }}</span>
                  </div>
                </foreignObject>
              </g>
              <text
                v-if="compactSystem"
                x="12"
                :y="regionHeight - 11"
                class="memory-caption"
                :class="{ access: systemLinks[index]?.active }"
              >
                {{ systemLinks[index]?.label }}
              </text>
              <text
                :x="systemMemory.width / 2"
                :y="regionHeight - 15"
                text-anchor="middle"
                class="memory-caption"
              >
                …
              </text>
              <!--当前区域的起始地址-->
              <text
                :x="compactSystem ? 108 : -10"
                :y="compactSystem ? 18 : 0"
                dy="0.35em"
                :text-anchor="compactSystem ? 'start' : 'end'"
                class="boundary"
              >
                {{ hex(block.start) }}
              </text>
              <!--DATA区域的结束地址-->
              <text
                v-if="block.id === 'DATA'"
                :x="compactSystem ? systemMemory.width : -10"
                :y="regionHeight + (compactSystem ? 16 : 0)"
                dy="0.35em"
                text-anchor="end"
                class="boundary"
              >
                {{ compactSystem ? '结束边界 ' : ''
                }}{{ hex(state.real ? 0x88000000 : block.endExclusive) }}
              </text>
            </g>
          </g>
        </svg>
      </div>
    </div>
    <SelectionDetails
      v-if="(layout.focus === 'cpu' || !layout.inspector) && state.selectedNode"
      :key="state.selectedNode"
      class="floating"
    />
    <div class="canvas-meta">
      <span
        v-if="state.canvasView === 'system'"
        class="mapping"
        :title="`虚拟地址 ${hex(mappedAddress)} → 物理地址 ${hex(mappedAddress & 0x7fffffff)}`"
      >
        <span class="access-kind">{{
          observation.preview ? '预览' : observation.access ? '访存' : '取指'
        }}</span>
        <span class="address-kind">虚拟</span> <code>{{ hex(mappedAddress) }}</code> →
        <span class="address-kind">物理</span> <code>{{ hex(mappedAddress & 0x7fffffff) }}</code>
      </span>
      <code v-else class="mapping summary" :title="keySignal" data-testid="key-signal">{{
        keySignal
      }}</code>
      <div class="zoom-controls" title="滚轮缩放 · 拖动平移 · 100% 为适合画布">
        <IconButton
          v-if="state.canvasView === 'datapath'"
          icon="eye"
          label="查看完整硬件结构"
          data-testid="full-graph"
          :active="state.fullGraph"
          @click="state.fullGraph = !state.fullGraph"
        />
        <IconButton
          icon="minus"
          label="缩小画布"
          :disabled="state.zoom <= 0.6"
          @click="zoomBy(-1)"
        />
        <span>{{ Math.round(state.zoom * 100) }}%</span>
        <IconButton icon="plus" label="放大画布" :disabled="state.zoom >= 8" @click="zoomBy(1)" />
        <IconButton icon="target" label="适合画布" @click="fit" />
        <IconButton icon="reset" label="重置视图" @click="resetView" />
      </div>
    </div>
    <div v-if="state.canvasView === 'datapath'" class="canvas-foot with-details">
      <div
        class="instruction"
        :title="`${observation.preview ? '首条预览' : '最近提交'} · ${observation.event.asm} `"
      >
        <code>{{ hex(observation.event.pc) }}</code>
        <code>{{ observation.event.asm }}</code>
        <span title="指令级观察">{{
          observation.preview ? '取指预览' : '#' + (state.offset + state.position)
        }}</span>
      </div>
      <div class="stages" role="group" aria-label="执行阶段">
        <vscode-button
          v-for="(stage, index) in stages"
          :key="stage.name"
          secondary
          :class="{ 'is-active': state.stage === index }"
          :aria-pressed="String(state.stage === index)"
          :title="`${stage.label} · ${stage.hint}`"
          :data-testid="`stage-${stage.name}`"
          @click="state.stage = index"
          ><span
            >{{ stage.name }}<span class="stage-label">{{ stage.label }}</span></span
          ></vscode-button
        >
      </div>
      <StageDetails />
    </div>
  </section>
</template>
<style scoped>
.system-cpu,
.memory-block {
  cursor: pointer;
  outline: none;
}
:is(.system-cpu, .memory-block):is(.selected, :focus-visible) > .shape {
  stroke: var(--wb-accent-text);
  stroke-width: 2;
}
.system-cpu .signal-label {
  font-size: 13px;
}
.cpu-title,
.memory-title {
  font: var(--wb-weight) 14px var(--vscode-font-family);
  fill: var(--vscode-foreground);
}
.cpu-title {
  font-size: 16px;
}
.memory-caption,
.system-link text {
  fill: var(--vscode-descriptionForeground);
  font: 12px var(--vscode-font-family);
}
.boundary {
  font: 11px var(--wb-mono);
  fill: var(--vscode-descriptionForeground);
}
.divider {
  stroke: var(--vscode-panel-border);
  vector-effect: non-scaling-stroke;
}
.word {
  display: grid;
  height: 100%;
  grid-template-columns: 9ch 9ch minmax(0, 1fr);
  column-gap: 8px;
  padding: 0 11px;
  align-items: center;
  font: 11.5px/1.25 var(--wb-mono);
  color: var(--vscode-foreground);
  white-space: nowrap;
}
.word span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.word-address,
.word .unknown {
  color: var(--vscode-descriptionForeground);
}
.word-value {
  grid-column-end: -1;
}
.word-address + .word-value {
  grid-column: 2 / -1;
}
.mnemonic {
  color: var(--cpu-control);
}
.memory-row.lit .word {
  background: var(--cpu-active-bg);
  box-shadow: inset 2px 0 var(--cpu-data);
}
.lit .word-address,
.lit .mnemonic {
  color: var(--cpu-data);
}
.memory-block.lit > .shape {
  stroke: var(--cpu-data);
}
.memory-caption.access,
.memory-block.lit > .memory-title,
.system-link.lit text {
  fill: var(--cpu-data);
}
.system-cpu .cpu-caption {
  fill: var(--vscode-descriptionForeground);
}
.cpu-canvas {
  position: relative;
  container: cpu / size;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--wb-canvas);
}
.canvas-header,
.canvas-meta,
.zoom-controls,
.instruction,
.stages {
  display: flex;
  align-items: center;
}
.canvas-header,
.canvas-meta {
  flex: none;
  justify-content: space-between;
  gap: var(--wb-gap);
  padding-right: var(--wb-pad);
}
.canvas-header {
  height: var(--wb-header);
  background: var(--vscode-sideBar-background);
}
.canvas-header .view-tabs {
  flex-shrink: 1;
}
.canvas-viewport {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background-image: radial-gradient(var(--wb-grid) 0.7px, transparent 0.8px);
  background-size: 16px 16px;
}

.canvas-viewport {
  touch-action: none;
  user-select: none;
  overscroll-behavior: contain;
}
.zoomed {
  cursor: grab;
}
.dragging,
.dragging :deep(*) {
  cursor: grabbing !important;
}
.paper {
  margin: auto;
  flex: none;
}
.canvas-viewport {
  display: flex;
}
.diagram {
  width: 100%;
  height: 100%;
  display: block;
}
.floating {
  position: absolute;
  right: 6px;
  top: var(--wb-header);
  width: min(260px, 65%);
  max-height: 48%;
  z-index: 2;
  border: 1px solid var(--vscode-focusBorder);
}
.model {
  font-size: var(--wb-small);
  color: var(--vscode-descriptionForeground);
  margin-left: auto;
  white-space: nowrap;
}
.access-kind {
  color: var(--cpu-data);
  margin-right: 6px;
}
@container cpu (width<350px) {
  .model,
  .access-kind {
    display: none;
  }
  .zoom-controls {
    gap: 2px;
  }
  .canvas-meta {
    padding-inline: 4px;
  }
  .mapping {
    font-size: 11px;
  }
}
.wire,
.shape {
  vector-effect: non-scaling-stroke;
  stroke: var(--cpu-wire);
  stroke-width: 1.2;
  stroke-linejoin: round;
}
.wire {
  fill: none;
}
.wire.active {
  stroke: var(--cpu-data);
  stroke-width: 2;
}
.shape {
  fill: var(--cpu-node);
}
.signal-label {
  font-family: var(--wb-mono);
  font-size: 0.93em;
  fill: var(--cpu-value);
}
.canvas-meta {
  height: var(--wb-group);
  overflow: auto hidden;
  padding-left: var(--wb-inset);
  font-size: var(--wb-small);
  color: var(--vscode-descriptionForeground);
  white-space: nowrap;
}
.mapping {
  overflow: hidden;
  text-overflow: ellipsis;
}
.mapping code {
  font-family: var(--wb-mono);
  color: var(--vscode-foreground);
}
.zoom-controls {
  gap: var(--wb-gap);
}
.zoom-controls span {
  font-family: var(--wb-mono);
  min-width: 4ch;
  text-align: center;
}
.canvas-foot {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto;
  background: var(--vscode-sideBar-background);
  border-top: 1px solid var(--vscode-panel-border);
  color: var(--vscode-descriptionForeground);
  font-size: var(--wb-small);
  flex: none;
}
.with-details {
  height: clamp(134px, 45cqh, 196px);
  grid-template-rows: auto auto minmax(0, 1fr);
}
.instruction {
  gap: var(--wb-pad);
  padding: 6px var(--wb-inset);
  white-space: nowrap;
}
.instruction code {
  font: var(--wb-data-font);
}
.instruction code + code {
  color: var(--cpu-value);
  margin-right: auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stages {
  border-bottom: 1px solid var(--vscode-panel-border);
}
.stage-label {
  margin-left: var(--wb-gap);
}
.stages vscode-button {
  flex: 1;
  min-width: 32px;
  --vscode-font-size: var(--wb-small);
  --vscode-button-border: transparent;
  --vscode-button-secondaryBackground: transparent;
  --vscode-button-secondaryForeground: var(--vscode-descriptionForeground);
}
.stages vscode-button::part(base) {
  padding: 0;
  border-radius: 0;
  min-height: var(--wb-group);
}
.stages .is-active {
  --vscode-button-secondaryBackground: var(--cpu-active-bg);
  --vscode-button-secondaryForeground: var(--cpu-data);
}
.stages .is-active::part(base) {
  box-shadow: inset 0 -2px var(--cpu-data);
}
@container cpu (width < 390px) {
  .address-kind,
  .stage-label,
  .instruction span {
    display: none;
  }
  .instruction {
    padding-inline: var(--wb-pad);
  }
  .instruction code {
    font-size: var(--wb-small);
  }
}
@container cpu (height < 365px) {
  .instruction {
    padding-block: 2px;
  }
  .canvas-meta {
    height: 22px;
  }
  .stages vscode-button::part(base) {
    min-height: 22px;
  }

  .with-details {
    height: max(85px, 45cqh);
  }
}
</style>
