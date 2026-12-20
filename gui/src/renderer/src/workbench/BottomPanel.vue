<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { BASE, DATA, events, hex, snapshots } from '../mock/demo'
import { useWorkbench, type Panel } from './useWorkbench'
import LiveMemory from './LiveMemory.vue'
import ViewTabs from './ViewTabs.vue'
import IconButton from './IconButton.vue'
const {
  state,
  available,
  pendingTarget,
  record,
  records,
  historic,
  writes,
  image,
  layout,
  snapshot,
  previous,
  command,
  seek,
  status,
  program
} = useWorkbench()
const tabs: { id: Panel; label: string }[] = [
  { id: 'terminal', label: 'TERMINAL' },
  { id: 'memory', label: 'MEMORY' },
  { id: 'timeline', label: 'TIMELINE' },
  { id: 'trace', label: 'GOLDEN TRACE' },
  { id: 'output', label: 'OUTPUT' }
]
const input = ref('')
const raw = ref(false)
const entries = computed(() =>
  raw.value
    ? state.logs
    : state.logs
        .map((entry) => ({
          ...entry,
          text: entry.text.replace(/^\[.*?expr\.c,\d+,make_token\] match rules.*(?:\n|$)/gm, '')
        }))
        .filter((entry) => entry.text)
)
const nativeRun = computed(() => state.real && /^(?:c|si\s+(?!0*1$)\d+)$/.test(input.value.trim()))

