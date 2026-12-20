<script setup lang="ts">
const props = defineProps<{
  direction: 'horizontal' | 'vertical'
  label: string
  value: number
  min: number
  max: number
}>()
const emit = defineEmits<{ resize: [delta: number] }>()
function start(event: PointerEvent): void {
  if (event.button !== 0) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  const horizontal = target.getAttribute('aria-orientation') === 'vertical'
  let last = horizontal ? event.clientX : event.clientY
  target.setPointerCapture(event.pointerId)
  const move = (next: PointerEvent): void => {
    const position = horizontal ? next.clientX : next.clientY
    emit('resize', position - last)
    last = position
  }
  const end = (): void => {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('lostpointercapture', end)
    target.removeEventListener('pointerup', end)
    target.removeEventListener('pointercancel', end)
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', end)
  target.addEventListener('pointercancel', end)
  target.addEventListener('lostpointercapture', end)
}
function key(event: KeyboardEvent): void {
  const delta =
    props.direction === 'horizontal'
      ? { ArrowLeft: -10, ArrowRight: 10 }[event.key]
      : { ArrowUp: -10, ArrowDown: 10 }[event.key]
  if (delta === undefined) return
  event.preventDefault()
  emit('resize', delta)
}
</script>

<template>
  <div
    class="resize-handle"
    :class="direction"
    role="separator"
    tabindex="0"
    :aria-label="label"
    :aria-orientation="direction === 'horizontal' ? 'vertical' : 'horizontal'"
    :aria-valuenow="Math.round(value)"
    :aria-valuemin="min"
    :aria-valuemax="max"
    @pointerdown="start"
    @keydown="key"
  />
</template>

<style scoped>
.resize-handle {
  position: relative;
  z-index: 3;
  background: var(--vscode-sideBar-border);
  touch-action: none;
}
.horizontal {
  cursor: col-resize;
}
.vertical {
  cursor: row-resize;
}
/* The track paints one pixel. Its pseudo-element receives pointer events. */
.resize-handle::after {
  content: '';
  position: absolute;
  inset: 0;
}
.horizontal::after {
  inset-inline: -2px;
}
.vertical::after {
  inset-block: -2px;
}
.resize-handle:focus-visible {
  outline: none;
}
.resize-handle:is(:hover, :focus-visible, :active)::after {
  background: var(--vscode-sash-hoverBorder);
}
</style>
