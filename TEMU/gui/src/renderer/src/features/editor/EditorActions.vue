<script setup lang="ts">
import IconButton from '../../workbench/IconButton.vue'
import { useWorkbench } from '../../workbench/useWorkbench'

const { state, layout } = useWorkbench()
</script>

<template>
  <div class="region-actions">
    <IconButton
      data-testid="toggle-editor-mode"
      icon="split"
      label="切换纵向分屏 / 标签视图"
      :active="state.editorMode === 'stack'"
      @click="state.editorMode = state.editorMode === 'stack' ? 'tabs' : 'stack'"
    />
    <IconButton
      data-testid="maximize-editor"
      :icon="layout.focus === 'editor' ? 'screen-normal' : 'expand'"
      label="最大化 / 还原源码区"
      :active="layout.focus === 'editor'"
      @click="layout.focus = layout.focus === 'editor' ? '' : 'editor'"
    />
  </div>
</template>
