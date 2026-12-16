<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { BASE, DATA, program, hex, stages } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import IconButton from '../../workbench/IconButton.vue'
import StageDetails from './StageDetails.vue'
import ViewTabs from '../../workbench/ViewTabs.vue'

const { state, layout, snapshot, observation, selectNode } = useWorkbench()
const views = [
  { id: 'system', label: 'System' },
  { id: 'datapath', label: 'Datapath' },
  { id: 'component', label: 'Component' }
] as const //创建出三个视图

//定义system图中每个内存区域所需要的数据
interface SystemMemoryRegion {
  id: 'TEXT' | 'DATA'
  label: string //图上展示的名字
  start: number //起始地址，包含这个地址
  endExclusive: number //结束边界，不包含这个地址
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

//绘制CPU图
const systemCPU = {
  x: 16,
  y: 125,
  width: 156,
  height: 112
}

//绘制内存图
const systemMemory = {
  x: 304,
  y: 56,
  width: 240,
  regionHeight: 132
}

//根据内存区域信息，计算绘制所需的数据
const systemBlocks = systemRegions.map((region, index) => {
  //内存区域的节点
  return {
    ...region,
    offsetY: index * systemMemory.regionHeight,
    sizeKiB: regionSizeKiB(region)
  }
})

// Keep the observed instruction in a three-word window of the loaded image.
const textStart = computed(() =>
  Math.max(0, Math.min(observation.value.event.index - 1, program.length - 3))
)
const mappedAddress = computed(
  () => observation.value.access?.address ?? observation.value.event.pc
)
const firstRowY = 48
const rowGap = 22
const systemLinks = computed(() => {
  const { event, access } = observation.value
  const start = systemCPU.x + systemCPU.width
  const end = systemMemory.x
  const bend = start + 22
  const fetchY = systemMemory.y + firstRowY + (event.index - textStart.value) * rowGap - 4
  const dataY = systemMemory.y + systemMemory.regionHeight + firstRowY - 4
  const store = access?.write
  return [
    {
      label: 'Fetch · 4 B',
      active: true,
      y: fetchY,
      path: `M ${start} ${systemCPU.y + 32} H ${bend} V ${fetchY} H ${end}`
    },
    {
      label: access ? (store ? 'Store · 4 B' : 'Load · 4 B') : 'Load / Store',
      active: !!access,
      y: dataY,
      path:
        access && !store
          ? `M ${end} ${dataY} H ${bend} V ${systemCPU.y + 86} H ${start}`
          : `M ${start} ${systemCPU.y + 86} H ${bend} V ${dataY} H ${end}`
    }
  ]
})
const systemRows = computed(() => {
  const { event, access } = observation.value
  return {
    TEXT: program.slice(textStart.value, textStart.value + 3).map((item) => ({
      address: item.pc,
      value: item.asm.replace(/, /g, ',').replace(/ +/g, ' '),
      active: item.pc === event.pc
    })),
    DATA: [0, 4, 8].map((offset) => ({
      address: DATA + offset,
      value: offset === 0 ? hex(snapshot.value.memory) : '—',
      active: access?.address === DATA + offset
    }))
  }
})
const mappedKiB = systemBlocks.reduce((sum, block) => sum + block.sizeKiB, 0)

// 三个视图共用 560 × 352 逻辑坐标。连线在节点图层之下，端点对应节点边缘。
const coreNodes = [
  { id: 'PC', x: 14, y: 80, w: 66, h: 58, sub: '32-bit' },
  { id: 'I-MEM', x: 114, y: 80, w: 108, h: 58, sub: '取指接口' },
  { id: 'Decode', x: 264, y: 80, w: 108, h: 58, sub: '指令译码' },
  { id: 'Control', x: 438, y: 80, w: 108, h: 58, sub: '控制信号' },
  { id: 'GPR', x: 114, y: 196, w: 108, h: 68, sub: '32 × 32-bit' },
  { id: 'ALU', x: 264, y: 188, w: 108, h: 84, sub: '运算单元' },
  { id: 'D-MEM', x: 438, y: 196, w: 108, h: 68, sub: '数据接口' },
  { id: 'WB MUX', x: 258, y: 290, w: 120, h: 52, sub: '写回选择' },
  { id: 'Next PC', x: 114, y: 18, w: 108, h: 36, sub: '' }
]
const nodes = computed(() => {
  //视图中的节点基础元素
  if (state.canvasView === 'component') {
    return [
      { id: 'Operand A', x: 14, y: 60, w: 164, h: 68, sub: '输入 A · 未测量' },
      { id: 'Operand B', x: 14, y: 224, w: 164, h: 68, sub: '输入 B · 未测量' },
      { id: 'ALU', x: 234, y: 134, w: 108, h: 84, sub: '功能示意' },
      { id: 'Result', x: 398, y: 142, w: 148, h: 68, sub: '输出 · 未测量' }
    ]
  }
  return coreNodes
})
type Wire = {
  d: string
  stage: number
  control?: boolean
  route?: 'load' | 'aluWrite' | 'gpr' | 'pair'
}
const wires = computed<Wire[]>(() => {
  //视图中的连线基础元素
  if (state.canvasView === 'component') {
    return [
      { d: 'M178 94H206V154H234', stage: 2 },
      { d: 'M178 258H206V198H234', stage: 2 },
      { d: 'M342 176H398', stage: 2 }
    ]
  }
  return [
    { d: 'M80 109H114', stage: 0 },
    { d: 'M222 109H264', stage: 0 },
    { d: 'M292 138V166H168V196', stage: 1, route: 'gpr' },
    { d: 'M372 109H438', stage: 1, control: true },
    { d: 'M222 208H264', stage: 2, route: 'gpr' },
    { d: 'M222 252H264', stage: 2, route: 'pair' },
    { d: 'M372 230H438', stage: 3 },
    { d: 'M492 264V316H378', stage: 3, route: 'load' },
    { d: 'M318 264V290', stage: 4, route: 'aluWrite' },
    { d: 'M258 316H168V264', stage: 4 },
    { d: 'M61 80V45H114', stage: 0 },
    { d: 'M114 27H31V80', stage: 0 },
    { d: 'M492 138V166H318V196', stage: 1, control: true }
  ]
})
const activeNodes = computed(() => {
  const { access, write } = observation.value
  if (state.canvasView === 'datapath') {
    if (observation.value.format === '1RI20') {
      if (state.stage === 1) return ['Decode', 'Control']
      if (state.stage === 2) return ['ALU']
    }
    if (state.stage === 2 && observation.value.format === '2RI16') return ['GPR', 'ALU', 'Next PC']
    if (state.stage === 3) return access ? ['D-MEM'] : []
    if (state.stage === 4) return write ? ['WB MUX', 'GPR'] : []
  }
  return (
    [
      ['PC', 'I-MEM', 'Next PC'],
      ['Decode', 'Control', 'GPR'],
      ['GPR', 'ALU', 'Operand A', 'Operand B', 'Result'],
      ['D-MEM'],
      ['WB MUX', 'GPR']
    ][state.stage] ?? []
  )
})
function wireActive(stage: number, route?: string): boolean {
  if (state.stage !== stage) return false
  if (state.canvasView !== 'datapath') return true
  const { access, write } = observation.value
  if (route === 'gpr') return observation.value.format !== '1RI20'
  if (route === 'pair') return ['3R', '2RI16'].includes(observation.value.format)
  if (stage === 3) return !!access && (route !== 'load' || !access.write)
  if (stage === 4) return !!write && (route !== 'aluWrite' || !access)
  return true
}

function enter(node: string): void {
  //点击节点
  selectNode(node)
  if (node === 'CPU CORE') state.canvasView = 'datapath'
  else if (node === 'ALU') state.canvasView = 'component'
}

// 只补偿布局引起的缩放。手动缩放仍作用于整个图，包含标签和连线。
const paper = ref<HTMLElement>()
const scale = ref(1)
const compact = computed(() => scale.value < 0.78)
const labelSize = computed(() => Math.max(14, Math.min(24, 13 / scale.value)))
const magnification = computed(() => Math.max(1, state.zoom) * 100 + '%')
const observer = new ResizeObserver(([entry]) => {
  if (!entry) return
  const { width, height } = entry.contentRect
  scale.value = Math.min(width / 560, height / 352)
})
onMounted(() => {
  if (paper.value) observer.observe(paper.value)
})
onBeforeUnmount(() => observer.disconnect())
function zoomBy(delta: number): void {
  state.zoom = Math.max(6, Math.min(18, Math.round(state.zoom * 10) + delta)) / 10
} //生命周期管理
</script>
<template>
  <section class="cpu-canvas" data-testid="cpu-canvas" aria-label="CPU 参考逻辑模型">
    <!--根元素 整个组件渲染后成为一个元素-->
    <div class="canvas-header">
      <ViewTabs v-model="state.canvasView" :tabs="views" prefix="view" label="CPU 视图" />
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
      class="canvas-viewport"
      role="tabpanel"
      :aria-labelledby="`view-${state.canvasView}`"
      tabindex="0"
    >
      <div ref="paper" class="paper" :class="{ 'system-paper': state.canvasView === 'system' }">
        <svg
          class="diagram"
          :style="{ width: magnification, height: magnification, fontSize: labelSize + 'px' }"
          viewBox="0 0 560 352"
          role="group"
          aria-label="可选择的参考 CPU 部件图。按空格或回车检查部件，双击 CPU CORE 或 ALU 进入子视图。"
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
            :transform="`translate(280 176) scale(${Math.min(1, state.zoom)}) translate(-280 -176)`"
          >
            <!-- System 独立绘制区域 -->
            <template v-if="state.canvasView === 'system'">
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
                <text :x="systemMemory.x - 8" :y="link.y - 8" text-anchor="end">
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
                @dblclick="enter('CPU CORE')"
                @keydown.enter.prevent="enter('CPU CORE')"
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
                <text :x="systemCPU.width / 2" y="30" text-anchor="middle" class="cpu-title">
                  CPU CORE
                </text>
                <text
                  :x="systemCPU.width / 2"
                  y="50"
                  text-anchor="middle"
                  class="signal-label cpu-caption"
                >
                  LoongArch32
                </text>
                <!--分隔线-->
                <line x1="12" y1="70" :x2="systemCPU.width - 12" y2="70" class="wire" />

