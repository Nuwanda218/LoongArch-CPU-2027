<script setup lang="ts">
import { useWorkbench, type Activity } from './useWorkbench'
import AppIcon from './AppIcon.vue'
const { state, layout, selectActivity } = useWorkbench()
const activities: { id: Activity; label: string }[] = [
  { id: 'files', label: '文件资源管理器' },
  { id: 'debug', label: '运行与调试' },
  { id: 'cpu', label: 'CPU 模块' },
  { id: 'memory', label: '内存' },
  { id: 'history', label: '执行历史' }
]
</script>
<template>
  <nav class="activity-bar" aria-label="工作台视图" data-testid="activitybar">
    <vscode-button
      v-for="item in activities"
      :key="item.id"
      :data-testid="'activity-' + item.id"
      secondary
      icon-only
      :title="item.label"
      :aria-label="item.label"
      :aria-pressed="String(state.activity === item.id && layout.explorer)"
      :class="{ active: state.activity === item.id && layout.explorer }"
      @click="selectActivity(item.id)"
      ><AppIcon :name="item.id" :size="24"
    /></vscode-button>
    <div class="spacer" />
    <vscode-button
      secondary
      icon-only
      title="界面设置"
      aria-label="界面设置"
      :aria-pressed="String(state.activity === 'settings' && layout.explorer)"
      :class="{ active: state.activity === 'settings' && layout.explorer }"
      @click="selectActivity('settings')"
      ><AppIcon name="settings" :size="24"
    /></vscode-button>
  </nav>
</template>
<style scoped>
.activity-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--wb-gap);
  padding-block: var(--wb-gap);
  background: var(--vscode-activityBar-background);
  border-right: 1px solid var(--vscode-sideBar-border);
  overflow: auto;
  scrollbar-width: none;
}
.activity-bar vscode-button {
  position: relative;
  --vscode-button-secondaryForeground: var(--vscode-activityBar-inactiveForeground);
}
.activity-bar vscode-button::part(base) {
  width: 36px;
  height: 36px;
}
.activity-bar vscode-button:is(:hover, .active) {
  --vscode-button-secondaryForeground: var(--vscode-activityBar-foreground);
}
.active::before {
  content: '';
  position: absolute;
  left: -4px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--vscode-activityBar-activeBorder);
}
.spacer {
  flex: 1;
}
</style>
