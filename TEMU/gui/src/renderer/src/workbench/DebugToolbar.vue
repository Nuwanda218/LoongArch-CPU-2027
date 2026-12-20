<script setup lang="ts">
import { useWorkbench } from './useWorkbench'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'
const {
  state,
  canStep,
  capabilities,
  switchBackend,
  historic,
  seek,
  layout,
  run,
  pause,
  step,
  reset,
  targets,
  loadTarget,
  available,
  targetName,
  image
} = useWorkbench()
</script>
<template>
  <div class="debug-toolbar" role="group" aria-label="运行控制" data-testid="debug-toolbar">
    <vscode-button
      secondary
      class="action"
      :disabled="!canStep || !capabilities.run"
      aria-label="运行"
      :title="state.real ? '连续执行 · F5' : '运行 · F5'"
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
      :disabled="
        state.busy ||
        !capabilities.reset ||
        (state.real && (!available || state.selectedTarget !== state.program))
      "
      title="复位 · Shift+F5"
      data-testid="reset-button"
      @click="reset"
    >
      <AppIcon name="reset" /><span>Reset</span>
    </vscode-button>
    <span class="divider"></span
    ><select
      data-testid="backend"
      aria-label="后端"
      :value="state.real ? 'temu' : 'mock'"
      :disabled="state.busy || state.running"
      @change="switchBackend(($event.target as HTMLSelectElement).value === 'temu')"
    >
      <option value="mock">Mock</option>
      <option value="temu">TEMU</option>
    </select>
    <template v-if="state.real">
      <select
        v-model="state.selectedTarget"
        class="program"
        aria-label="运行目标"
        :title="state.selectedTarget"
        data-testid="program"
        :disabled="state.busy || state.running"
      >
        <option value="" disabled>选择运行目标</option>
        <option
          v-if="state.program && !targets.some((t) => t.path === state.program)"
          :value="state.program"
          disabled
        >
          {{ targetName }} · 已移除
        </option>
        <option v-for="t in targets" :key="t.path" :value="t.path">{{ t.path }}</option>
      </select>
      <button
        v-if="!available || state.selectedTarget !== state.program"
        data-testid="load-target"
        :disabled="!state.selectedTarget || state.busy || state.running"
        @click="loadTarget(state.selectedTarget)"
      >
        加载
      </button>
      <span v-if="available" class="loaded" :title="image?.path" data-testid="loaded-target"
        ><AppIcon name="check" :size="14" />{{ targetName }}</span
      >
    </template>
    <button v-if="historic" @click="seek(state.furthest)">返回实时</button>
    <label class="pace" title="连续执行间隔"
      ><AppIcon name="watch" :size="14" />
      <select v-model.number="state.interval" aria-label="连续执行间隔" data-testid="interval">
        <option :value="0">自动</option>
        <option v-for="ms in [100, 250, 500, 1000]" :key="ms" :value="ms">{{ ms }} ms</option>
      </select>
    </label>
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
.program {
  max-width: min(280px, 30vw);
  text-overflow: ellipsis;
}
.loaded {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: 8px;
  color: var(--cpu-data);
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
.divider {
  height: 15px;
  border-left: 1px solid var(--vscode-input-border);
  margin-inline: 6px 3px;
}
.pace {
  display: flex;
  align-items: center;
  margin-left: auto;
  padding-left: 8px;
  color: var(--vscode-descriptionForeground);
}
.pace select {
  color: var(--vscode-foreground);
}
@media (max-width: 780px) {
  .pace {
    display: none;
  }
}
@media (max-width: 600px) {
  .action span:not(.app-icon) {
    display: none;
  }
}
</style>