                <!--PC名称-->
                <text x="12" y="94" class="signal-label cpu-caption">PC</text>
                <!--PC值后续接入观察状态-->
                <text :x="systemCPU.width - 12" y="94" text-anchor="end" class="signal-label">
                  <title>当前架构 PC · 下一条指令地址</title>
                  {{ hex(snapshot.pc) }}
                </text>
              </g>
              <!-- 整个内存空间 -->
              <g
                class="system-memory"
                :transform="`translate(${systemMemory.x} ${systemMemory.y})`"
              >
                <text x="0" y="-16" class="memory-title">MEMORY</text>
                <text :x="systemMemory.width" y="-16" text-anchor="end" class="memory-caption">
                  {{ mappedKiB }} KiB · 映射区域
                </text>
                <!--两个内存块的位置-->
                <g
                  v-for="block in systemBlocks"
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
                  :transform="`translate(0 ${block.offsetY})`"
                  @click="selectNode(block.id)"
                  @keydown.enter.prevent="selectNode(block.id)"
                  @keydown.space.prevent="selectNode(block.id)"
                >
                  <rect
                    x="0"
                    :y="0"
                    :width="systemMemory.width"
                    :height="systemMemory.regionHeight"
                    class="shape"
                  />
                  <!--内存块的标签-->
                  <text x="10" y="22" class="memory-title">
                    {{ block.label }}
                  </text>

