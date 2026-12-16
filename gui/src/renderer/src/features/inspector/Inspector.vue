<script setup lang="ts">
import { computed } from 'vue'
import { events, hex, registerAliases } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import ViewTabs from '../../workbench/ViewTabs.vue'
import IconButton from '../../workbench/IconButton.vue'
const { state, layout, snapshot, previous } = useWorkbench()
const compactLabels = { registers: '寄存器', component: '部件', changes: '变化' }
const tabs = [
  { id: 'registers', label: 'Registers' },
  { id: 'component', label: 'Component' },
  { id: 'changes', label: 'Changes' }
] as const
const changed = computed(() =>
  snapshot.value.registers.flatMap((value, index) =>
    value !== previous.value.registers[index]
      ? [{ index, value, before: previous.value.registers[index]! }]
      : []
  )
)
const descriptions: Record<string, string> = {
  PC: '指向下一条指令的程序计数器。',
  'I-MEM': '取指接口示意，不代表物理独立指令存储器。',
  Decode: '识别操作类型和操作数字段。',
  GPR: '32 个通用寄存器，r0 保持为零。',
  ALU: '算术逻辑功能块；未读取真实内部信号。',
  'D-MEM': '数据读写接口示意。',
  'WB MUX': '写回来源选择示意。',
  Control: '参考控制路径，不是实测控制信号。',
  'Next PC': '下一指令地址选择功能示意。'
}
function format(value: number): string {
  return state.format === 'dec'
    ? String(value | 0)
    : state.format === 'unsigned'
      ? String(value >>> 0)
      : hex(value)
}
</script>
<template>
  <aside class="inspector" data-testid="inspector" aria-label="CPU 状态检查器">
    <div class="region-title">
      <span>CPU Inspector</span
      ><IconButton icon="close" label="收起 Inspector" @click="layout.inspector = false" />
    </div>
    <ViewTabs v-model="state.inspectorTab" :tabs="tabs" prefix="inspector" label="Inspector 视图"
      ><template #default="{ tab }"
        ><span class="full-label">{{ tab.label }}</span
        ><span class="short-label">{{ compactLabels[tab.id] }}</span></template
      ></ViewTabs
    >
    <div
      id="inspector-content"
      :key="state.inspectorTab"
      role="tabpanel"
      :aria-labelledby="'inspector-' + state.inspectorTab"
      class="inspector-body"
      tabindex="0"
      aria-label="CPU 状态，可独立滚动"
    >
      <template v-if="state.inspectorTab === 'registers'">
        <div class="group-title">
          <span>CPU STATE</span
          ><select v-model="state.format" aria-label="寄存器数值格式">
            <option value="hex">HEX</option>
            <option value="dec">DEC</option>
            <option value="unsigned">UDEC</option>
          </select>
        </div>
        <div class="register-row pc-row">
          <span>PC</span><code>{{ format(snapshot.pc) }}</code>
        </div>
        <div class="group-title"><span>GENERAL REGISTERS</span><span class="muted">32</span></div>
        <div
          v-for="(value, index) in snapshot.registers"
          :key="index"
          class="register-row"
          :class="{ changed: value !== previous.registers[index] }"
          :data-testid="`register-${index}`"
        >
          <span class="register-name" :title="registerAliases[index]"
            >r{{ index }} <small>{{ registerAliases[index] }}</small></span
          ><code :title="hex(value)">{{ format(value) }}</code
          ><span
            v-if="value !== previous.registers[index]"
            class="change-mark"
            title="最近提交发生变化"
            >●</span
          >
        </div>
      </template>
      <template v-else-if="state.inspectorTab === 'component'">
        <div class="group-title">REFERENCE MODEL</div>
        <div class="component-detail">
          <h3>{{ state.selectedNode }}</h3>
          <p>{{ descriptions[state.selectedNode] ?? '参考微架构中的逻辑功能块。' }}</p>
          <dl>
            <dt>数据来源</dt>
            <dd>前端固定示例</dd>
            <dt>内部信号</dt>
            <dd>未知 / 未接入</dd>
            <dt>实测时序</dt>
            <dd>未接入 RTL</dd>
          </dl>
          <p>可在画布选择其他部件，双击 ALU 可进入功能示意。</p>
        </div>
      </template>
      <template v-else>
        <div class="group-title">LAST MOCK COMMIT</div>
        <div v-if="!state.position" class="component-detail muted">尚未提交演示指令。</div>
        <template v-else
          ><div class="last-instruction mono">{{ events[state.position - 1]?.asm }}</div>
          <div class="change-detail">
            <span>PC</span><code>{{ hex(previous.pc) }} →<br />{{ hex(snapshot.pc) }}</code>
          </div>
          <div v-for="item in changed" :key="item.index" class="change-detail">
            <span>r{{ item.index }}</span
            ><code>{{ hex(item.before) }} →<br />{{ hex(item.value) }}</code>
          </div>
          <div v-if="snapshot.memory !== previous.memory" class="change-detail">
            <span>Memory</span
            ><code>{{ hex(previous.memory) }} →<br />{{ hex(snapshot.memory) }}</code>
          </div></template
        >
        <div class="group-title">WATCHPOINTS</div>
        <p class="component-detail muted">监视点功能待后端接入。</p>
      </template>
    </div>
  </aside>