function clearTerminal(): void {
  state.logs = []
}
const body = ref<HTMLElement>()
const history: string[] = []
let historyPosition = 0
const trace = computed(() =>
  state.real
    ? writes
    : events
        .slice(0, state.position)
        .flatMap((event) =>
          event.write ? [{ pc: event.pc, register: event.write[0], value: event.write[1] }] : []
        )
)
function submit(): void {
  const value = input.value.trim()
  if (!value) return
  if (history.at(-1) !== value) history.push(value)
  if (history.length > 100) history.shift()
  historyPosition = history.length
  command(value)
  input.value = ''
}
function recall(event: KeyboardEvent): void {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  historyPosition = Math.max(
    0,
    Math.min(history.length, historyPosition + (event.key === 'ArrowUp' ? -1 : 1))
  )
  input.value = history[historyPosition] ?? ''
}
// 日志有条数上限，观察末条记录。后台写日志时不改变内存表或 Trace 的阅读位置。
function revealPanel(): void {
  if (!body.value) return
  body.value.scrollLeft = 0
  body.value.scrollTop = state.panel === 'terminal' ? body.value.scrollHeight : 0
}
onMounted(revealPanel)
watch([() => (state.panel === 'terminal' ? state.logs.at(-1) : state.panel), raw], revealPanel, {
  flush: 'post'
})
</script>
<template>
  <section class="bottom-panel" data-testid="bottom-panel" aria-label="终端与辅助面板">
    <div class="panel-header">
      <ViewTabs v-model="state.panel" :tabs="tabs" prefix="panel" label="辅助视图" />
      <div class="region-actions">
        <IconButton
          v-if="state.real && state.panel === 'terminal'"
          icon="debug-console"
          label="原始输出"
          data-testid="raw-output"
          :active="raw"
          @click="raw = !raw"
        />
        <IconButton
          v-if="state.panel === 'terminal'"
          icon="clear-all"
          label="清空终端"
          @click="clearTerminal"
        /><IconButton
          :icon="layout.expandedPanel ? 'chevron-down' : 'chevron-up'"
          label="扩大 / 还原底部面板"
          :active="layout.expandedPanel"
          @click="layout.expandedPanel = !layout.expandedPanel"
        /><IconButton icon="close" label="关闭底部面板" @click="layout.panel = false" />
      </div>
    </div>
    <div
      id="panel-content"
      ref="body"
      class="panel-body"
      role="tabpanel"
      :aria-labelledby="`panel-${state.panel}`"
      tabindex="0"
    >
      <template v-if="state.panel === 'terminal'">
        <div
          v-for="(entry, index) in entries"
          :key="index"
          class="terminal-row"
          :class="entry.kind"
        >
          {{ entry.text }}
        </div>
        <form class="terminal-form" @submit.prevent="submit">
          <label for="monitor-command">({{ state.real ? 'temu' : 'mock' }})</label
          ><input
            id="monitor-command"
            v-model="input"
            data-testid="terminal-input"
            aria-label="终端命令，输入 help 查看帮助"
            :disabled="
              state.real && (pendingTarget || !available || state.running || state.busy || historic)
            "
            :placeholder="
              pendingTarget
                ? '待加载'
                : historic
                  ? '历史只读'
                  : !available || state.running
                    ? status
                    : '输入命令'
            "
            autocomplete="off"
            spellcheck="false"
            @keydown="recall"
          /><span v-if="nativeRun" class="warning">原生执行 · 不可暂停</span>
        </form>
      </template>
      <div v-else-if="state.panel === 'output'" class="output-info">
        <div class="ready">
          {{ state.real ? 'TEMU · ' + state.program : 'Mock · sum_check' }} · {{ status }}
        </div>
        <template v-if="available">
          <div>.text {{ hex(BASE) }} {{ program.length * 4 }} B</div>
          <div v-if="image">.data {{ hex(DATA) }} {{ image.dataSize }} B</div>
          <div v-if="image">Program {{ image.path }}</div>
          <div v-if="image?.dataPath">Data {{ image.dataPath }}</div>
          <div v-if="image?.matched">ELF · 内容一致 {{ image.matched }}</div>
          <div v-if="image?.listingPath">ASM {{ image.listingPath }}</div>
          <div v-if="image?.sourcePath">Source {{ image.sourcePath }}</div>
          <div v-if="image">SHA256 {{ image.digest }}</div>
        </template>
        <div v-if="state.error" class="terminal-row error">{{ state.error }}</div>
        <div
          v-for="(entry, i) in state.logs.filter(
            (e) => e.kind === 'error' && e.text !== state.error
          )"
          :key="i"
          class="terminal-row error"
        >
          {{ entry.text }}
        </div>
      </div>
      <p v-else-if="!available" class="muted">{{ status }}</p>
      <LiveMemory v-else-if="state.real && state.panel === 'memory'" />
      <template v-else-if="state.panel === 'memory'">
        <div class="memory-map">
          <span
            >.text <code>{{ hex(BASE) }}–0x8000FFFF</code></span
          ><span
            >.data <code>{{ hex(DATA) }}–0x8001FFFF</code></span
          ><span class="muted">Little endian</span>
        </div>
        <table class="data-table" data-testid="memory-table">
          <thead>
            <tr>
              <th>Virtual address</th>
              <th>Physical address</th>
              <th>+0</th>
              <th>+1</th>
              <th>+2</th>
              <th>+3</th>
              <th>Word</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="offset in [0, 4, 8, 12]"
              :key="offset"
              :class="{ changed: offset === 0 && snapshot.memory !== previous.memory }"
              :title="
                offset === 0 && snapshot.memory !== previous.memory
                  ? hex(previous.memory) + ' → ' + hex(snapshot.memory)
                  : undefined
              "
            >
              <td>{{ hex(DATA + offset) }}</td>
              <td>{{ hex((DATA + offset) & 0x7fffffff) }}</td>
              <td v-for="shift in [0, 8, 16, 24]" :key="shift">
                {{
                  offset === 0
                    ? ((snapshot.memory! >>> shift) & 255)
                        .toString(16)
                        .padStart(2, '0')
                        .toUpperCase()
                    : '—'
                }}
              </td>
              <td>{{ offset === 0 ? hex(snapshot.memory) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </template>
      <template v-else-if="state.real && state.panel === 'timeline'">
        <p class="panel-note">
          {{ historic ? '历史观察' : '实时位置' }}
          {{ state.gap ? '· 新区间' : '' }}
          {{ state.offset ? '· 最近 512 条' : '' }}
          <template v-if="record"
            >{{ hex(record.pc) }} → {{ hex(record.nextPc) }} · {{ record.asm }}
            <span v-for="n in record.changed" :key="n">
              r{{ n }} {{ hex(record.before.registers[n]) }} →
              {{ hex(record.after.registers[n]) }}</span
            >
            <span v-if="record.access">
              [{{ hex(record.access.address) }}] {{ hex(record.access.before) }} →
              {{ hex(record.access.after) }}</span
            ></template
          >
        </p>
        <div class="timeline">
          <vscode-button
            v-for="(row, i) in records"
            :key="state.offset + i"
            secondary
            :data-testid="'timeline-' + (i + 1)"
            :disabled="state.busy || state.running"
            :title="row.asm"
            :class="{ 'is-active': state.position === i + 1 }"
            @click="seek(i + 1)"
            ><span class="timeline-item"
              >{{ i + 1 + state.offset }} {{ row.asm.split(' ')[0] }}
              <small>{{ hex(row.pc) }}</small></span
            ></vscode-button
          >
        </div>
      </template>
      <template v-else-if="state.panel === 'timeline'">
        <p class="panel-note">
          {{ state.position ? '最近提交' : '复位' }}
          <code>{{ hex(previous.pc) }} → {{ hex(snapshot.pc) }}</code>
          <span v-if="snapshot.memory !== previous.memory">
            · [{{ hex(DATA) }}] {{ hex(previous.memory) }} → {{ hex(snapshot.memory) }}</span
          >
          <span v-for="(v, n) in snapshot.registers" :key="n"
            ><template v-if="previous.registers[n] !== v">
              · r{{ n }} {{ hex(previous.registers[n]!) }} → {{ hex(v) }}</template
            ></span
          >
        </p>
        <div class="timeline">
          <vscode-button
            v-for="index in events.length + 1"
            :key="index"
            secondary
            :disabled="index - 1 > state.furthest"
            :title="
              index === 1
                ? 'Reset'
                : index - 1 > state.furthest
                  ? '尚未执行'
                  : events[index - 2]!.asm + ' → PC ' + hex(snapshots[index - 1]!.pc)
            "
            :aria-pressed="String(state.position === index - 1)"
            :class="{ 'is-active': state.position === index - 1 }"
            :data-testid="`timeline-${index - 1}`"
            @click="seek(index - 1)"
            ><span class="timeline-item"
              ><span
                >#{{ index - 1 }}
                {{ index === 1 ? 'Reset' : events[index - 2]?.asm.split(' ')[0] }}</span
              ><small>{{ hex(index === 1 ? BASE : events[index - 2]!.pc) }}</small></span
            ></vscode-button
          >
        </div>
      </template>
      <template v-else-if="state.panel === 'trace'">
        <p class="panel-note" :title="state.real ? '最多保留最近 4096 条写回' : 'Mock 寄存器写回'">
          {{ state.real ? 'golden_trace.txt' : 'Mock' }} · {{ trace.length }} 条写回
        </p>
        <table v-if="trace.length" class="data-table">
          <thead>
            <tr>
              <th>PC</th>
              <th>GPR</th>
              <th>Write data</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in trace" :key="i">
              <td>{{ hex(row.pc) }}</td>
              <td>r{{ row.register }}</td>
              <td>{{ hex(row.value) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted">暂无写回</p>
      </template>
    </div>
  </section>
</template>
<style scoped>
.bottom-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--vscode-panel-background);
}
.panel-header {
  height: var(--wb-header);
  flex: none;
  display: flex;
  justify-content: space-between;
  padding-inline: var(--wb-gap) var(--wb-pad);
  gap: var(--wb-pad);
}
.panel-header .view-tabs {
  --tabs-gap: 20px;
}
.panel-header :deep([role='tab']) {
  font-size: var(--wb-label);
}
.panel-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--wb-gap) var(--wb-inset);
  font: var(--wb-data-font);
}
.terminal-row {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.terminal-row.success,
.ready {
  color: var(--cpu-data);
}
.terminal-row.command {
  color: var(--wb-bright);
}
.terminal-row.error {
  color: var(--vscode-errorForeground);
}
.terminal-row.info {
  color: var(--code-register);
}
.terminal-form {
  display: flex;
  align-items: center;
  gap: var(--wb-pad);
  margin-top: var(--wb-gap);
}
.terminal-form label {
  color: var(--cpu-data);
}
.terminal-form input {
  border: 0;
  border-radius: 0;
  background: transparent;
  min-width: 0;
  flex: 1;
  padding: 0 2px;
  font: inherit;
  caret-color: var(--vscode-foreground);
}
.terminal-form input:focus-visible {
  outline-offset: 2px;
}
.panel-note,
.output-info {
  color: var(--vscode-descriptionForeground);
  font: var(--wb-small)/var(--wb-line) var(--vscode-font-family);
}
.panel-note {
  margin-bottom: var(--wb-gap);
}
.timeline {
  display: flex;
  gap: var(--wb-gap);
  min-width: max-content;
}
.timeline vscode-button {
  --vscode-button-border: transparent;
}
.timeline-item {
  display: flex;
  flex-direction: column;
  align-items: start;
  gap: var(--wb-gap);
  padding: var(--wb-gap);
  font: var(--wb-data-font);
}
.timeline-item small {
  color: var(--vscode-descriptionForeground);
  font-size: var(--wb-small);
}
.timeline .is-active {
  --vscode-button-secondaryForeground: var(--cpu-data);
  --vscode-button-secondaryBackground: var(--cpu-active-bg);
}
.timeline .is-active::part(base) {
  box-shadow: inset 0 -2px var(--cpu-data);
}
.memory-map {
  display: flex;
  gap: 16px;
  margin-bottom: var(--wb-gap);
  white-space: nowrap;
  font-size: var(--wb-small);
}
.memory-map code {
  color: var(--code-register);
}
.memory-map span:nth-child(2) code {
  color: var(--cpu-data);
}
.output-info {
  font: var(--wb-data-font);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.warning {
  color: var(--cpu-value);
  font-size: var(--wb-small);
}
@media (max-width: 900px) {
  .panel-header .view-tabs {
    --tabs-gap: var(--wb-inset);
  }
}
</style>
