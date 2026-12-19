<script setup lang="ts">
import type { ModuleFrame } from './model'
defineProps<{ frame: ModuleFrame; compact?: boolean }>()
</script>
<template>
  <table>
    <thead>
      <tr>
        <th>方向</th>
        <th>端口</th>
        <th>位宽</th>
        <th>当前值</th>
        <th v-if="!compact">来源</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="p in frame.ports"
        :key="p.id"
        :data-port="p.id"
        :data-source="p.signal.origin"
        :title="p.hint"
        :class="p.mode"
      >
        <td>{{ p.direction === 'input' ? 'IN' : 'OUT' }}</td>
        <td>{{ p.name }}</td>
        <td>{{ p.width }}</td>
        <td :class="{ dim: p.origin === '未知' }">{{ p.value }}</td>
        <td v-if="!compact" class="dim">{{ p.value === '未用' ? '—' : p.origin }}</td>
      </tr>
    </tbody>
  </table>
</template>
<style scoped>
table {
  width: 100%;
  border-collapse: collapse;
  font: 12px/22px var(--wb-mono);
  white-space: nowrap;
}
th,
td {
  padding: 0 7px;
  text-align: left;
}
th {
  position: sticky;
  top: 0;
  background: var(--cpu-node);
  color: var(--vscode-descriptionForeground);
  font: 12px/24px var(--vscode-font-family);
}
td:first-child,
td:nth-child(3) {
  color: var(--cpu-control);
}
td:nth-child(4) {
  color: var(--cpu-value);
}
:is(td, th):nth-child(n + 3) {
  text-align: right;
}
tr.active {
  background: var(--cpu-active-bg);
}
.active td:nth-child(2) {
  color: var(--cpu-data);
}
td.dim {
  color: var(--vscode-descriptionForeground);
}
tr.idle td:nth-child(4):not(.dim) {
  color: var(--vscode-foreground);
}
tbody tr:hover {
  background: var(--vscode-list-hoverBackground);
}
</style>
