<script setup lang="ts">
import { computed } from 'vue'
import type { ModuleFrame } from './model'
import { diagram } from './diagram'
const props = defineProps<{ frame: ModuleFrame }>()
const scene = computed(() => diagram(props.frame))
</script>
<template>
  <div class="module-plot">
    <svg
      :viewBox="'0 0 640 ' + scene.height"
      :style="{ minHeight: scene.height * (scene.height > 300 ? 1 : 0.81) + 'px' }"
      :class="frame.mode"
      role="img"
      :aria-label="frame.part.name + '内部逻辑'"
    >
      <defs>
        <marker
          id="module-pin"
          markerUnits="userSpaceOnUse"
          markerWidth="7"
          markerHeight="7"
          refX="3.5"
          refY="3.5"
        >
          <circle cx="3.5" cy="3.5" r="3" fill="context-stroke" />
        </marker>
        <marker
          id="module-tip"
          markerUnits="userSpaceOnUse"
          markerWidth="8"
          markerHeight="8"
          refX="8"
          refY="4"
          orient="auto"
        >
          <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
        </marker>
      </defs>
      <g v-for="(p, i) in scene.paths" :key="i" :class="p.tone">
        <path
          :d="p.d"
          :class="p.solid ? 'block' : 'wire'"
          :marker-start="p.arrow ? 'url(#module-pin)' : undefined"
          :marker-end="p.arrow ? 'url(#module-tip)' : undefined"
        />
      </g>
      <text
        v-for="(t, i) in scene.labels"
        :key="i"
        :class="t.tone"
        :x="t.x"
        :y="t.y"
        dy=".33em"
        :text-anchor="t.anchor"
        :font-size="t.size"
        :data-pin="t.pin || undefined"
      >
        <title v-if="t.hint">{{ t.hint }}</title>
        {{ t.text }}
      </text>
    </svg>
  </div>
  <footer v-if="scene.note">{{ scene.note }}</footer>
</template>
<style scoped>
.module-plot {
  overflow: auto;
  min-height: 0;
  flex: 1;
  background-color: var(--wb-canvas);
  background-image: radial-gradient(var(--wb-grid) 0.8px, transparent 0.9px);
  background-size: 16px 16px;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
  min-width: 515px;
  max-width: 1100px;
  margin: auto;
}
text,
footer {
  font-family: var(--wb-mono);
  fill: currentColor;
}
text[data-pin] {
  cursor: help;
}
text[data-pin]:hover {
  text-decoration: underline;
}
.block,
.wire {
  stroke: currentColor;
  stroke-width: 1.3;
  fill: var(--cpu-node);
  stroke-linejoin: round;
}
.wire {
  fill: none;
  stroke-width: 1.7;
}
.data .wire,
.control .wire {
  stroke-width: 2.3;
}
.control .wire {
  stroke-dasharray: 5 3;
}
.data .block {
  fill: var(--cpu-active-bg);
}
.control .block {
  fill: color-mix(in srgb, var(--cpu-control) 10%, var(--cpu-node));
}
.data {
  color: var(--cpu-data);
}
.address {
  color: var(--cpu-memory);
}
.control {
  color: var(--cpu-control);
}
.value {
  color: var(--cpu-value);
}
.plain {
  color: var(--cpu-wire);
}
.muted {
  color: var(--vscode-descriptionForeground);
}
.used .data .wire,
.used .control .wire {
  opacity: 0.7;
}
.muted .wire {
  opacity: 0.45;
}
footer {
  flex: none;
  border-top: 1px solid var(--wb-grid);
  padding: 8px 25px 8px 12px;
  font-size: 13px;
  color: var(--cpu-value);
  overflow-wrap: anywhere;
}
</style>
