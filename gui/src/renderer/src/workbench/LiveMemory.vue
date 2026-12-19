<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { hex } from '../mock/demo'
import { useWorkbench } from './useWorkbench'
const { state, record, historic, readMemory } = useWorkbench()
const input = ref('')
const error = ref('')
const rows = ref<number[]>([])
const base = computed(() => (state.memoryAddress & ~3) >>> 0)
const access = computed(() => record.value?.access)
function jump(value: string): void {
  const address = Number(value)
  if (
    !/^(0x[\da-f]+|\d+)$/i.test(value) ||
    address > 0xffffffff ||
    (address & 0x7fffffff) >= 0x8000000
  ) {
    error.value = '地址超出 128 MiB 范围'
    return
  }
  error.value = ''
  state.memoryAddress = address
}
watch(
  () => state.memoryAddress,
  (a) => {
    input.value = hex(a)
  },
  { immediate: true }
)
watch(
  [base, () => state.revision],
  async ([address], _, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    rows.value = []
    error.value = ''
    try {
      const data = await readMemory(address, Math.min(16, (0x8000000 - (address & 0x7fffffff)) / 4))
      if (current) rows.value = data
    } catch (e) {
      if (current) error.value = String(e)
    }
  },
  { immediate: true }
)
function hit(i: number): boolean {
  return !!access.value && (access.value.address & 0x7ffffffc) === (base.value & 0x7fffffff) + 4 * i
}
</script>
<template>
  <form @submit.prevent="jump(input.trim())">
    <label>实时内存 <input v-model="input" data-testid="address" aria-label="内存地址" /></label>
    <button>跳转</button><button type="button" @click="jump('0x80000000')">.text</button>
    <button type="button" @click="jump('0x80010000')">.data</button>
    <button
      v-if="access"
      type="button"
      data-testid="last-access"
      @click="jump(hex(access.address))"
    >
      {{ historic ? '历史' : '最近' }}{{ access.write ? '写' : '读' }} {{ hex(access.address) }}
    </button>
    <span v-if="historic">历史只标记地址，表中为当前值</span><span v-if="error">{{ error }}</span>
  </form>
  <table class="data-table" data-testid="memory-table">
    <thead>
      <tr>
        <th>Address</th>
        <th>Physical</th>
        <th v-for="b in 4" :key="b">+{{ b - 1 }}</th>
        <th>Word · LE</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="(v, i) in rows"
        :key="i"
        :class="{ hit: hit(i), changed: hit(i) && !historic && access?.before !== access?.after }"
        :title="hit(i) ? hex(access?.before) + ' → ' + hex(access?.after) : ''"
      >
        <td>{{ hex(base + 4 * i) }}</td>
        <td>{{ hex((base & 0x7fffffff) + 4 * i) }}</td>
        <td
          v-for="b in [0, 1, 2, 3]"
          :key="b"
          :class="{ byte: hit(i) && access && (access.size === 4 || b === (access.address & 3)) }"
        >
          {{ hex((v >>> (8 * b)) & 255).slice(-2) }}
        </td>
        <td>{{ hex(v) }}</td>
      </tr>
    </tbody>
  </table>
</template>
<style scoped>
form {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
input,
button {
  color: inherit;
  background: var(--vscode-input-background);
  padding: 3px 6px;
  border: 1px solid var(--vscode-input-border);
}
button {
  cursor: pointer;
}
.hit {
  background: var(--vscode-list-hoverBackground);
}
.byte,
.changed {
  color: var(--vscode-debugIcon-startForeground);
  font-weight: 600;
}
</style>
