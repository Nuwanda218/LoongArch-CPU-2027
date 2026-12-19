<script setup lang="ts">
import { programs, type Program } from '../../../shared/backend'
import { useWorkbench } from './useWorkbench'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'
const {
  state,
  canStep,
  capabilities,
  connect,
  historic,
  seek,
  layout,
  status,
  run,
  pause,
  step,
  reset
} = useWorkbench()
</script>
<template>
  <div class="debug-toolbar" role="group" aria-label="运行控制" data-testid="debug-toolbar">
    <vscode-button
      secondary
      class="action"
      :disabled="!canStep || !capabilities.run"
      aria-label="运行"
      :title="state.real ? '可视化连续单步 · F5' : '运行 · F5'"
      data-testid="run-button"
      @click="run"
    >
      <AppIcon name="play" /><span>Run</span>
    </vscode-button>
    <vscode-button
      secondary
      class="action"
      :disabled="!state.running || !capabilities.pause"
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
      :disabled="!canStep"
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
      aria-label="复位"
      :disabled="state.busy || !capabilities.reset"
      title="复位 · Shift+F5"
      data-testid="reset-button"
      @click="reset"
    >
      <AppIcon name="reset" /><span>Reset</span>
    </vscode-button>
    <select
      data-testid="backend"
      aria-label="后端"
      :value="state.real ? 'temu' : 'mock'"
      :disabled="state.busy || state.running"
      @change="connect(($event.target as HTMLSelectElement).value === 'temu')"
    >
      <option value="mock">Mock</option>
      <option value="temu">TEMU</option>
    </select>
    <select
      v-if="state.real"
      aria-label="测试程序"
      data-testid="program"
      :value="state.program"
      :disabled="state.busy || state.running"
      @change="connect(true, ($event.target as HTMLSelectElement).value as Program)"
    >
      <option v-for="p in programs" :key="p" :value="p">
        {{ p === 'bin' ? 'inst.bin + data.bin' : p }}
      </option>
    </select>
    <button v-if="historic" @click="seek(state.furthest)">返回实时</button>
    <button v-if="state.real && !state.connected && !state.busy" @click="connect(true)">
      重连
    </button>
    <span v-if="!state.real" class="mode-label truncate">LoongArch32 · Demo sequence</span>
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
select,
button {
  margin-left: 4px;
  background: var(--vscode-input-background);
  color: inherit;
  border: 1px solid var(--vscode-input-border);
  padding: 2px 5px;
  cursor: pointer;
}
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