</template>
<style scoped>
.inspector {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--vscode-sideBar-background);
}
.view-tabs {
  flex: none;
  padding-inline: var(--wb-inset);
}
.inspector-body {
  min-height: 0;
  flex: 1;
  overflow: auto;
}
.group-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--wb-gap);
  min-height: var(--wb-group);
  padding-inline: var(--wb-inset);
  font-size: var(--wb-label);
  font-weight: var(--wb-weight);
  border-top: 1px solid var(--vscode-sideBar-border);
}
.group-title select {
  font-weight: var(--vscode-font-weight);
}
.register-row {
  display: grid;
  grid-template-columns: minmax(54px, 1fr) max-content;
  align-items: center;
  position: relative;
  padding-inline: var(--wb-inset);
  font: var(--wb-data-font);
  min-height: var(--wb-row);
}
.register-name {
  color: var(--code-register);
  display: flex;
  align-items: center;
}
.register-name small {
  color: var(--vscode-descriptionForeground);
  margin-left: auto;
  width: 4.5em;
  font-size: var(--wb-small);
}
.register-row:hover {
  background: var(--vscode-list-hoverBackground);
}
.register-row.changed {
  background: var(--cpu-active-bg);
}
.register-row.changed code,
.change-mark {
  color: var(--cpu-data);
}
.change-mark {
  position: absolute;
  left: 2px;
  font-size: var(--wb-label);
}
.pc-row {
  color: var(--cpu-value);
  height: var(--wb-group);
}
.component-detail {
  padding: var(--wb-inset);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.component-detail h3 {
  margin-bottom: var(--wb-gap);
}
.component-detail p,
.component-detail dt {
  color: var(--vscode-descriptionForeground);
}
.component-detail dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--wb-pad);
  margin-block: var(--wb-inset);
  font-size: var(--wb-small);
}
.last-instruction {
  padding: var(--wb-pad) var(--wb-inset);
  color: var(--cpu-value);
  overflow-wrap: anywhere;
}
.change-detail {
  display: flex;
  justify-content: space-between;
  gap: var(--wb-gap);
  flex-wrap: wrap;
  padding: var(--wb-pad) var(--wb-inset);
  font-size: var(--wb-small);
}
.change-detail code {
  color: var(--cpu-data);
  font: var(--wb-data-font);
}
@container (width<225px) {
  .view-tabs {
    --tabs-gap: 8px;
    padding-inline: var(--wb-pad);
  }
  .register-name small {
    width: 3em;
  }
}
@container (width<192px) {
  .register-row,
  .group-title {
    padding-inline: var(--wb-pad);
  }
  .register-row {
    grid-template-columns: minmax(24px, 1fr) max-content;
  }
  .register-name small {
    display: none;
  }
  .change-mark {
    left: 0;
  }
}
.short-label {
  display: none;
}
@container (width<200px) {
  .short-label {
    display: inline;
  }
  .full-label {
    display: none;
  }
  .view-tabs {
    --tabs-gap: var(--wb-inset);
  }
}
</style>
