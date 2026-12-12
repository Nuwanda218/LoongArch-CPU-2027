<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkbench } from './useWorkbench'
import ResizeHandle from './ResizeHandle.vue'
import EditorArea from '../features/editor/EditorArea.vue' //源码区
import CpuCanvas from '../features/cpu/CpuCanvas.vue' //CPU图
import Inspector from '../features/inspector/Inspector.vue' //寄存器、部件及变化
const { layout } = useWorkbench()
const root = ref<HTMLElement>()
const columns = computed(() => {
  if (layout.focus) return 'minmax(0, 1fr)'
  const inspector = layout.inspector ? `4px clamp(150px, ${layout.inspectorWidth}px, 24vw)` : ''
  return `minmax(0, ${layout.editorRatio}fr) 4px minmax(0, ${1 - layout.editorRatio}fr) ${inspector}`
})
function resizeEditor(delta: number): void {
  const width = root.value?.clientWidth ?? 1000
  layout.editorRatio = Math.max(
    0.22,
    Math.min(
      0.65,
      layout.editorRatio +
        delta / Math.max(200, width - (layout.inspector ? layout.inspectorWidth : 0))
    )
  )
}
</script>
<template>
  <div
    ref="root"
    class="workspace"
    data-testid="workspace"
    :style="{ gridTemplateColumns: columns }"
  >
    <EditorArea v-if="layout.focus !== 'cpu'" />
    <ResizeHandle
      v-if="!layout.focus"
      direction="horizontal"
      label="调整源码与 CPU 画布比例"
      :value="layout.editorRatio * 100"
      :min="22"
      :max="65"
      @resize="resizeEditor"
    />
    <CpuCanvas v-if="layout.focus !== 'editor'" />
    <template v-if="layout.inspector && !layout.focus"
      ><ResizeHandle
        direction="horizontal"
        label="调整 Inspector 宽度"
        :value="layout.inspectorWidth"
        :min="150"
        :max="340"
        @resize="
          layout.inspectorWidth = Math.max(150, Math.min(340, layout.inspectorWidth - $event))
        " /><Inspector
    /></template>
  </div>
</template>
<style scoped>
.workspace {
  display: grid;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.workspace > * {
  min-width: 0;
  min-height: 0;
}
</style>
