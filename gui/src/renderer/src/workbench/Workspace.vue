<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkbench } from './useWorkbench'
import ResizeHandle from './ResizeHandle.vue'
import EditorArea from '../features/editor/EditorArea.vue' //源码区
import CpuCanvas from '../features/cpu/CpuCanvas.vue' //CPU图
import Inspector from '../features/inspector/Inspector.vue' //架构状态及按需显示的部件详情
const { layout, available, hasObservation, state } = useWorkbench()
const root = ref<HTMLElement>()
const props = defineProps<{ viewportWidth: number; sidebarScale: number }>()
const inspectorMax = computed(() =>
  Math.min(340, Math.max(150, Math.round(props.viewportWidth * 0.24)))
)
const inspectorWidth = computed(() =>
  Math.min(
    inspectorMax.value,
    Math.max(150, Math.round(layout.inspectorWidth * props.sidebarScale))
  )
)
function resizeInspector(delta: number): void {
  layout.inspectorWidth =
    Math.max(150, Math.min(inspectorMax.value, inspectorWidth.value - delta)) / props.sidebarScale
}
const columns = computed(() => {
  if (layout.focus) return 'minmax(0, 1fr)'
  const inspector = layout.inspector
    ? `var(--vscode-strokeThickness) ${inspectorWidth.value}px`
    : ''
  return `minmax(0, ${layout.editorRatio}fr) var(--vscode-strokeThickness) minmax(0, ${1 - layout.editorRatio}fr) ${inspector}`
})
function resizeEditor(delta: number): void {
  const width = root.value?.clientWidth ?? 1000
  layout.editorRatio = Math.max(
    0.22,
    Math.min(
      0.65,
      layout.editorRatio +
        delta / Math.max(200, width - (layout.inspector ? inspectorWidth.value + 2 : 1))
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
    <div
      v-if="!available"
      style="grid-column: 1/-1; align-self: center; text-align: center; overflow-wrap: anywhere"
    >
      {{ state.error || (state.busy ? '正在启动 TEMU…' : '后端已断开') }}
    </div>
    <template v-else>
      <EditorArea v-if="layout.focus !== 'cpu'" />
      <ResizeHandle
        v-if="!layout.focus"
        direction="horizontal"
        label="调整源码与 CPU 画布比例"
        :value="layout.editorRatio * 100"
        :min="22"
        :max="65"
        @resize="resizeEditor" />
      <CpuCanvas v-if="layout.focus !== 'editor' && hasObservation" />
      <p v-else-if="layout.focus !== 'editor'" style="padding: 20px">
        原生批量执行无单条观察记录。{{ state.ended ? '请复位。' : '单步后恢复观察。' }}
      </p>
      <template v-if="layout.inspector && !layout.focus">
        <ResizeHandle
          direction="horizontal"
          label="调整 Inspector 宽度"
          :value="inspectorWidth"
          :min="150"
          :max="inspectorMax"
          @resize="resizeInspector"
        />
        <Inspector /> </template
    ></template>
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
