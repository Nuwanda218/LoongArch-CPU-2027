<!-- 这是整个工作台的主页面 -->
<script setup lang="ts">
//使用哪些组件、准备哪些数据、定义哪些操作
import { computed, onBeforeUnmount, onMounted, reactive } from 'vue'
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
// 窄窗按比例换算偏好宽度，拖动时再换回去。初始宽度与拖动上限分开，
// 否则在小窗口里，分隔条可能抵住上限，拖动时看不出变化。
const screen = reactive({ width: window.innerWidth, height: window.innerHeight })
function onResize(): void {
  screen.width = window.innerWidth
  screen.height = window.innerHeight
}
const sidebarScale = computed(() => Math.min(1, Math.max(0.66, screen.width / 1200)))
const explorerMax = computed(() => Math.min(330, Math.max(120, Math.round(screen.width * 0.23))))
const explorerWidth = computed(() =>
  Math.min(explorerMax.value, Math.max(120, Math.round(layout.explorerWidth * sidebarScale.value)))
)
function resizeExplorer(delta: number): void {
  layout.explorerWidth =
    Math.max(120, Math.min(explorerMax.value, explorerWidth.value + delta)) / sidebarScale.value
}
const panelScale = computed(() => Math.min(1, Math.max(0.5, screen.height / 900)))
const panelMax = computed(() => Math.max(90, Math.min(420, Math.round(screen.height * 0.48))))
const panelHeight = computed(() =>
  layout.expandedPanel
    ? panelMax.value
    : Math.min(panelMax.value, Math.max(90, Math.round(layout.panelHeight * panelScale.value)))
)

function resizePanel(delta: number): void {
  const next = Math.max(90, Math.min(panelMax.value, panelHeight.value - delta))
  layout.expandedPanel = false
  layout.panelHeight = next / panelScale.value
}
const bodyColumns = computed(() =>
  layout.explorer
    ? `var(--wb-activity-width) ${explorerWidth.value}px var(--vscode-strokeThickness) minmax(0,1fr)`
    : 'var(--wb-activity-width) minmax(0,1fr)'
)
const mainRows = computed(() =>
  layout.panel
    ? `var(--wb-header) minmax(0,1fr) var(--vscode-strokeThickness) ${panelHeight.value}px`
    : 'var(--wb-header) minmax(0,1fr)'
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
onMounted(() => {
  window.addEventListener('keydown', shortcuts)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', shortcuts)
  window.removeEventListener('resize', onResize)
})
</script>
<!-- script结束在这里 -->
<template>
  <!--页面里面放什么，以及它们的包含关系-->
  <div class="workbench" data-testid="workbench">
    <TitleBar />
    <div class="workbench-body" :style="{ gridTemplateColumns: bodyColumns }">
      <ActivityBar />
      <template v-if="layout.explorer">
        <!--资源区会随着数据状态变化-->
        <Explorer />
        <ResizeHandle
          direction="horizontal"
          label="调整资源管理器宽度"
          :value="explorerWidth"
          :min="120"
          :max="explorerMax"
          @resize="resizeExplorer"
        />
      </template>
      <main class="workbench-main" :style="{ gridTemplateRows: mainRows }" aria-label="调试工作区">
        <DebugToolbar />
        <Workspace :viewport-width="screen.width" :sidebar-scale="sidebarScale" />
        <template v-if="layout.panel">
          <ResizeHandle
            direction="vertical"
            label="调整底部面板高度"
            :value="panelHeight"
            :min="90"
            :max="panelMax"
            @resize="resizePanel"
          />
          <BottomPanel />
        </template>
      </main>
    </div>
    <StatusBar />
  </div>
</template>
<!--template到这里结束-->
<style scoped>
/* 这些区域如何排列、尺寸多大、使用什么颜色 */
.workbench {
  height: 100%; /* 工作台所在容器占据全高 */
  display: grid; /* 网格布局 */
  grid-template-rows: var(--wb-title-height) minmax(0, 1fr) var(--wb-status-height);
  /* | 第一行 | TitleBar | 固定 35px |
   | 第二行 | workbench-body | 使用剩余空间，允许缩小 |
   | 第三行 | StatusBar | 固定 22px | */
  background: var(--vscode-editor-background); /* 设置背景颜色 */
  overflow: hidden; /* 将超出外层容器的内容裁掉 */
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
<!-- 样式部分在这里结束 -->
