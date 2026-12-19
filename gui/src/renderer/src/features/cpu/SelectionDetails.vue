<script setup lang="ts">
import { computed } from 'vue'
import { hex, BASE, DATA } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'
import IconButton from '../../workbench/IconButton.vue'
import {
  componentById,
  linkById,
  portById,
  linkLabel,
  statusText,
  adjacent,
  type Port,
  type Link
} from './hardware'
import { scope, unknown } from './signals'
const { state, image, selectNode, projection, observation, snapshot } = useWorkbench()
const selected = computed(() => state.selectedNode.split('|'))
const part = computed(() => componentById.get(state.selectedNode))
const ports = computed<Port[]>(
  () =>
    part.value?.ports ?? selected.value.map((id) => portById.get(id)).filter((p): p is Port => !!p)
)
const links = computed<Link[]>(() =>
  ports.value.length === 1
    ? (adjacent.get(ports.value[0]!.id) ?? [])
    : selected.value.map((id) => linkById.get(id)).filter((l): l is Link => !!l)
)
const system = computed<Record<string, string>>(() => ({
  'CPU CORE': 'LoongArch32 · PC ' + hex(snapshot.value.pc),
  TEXT: state.real
    ? hex(BASE) +
      ' · ' +
      (image.value?.instructions.length ?? 0) * 4 +
      ' B · 取指 ' +
      hex(observation.value.event.pc)
    : hex(BASE) + ' – ' + hex(DATA - 1) + ' · 取指 ' + hex(observation.value.event.pc),
  DATA: state.real
    ? hex(DATA) +
      ' · ' +
      image.value?.dataSize +
      ' B · 访问 ' +
      hex(observation.value.access?.address) +
      ' · ' +
      hex(observation.value.before.memory) +
      ' → ' +
      hex(snapshot.value.memory)
    : hex(DATA) +
      ' – ' +
      hex(DATA + 65535) +
      ' · ' +
      (observation.value.access?.write ? hex(observation.value.before.memory) + ' → ' : '') +
      hex(snapshot.value.memory)
}))
function weight(id: string): number {
  return { active: 0, used: 1, idle: 2 }[scope(projection.value, id, state.stage)]
}
function sorted<T extends { id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => weight(a.id) - weight(b.id))
}
function reading(id: string): string {
  const sample = projection.value.readings.get(id) ?? unknown
  return sample.value + ' · ' + sample.origin
}
</script>
<template>
  <section class="selection" data-testid="selection" aria-label="所选硬件详情">
    <div class="region-title">
      <span :title="state.selectedNode"
        >{{
          part?.name ??
          (system[state.selectedNode] ? state.selectedNode : ports.length ? '端口' : '信号')
        }}
      </span>
      <IconButton
        icon="close"
        label="关闭所选详情"
        data-testid="close-selection"
        @click="selectNode('')"
      />
    </div>
    <div class="details">
      <p v-if="system[state.selectedNode]">{{ system[state.selectedNode] }}</p>
      <template v-if="part">
        <p>
          <code>{{ part.id }}</code> · {{ statusText[part.implementation] }}
        </p>
        <p>{{ part.description }}</p>
      </template>
      <template v-for="port in sorted(ports)" :key="port.id">
        <button
          type="button"
          :class="scope(projection, port.id, state.stage)"
          :title="port.meaning"
          @click="selectNode(port.id)"
        >
          <code
            >{{ port.direction === 'input' ? 'IN' : 'OUT' }} · {{ port.name }} [{{
              port.width
            }}]</code
          >
          <span>{{ reading(port.id) }}</span>
        </button>
        <p v-if="!part && ports.length === 1">{{ port.id }} · {{ port.meaning }}</p>
      </template>
      <template v-for="link in sorted(links)" :key="link.id">
        <button
          type="button"
          :class="scope(projection, link.id, state.stage)"
          @click="selectNode(link.id)"
        >
          <code>{{ link.id }} · {{ link.width }} bit · {{ link.name }}</code>
          <span>{{ reading(link.id) }}</span>
          <span>{{ linkLabel(link) }}</span>
        </button>
        <template v-if="links.length === 1">
          <p>
            {{ statusText[link.implementation] }} ·
            {{ link.condition === 'always' ? '固定连接' : link.condition }}
          </p>
          <button
            v-for="end in [link.source, link.target]"
            :key="end.component"
            @click="selectNode(end.component)"
          >
            {{ componentById.get(end.component)?.name }} · {{ end.port }}
          </button>
        </template>
      </template>
    </div>
  </section>
</template>
<style scoped>
.selection {
  display: flex;
  flex-direction: column;
  max-height: 43%;
  min-height: 0;
  background: var(--vscode-sideBar-background);
  border-block: 1px solid var(--vscode-panel-border);
}
.region-title {
  color: var(--wb-accent-text);
}
.details {
  overflow: auto;
  overflow-wrap: anywhere;
  font-size: var(--wb-small);
  line-height: 1.45;
  color: var(--vscode-descriptionForeground);
}
.details p,
button {
  padding: 4px var(--wb-inset);
}
button {
  display: block;
  text-align: left;
  cursor: pointer;
  background: transparent;
  width: 100%;
  border: none;
  border-top: 1px solid var(--vscode-panel-border);
  font: inherit;
  color: inherit;
  overflow-wrap: anywhere;
}
button:hover {
  background: var(--vscode-list-hoverBackground);
}
code,
.used {
  color: var(--vscode-foreground);
}
.active code {
  color: var(--cpu-data);
}
button span {
  display: block;
  font-family: var(--wb-mono);
}
</style>
