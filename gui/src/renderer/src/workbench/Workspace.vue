<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkbench } from './useWorkbench'
import ResizeHandle from './ResizeHandle.vue'
import EditorArea from '../features/editor/EditorArea.vue' //源码区
import CpuCanvas from '../features/cpu/CpuCanvas.vue' //CPU图
import Inspector from '../features/inspector/Inspector.vue' //架构状态及按需显示的部件详情
const {
  layout,
  showPanel,
  step,
  reset,
  available,
  hasObservation,
  state,
  treeBusy,
  treeError,
  refreshTree,
  targets,
  loadTarget
} = useWorkbench()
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
  if (!available.value || layout.focus) return 'minmax(0, 1fr)'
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
    <EditorArea v-if="!available && state.real && state.openFiles.length" />
    <div v-else-if="!available" class="empty connection">
      <strong v-if="state.busy || treeBusy">{{
        state.busy ? '正在加载…' : '正在读取 WSL 目录…'
      }}</strong>
      <template v-else-if="state.error"
        ><strong>加载失败</strong>
        <vscode-button secondary @click="showPanel('output')">查看错误</vscode-button></template
      >
      <template v-else-if="treeError"
        ><strong>{{ treeError }}</strong>
        <vscode-button secondary @click="refreshTree">刷新</vscode-button></template
      >
      <div v-else-if="state.real" class="targets" data-testid="target-list">
        <h2>加载程序</h2>
        <button v-for="t in targets" :key="t.path" :title="t.path" @click="loadTarget(t.path)">
          <code>{{ t.kind.toUpperCase() }}</code><b>{{ t.path.split('/').pop() }}</b
          ><span class="truncate">{{
            t.path.includes('/') ? t.path.slice(0, t.path.lastIndexOf('/')) : 'TEMU'
          }}</span>
        </button>
        <p v-if="!targets.length">未发现可运行的 ELF 或成对的 bin 文件</p>
      </div>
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
      <div v-else-if="layout.focus !== 'editor'" class="empty">
        <span>无单步记录</span>
        <vscode-button secondary :disabled="state.busy" @click="state.ended ? reset() : step()">{{
          state.ended ? '复位' : '单步'
        }}</vscode-button>
      </div>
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
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--vscode-descriptionForeground);
}
.targets {
  width: min(480px, 90%);
  overflow: auto;
}
.targets h2 {
  font-weight: 500;
  margin: 0 0 12px 8px;
  color: var(--vscode-foreground);
}
.targets button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 9px;
  border-bottom: 1px solid var(--vscode-panel-border);
}
.targets code {
  color: var(--cpu-data);
}
.targets b {
  font-weight: 500;
  color: var(--vscode-foreground);
}
.targets span {
  margin-left: auto;
  color: var(--vscode-descriptionForeground);
  font-size: var(--wb-small);
}
.targets button:hover {
  background: var(--vscode-list-hoverBackground);
}
.connection {
  grid-column: 1/-1;
}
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
