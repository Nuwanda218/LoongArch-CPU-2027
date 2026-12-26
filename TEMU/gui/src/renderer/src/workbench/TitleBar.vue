<script setup lang="ts">
import { useWorkbench } from './useWorkbench'
import logo from '../assets/temu.svg'
import IconButton from './IconButton.vue'
const { state, files, layout, resetLayout } = useWorkbench()
</script>
<template>
  <header class="title-bar" data-testid="titlebar">
    <div class="brand">
      <img :src="logo" width="20" height="20" alt="" draggable="false" />
      <span>TEMU Studio</span>
    </div>
    <span class="project-name truncate">
      {{ files.find((f) => f.id === state.activeFile)?.name || 'LoongArch32' }}
      <span class="muted"> — LoongArch-CPU-2027</span>
    </span>
    <div class="region-actions">
      <IconButton
        data-testid="toggle-explorer"
        :icon="layout.explorer ? 'sidebar' : 'layout-sidebar-left-off'"
        label="切换资源管理器 · Ctrl+B"
        :active="layout.explorer"
        @click="layout.explorer = !layout.explorer"
      />
      <IconButton
        data-testid="toggle-panel"
        :icon="layout.panel ? 'panel' : 'layout-panel-off'"
        label="切换底部面板 · Ctrl+J"
        :active="layout.panel"
        @click="layout.panel = !layout.panel"
      />
      <IconButton
        data-testid="toggle-inspector"
        :icon="layout.inspector ? 'inspector' : 'layout-sidebar-right-off'"
        label="切换 Inspector"
        :active="layout.inspector"
        @click="layout.inspector = !layout.inspector"
      />
      <IconButton icon="discard" label="恢复默认布局" @click="resetLayout" />
    </div>
  </header>
</template>
<style scoped>
.title-bar {
  /* Keep the file name centered until the native caption buttons need the space. */
  --caption-width: max(0px, 100vw - env(titlebar-area-width, 100vw));
  display: grid;
  grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr);
  align-items: center;
  gap: var(--wb-pad);
  padding: 0 var(--wb-inset);
  background: var(--vscode-titleBar-activeBackground);
  border-bottom: 1px solid var(--vscode-sideBar-border);
  font-size: var(--wb-small);
  user-select: none;
  -webkit-app-region: drag;
}
.brand {
  display: flex;
  align-items: center;
  gap: var(--wb-pad);
  white-space: nowrap;
  font-weight: var(--wb-weight);
}
.region-actions {
  -webkit-app-region: no-drag;
  justify-self: end;
  margin-right: var(--caption-width);
}
.region-actions .is-active {
  --vscode-button-secondaryBackground: transparent;
  --vscode-button-secondaryForeground: var(--vscode-foreground);
}
@media (max-width: 640px) {
  .project-name span {
    display: none;
  }
}
@media (max-width: 460px) {
  .project-name {
    display: none;
  }
  .region-actions {
    grid-column: 3;
  }
}
@media (max-width: 400px) {
  .brand span {
    display: none;
  }
}
</style>
