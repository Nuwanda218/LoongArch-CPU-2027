<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import type { WorkspaceEntry } from '../../../shared/backend'
import { useWorkbench } from './useWorkbench'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'

const {
  tree,
  treeBusy,
  treeError,
  state,
  selectedEntry,
  available,
  previewFile,
  loadTarget,
  refreshTree
} = useWorkbench()
const expanded = ref(new Set(['', 'loongarch_sc', 'loongarch_sc/build']))
const rows = computed(() =>
  tree.value.entries.filter((entry) => {
    const parts = entry.path.split('/')
    parts.pop()
    while (parts.length) {
      if (!expanded.value.has(parts.join('/'))) return false
      parts.pop()
    }
    return true
  })
)
const menu = ref<{ entry: WorkspaceEntry; x: number; y: number }>()
const locked = computed(() => state.busy || state.running)
function toggle(path: string): void {
  if (expanded.value.has(path)) expanded.value.delete(path)
  else expanded.value.add(path)
}
function open(entry: WorkspaceEntry): void {
  if (entry.kind === 'folder') toggle(entry.path)
  else void previewFile(entry.path)
}
function openMenu(event: MouseEvent, entry: WorkspaceEntry): void {
  if (entry.kind === 'folder') return
  selectedEntry.value = entry.path
  menu.value = {
    entry,
    x: Math.min(event.clientX, window.innerWidth - 196),
    y: Math.min(event.clientY, window.innerHeight - 138)
  }
}
function dismiss(): void {
  menu.value = undefined
}
function escape(e: KeyboardEvent): void {
  if (e.key === 'Escape') dismiss()
}
document.addEventListener('pointerdown', dismiss)
document.addEventListener('keydown', escape)
window.addEventListener('blur', dismiss)
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismiss)
  document.removeEventListener('keydown', escape)
  window.removeEventListener('blur', dismiss)
})
function action(type: 'open' | 'select' | 'load'): void {
  const entry = menu.value?.entry
  dismiss()
  if (!entry) return
  if (type === 'open') open(entry)
  else if (entry.target && !locked.value) {
    if (type === 'select') state.selectedTarget = entry.target
    else void loadTarget(entry.target)
  }
}
function icon(entry: WorkspaceEntry): string {
  if (entry.kind === 'folder') return expanded.value.has(entry.path) ? 'folder-opened' : 'folder'
  if (entry.kind === 'elf') return 'chip'
  if (entry.kind === 'bin' || /\.(o|bin)$/.test(entry.path)) return 'file-binary'
  if (/\.(S|asm)$/.test(entry.path)) return 'file-code'
  return 'file'
}
</script>
<template>
  <div class="tree-header">
    <button :aria-expanded="expanded.has('')" :title="tree.root" @click="toggle('')">
      <AppIcon :name="expanded.has('') ? 'chevron-down' : 'chevron'" :size="14" />TEMU
      <span>WSL</span>
    </button>
    <IconButton
      :icon="treeBusy ? 'sync' : 'refresh'"
      label="刷新 WSL 目录"
      data-testid="refresh-tree"
      @click="refreshTree"
    />
  </div>
  <p v-if="treeError" class="error">{{ treeError }}</p>
  <p v-else-if="treeBusy && !tree.root">正在读取目录…</p>
  <div v-if="expanded.has('')" data-testid="wsl-tree" class="files">
    <div
      v-for="entry in rows"
      :key="entry.path"
      class="entry"
      :class="{
        selected: entry.path === selectedEntry,
        loaded: available && entry.path === state.program
      }"
      :style="{ paddingLeft: 6 + 12 * (entry.path.split('/').length - 1) + 'px' }"
      @contextmenu.prevent="openMenu($event, entry)"
    >
      <button
        class="file"
        :title="tree.root + '/' + entry.path"
        :data-testid="'wsl-' + entry.path"
        :aria-expanded="entry.kind === 'folder' ? expanded.has(entry.path) : undefined"
        @click="open(entry)"
      >
        <AppIcon
          v-if="entry.kind === 'folder'"
          :name="expanded.has(entry.path) ? 'chevron-down' : 'chevron'"
          :size="13"
        />
        <span v-else class="indent" />
        <AppIcon :name="icon(entry)" :class="entry.kind" :size="15" />
        <span class="truncate">{{ entry.path.split('/').pop() }}</span>
      </button>
      <button
        v-if="entry.target"
        class="load"
        :class="{ primary: entry.target === entry.path }"
        :data-testid="'load-' + entry.path"
        :disabled="locked"
        :title="'加载到 TEMU · ' + entry.target"
        :aria-label="'加载到 TEMU · ' + entry.target"
        @click="loadTarget(entry.target)"
      >
        <AppIcon
          :name="available && entry.path === state.program ? 'check' : 'debug-start'"
          :size="14"
        />
      </button>
    </div>
  </div>
  <Teleport to="body">
    <div
      v-if="menu"
      class="popup"
      role="menu"
      :style="{ top: menu.y + 'px', left: menu.x + 'px' }"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button role="menuitem" @click="action('open')">打开文件</button>
      <button
        role="menuitem"
        data-testid="set-target"
        :disabled="!menu.entry.target || locked"
        @click="action('select')"
      >
        设置为运行目标
      </button>
      <button
        role="menuitem"
        data-testid="menu-load"
        :disabled="!menu.entry.target || locked"
        @click="action('load')"
      >
        加载到 TEMU
      </button>
    </div>
  </Teleport>
</template>
<style scoped>
.tree-header,
.tree-header button,
.entry,
.file,
.load {
  display: flex;
  align-items: center;
  min-width: 0;
}
.tree-header {
  position: sticky;
  top: 0;
  z-index: 1;
  height: var(--wb-header);
  padding: 0 6px;
  background: var(--vscode-sideBar-background);
  border-bottom: 1px solid var(--vscode-sideBar-border);
}
.tree-header button {
  gap: 5px;
  flex: 1;
  font-size: var(--wb-label);
  font-weight: 600;
}
.tree-header span,
.file .file {
  color: var(--vscode-descriptionForeground);
}
.tree-header span {
  font-weight: 400;
}
.entry {
  height: var(--wb-row);
  padding-right: 3px;
  font-size: var(--wb-small);
}
.file {
  gap: 4px;
  text-align: left;
}
button.file {
  flex: 1;
  height: 100%;
}
.indent {
  flex: 0 0 13px;
}
.folder {
  color: var(--cpu-value);
}
.elf,
.bin,
.load,
.loaded {
  color: var(--cpu-data);
}
.entry:hover,
.load:hover {
  background: var(--vscode-list-hoverBackground);
}
.selected {
  background: var(--vscode-list-inactiveSelectionBackground);
}
.load {
  justify-content: center;
  width: 21px;
  height: 21px;
  opacity: 0;
}
.load.primary,
.entry:hover .load,
.load:focus-visible {
  opacity: 1;
}
p {
  overflow-wrap: anywhere;
  padding: 8px;
  font-size: var(--wb-small);
  color: var(--vscode-descriptionForeground);
}
.error {
  color: var(--vscode-errorForeground);
}
.popup {
  position: fixed;
  z-index: 2000;
  width: 184px;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  padding: 4px;
  border: 1px solid var(--vscode-input-border);
  border-radius: 5px;
  box-shadow: 0 4px 15px #0008;
}
.popup button {
  width: 100%;
  text-align: left;
  font-size: 13px;
  padding: 6px 14px;
  border-radius: 3px;
}
.popup button:enabled:hover {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
}
.popup button:disabled {
  opacity: 0.45;
}
</style>
