<script setup lang="ts">
import { events } from '../mock/demo'
import { useWorkbench } from './useWorkbench'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'
const { state, layout, status, run, pause, step, reset } = useWorkbench()
</script>
<template>
  <div class="debug-toolbar" role="group" aria-label="前端演示运行控制" data-testid="debug-toolbar">
    <vscode-button
      secondary
      class="action"
      :disabled="state.running || state.position === events.length"
      aria-label="运行前端演示"
      title="运行前端演示 · F5"
      data-testid="run-button"
      @click="run"
    >
      <AppIcon name="play" /><span>Run</span>
    </vscode-button>
    <vscode-button
      secondary
      class="action"
      :disabled="!state.running"
      aria-label="暂停"
      title="暂停 · F5"
      data-testid="pause-button"
      @click="pause"
    >
      <AppIcon name="pause" /><span>Pause</span>
    </vscode-button>
    <vscode-button
      secondary
      class="action"
      :disabled="state.running || state.position === events.length"
      aria-label="指令单步"
      title="指令单步 · F10"
      data-testid="step-button"
      @click="step()"
    >
      <AppIcon name="step" /><span>Step</span>
    </vscode-button>
    <vscode-button
      secondary
      class="action"
      aria-label="复位演示"
      title="复位演示 · Shift+F5"
      data-testid="reset-button"
      @click="reset"
    >
      <AppIcon name="reset" /><span>Reset</span>
    </vscode-button>
    <span class="mode-label truncate">LoongArch32 · Demo sequence</span>
    <span class="run-state" aria-live="polite"
      ><span class="state-dot" :class="{ running: state.running }" />{{ status }}</span
    >
    <IconButton
      v-if="layout.focus"
      icon="screen-normal"
      label="退出区域最大化 · Esc"
      @click="layout.focus = ''"
    />
  </div>
</template>
<style scoped>
.debug-toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-inline: var(--wb-pad) var(--wb-inset);
  background: var(--vscode-debugToolBar-background);
  border-bottom: 1px solid var(--vscode-panel-border);
  overflow: auto hidden;
  white-space: nowrap;
  font-size: var(--wb-small);
}
.action::part(base) {
  min-height: var(--wb-action);
  height: var(--wb-action);
  padding: 0 6px;
  font-size: var(--wb-small);
}
.action .app-icon {
  margin-right: 0;
  color: var(--vscode-debugIcon-stepOverForeground);
}
.action:first-child .app-icon {
  color: var(--vscode-debugIcon-startForeground);
}
.action:nth-child(2) .app-icon {
  color: var(--vscode-debugIcon-pauseForeground);
}
.action:nth-child(4) .app-icon {
  color: var(--vscode-debugIcon-restartForeground);
}
.mode-label {
  margin-left: var(--wb-pad);
  padding-left: var(--wb-inset);
  border-left: 1px solid var(--vscode-input-border);
  color: var(--vscode-descriptionForeground);
  line-height: 16px;
}
.run-state {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  padding-left: var(--wb-pad);
}
.state-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--vscode-descriptionForeground);
}
.state-dot.running {
  background: var(--vscode-testing-iconPassed);
}
@media (max-width: 850px) {
  .mode-label {
    display: none;
  }
}
@media (max-width: 600px) {
  .action span:not(.app-icon) {
    display: none;
  }
}
</style>
