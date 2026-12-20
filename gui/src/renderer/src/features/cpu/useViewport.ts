import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, useTemplateRef } from 'vue'
import { useWorkbench } from '../../workbench/useWorkbench'
import { height, width } from './layout'

// Zoom is relative to Fit. Keep the world point below the pointer fixed during wheel zoom.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function useViewport() {
  const { state } = useWorkbench()
  const viewport = useTemplateRef<HTMLElement>('viewport')
  const paper = useTemplateRef<HTMLElement>('paper')
  const scale = ref(1)
  const viewportSize = ref({ width: 0, height: 0 })
  const dragging = ref(false)
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    const { width: w, height: h } = entry.contentRect
    // Keep responsive layout independent of the zoomed paper.
    const bounds = viewport.value?.getBoundingClientRect()
    if (bounds) viewportSize.value = { width: bounds.width, height: bounds.height }
    // Only Datapath uses a pixel scale to adjust its level of detail.
    scale.value = Math.min(w / width, h / height)
  })
  onMounted(() => {
    if (!paper.value) return
    scale.value = Math.min(paper.value.clientWidth / width, paper.value.clientHeight / height)
    observer.observe(paper.value)
  })
  onBeforeUnmount(() => observer.disconnect())
  const magnification = computed(() => state.zoom * 100 + '%')
  function fit(): void {
    state.zoom = 1
    viewport.value?.scrollTo(0, 0)
  }
  function resetView(): void {
    fit()
    state.selectedNode = ''
    state.fullGraph = false
  }
  watch(
    () => state.canvasView,
    () => {
      fit()
      state.selectedNode = ''
      if (paper.value) {
        observer.unobserve(paper.value)
        observer.observe(paper.value)
      }
    }
  )
  watch(() => state.viewReset, resetView)
  function zoomBy(delta: number, e?: WheelEvent): void {
    const el = viewport.value
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = e ? e.clientX - rect.left : el.clientWidth / 2
    const y = e ? e.clientY - rect.top : el.clientHeight / 2
    const fx = (el.scrollLeft + x) / el.scrollWidth
    const fy = (el.scrollTop + y) / el.scrollHeight
    const next = Math.min(
      8,
      Math.max(0.6, Math.round(state.zoom * Math.pow(1.2, delta) * 100) / 100)
    )
    state.zoom = next
    void nextTick(() => el.scrollTo(fx * el.scrollWidth - x, fy * el.scrollHeight - y))
  }
  let anchor: { x: number; y: number; left: number; top: number; id: number } | undefined
  let moved = false
  function down(e: PointerEvent): void {
    if (e.button !== 0 && e.button !== 1) return
    const el = viewport.value!
    moved = false
    anchor = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, id: e.pointerId }
  }
  function move(e: PointerEvent): void {
    const el = viewport.value
    if (!anchor || !el || anchor.id !== e.pointerId || !e.buttons) return
    const dx = e.clientX - anchor.x,
      dy = e.clientY - anchor.y
    if (!moved && Math.hypot(dx, dy) < 4) return
    if (!moved && el.hasPointerCapture(e.pointerId) === false && e.isTrusted)
      el.setPointerCapture(e.pointerId)
    moved = true
    dragging.value = true
    el.scrollTo(anchor.left - dx, anchor.top - dy)
  }
  function up(): void {
    anchor = undefined
    dragging.value = false
  }
  function click(e: MouseEvent): void {
    if (moved && e.detail) e.stopPropagation()
    else if (!(e.target as Element).closest('[role=button],.pin,.net')) state.selectedNode = ''
    moved = false
  }
  return {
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
  }
}
