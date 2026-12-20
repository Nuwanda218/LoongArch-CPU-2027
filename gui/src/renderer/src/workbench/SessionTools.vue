<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useWorkbench } from './useWorkbench'
import { components } from '../features/cpu/hardware'
import { scope } from '../features/cpu/signals'
import { BASE, DATA, hex, events, stages } from '../mock/demo'
import AppIcon from './AppIcon.vue'

const {
  state,
  layout,
  available,
  capabilities,
  hasObservation,
  observation,
  projection,
  snapshot,
  previous,
  records,
  historic,
  status,
  targetName,
  pendingTarget,
  command,
  seek,
  showPanel,
  selectNode
} = useWorkbench()
const filter = ref('')
const watchExpression = ref('')
const modules = computed(() =>
  components.filter((part) =>
    (part.name + ' ' + part.id).toLowerCase().includes(filter.value.trim().toLowerCase())
  )
)
const changes = computed(() =>
  snapshot.value.registers.flatMap((v, index) =>
    previous.value.registers[index] === v ? [] : [{ index, value: v }]
  )
)
const history = computed(() =>
  (state.real ? records : events.slice(0, state.furthest))
    .map((item, i) => ({ pc: item.pc, asm: item.asm, index: i + 1 }))
    .reverse()
)
const monitorDisabled = computed(
  () => pendingTarget.value || state.busy || state.running || historic.value
)
function monitor(text: string): void {
  if (monitorDisabled.value) return
  showPanel('terminal')
  command(text)
}
function watchRegister(): void {
  const expr = watchExpression.value.trim()
  if (!expr) return
  monitor('w ' + expr)
  watchExpression.value = ''
}
async function inspect(id: string): Promise<void> {
  if (layout.focus === 'editor') layout.focus = ''
  state.canvasView = 'datapath'
  await nextTick()
  selectNode(id)
}
function jump(address: number): void {
  state.memoryAddress = address
  showPanel('memory')
}
</script>
<template>
  <div class="session-tools">
    <p v-if="!available" class="dim">{{ status }}</p>
    <template v-else-if="state.activity === 'debug'">
      <h3>会话</h3>
      <div class="row">
        <span>{{ state.real ? targetName : 'sum_check' }}</span><span class="dim">{{
          status
        }}</span>
      </div>
      <div class="row">
        <span>PC</span><code>{{ hex(snapshot.pc) }}</code>
      </div>
      <template v-if="capabilities.watchpoints">
        <h3>监视点</h3>
        <form class="row" @submit.prevent="watchRegister">
          <input
            v-model="watchExpression"
            data-testid="watch-input"
            aria-label="监视表达式"
            placeholder="$a0"
            :disabled="monitorDisabled"
          />
          <button
            type="submit"
            title="添加监视点"
            aria-label="添加监视点"
            :disabled="monitorDisabled || !watchExpression.trim()"
          >
            <AppIcon name="plus" />
          </button>
        </form>
        <button class="row" :disabled="monitorDisabled" @click="monitor('info w')">
          查看监视点<code>info w</code>
        </button>
      </template>
      <h3>寄存器变化</h3>
      <p v-if="!changes.length" class="dim">无变化</p>
      <div
        v-for="change in changes"
        :key="change.index"
        class="row"
        :title="hex(previous.registers[change.index]) + ' → ' + hex(change.value)"
      >
        <code>r{{ change.index }}</code
        ><code class="active">{{ hex(change.value) }}</code>
      </div>
      <h3>调试</h3>
      <button class="row" @click="showPanel('terminal')">
        Terminal<AppIcon name="terminal" />
      </button>
      <button class="row" @click="showPanel('trace')">
        Golden Trace<AppIcon name="list-ordered" />
      </button>
      <button class="row" @click="showPanel('output')">Output<AppIcon name="output" /></button>
    </template>
    <template v-else-if="state.activity === 'cpu'">
      <template v-if="hasObservation">
        <label class="row"
          ><input
            v-model="filter"
            aria-label="筛选模块"
            placeholder="筛选模块"
            type="search"
            data-testid="module-filter"
        /></label>
        <h3>
          模块 <span>{{ modules.length }}</span>
        </h3>
        <button
          v-for="part in modules"
          :key="part.id"
          class="row"
          :title="part.id + ' · ' + part.description"
          :data-testid="'inspect-' + part.id"
          :class="scope(projection, part.id, state.stage)"
          @click="inspect(part.id)"
        >
          <span class="truncate">{{ part.name }}</span>
          <code v-if="scope(projection, part.id, state.stage) === 'active'">{{
            stages[state.stage]?.name
          }}</code>
        </button>
        <p v-if="!modules.length" class="dim">无匹配项</p>
      </template>
      <p v-else class="dim">无单步记录</p>
    </template>
    <template v-else-if="state.activity === 'memory'">
      <h3>内存映射</h3>
      <button v-if="capabilities.memory" class="row" data-testid="jump-text" @click="jump(BASE)">
        .text<code>{{ hex(BASE) }}</code>
      </button>
      <button class="row" data-testid="jump-data" @click="jump(DATA)">
        .data<code>{{ hex(DATA) }}</code>
      </button>
      <template v-if="capabilities.memory">
        <h3>指令</h3>
        <button class="row" @click="jump(snapshot.pc)">
          PC<code>{{ hex(snapshot.pc) }}</code>
        </button>
        <button
          v-if="hasObservation && observation.access"
          class="row"
          @click="jump(observation.access.address)"
        >
          {{ observation.access.write ? 'Store' : 'Load'
          }}<code>{{ hex(observation.access.address) }}</code>
        </button>
      </template>
    </template>
    <template v-else>
      <h3>
        指令 <span>{{ history.length }}</span>
      </h3>
      <button v-if="historic" class="row active" @click="seek(state.furthest)">
        返回实时<AppIcon name="debug-continue" />
      </button>
      <p v-if="!history.length" class="dim">暂无记录</p>
      <button
        v-for="row in history"
        :key="row.index + state.offset"
        class="row"
        :class="{ selected: row.index === state.position }"
        :data-testid="'history-' + row.index"
        :title="row.asm"
        :disabled="state.busy || state.running"
        @click="seek(row.index)"
      >
        <code>{{ hex(row.pc) }}</code><code class="truncate">{{ row.asm.split(' ')[0] }}</code>
      </button>
    </template>
  </div>
</template>
<style scoped>
h3,
.row,
p {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  min-height: var(--wb-group);
  padding: 3px var(--wb-inset);
  width: 100%;
  text-align: left;
}
h3 {
  font-size: var(--wb-small);
  background: var(--vscode-editor-background);
  margin: 6px 0 3px;
}
h3:first-child {
  margin-top: 0;
}
.row {
  font-size: var(--wb-small);
  min-height: var(--wb-row);
}
button.row:hover:enabled {
  background: var(--vscode-list-hoverBackground);
}
.selected {
  background: var(--vscode-list-inactiveSelectionBackground);
}
code {
  font-family: var(--wb-mono);
}
.idle,
.dim,
h3 span {
  color: var(--vscode-descriptionForeground);
  font-weight: 400;
}
.active {
  color: var(--cpu-data);
}
input {
  padding: 3px 6px;
  width: 100%;
  min-width: 0;
}
form,
label.row {
  padding-block: 7px;
}
@container (width < 165px) {
  .row {
    padding-inline: 5px;
    flex-wrap: wrap;
  }
  form.row {
    flex-wrap: nowrap;
  }
}
</style>
