<script setup lang="ts">
import PortHover from './modules/PortHover.vue'
import ModuleInspector from './modules/ModuleInspector.vue'
import { computed, ref, watch } from 'vue'
import { useWorkbench } from '../../workbench/useWorkbench'
import { columns, boxes, routes, pins, junctions, width, height, type Box } from './layout'
import { componentById, linkById, portById, linkLabel, linkId, adjacent } from './hardware'
import { scope, unknown, type Scope } from './signals'
const { state, projection, observation, selectNode } = useWorkbench()
const props = defineProps<{ scale: number }>()
const preview = ref<InstanceType<typeof PortHover>>()
const opened = ref<{ id: string; x: number }>()
function inspect(e: Event | null, id: string): void {
  preview.value?.close()
  pointer.value = undefined
  state.selectedNode = ''
  const rect = (e?.currentTarget as Element | undefined)?.getBoundingClientRect()
  opened.value = { id, x: rect ? rect.left + rect.width / 2 : innerWidth }
}
// Net endpoints in SelectionDetails navigate to the same inspector.
watch(
  () => state.selectedNode,
  (id) => {
    if (componentById.has(id)) inspect(null, id)
  }
)
watch(
  () => state.viewReset,
  () => (opened.value = undefined)
)
watch(
  () => props.scale,
  () => preview.value?.close()
)
const picked = computed(() => new Set(state.selectedNode.split('|')))
const pointer = ref<{ x: number; y: number; ids: string[] }>()
watch(
  () => [state.position, state.stage, props.scale, state.selectedNode, state.fullGraph],
  () => (pointer.value = undefined)
)
function hover(e: MouseEvent, ids: string[]): void {
  if (e.buttons) {
    pointer.value = undefined
    return
  }
  if (pointer.value?.ids.join('|') === ids.join('|')) return
  pointer.value = {
    x: Math.min(innerWidth - 300, e.clientX + 14),
    y: e.clientY > innerHeight - 190 ? e.clientY - 164 : e.clientY + 14,
    ids
  }
}
function rank(ids: string[]): Scope {
  const states = ids.map((id) => scope(projection.value, id, state.stage))
  return states.includes('active') ? 'active' : states.includes('used') ? 'used' : 'idle'
}
function selected(ids: string[]): boolean {
  return ids.some((id) => picked.value.has(id))
}
const tooltip = computed(() => {
  const ids = pointer.value?.ids
  if (!ids) return ''
  const id =
    ids.find((id) => rank([id]) === 'active') ?? ids.find((id) => rank([id]) === 'used') ?? ids[0]!
  const port = portById.get(id)
  const related = adjacent.get(id) ?? []
  const link =
    linkById.get(id) ??
    related.find((l) => rank([l.id]) === 'active') ??
    related.find((l) => rank([l.id]) === 'used') ??
    related[0]
  const sample = projection.value.readings.get(id) ?? unknown
  return [
    port
      ? (port.direction === 'input' ? 'IN ' : 'OUT ') + port.name
      : link?.id + ' · ' + link?.name,
    (port?.width ?? link?.width) + ' bit · ' + sample.value + ' · ' + sample.origin,
    link ? linkLabel(link) : port?.meaning,
    link?.condition === 'always' ? '固定连接' : link?.condition,
    ids.length > 1 ? '点击检查全部 ' + ids.length + ' 项' : ''
  ]
    .filter(Boolean)
    .join('\n')
})
const paths = computed(() =>
  routes
    .map((route) => ({ ...route, mode: rank(route.ids) }))
    .sort((a, b) => priority(a.mode) - priority(b.mode))
)
function priority(mode: Scope): number {
  return { idle: 0, used: 1, active: 2 }[mode]
}
function shape(b: Box): string {
  const { w, h } = b
  if (b.kind === 'alu')
    return `M0 0L${w} 18V${h - 18}L0 ${h}V${h / 2 + 24}L22 ${h / 2}L0 ${h / 2 - 24}Z`
  if (b.kind === 'mux') return `M0 0L${w} 10V${h - 10}L0 ${h}Z`
  return `M0 0H${w}V${h}H0Z`
}
function caption(b: Box): string {
  if (!projection.value.stages.has(b.id)) return ''
  if (b.id === 'C_EXE_ALU') return observation.value.operation
  if (b.id === 'C_ID_FIELD') return observation.value.format
  if (b.id === 'C_ID_CTRL')
    return observation.value.branch ? 'Branch' : (observation.value.spec?.control.alu_op ?? '')
  if (b.id === 'C_IF_IMEM') return 'ROM[' + ((observation.value.event.pc >>> 2) & 0x3fff) + ']'
  if (b.id === 'C_ID_RA2_MUX') return 'r' + observation.value.ra2
  if (b.id === 'C_ID_DECODE') return observation.value.spec?.mnemonic ?? ''
  if (b.id === 'C_MEM_DMEM') return observation.value.access?.write ? 'STORE' : 'LOAD'
  if (b.id === 'C_WB_MUX') return observation.value.access ? 'MEM' : 'ALU'
  if (b.id === 'C_ID_REGFILE')
    return state.stage === 4 && observation.value.write
      ? '→ r' + observation.value.rd
      : [
          observation.value.spec?.control.rs1_use ? 'r' + observation.value.rj : '',
          observation.value.spec?.control.rs2_use ? 'r' + observation.value.ra2 : ''
        ]
          .filter(Boolean)
          .join(' · ')
  if (b.id === 'C_EXE_BRCMP') return observation.value.branch?.taken ? 'Taken' : 'Next'
  if (b.id === 'C_EXE_B_MUX') return observation.value.imm === undefined ? 'rd2' : 'imm'
  if (b.id === 'C_MEM_BYTE_LANE') return observation.value.access?.size + ' B'
  if (b.id === 'C_EXE_FWD_A' && observation.value.branch)
    return projection.value.readings.get('L107')?.value.slice(2) ?? ''
  return b.value
    ? (projection.value.readings.get(linkId(b.value))?.value.replace('0x', '') ?? '')
    : ''
}
const labels = computed(() =>
  boxes.map((b) => {
    const small = props.scale < 0.435

    const title = b.kind === 'pipe' ? b.label : small ? b.short : b.label
    const size = b.kind === 'pipe' ? 18 : Math.max(20, 11.2 / props.scale)
    const sub = caption(b)
    const showValue = !!sub && props.scale >= (sub.length > 5 ? 0.59 : b.h >= 100 ? 0.3 : 0.435)
    return {
      ...b,
      title,
      size: Math.min(size, b.h * 0.91),
      sub: showValue ? sub : '',
      mode: rank([b.id])
    }
  })
)
</script>
<template>
  <svg
    class="datapath"
    :class="{ full: state.fullGraph, compact: scale < 0.5 }"
    :viewBox="'0 0 ' + width + ' ' + height"
    role="group"
    aria-label="LoongArch32 目标数据通路"
    @pointerdown="preview?.close()"
    @wheel="preview?.close()"
    @mouseleave="pointer = undefined"
  >
    <defs>
      <marker
        id="tip"
        markerWidth="4"
        markerHeight="4"
        viewBox="0 0 8 8"
        refX="8"
        refY="4"
        orient="auto"
      >
        <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
      </marker>
    </defs>
    <text
      v-for="(col, index) in columns"
      :key="col.label"
      class="stage-name"
      :class="{ current: state.stage === index }"
      :x="col.x"
      y="36"
      :font-size="Math.min(60, Math.max(21, 11 / scale))"
    >
      {{ col.label }}
    </text>
    <g
      v-for="r in paths"
      :key="r.ids[0]"
      :data-links="r.ids.join(' ')"
      :data-mode="r.mode"
      :class="['net', r.mode, { control: r.control, aux: r.auxiliary, selected: selected(r.ids) }]"
      @mousemove="hover($event, r.ids)"
      @mouseleave="pointer = undefined"
      @click="selectNode(r.ids.join('|'))"
    >
      <path class="hit" :d="r.d" />
      <path v-if="selected(r.ids)" class="outline" :d="r.d" />
      <path
        class="line"
        :d="r.d"
        :marker-end="
          (scale >= 0.435 || (scale >= 0.28 && r.mode === 'active')) && !r.auxiliary
            ? 'url(#tip)'
            : undefined
        "
      />
    </g>
    <circle
      v-for="dot in junctions"
      :key="dot.at"
      :cx="dot.x"
      :cy="dot.y"
      :class="['junction', rank(dot.ids)]"
      :r="Math.min(6, 2.4 / scale)"
    />
    <g
      v-for="b in labels"
      :key="b.id"
      :transform="`translate(${b.x} ${b.y})`"
      :data-testid="'node-' + b.id"
      :data-mode="b.mode"
      :data-rtl="componentById.get(b.id)?.implementation"
      :class="['node', b.kind, b.mode, { selected: opened?.id === b.id }]"
      role="button"
      :aria-label="componentById.get(b.id)?.name"
      :aria-pressed="opened?.id === b.id"
      tabindex="0"
      @mouseenter="preview?.enter($event, b.id)"
      @mousemove="preview?.enter($event, b.id)"
      @mouseleave="preview?.leave()"
      @click="inspect($event, b.id)"
      @keydown.enter.prevent="inspect($event, b.id)"
      @keydown.space.prevent="inspect($event, b.id)"
    >
      <rect class="selection-ring" x="-6" y="-6" :width="b.w + 12" :height="b.h + 12" rx="4" />
      <path class="shape" :d="shape(b)" />
      <path v-if="b.kind === 'memory'" :d="`M8 0V${b.h} M${b.w - 8} 0V${b.h}`" class="inset" />
      <text
        v-if="b.kind !== 'pipe' || scale >= 0.48"
        :font-size="b.size"
        :x="b.w / 2 + (b.kind === 'alu' ? 7 : 0)"
        :y="b.h / 2 - (b.sub ? (b.h > 96 && scale < 0.43 ? 19 : 11) : 0)"
        dy=".34em"
        :transform="b.kind === 'pipe' ? `rotate(-90 ${b.w / 2} ${b.h / 2})` : undefined"
        :textLength="
          b.size * b.title.length * 0.58 > b.w - 12 && b.kind !== 'pipe' ? b.w - 12 : undefined
        "
        lengthAdjust="spacingAndGlyphs"
      >
        {{ b.title }}
      </text>
      <text
        v-if="b.sub"
        class="node-sub"
        :x="b.w / 2 + (b.kind === 'alu' ? 7 : 0)"
        :y="b.h / 2 + (b.h > 96 && scale < 0.43 ? 32 : 19)"
        :font-size="
          Math.min(Math.max(18, 10 / scale), (b.w - 16) / (0.61 * b.sub.length), b.h * 0.34)
        "
      >
        {{ b.sub }}
      </text>
    </g>
    <g
      v-for="p in pins"
      :key="p.x + ',' + p.y"
      :class="['pin', rank(p.ids), { selected: selected(p.ids) }]"
      :data-ports="p.ids.join(' ')"
      :transform="`translate(${p.x} ${p.y})`"
      @mousemove="hover($event, p.ids)"
      @mouseleave="pointer = undefined"
      @click="selectNode(p.ids.join('|'))"
    >
      <circle :r="Math.min(10, 5 / scale)" fill="transparent" />
      <circle class="contact" r="4" />
    </g>
  </svg>
  <PortHover ref="preview" />
  <ModuleInspector v-if="opened" :id="opened.id" :anchor="opened.x" @close="opened = undefined" />
  <Teleport to="body"
    ><div
      v-if="pointer"
      role="tooltip"
      class="probe"
      :style="{ left: pointer.x + 'px', top: pointer.y + 'px' }"
    >
      {{ tooltip }}
    </div></Teleport
  >
