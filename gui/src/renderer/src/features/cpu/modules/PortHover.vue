<script setup lang="ts">
import { computed, ref, onBeforeUnmount, onMounted, watch } from 'vue'
import { useWorkbench } from '../../../workbench/useWorkbench'
import PortTable from './PortTable.vue'
import { moduleFrame } from './model'
const { state, projection, observation } = useWorkbench()
const target = ref<{ id: string; rect: DOMRect }>()
const frame = computed(
  () =>
    target.value && moduleFrame(target.value.id, observation.value, projection.value, state.stage)
)
let opening: number | undefined,
  closing: number | undefined,
  pending = ''
function keep(): void {
  window.clearTimeout(closing)
}
function close(): void {
  keep()
  window.clearTimeout(opening)
  pending = ''
  target.value = undefined
}
function leave(): void {
  window.clearTimeout(opening)
  pending = ''
  keep()
  closing = window.setTimeout(close, 175)
}
function enter(e: MouseEvent, id: string): void {
  if (e.buttons) {
    close()
    return
  }
  keep()
  if (target.value?.id === id || pending === id) return
  const el = e.currentTarget as SVGGElement
  window.clearTimeout(opening)
  pending = id
  opening = window.setTimeout(() => {
    target.value = { id, rect: el.getBoundingClientRect() }
    pending = ''
  }, 260)
}
const style = computed(() => {
  const r = target.value!.rect
  const gap = 7,
    w = Math.min(
      348,
      innerWidth - 2 * gap,
      Math.max(285, r.left - 2 * gap, innerWidth - r.right - 2 * gap)
    )
  const h = Math.min(332, innerHeight - 2 * gap, 82 + frame.value!.ports.length * 22)
  const left = r.left - gap - w,
    right = r.right + gap
  const x = Math.max(gap, Math.min(innerWidth - w - gap, (r.left + r.right - w) / 2))
  const y = Math.max(gap, Math.min(innerHeight - h - gap, (r.top + r.bottom - h) / 2))
  const above = r.top - 2 * gap,
    below = innerHeight - r.bottom - 2 * gap
  const side = right + w <= innerWidth - gap || left >= gap
  const down = below >= h || below >= above
  const height = side ? h : Math.min(h, down ? below : above)
  if (height < 100) return { display: 'none' }
  return {
    left: (side ? (right + w <= innerWidth - gap ? right : left) : x) + 'px',
    top: (side ? y : down ? r.bottom + gap : r.top - gap - height) + 'px',
    width: w + 'px',
    maxHeight: height + 'px'
  }
})
watch(() => [state.zoom, state.fullGraph, state.selectedNode, state.viewReset], close)
onMounted(() => window.addEventListener('resize', close))
onBeforeUnmount(() => {
  window.removeEventListener('resize', close)
  close()
})
defineExpose({ enter, leave, close })
</script>
<template>
  <Teleport to="body">
    <section
      v-if="frame"
      role="tooltip"
      class="port-hover"
      :style="style"
      @mouseenter="keep"
      @mouseleave="leave"
      @wheel.stop
    >
      <header>
        <b>{{ frame.part.name }}</b>
        <code>{{ frame.id }}</code>
      </header>
      <div class="rows"><PortTable :frame="frame" compact /></div>
      <footer>点击模块查看详情</footer>
    </section>
  </Teleport>
</template>
<style scoped>
.port-hover {
  position: fixed;
  z-index: 91;
  background: var(--vscode-editor-background);
  border: 1px solid var(--cpu-wire);
  display: flex;
  flex-direction: column;
  color: var(--vscode-foreground);
  font-size: 12px;
}
header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 0 8px;
  flex: none;
  height: 30px;
}
code,
footer {
  font-family: var(--wb-mono);
  color: var(--vscode-descriptionForeground);
}
footer {
  height: 24px;
  border-top: 1px solid var(--wb-grid);
  font-size: 11px;
}
.rows {
  overflow: auto;
  overscroll-behavior: contain;
}
</style>
