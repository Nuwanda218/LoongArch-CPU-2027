<script setup lang="ts">
import { computed, ref } from 'vue'

import { useWorkbench } from './useWorkbench'
import IconButton from './IconButton.vue'
import AppIcon from './AppIcon.vue'
const { state, files, available, layout, openFile, showPanel, resetLayout } = useWorkbench()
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
const editorsOpen = ref(true)
const opened = computed(() =>
  state.openFiles.map((id) => files.value.find((file) => file.id === id)!)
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
          :aria-label="state.real ? 'WSL 程序' : '前端示例文件'"
          @vsc-tree-select="select"
        >
          <vscode-tree-item open branch
            ><span slot="icon-branch"><AppIcon name="folder" /></span
            ><span slot="icon-branch-opened"><AppIcon name="folder-opened" /></span
            >{{ state.real ? 'WSL' : 'examples' }}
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
              :title="files.at(-1)?.path"
              :selected="state.activeFile === 'disasm'"
              data-testid="file-disasm"
              ><span slot="icon-leaf"><span class="file-mark disasm">D</span></span
              ><span class="truncate">{{
                state.real ? state.program + '.disasm' : 'demo.disasm'
              }}</span></vscode-tree-item
            ></vscode-tree-item
          >
          <vscode-tree-item
            v-if="!state.real"
            data-file="readme"
            title="README.md"
            :selected="state.activeFile === 'readme'"
            data-testid="file-readme"
            ><span slot="icon-leaf"><span class="file-mark">M</span></span
            ><span class="truncate">README.md</span></vscode-tree-item
          >
        </vscode-tree>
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
      <template v-else>
        <div v-if="state.activity === 'debug'" class="side-info">
          <h3>{{ state.real ? 'TEMU' : 'Mock' }} Session</h3>
          <p>
            {{
              state.real
                ? 'Run 逐条采样，终端 c 原生执行，无法逐条回放。'
                : '使用 Run、Pause、Step 和 Reset 浏览固定演示序列。'
            }}
          </p>
          <p>F5 运行 / 暂停<br />F10 指令单步<br />Shift+F5 复位</p>
          <span v-if="!state.real" class="muted">未连接 TEMU</span>
        </div>
        <div v-else-if="state.activity === 'cpu'" class="side-info">
          <h3>LoongArch32 目标架构</h3>
          <p>选择部件、端口或连线查看详情。IF–WB 为逻辑回放。</p>
          <p>滚轮缩放，拖动平移。眼睛图标显示完整结构。</p>
        </div>
        <div v-else-if="state.activity === 'memory'" class="side-info">
          <h3>Memory Map</h3>
          <p class="mono">.text 0x80000000<br />.data 0x80010000</p>
          <p>{{ state.real ? '128 MiB · 清除地址最高位' : '地址与数值为前端示例。' }}</p>
          <vscode-button secondary @click="showPanel('memory')">查看内存</vscode-button>
        </div>
        <div v-else class="side-info">
          <h3>执行历史</h3>
          <p>浏览已播放快照，查看寄存器和内存变化。</p>
          <p>浏览记录不会回退真实 CPU。</p>
          <vscode-button secondary @click="showPanel('timeline')">打开 Timeline</vscode-button>
        </div>
      </template>
    </div>
    <div class="explorer-foot muted truncate"><AppIcon name="lock" :size="12" /> 只读</div>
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
.side-info,
.side-options {
  padding: var(--wb-inset);
  display: flex;
  flex-direction: column;
  gap: var(--wb-inset);
  overflow-wrap: anywhere;
}
.side-info p {
  color: var(--vscode-descriptionForeground);
  line-height: 1.6;
}
.side-options label {
  display: flex;
  gap: 6px;
  align-items: center;
  cursor: pointer;
}
.explorer-foot {
  display: flex;
  gap: 6px;
  align-items: center;
  border-top: 1px solid var(--vscode-sideBar-border);
  padding-inline: var(--wb-inset);
  height: var(--wb-group);
  flex: none;
  font-size: var(--wb-small);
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
  .side-info,
  .side-options {
    padding: var(--wb-pad);
  }
  .side-options vscode-button::part(base),
  .side-info vscode-button::part(base) {
    padding-inline: var(--wb-gap);
    font-size: var(--wb-small);
  }
}
</style>