                  <text
                    :x="systemMemory.width - 10"
                    y="22"
                    text-anchor="end"
                    class="memory-caption"
                  >
                    {{ block.sizeKiB }} KiB
                  </text>
                  <g
                    v-for="(row, i) in systemRows[block.id]"
                    :key="row.address"
                    class="memory-row"
                    :class="{ lit: row.active }"
                    :transform="`translate(0 ${firstRowY + i * rowGap})`"
                  >
                    <title>{{ hex(row.address) }} · {{ row.value }}</title>
                    <rect
                      v-if="row.active"
                      x="1"
                      y="-15"
                      :width="systemMemory.width - 2"
                      :height="rowGap"
                    />
                    <text x="10">{{ hex(row.address).slice(2) }}</text>
                    <text x="87">{{ row.value }}</text>
                  </g>
                  <text
                    :x="systemMemory.width / 2"
                    y="118"
                    text-anchor="middle"
                    class="memory-caption"
                  >
                    …
                  </text>
                  <!--当前区域的起始地址-->
                  <text x="-8" y="0" dy="0.35em" text-anchor="end" class="boundary">
                    {{ hex(block.start) }}
                  </text>
                  <!--DATA区域的结束地址-->
                  <text
                    v-if="block.id === 'DATA'"
                    x="-8"
                    :y="systemMemory.regionHeight"
                    dy="0.35em"
                    text-anchor="end"
                    class="boundary"
                  >
                    {{ hex(block.endExclusive) }}
                  </text>
                </g>
              </g>
            </template>

