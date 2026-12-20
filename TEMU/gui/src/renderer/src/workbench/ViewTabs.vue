<script setup lang="ts" generic="T extends string">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
const props = defineProps<{
  tabs: readonly { id: T; label: string }[]
  prefix: string
  label: string
}>()
const active = defineModel<T>({ required: true })
const list = ref<HTMLElement>()

// 只让当前标签进入 Tab 顺序。外部联动选中时也要露出标签和相邻的关闭按钮。
function reveal(): void {
  const parent = list.value
  const item = parent?.querySelector<HTMLElement>('[aria-selected="true"]')
  if (!parent || !item) return
  const box = parent.getBoundingClientRect()
  const tab = item.getBoundingClientRect()
  const action = item.nextElementSibling
  const right =
    action && !action.matches('[role="tab"]') ? action.getBoundingClientRect().right : tab.right
  if (tab.left < box.left) parent.scrollLeft += tab.left - box.left
  else if (right > box.right) parent.scrollLeft += right - box.right
}
const observer = new ResizeObserver(reveal)
onMounted(() => {
  if (list.value) observer.observe(list.value)
})
onBeforeUnmount(() => observer.disconnect())
// Elements 的 Shadow DOM 会晚于 Vue 更新，下一帧才能测得关闭按钮的完整宽度。
watch(active, () => requestAnimationFrame(reveal), { flush: 'post' })
function scrollTabs(event: WheelEvent): void {
  if (list.value && event.deltaY && list.value.scrollWidth > list.value.clientWidth) {
    event.preventDefault()
    list.value.scrollLeft += event.deltaY
  }
}
function move(e: KeyboardEvent): void {
  const n = props.tabs.length
  const i = props.tabs.findIndex((t) => t.id === active.value)
  const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key]
  if (next === undefined) return
  e.preventDefault()
  active.value = props.tabs[next]!.id
  list.value
    ?.querySelectorAll<HTMLButtonElement>('[role=tab]')
    [next]?.focus({ preventScroll: true })
}
</script>
<template>
  <div
    ref="list"
    class="view-tabs"
    role="tablist"
    :aria-label="label"
    @keydown="move"
    @wheel="scrollTabs"
  >
    <template v-for="tab in tabs" :key="tab.id"
      ><button
        :id="prefix + '-' + tab.id"
        role="tab"
        :data-testid="prefix + '-' + tab.id"
        :title="tab.label"
        :aria-selected="active === tab.id"
        :aria-controls="prefix + '-content'"
        :tabindex="active === tab.id ? 0 : -1"
        @click="active = tab.id"
      >
        <slot :tab="tab">{{ tab.label }}</slot>
      </button>
      <slot v-if="active === tab.id" name="active-action" :tab="tab" />
    </template>
  </div>
</template>
<style scoped>
.view-tabs {
  display: flex;
  align-items: stretch;
  min-width: 0;
  height: var(--wb-header);
  padding: 0 var(--wb-pad);
  overflow: auto hidden;
  scrollbar-width: none;
  gap: var(--tabs-gap, var(--wb-inset));
  flex-shrink: 1;
  max-width: 100%;
}
.view-tabs button {
  position: relative;
  flex: none;
  font-size: var(--wb-small);
  color: var(--vscode-panelTitle-inactiveForeground);
  white-space: nowrap;
}
.view-tabs button:hover,
.view-tabs button[aria-selected='true'] {
  color: var(--vscode-panelTitle-activeForeground);
}
.view-tabs button[aria-selected='true']::after {
  content: '';
  position: absolute;
  bottom: 3px;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--vscode-panelTitle-activeBorder);
}
</style>
