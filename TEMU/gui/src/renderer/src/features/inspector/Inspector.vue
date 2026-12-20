<script setup lang="ts">
import { hex, registerAliases } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import SelectionDetails from '../cpu/SelectionDetails.vue'
import IconButton from '../../workbench/IconButton.vue'
const { state, layout, historic, snapshot, previous } = useWorkbench()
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
      <span>CPU Inspector {{ historic ? '· 历史' : '' }}</span
      ><IconButton icon="close" label="收起 Inspector" @click="layout.inspector = false" />
    </div>
    <SelectionDetails v-if="state.selectedNode" :key="state.selectedNode" />
    <div
      id="inspector-content"
      data-testid="inspector-registers"
      class="inspector-body"
      tabindex="0"
      aria-label="寄存器，可独立滚动"
    >
      <div class="group-title">
        <span>CPU STATE</span
        ><select v-model="state.format" aria-label="寄存器数值格式">
          <option value="hex">HEX</option>
          <option value="dec">DEC</option>
          <option value="unsigned">UDEC</option>
        </select>
      </div>
      <div
        class="register-row pc-row"
        :class="{ changed: previous.pc !== snapshot.pc }"
        :title="state.position ? hex(previous.pc) + ' → ' + hex(snapshot.pc) : '当前架构 PC'"
      >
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
        ><code
          :title="
            value !== previous.registers[index]
              ? hex(previous.registers[index]!) + ' → ' + hex(value)
              : hex(value)
          "
          >{{ format(value) }}</code
        ><span
          v-if="value !== previous.registers[index]"
          class="change-mark"
          title="最近提交发生变化"
          >●</span
        >
      </div>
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

@container (width<210px) {
  .register-row,
  .group-title {
    padding-inline: 5px;
  }
  .register-name small {
    width: 3em;
  }
  .register-row {
    font-size: 12px;
  }
}
@container (width<170px) {
  .register-row {
    font-size: 11px;
    grid-template-columns: minmax(46px, 1fr) max-content;
  }
  .register-name small {
    font-size: 10px;
  }
}
</style>