            <!-- Datapath 和 Component 的共用绘制区域-->
            <template v-else>
              <path
                v-for="(wire, index) in wires"
                :key="index"
                :d="wire.d"
                class="wire"
                :class="{ active: wireActive(wire.stage, wire.route), control: wire.control }"
                marker-end="url(#wire-arrow)"
              />
              <g
                v-for="node in nodes"
                :key="node.id"
                class="node"
                :transform="`translate(${node.x} ${node.y})`"
                :class="{
                  active: activeNodes.includes(node.id),
                  selected: state.selectedNode === node.id
                }"
                role="button"
                tabindex="0"
                :aria-label="`检查部件 ${node.id} ${node.sub}`"
                :aria-pressed="state.selectedNode === node.id"
                :data-testid="`node-${node.id}`"
                @click="selectNode(node.id)"
                @dblclick="enter(node.id)"
                @keydown.enter.prevent="selectNode(node.id)"
                @keydown.space.prevent="selectNode(node.id)"
              >
                <title>{{ node.id }} {{ node.sub }}</title>
                <path
                  v-if="node.id === 'ALU'"
                  class="shape"
                  d="M0 0L108 15V69L0 84V54L12 42L0 30Z"
                />
                <rect v-else class="shape" :width="node.w" :height="node.h" rx="3" />
                <text
                  :x="node.w / 2"
                  :y="node.h / 2"
                  :dy="!compact && node.sub ? '-0.2em' : '0.35em'"
                >
                  {{ node.id }}
                </text>
                <text
                  v-if="!compact && node.sub"
                  class="node-sub"
                  :x="node.w / 2"
                  :y="node.h / 2"
                  dy="1.1em"
                >
                  {{ node.sub }}
                </text>
              </g>
              <text v-if="state.canvasView === 'datapath'" x="14" y="165" class="signal-label">
                {{ hex(observation.event.pc) }}
              </text>
            </template>
          </g>
        </svg>
      </div>
    </div>
    <div class="canvas-meta">
      <span
        v-if="state.canvasView === 'system'"
        class="mapping"
        :title="`虚拟地址 ${hex(mappedAddress)} → 物理地址 ${hex(mappedAddress & 0x7fffffff)} · 示例映射`"
      >
        {{ observation.preview ? '预览' : observation.access ? '访存' : '取指' }}
        <span class="address-kind">虚拟</span> <code>{{ hex(mappedAddress) }}</code> →
        <span class="address-kind">物理</span> <code>{{ hex(mappedAddress & 0x7fffffff) }}</code>
      </span>
      <span v-else />
      <div class="zoom-controls">
        <IconButton
          icon="minus"
          label="缩小画布"
          :disabled="state.zoom <= 0.6"
          @click="zoomBy(-1)"
        />
        <span>{{ Math.round(state.zoom * 100) }}%</span>
        <IconButton icon="plus" label="放大画布" :disabled="state.zoom >= 1.8" @click="zoomBy(1)" />
        <IconButton icon="reset" label="适合画布" @click="state.zoom = 1" />
      </div>
    </div>
    <div
      v-if="state.canvasView !== 'system'"
      class="canvas-foot"
      :class="{ 'with-details': state.canvasView === 'datapath' }"
    >
      <div
        class="instruction"
        :title="`${observation.preview ? '首条预览' : '最近提交'} · ${observation.event.asm} · 逻辑执行`"
      >
        <code>{{ hex(observation.event.pc) }}</code>
        <code>{{ observation.event.asm }}</code>
        <span title="固定 Mock 指令的逻辑执行阶段，切换不提交指令，不代表 RTL 时钟周期。">{{
          observation.preview ? '逻辑执行 · 预览' : '逻辑执行'
        }}</span>
      </div>
      <div class="stages" role="group" aria-label="逻辑阶段观察，不代表实际时钟周期">
        <vscode-button
          v-for="(stage, index) in stages"
          :key="stage.name"
          secondary
          :class="{ 'is-active': state.stage === index }"
          :aria-pressed="String(state.stage === index)"
          :title="`${stage.label}：仅观察，不执行指令。\n${stage.hint}`"
          :data-testid="`stage-${stage.name}`"
          @click="state.stage = index"
          ><span
            >{{ stage.name }}<span class="stage-label">{{ stage.label }}</span></span
          ></vscode-button
        >
      </div>
      <StageDetails v-if="state.canvasView === 'datapath'" />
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
.boundary,
.memory-row text {
  font: 12px var(--wb-mono);
  fill: var(--vscode-descriptionForeground);
}
.boundary {
  font-size: 11px;
}
.memory-row text:last-child {
  fill: var(--vscode-foreground);
  font-size: 11.5px;
}
.memory-row rect {
  fill: var(--cpu-active-bg);
}
.memory-block.lit > .shape {
  stroke: var(--cpu-data);
}
.memory-row.lit text,
.memory-block.lit > .memory-title,
.system-link.lit text {
  fill: var(--cpu-data);
}
.system-cpu .cpu-caption {
  fill: var(--vscode-descriptionForeground);
}
.cpu-canvas {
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
.paper {
  width: 100%;
  height: 100%;
  min-width: 260px;
  min-height: 164px;
}
.system-paper {
  min-width: 430px;
  min-height: 270px;
}
.diagram {
  display: block;
  user-select: none;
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
.wire.control {
  stroke: var(--cpu-control);
  stroke-dasharray: 5 4;
}
.node {
  cursor: pointer;
  outline: none;
}
.shape {
  fill: var(--cpu-node);
}
.node.active .shape {
  fill: var(--cpu-active-bg);
  stroke: var(--cpu-data);
  stroke-width: 1.5;
}
.node.selected .shape {
  stroke: var(--wb-accent-text);
  stroke-width: 2;
}
.node:hover .shape {
  stroke: var(--wb-bright);
}
.node:focus-visible .shape {
  stroke: var(--wb-bright);
  stroke-dasharray: 4 2;
  stroke-width: 2;
}
.node text {
  text-anchor: middle;
  font-weight: var(--wb-weight);
  fill: var(--vscode-foreground);
  pointer-events: none;
}
.node .node-sub {
  fill: var(--vscode-descriptionForeground);
  font-size: 0.86em;
  font-weight: var(--vscode-font-weight);
}
.node.active text {
  fill: var(--cpu-data);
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
  .paper:not(.system-paper) {
    min-height: 114px;
  }
  .with-details {
    height: 45cqh;
  }
}
</style>
