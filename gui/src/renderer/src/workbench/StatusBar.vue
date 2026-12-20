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
    <span>LoongArch32</span
    ><span
      class="session-state"
      aria-live="polite"
      :class="{ running: state.running, error: state.error }"
      >{{ status }}</span
    >
    <span v-if="state.real && state.program" class="backend muted">{{
      available ? '已连接' : state.busy ? '' : '未连接'
    }}</span>
    <span class="pc mono"
      >PC {{ !available ? '—' : hex(state.real ? live?.cpu.pc : snapshot.pc) }}</span
    >
    <span v-if="available" class="mono" data-testid="step-count">
      <template v-if="historic"
        >历史 {{ state.position + state.offset }} / {{ state.furthest + state.offset }}</template
      >
      <template v-else-if="state.real"
        >Steps {{ state.gap && !state.position ? '—' : state.position + state.offset }}</template
      >
      <template v-else>Steps {{ state.position }} / {{ events.length }}</template>
    </span>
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
.session-state.running {
  color: var(--cpu-data);
}
.session-state.error {
  color: var(--vscode-errorForeground);
}
.pc {
  margin-left: auto;
}
@media (max-width: 640px) {
  .backend,
  .encoding {
    display: none;
  }
  .status-bar {
    gap: var(--wb-pad);
  }
}
</style>
