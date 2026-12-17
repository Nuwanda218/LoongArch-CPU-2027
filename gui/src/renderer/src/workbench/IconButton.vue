<script setup lang="ts">
import AppIcon from './AppIcon.vue'
defineProps<{ icon: string; label: string; active?: boolean; disabled?: boolean }>()
</script>

<template>
  <vscode-button
    secondary
    icon-only
    :title="label"
    :aria-label="label"
    :aria-pressed="active === undefined ? undefined : String(active)"
    :disabled="disabled"
    :aria-disabled="disabled || undefined"
    :class="{ 'is-active': active }"
  >
    <AppIcon :name="icon" />
  </vscode-button>
</template>
