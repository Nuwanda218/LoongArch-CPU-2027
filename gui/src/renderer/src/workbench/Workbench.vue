//这是整个工作台的主页面
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { provideWorkbench } from './useWorkbench'
import TitleBar from './TitleBar.vue' //顶部工作栏
import ActivityBar from './ActivityBar.vue' //最左侧图标栏
import Explorer from './Explorer.vue' //左侧资源区
import DebugToolbar from './DebugToolbar.vue' //Run / Pause / Step 等按钮
import Workspace from './Workspace.vue' //中央工作区域
import BottomPanel from './BottomPanel.vue' //终端、内容、历史等
import StatusBar from './StatusBar.vue' //底部状态栏
import ResizeHandle from './ResizeHandle.vue'
const wb = provideWorkbench()
const { layout } = wb
function resizePanel(delta: number): void {
  layout.expandedPanel = false
  layout.panelHeight = Math.max(90, Math.min(420, layout.panelHeight - delta))
}
const bodyColumns = computed(() =>
  layout.explorer
    ? `48px clamp(120px, ${layout.explorerWidth}px, 21vw) 4px minmax(0, 1fr)`
    : '48px minmax(0, 1fr)'
)
const mainRows = computed(() =>
  layout.panel
    ? `42px minmax(0, 1fr) 4px min(${layout.expandedPanel ? 48 : 30}vh, ${layout.expandedPanel ? 500 : layout.panelHeight}px)`
    : '42px minmax(0, 1fr)'
)
function shortcuts(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    layout.focus = ''
    return
  }
  const target = event.composedPath()[0]
  if (
    target instanceof HTMLElement &&
    target.matches('input, textarea, select, [contenteditable="true"]')
  )
    return
  if (event.key === 'F5') {
    event.preventDefault()
    if (event.shiftKey) wb.reset()
    else if (wb.state.running) wb.pause()
    else wb.run()
  }
  if (event.key === 'F10') {
    event.preventDefault()
    wb.step()
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    layout.explorer = !layout.explorer
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
    event.preventDefault()
    layout.panel = !layout.panel
  }
}
onMounted(() => window.addEventListener('keydown', shortcuts))
onBeforeUnmount(() => window.removeEventListener('keydown', shortcuts))
</script>
<template>
  <div class="workbench" data-testid="workbench">
    <TitleBar />
    <div class="workbench-body" :style="{ gridTemplateColumns: bodyColumns }">
      <ActivityBar />
      <template v-if="layout.explorer">
        <Explorer />
        <ResizeHandle
          direction="horizontal"
          label="调整资源管理器宽度"
          :value="layout.explorerWidth"
          :min="120"
          :max="330"
          @resize="
            layout.explorerWidth = Math.max(120, Math.min(330, layout.explorerWidth + $event))
          "
        />
      </template>
      <main class="workbench-main" :style="{ gridTemplateRows: mainRows }" aria-label="调试工作区">
        <DebugToolbar /><Workspace />
        <template v-if="layout.panel">
          <ResizeHandle
            direction="vertical"
            label="调整底部面板高度"
            :value="layout.panelHeight"
            :min="90"
            :max="420"
            @resize="resizePanel"
          />
          <BottomPanel />
        </template>
      </main>
    </div>
    <StatusBar />
  </div>
</template>
<style scoped>
.workbench {
  height: 100%;
  display: grid;
  grid-template-rows: 36px minmax(0, 1fr) 24px;
  background: var(--wb-editor);
  overflow: hidden;
}
.workbench-body,
.workbench-main {
  display: grid;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.workbench-body > *,
.workbench-main > * {
  min-width: 0;
  min-height: 0;
}
</style>
