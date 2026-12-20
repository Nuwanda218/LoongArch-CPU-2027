<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { type DemoFile } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import IconButton from '../../workbench/IconButton.vue'
import ViewTabs from '../../workbench/ViewTabs.vue'
import AppIcon from '../../workbench/AppIcon.vue'
import EditorActions from './EditorActions.vue'
const { state, files, program, record, snapshot, historic, openFile, closeFile, image, available } =
  useWorkbench()
const root = ref<HTMLElement>()
let observer: ResizeObserver | undefined
function revealCurrentLine(): void {
  root.value?.querySelectorAll<HTMLElement>('.code-scroll').forEach((scroll) => {
    const line =
      scroll.querySelector<HTMLElement>('.last') ?? scroll.querySelector<HTMLElement>('.next')
    if (!line) return
    const top = line.offsetTop
    if (
      top < scroll.scrollTop ||
      top + line.offsetHeight > scroll.scrollTop + scroll.clientHeight
    ) {
      scroll.scrollTop = Math.max(0, top - (scroll.clientHeight - line.offsetHeight) / 2)
    }
  })
}
onMounted(() => {
  observer = new ResizeObserver(revealCurrentLine)
  if (root.value) observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(
  () => [
    state.revision,
    state.position,
    state.activeFile,
    state.editorMode,
    state.openFiles.join(',')
  ],
  async () => {
    await nextTick()
    revealCurrentLine()
  },
  { immediate: true }
)
const opened = computed(() =>
  state.openFiles.map((id) => files.value.find((file) => file.id === id)!).filter(Boolean)
)
const tabs = computed(() => opened.value.map((file) => ({ id: file.id, label: file.name })))
const visible = computed(() =>
  state.editorMode === 'stack'
    ? opened.value
    : opened.value.filter((file) => file.id === state.activeFile)
)
const byPC = computed(() => new Map(program.value.map((row, i) => [row.pc, i])))
function lineClass(file: DemoFile, index: number): Record<string, boolean> {
  if (state.real) {
    if (!available.value || file.id.startsWith('wsl:')) return {}
    const line = (pc?: number): number | undefined => {
      const i = pc === undefined ? undefined : byPC.value.get(pc)
      if (i === undefined) return undefined
      return file.id === 'asm' ? program.value[i]?.line : (program.value[i]?.listingLine ?? i + 1)
    }
    return {
      next: (historic.value || !state.ended) && line(snapshot.value.pc) === index + 1,
      last: line(record.value?.pc) === index + 1
    }
  }
  return {
    next:
      file.eventLines[state.position] === index + 1 &&
      file.eventLines[state.position - 1] !== index + 1,
    last: state.position > 0 && file.eventLines[state.position - 1] === index + 1
  }
}
function tokens(line: string): string[] {
  return line.split(
    /(\$\w+|\b0x[\da-fA-F]+\b|\b\d+\b|\b(?:int|volatile|return|void|lu12i\.w|addi\.w|add\.w|st\.w|ld\.w|beq)\b)/g
  )
}
function color(token: string, line: string): string {
  if (/^\s*(\/\/|#|;)/.test(line)) return 'comment'
  if (token.startsWith('$')) return 'register'
  if (/^(0x[\da-fA-F]+|\d+)$/.test(token)) return 'number'
  if (/^(int|volatile|return|void|lu12i\.w|addi\.w|add\.w|st\.w|ld\.w|beq)$/.test(token))
    return 'keyword'
  return ''
}
</script>
<template>
  <section ref="root" class="editor-area" data-testid="editor-area" aria-label="程序源码">
    <template v-if="!opened.length">
      <div class="region-title"><span>源码</span><EditorActions /></div>
      <div class="empty-state">
        <AppIcon name="files" :size="28" />

        <vscode-button secondary @click="openFile(state.real ? 'disasm' : 'asm')"
          >打开 {{ state.real ? '反汇编' : 'sum_check.S' }}</vscode-button
        >
      </div>
    </template>
    <div v-else class="editor-stack">
      <article
        v-for="(file, index) in visible"
        :key="state.editorMode === 'tabs' ? 'tabs' : file.id"
        class="editor"
        :class="{ active: state.activeFile === file.id }"
        :data-file-id="file.id"
      >
        <div class="file-tab">
          <ViewTabs
            v-if="state.editorMode === 'tabs'"
            v-model="state.activeFile"
            prefix="source"
            label="已打开文件"
            :tabs="tabs"
          >
            <template #default="{ tab }"
              ><span class="file-mark" :class="tab.id">{{
                opened.find((item) => item.id === tab.id)?.mark
              }}</span
              ><span class="truncate">{{ tab.label }}</span></template
            >
            <template #active-action>
              <IconButton
                class="close"
                icon="close"
                :label="'关闭 ' + file.name"
                :data-testid="'close-' + file.id"
                @click="closeFile(file.id)"
              />
            </template>
          </ViewTabs>
          <button
            v-else
            class="file-name"
            :aria-pressed="state.activeFile === file.id"
            :title="file.path + ' · 只读'"
            @click="state.activeFile = file.id"
          >
            <span class="file-mark" :class="file.id">{{ file.mark }}</span>
            <span class="truncate">{{ file.name }}</span>
          </button>
          <IconButton
            v-if="state.editorMode === 'stack'"
            class="close"
            icon="close"
            :label="'关闭 ' + file.name"
            :data-testid="'close-' + file.id"
            @click="closeFile(file.id)"
          />
          <EditorActions v-if="index === 0" />
        </div>
        <div class="breadcrumbs" :title="file.path + ' · ' + file.language">
          <span class="truncate">{{
            state.real
              ? file.path.split('/').join('  ›  ') +
                (file.id.startsWith('wsl:')
                  ? ' · ' + file.language
                  : file.id === 'asm'
                    ? ' · 源码参考'
                    : '')
              : file.path.split(' / ')[0]
          }}</span>
          <AppIcon name="lock" :size="12" title="只读" />
        </div>
        <div
          :id="state.editorMode === 'tabs' ? 'source-content' : undefined"
          :key="file.id"
          class="code-scroll"
          tabindex="0"
          :role="state.editorMode === 'tabs' ? 'tabpanel' : 'region'"
          :aria-label="file.name + ' 只读源码，可独立滚动'"
          :data-testid="'code-' + file.id"
          @focus="state.activeFile = file.id"
        >
          <div
            v-for="(line, i) in file.lines"
            :key="i"
            class="code-line"
            :class="lineClass(file, i)"
            @click="state.activeFile = file.id"
          >
            <span class="line-number">
              <AppIcon v-if="lineClass(file, i).next" name="arrow-small-right" title="下一条" />
              <AppIcon
                v-else-if="lineClass(file, i).last"
                name="check"
                :size="12"
                title="最近提交"
              />
              {{ i + 1 }}
            </span>
            <code
              ><span v-for="(token, j) in tokens(line)" :key="j" :class="color(token, line)">{{
                token
              }}</span></code
            >
          </div>
        </div>
      </article>
    </div>
    <div v-if="available" class="editor-legend">
      <AppIcon name="arrow-small-right" />下一条<AppIcon name="check" :size="12" />最近提交<span>{{
        state.real
          ? historic
            ? '历史观察'
            : image?.listingPath
              ? 'ASM · 地址'
              : '镜像地址'
          : 'Mock'
      }}</span>
    </div>
  </section>
</template>
<style scoped>
.editor-area,
.editor-stack,
.editor {
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.editor-area {
  background: var(--vscode-editor-background);
  color: var(--vscode-editor-foreground);
  container-type: size;
}
.editor-stack,
.editor {
  flex: 1;
}
.editor-stack {
  overflow: auto;
}
.editor {
  container: group / size;
  min-height: 78px;
}
.editor + .editor {
  border-top: 1px solid var(--vscode-editorGroup-border);
}
.file-tab {
  flex: none;
  height: var(--wb-header);
  display: flex;
  align-items: center;
  background: var(--vscode-tab-inactiveBackground);
}
.file-name {
  min-width: 0;
  display: flex;
  gap: var(--wb-gap);
  align-items: center;
  height: 100%;
  padding-inline: var(--wb-pad);
  color: var(--vscode-tab-inactiveForeground);
}
.file-name:hover,
.active .file-name {
  background: var(--vscode-tab-activeBackground);
  color: var(--vscode-tab-activeForeground);
}
.active .file-name,
.active .close {
  box-shadow: inset 0 1px var(--vscode-tab-activeBorderTop);
  background: var(--vscode-tab-activeBackground);
}
.close {
  display: flex;
  align-items: center;
  height: 100%;
  padding-right: var(--wb-gap);
  border-right: 1px solid var(--vscode-sideBar-border);
}
.region-actions {
  margin-left: auto;
  padding-inline: var(--wb-gap);
}
.view-tabs {
  --tabs-gap: 0;
  padding: 0;
}
.view-tabs :deep(button) {
  font-size: inherit;
  padding-inline: var(--wb-pad);
  display: flex;
  align-items: center;
  gap: var(--wb-gap);
  max-width: min(160px, calc(100% - var(--wb-action) - 5px));
  border-right: 1px solid var(--vscode-sideBar-border);
}
.view-tabs :deep(button[aria-selected='true']) {
  border-right: none;
  background: var(--vscode-tab-activeBackground);
  color: var(--vscode-tab-activeForeground);
  box-shadow: inset 0 1px var(--vscode-tab-activeBorderTop);
}
.view-tabs :deep(button[aria-selected='true']::after) {
  display: none;
}
.breadcrumbs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--wb-gap);
  height: var(--wb-row);
  flex: none;
  padding-inline: var(--wb-inset);
  font-size: var(--wb-small);
  color: var(--vscode-descriptionForeground);
}
.code-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  font: var(--wb-data-font);
}
.code-line {
  display: flex;
  min-height: var(--wb-line);
  width: max-content;
  min-width: 100%;
  padding-right: var(--wb-pad);
  cursor: text;
}
.code-line code {
  font: inherit;
  tab-size: 2;
  white-space: pre;
}
.line-number {
  width: 40px;
  position: relative;
  padding-right: var(--wb-pad);
  text-align: right;
  color: var(--vscode-editorLineNumber-foreground);
  user-select: none;
}
.line-number .app-icon {
  position: absolute;
  left: 1px;
  top: 50%;
  transform: translateY(-50%);
}
.code-line.last {
  background: var(--cpu-active-bg);
}
.code-line.next {
  background: var(--vscode-list-activeSelectionBackground);
}
:is(.next, .last) .line-number {
  color: var(--vscode-foreground);
}
.last .app-icon,
.editor-legend .app-icon {
  color: var(--cpu-data);
}
.next .app-icon,
.editor-legend .app-icon:first-child {
  color: var(--wb-accent-text);
}
.comment {
  color: var(--code-comment);
}
.keyword {
  color: var(--code-keyword);
}
.register {
  color: var(--code-register);
}
.number {
  color: var(--code-number);
}
.editor-legend {
  background: var(--vscode-sideBar-background);
  display: flex;
  gap: var(--wb-gap);
  height: var(--wb-row);
  align-items: center;
  flex: none;
  padding-inline: var(--wb-pad);
  font-size: var(--wb-label);
  color: var(--vscode-descriptionForeground);
  white-space: nowrap;
}
.editor-legend .app-icon:nth-child(2) {
  margin-left: var(--wb-gap);
}
.editor-legend > span:last-child {
  margin-left: auto;
}
@container group (height < 150px) {
  .breadcrumbs {
    display: none;
  }
  .file-tab,
  .file-tab .view-tabs {
    height: var(--wb-group);
  }
}
@container group (width < 215px) {
  .file-name {
    padding-inline: var(--wb-gap);
    gap: 0;
  }
  .file-name .file-mark {
    display: none;
  }
  .view-tabs .file-mark {
    display: none;
  }
  .region-actions {
    gap: 0;
    padding-inline: 0;
  }
  .close {
    padding-right: 0;
  }
}
@container group (width < 140px) {
  .file-tab {
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .file-name,
  .view-tabs {
    min-width: 54px;
  }
}
@container (width < 220px) {
  .editor-legend > span:last-child {
    display: none;
  }
}
@container (height < 300px) or (width < 142px) {
  .editor-legend {
    display: none;
  }
}
</style>
