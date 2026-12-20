<script setup lang="ts">
import { computed, ref } from 'vue'

import { useWorkbench } from './useWorkbench'
import WslTree from './WslTree.vue'
import SessionTools from './SessionTools.vue'
import IconButton from './IconButton.vue'
import AppIcon from './AppIcon.vue'
const { state, files, available, layout, openFile, resetLayout } = useWorkbench()
const titles = {
  files: 'EXPLORER',
  debug: 'RUN & DEBUG',
  cpu: 'CPU EXPLORER',
  memory: 'MEMORY',
  history: 'HISTORY',
  settings: 'SETTINGS'
}
const title = computed(() => titles[state.activity])
const projectOpen = ref(true)
const editorsOpen = ref(false)
const opened = computed(() =>
  state.openFiles.map((id) => files.value.find((file) => file.id === id)!).filter(Boolean)
)
function select(event: Event): void {
  // Elements 2.5.1 emits the array directly; its declaration file differs.
  const detail = (event as CustomEvent<HTMLElement[] | { selectedItems: HTMLElement[] }>).detail
  const items = Array.isArray(detail) ? detail : detail.selectedItems
  const id = items[0]?.dataset.file
  if (id) openFile(id)
}
</script>
<template>
  <aside class="explorer" data-testid="explorer" :aria-label="title">
    <div class="region-title">
      <span>{{ title }}</span><IconButton
        icon="close"
        label="收起侧栏"
        @click="layout.explorer = false"
      />
    </div>
    <div class="side-content">
      <template v-if="state.activity === 'files'">
        <WslTree v-if="state.real" />
        <template v-else>
          <button
            class="side-section"
            :aria-expanded="projectOpen"
            title="LoongArch-CPU-2027"
            @click="projectOpen = !projectOpen"
          >
            <AppIcon :name="projectOpen ? 'chevron-down' : 'chevron'" /><span class="truncate"
              >LOONGARCH-CPU-2027</span
            >
          </button>
          <vscode-tree
            v-show="projectOpen"
            v-if="available"
            indent-guides="onHover"
            aria-label="Mock 程序"
            @vsc-tree-select="select"
          >
            <vscode-tree-item open branch
              ><span slot="icon-branch"><AppIcon name="folder" /></span
              ><span slot="icon-branch-opened"><AppIcon name="folder-opened" /></span>src
              <vscode-tree-item
                v-for="file in files.filter((f) => f.id !== 'disasm' && f.id !== 'readme')"
                :key="file.id"
                :data-file="file.id"
                :title="file.path"
                :selected="state.activeFile === file.id"
                :data-testid="`file-${file.id}`"
                ><span slot="icon-leaf"
                  ><span class="file-mark" :class="file.id">{{ file.mark }}</span></span
                ><span class="truncate">{{ file.name }}</span></vscode-tree-item
              >
            </vscode-tree-item>
            <vscode-tree-item open branch
              ><span slot="icon-branch"><AppIcon name="folder" /></span
              ><span slot="icon-branch-opened"><AppIcon name="folder-opened" /></span
              >artifacts<vscode-tree-item
                data-file="disasm"
                :title="files.find((f) => f.id === 'disasm')?.path"
                :selected="state.activeFile === 'disasm'"
                data-testid="file-disasm"
                ><span slot="icon-leaf"><span class="file-mark disasm">D</span></span
                ><span class="truncate">{{
                  files.find((f) => f.id === 'disasm')?.name
                }}</span></vscode-tree-item
              ></vscode-tree-item
            >
            <vscode-tree-item
              data-file="readme"
              title="README.md"
              :selected="state.activeFile === 'readme'"
              data-testid="file-readme"
              ><span slot="icon-leaf"><span class="file-mark">M</span></span
              ><span class="truncate">README.md</span></vscode-tree-item
            >
          </vscode-tree>
        </template>
        <button
          class="side-section"
          :aria-expanded="editorsOpen"
          @click="editorsOpen = !editorsOpen"
        >
          <AppIcon :name="editorsOpen ? 'chevron-down' : 'chevron'" /> OPEN EDITORS
          <span class="count muted">{{ opened.length }}</span>
        </button>
        <div v-if="editorsOpen" class="open-files">
          <button
            v-for="file in opened"
            :key="file.id"
            :title="file.path"
            :aria-current="state.activeFile === file.id ? 'true' : undefined"
            @click="openFile(file.id)"
          >
            <span class="file-mark" :class="file.id">{{ file.mark }}</span><span class="truncate">{{
              file.name
            }}</span>
          </button>
        </div>
      </template>
      <template v-else-if="state.activity === 'settings'">
        <div class="side-section">WORKBENCH</div>
        <div class="side-options">
          <label><input v-model="layout.inspector" type="checkbox" />显示 Inspector</label
          ><label><input v-model="layout.panel" type="checkbox" />显示底部面板</label
          ><label
            ><input
              v-model="state.editorMode"
              type="checkbox"
              true-value="stack"
              false-value="tabs"
            />多文件纵向分屏</label
          ><vscode-button secondary @click="resetLayout">恢复默认布局</vscode-button>
        </div>
      </template>
      <SessionTools v-else :key="state.activity" />
    </div>
  </aside>
</template>
<style scoped>
.explorer {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  background: var(--vscode-sideBar-background);
  overflow: hidden;
}
.side-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.side-section {
  width: 100%;
  height: var(--wb-group);
  display: flex;
  align-items: center;
  gap: var(--wb-gap);
  padding: 0 var(--wb-pad) 0 var(--wb-gap);
  font-size: var(--wb-label);
  font-weight: var(--wb-weight);
  text-align: left;
  white-space: nowrap;
}
.side-section:not(:first-child) {
  border-top: 1px solid var(--vscode-sideBar-border);
  margin-top: var(--wb-pad);
}
.count {
  margin-left: auto;
  font-weight: 400;
}
.open-files button {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 6px;
  height: var(--wb-row);
  padding: 0 var(--wb-pad) 0 24px;
}
.open-files button[aria-current] {
  background: var(--vscode-list-inactiveSelectionBackground);
}
.open-files button:hover,
.side-section:hover {
  background: var(--vscode-list-hoverBackground);
}
.open-files button[aria-current]:focus {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
}
.side-options {
  padding: var(--wb-inset);
  display: flex;
  flex-direction: column;
  gap: var(--wb-inset);
  overflow-wrap: anywhere;
}
.side-options label {
  display: flex;
  gap: 6px;
  align-items: center;
  cursor: pointer;
}
@container (width < 165px) {
  vscode-tree-item::part(wrapper) {
    padding-right: var(--wb-gap);
  }
  vscode-tree-item::part(icon-container) {
    min-width: 16px;
    max-width: 16px;
  }
  vscode-tree-item::part(arrow-icon-container) {
    padding-inline: 2px;
  }
  .open-files button {
    padding-left: var(--wb-inset);
  }
  .side-options {
    padding: var(--wb-pad);
  }
  .side-options vscode-button::part(base) {
    padding-inline: var(--wb-gap);
    font-size: var(--wb-small);
  }
}
</style>
