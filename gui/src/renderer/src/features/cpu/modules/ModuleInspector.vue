<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, reactive, watch } from 'vue'
import { useWorkbench } from '../../../workbench/useWorkbench'
import IconButton from '../../../workbench/IconButton.vue'
import AppIcon from '../../../workbench/AppIcon.vue'
import { hex, stages } from '../../../mock/demo'
import { moduleFrame } from './model'
import PortTable from './PortTable.vue'
import ModuleDiagram from './ModuleDiagram.vue'
const props = defineProps<{ id: string; anchor: number }>()
defineEmits<{ close: [] }>()
const { state, observation, projection } = useWorkbench()
const source = computed(() => projection.value.readings.get('C_IF_PC.pc')?.origin ?? '未知')
const recordNumber = computed(() => state.position + state.offset)
const frame = computed(() =>
  moduleFrame(props.id, observation.value, projection.value, state.stage)
)
const maximized = ref(false)
const table = ref(false)
const screen = reactive({ w: innerWidth, h: innerHeight })
const normal = reactive({
  x: props.anchor > innerWidth / 2 ? 20 : innerWidth - 700,
  y: Math.max(76, (innerHeight - 460) / 2),
  w: 680,
  h: 444
})
const clamp = (x: number, max: number): number => Math.max(0, Math.min(x, max))
const bounds = computed(() => {
  const top = Math.min(69, screen.h * 0.16)
  if (maximized.value) return { x: 0, y: top, w: screen.w, h: screen.h - top }
  const w = Math.min(screen.w, normal.w),
    h = Math.min(screen.h - top, normal.h)
  return {
    x: clamp(normal.x, screen.w - w),
    y: top + clamp(normal.y - top, screen.h - h - top),
    w,
    h
  }
})
const style = computed(() => {
  const { x, y, w, h } = bounds.value
  return { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }
})
function resize(): void {
  screen.w = innerWidth
  screen.h = innerHeight
}
onMounted(() => window.addEventListener('resize', resize))
onBeforeUnmount(() => window.removeEventListener('resize', resize))
watch(
  () => props.id,
  () => {
    table.value = false
  }
)
let drag: { x: number; y: number; box: typeof normal; resize: boolean; id: number } | undefined
function start(e: PointerEvent, resize = false): void {
  if (maximized.value || e.button !== 0 || (e.target as Element).closest('vscode-button,button'))
    return
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, box: bounds.value, resize, id: e.pointerId }
}
function move(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id || !(e.buttons & 1)) return
  const { x, y, w, h } = drag.box,
    dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  if (drag.resize)
    Object.assign(normal, {
      x,
      y,
      w: Math.min(screen.w - x, Math.max(406, w + dx)),
      h: Math.min(screen.h - y, Math.max(270, h + dy))
    })
  else Object.assign(normal, { x: x + dx, y: y + dy, w, h })
}
</script>
<template>
  <Teleport to="body">
    <section
      class="module-window"
      role="dialog"
      aria-modal="false"
      :aria-label="frame.part.name"
      data-testid="module-inspector"
      :data-module="id"
      :style="style"
      @pointermove="move"
      @pointerup="drag = undefined"
      @pointercancel="drag = undefined"
      @lostpointercapture="drag = undefined"
      @keydown.esc.stop="$emit('close')"
    >
      <header class="module-title" @pointerdown="start($event)" @dblclick="maximized = !maximized">
        <AppIcon name="cpu" /><b>{{ frame.part.name }}</b
        ><code>{{ id }}</code>
        <div class="tools" @dblclick.stop>
          <IconButton
            icon="list-tree"
            label="切换端口表与逻辑图"
            data-testid="module-ports"
            :active="table"
            @click="table = !table"
          />
          <IconButton
            :icon="maximized ? 'screen-normal' : 'expand'"
            :label="maximized ? '恢复模块窗口' : '最大化模块窗口'"
            data-testid="module-max"
            @click="maximized = !maximized"
          />
          <IconButton
            icon="close"
            label="关闭模块窗口"
            data-testid="module-close"
            @click="$emit('close')"
          />
        </div>
      </header>
      <div class="context">
        <code>{{ hex(observation.event.pc) }}</code><strong :title="observation.event.asm">{{
          observation.event.asm
        }}</strong>
        <div class="phases">
          <button
            v-for="(s, i) in stages"
            :key="s.name"
            type="button"
            :aria-pressed="i === state.stage"
            :title="s.hint"
            @click="state.stage = i"
          >
            {{ s.name }}
          </button>
        </div>
      </div>
      <div class="source">
        <span
          >{{
            observation.preview
              ? source === 'Mock'
                ? '首条预览'
                : '指令预览'
              : '记录 ' + recordNumber
          }}
          · {{ source }} + 语义推导</span
        ><span>{{ frame.status }}</span
        ><span :class="frame.mode">{{
          frame.mode === 'active'
            ? '当前阶段参与'
            : frame.mode === 'used'
              ? '其他阶段参与'
              : '未标记有效路径'
        }}</span>
      </div>
      <div v-if="table" class="listing"><PortTable :frame="frame" /></div>
      <ModuleDiagram v-else :key="id" :frame="frame" />
      <div
        v-if="!maximized"
        class="grip"
        data-testid="module-resize"
        @pointerdown="start($event, true)"
      >
        <AppIcon name="gripper" />
      </div>
    </section>
  </Teleport>
</template>
<style scoped>
.module-window {
  position: fixed;
  z-index: 90;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--vscode-editor-background);
  border: 1px solid var(--cpu-wire);
  color: var(--vscode-foreground);
  container-type: inline-size;
  font-size: 13px;
}
header,
.context,
.tools,
.phases,
.source {
  display: flex;
  align-items: center;
  gap: 9px;
}
header,
.context,
.source {
  flex: none;
  padding: 0 10px;
}
header {
  background: var(--cpu-node);
  height: 34px;
  cursor: move;
  user-select: none;
  touch-action: none;
  border-bottom: 1px solid var(--wb-grid);
  white-space: nowrap;
}
.tools,
.phases {
  margin-left: auto;
  gap: 2px;
  cursor: default;
}
.context {
  height: 34px;
}
.context code,
strong,
header code,
.phases {
  font-family: var(--wb-mono);
}
strong {
  font-weight: 400;
  color: var(--cpu-value);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.context code {
  color: var(--cpu-memory);
}
header code,
.source {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}
.source {
  padding-bottom: 6px;
  border-bottom: 1px solid var(--wb-grid);
}
.source span:last-child {
  margin-left: auto;
}
.active {
  color: var(--cpu-data);
}
.used {
  color: var(--cpu-control);
}
.phases button {
  font-size: 12px;
  padding: 1px 7px;
}
.phases button:hover {
  background: var(--vscode-list-hoverBackground);
}
.phases button[aria-pressed='true'] {
  background: var(--cpu-active-bg);
  color: var(--cpu-data);
  box-shadow: inset 0 -1px var(--cpu-data);
}
.listing {
  overflow: auto;
  flex: 1;
}
.grip {
  position: absolute;
  right: 0;
  bottom: 0;
  cursor: nwse-resize;
  color: var(--cpu-wire);
  padding: 2px;
  touch-action: none;
}
@container (width<485px) {
  .phases button {
    padding-inline: 3px;
  }
  .context {
    gap: 5px;
    font-size: 12px;
  }
  header code {
    font-size: 11px;
  }
}
</style>