</template>
<style scoped>
.datapath {
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
  text-anchor: middle;
}
.junction {
  fill: var(--ink, var(--cpu-wire));
  pointer-events: none;
}
.stage-name {
  font-weight: 600;
  fill: var(--vscode-descriptionForeground);
  letter-spacing: 2px;
}
.stage-name.current {
  fill: var(--cpu-data);
}
.node,
.pin,
.net {
  cursor: pointer;
  outline: none;
  --ink: var(--cpu-wire);
}
.node {
  --ink: var(--vscode-foreground);
}
.net.control {
  --ink: var(--cpu-control);
}
.active {
  --ink: var(--cpu-data) !important;
}
.idle {
  opacity: 0.18;
}
.node:where(.idle) {
  opacity: 0.62;
}
.full .idle,
.selected,
.node:hover,
.node:focus-visible,
.net:hover,
.pin:hover {
  opacity: 1;
}
.net path,
.node path,
.selection-ring,
.contact {
  vector-effect: non-scaling-stroke;
  stroke-linejoin: round;
}
.net path,
.selection-ring {
  fill: none;
}
.net .hit {
  stroke: transparent;
  stroke-width: 7;
}
.net .line,
.inset {
  stroke: var(--ink);
  stroke-width: 1.2;
  pointer-events: none;
}
.net.control .line {
  stroke-dasharray: 4 3;
  stroke-width: 1;
}
.net.aux .line {
  stroke-dasharray: 1 4;
  stroke-width: 0.85;
}
.net.active .line {
  stroke-width: 2;
}
.net .outline,
.selection-ring,
.node:focus-visible .selection-ring {
  stroke: var(--wb-accent-text);
  pointer-events: none;
}
.net .outline {
  stroke-width: 5;
}
.net.selected .line {
  stroke: var(--wb-canvas);
}
.net.selected.active .line {
  stroke: var(--cpu-data);
}
.selection-ring {
  display: none;
  stroke-width: 1.6;
}
.node.selected .selection-ring,
.node:focus-visible .selection-ring {
  display: block;
}
.node .shape {
  fill: var(--cpu-node);
  stroke: var(--cpu-wire);
  stroke-width: 1.2;
}
.pipe .shape {
  fill: var(--vscode-toolbar-activeBackground);
}
.node.active .shape {
  fill: var(--cpu-active-bg);
  stroke: var(--cpu-data);
  stroke-width: 1.6;
}
.node:hover .shape,
.net:hover .line {
  stroke: var(--wb-bright);
}
.inset {
  opacity: 0.45;
}
.node text {
  pointer-events: none;
  font-weight: 600;
  fill: var(--ink);
}
.node .node-sub {
  font-weight: 400;
  font-family: var(--wb-mono);
  fill: var(--cpu-value);
}
.pin .contact {
  fill: var(--ink);
  stroke: var(--wb-canvas);
  stroke-width: 0.7;
}
.compact .pin:not(:hover, :is(.selected)) .contact {
  visibility: hidden;
}
.pin:hover .contact,
.pin.selected .contact {
  stroke: var(--wb-accent-text);
  stroke-width: 2;
  r: 6;
}
.probe {
  position: fixed;
  z-index: 100;
  pointer-events: none;
  white-space: pre-line;
  overflow-wrap: anywhere;
  max-width: 286px;
  max-height: 158px;
  overflow: hidden;
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--cpu-wire);
  color: var(--vscode-foreground);
  font: 12px/18px var(--wb-mono);
  padding: 6px 9px;
}
.probe::first-line {
  color: var(--cpu-value);
  font-weight: 600;
}
</style>
