<script setup lang="ts">
import { events, hex } from '../mock/demo'
import { useWorkbench } from './useWorkbench'
import AppIcon from './AppIcon.vue'
const { state, snapshot, live, available, historic, status } = useWorkbench()
</script>
<template>
  <footer class="status-bar" data-testid="statusbar">
    <span class="connection" :title="state.error || status"
      ><AppIcon name="terminal" :size="14" />{{ state.real ? 'TEMU' : 'MOCK' }}</span
    >
    <span>LoongArch32</span><span class="session-state">{{ status }}</span>
    <span class="backend muted">{{
      state.real ? (available ? '已连接' : '未连接') : '未连接后端'
    }}</span>
    <span class="pc mono"
      >PC {{ !available ? '—' : hex(state.real ? live?.cpu.pc : snapshot.pc) }}</span
    >
    <span class="mono" data-testid="step-count"
      >{{ historic ? '历史' : 'Steps' }} {{ state.position + state.offset }} /
      {{ state.real ? state.furthest + state.offset : events.length }}</span
    >
    <span class="encoding">UTF-8</span>
  </footer>
</template>
<style scoped>
.status-bar {
  display: flex;
  align-items: center;
  gap: var(--wb-inset);
  padding-right: var(--wb-inset);
  border-top: 1px solid var(--vscode-panel-border);
  background: var(--vscode-statusBar-background);
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--wb-small);
}
.connection {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-inline: var(--wb-pad);
  height: 100%;
  background: var(--vscode-statusBarItem-remoteBackground);
  color: var(--vscode-statusBarItem-remoteForeground);
}
.pc {
  margin-left: auto;
}
@media (max-width: 640px) {
  .backend,
  .encoding,
  .session-state {
    display: none;
  }
  .status-bar {
    gap: var(--wb-pad);
  }
}
</style>
