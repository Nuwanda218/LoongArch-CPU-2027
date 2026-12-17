<script setup lang="ts">
defineProps<{ name: string; size?: number }>()

// Semantic names keep the choice of glyph out of layout and mock state.
const glyphs: Record<string, string> = {
  cpu: 'chip',
  debug: 'debug-alt',
  memory: 'circuit-board',
  settings: 'settings-gear',
  play: 'debug-start',
  pause: 'debug-pause',
  step: 'debug-step-over',
  reset: 'debug-restart',
  sidebar: 'layout-sidebar-left',
  panel: 'layout-panel',
  inspector: 'layout-sidebar-right',
  split: 'split-vertical',
  expand: 'screen-full',
  chevron: 'chevron-right',
  plus: 'add',
  minus: 'remove'
}
</script>
<template>
  <span
    class="app-icon codicon"
    :class="'codicon-' + (glyphs[name] ?? name)"
    :style="{ fontSize: size ? size + 'px' : 'var(--wb-icon)' }"
    aria-hidden="true"
  />
</template>
<style scoped>
.app-icon {
  flex: none;
  vertical-align: middle;
}
</style>
