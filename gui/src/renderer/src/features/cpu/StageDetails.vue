<script setup lang="ts">
import { hex } from '../../mock/demo'
import { useWorkbench } from '../../workbench/useWorkbench'

const { state, observation: record } = useWorkbench()
</script>

<template>
  <div :key="state.stage" class="stage-details" data-testid="stage-details">
    <dl v-if="state.stage === 0">
      <dt>取指地址</dt>
      <dd>{{ hex(record.event.pc) }}</dd>
      <dt>字节 · 小端</dt>
      <dd>{{ record.bytes }}</dd>
      <dt>机器码</dt>
      <dd>{{ hex(record.event.word) }}</dd>
      <dt>二进制</dt>
      <dd>{{ record.binary }}</dd>
      <dt>汇编</dt>
      <dd>{{ record.event.asm }}</dd>
    </dl>

    <p v-else-if="state.real && record.preview">尚未执行，当前仅预览取指。</p>
    <p v-else-if="!record.spec">未知指令 · 仅展示取指记录</p>
    <template v-else-if="state.stage === 1">
      <div class="format">
        格式 <strong>{{ record.format }}</strong> · 32 bit
      </div>
      <div class="fields">
        <div
          v-for="field in record.fields"
          :key="field.key"
          :class="['field', field.key]"
          :style="{ flexGrow: field.width }"
        >
          <span>{{ field.range }}</span>
          <div class="bits">
            <b>{{ field.key }}</b>{{ field.bits }}
          </div>
          <strong>{{ field.value }}</strong>
        </div>
      </div>
      <div v-if="record.format === '2RI16'" class="decode-note">
        rd 为比较源 · 偏移量 = SignExt(offs16) × 4 B
      </div>
      <div v-else-if="record.access?.write" class="decode-note">rj 为基址 · rd 为写入数据源</div>
    </template>

    <template v-else-if="state.stage === 2">
      <dl>
        <dt>运算</dt>
        <dd>{{ record.ex.op }}</dd>
        <dt>输入 A</dt>
        <dd>{{ record.ex.left }}</dd>
        <dt>输入 B</dt>
        <dd>{{ record.ex.right }}</dd>
      </dl>
      <div class="result">
        <span>结果</span><strong>{{ record.ex.result }}</strong>
      </div>
    </template>

    <template v-else-if="state.stage === 3">
      <dl v-if="record.access">
        <dt>访问类型</dt>
        <dd>{{ record.access.write ? 'Store · 写入' : 'Load · 读取' }}</dd>
        <dt>有效地址</dt>
        <dd>{{ hex(record.access.address) }}</dd>
        <dt>宽度</dt>
        <dd>{{ record.access.size }} B · {{ record.access.size * 8 }} bit</dd>
        <dt>{{ record.access.write ? '写入值' : '读取值' }}</dt>
        <dd>{{ record.access.value === undefined ? '—' : hex(record.access.value) }}</dd>
        <template v-if="record.access.write && record.access.memoryWord !== undefined">
          <dt>内存字</dt>
          <dd>{{ hex(record.before.memory) }} → {{ hex(record.after.memory) }}</dd>
        </template>
      </dl>
      <p v-else>无数据访存</p>
    </template>

    <template v-else>
      <dl v-if="record.write">
        <dt>目标寄存器</dt>
        <dd>{{ record.write.target }}</dd>
        <dt>写回</dt>
        <dd>
          {{ hex(record.write.old) }} → <strong>{{ hex(record.write.value) }}</strong>
        </dd>
        <dt>来源</dt>
        <dd>{{ record.write.source }}</dd>
      </dl>
      <p v-else-if="record.spec.control.wreg && record.rd">写回记录未知</p>
      <p v-else>无寄存器写回</p>
      <div class="result">
        <span>下一 PC</span><strong>{{ hex(record.after.pc) }}</strong>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stage-details {
  overflow: auto;
  padding: 8px var(--wb-inset);
  min-height: 0;
  line-height: 20px;
  scrollbar-gutter: stable;
}
dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 20px;
  row-gap: 2px;
}
dt {
  min-width: 66px;
}
dd,
.result strong,
.fields {
  font-family: var(--wb-mono);
}
dd {
  color: var(--cpu-value);
  font-size: 13px;
  overflow-wrap: anywhere;
}
p,
.format strong,
.field strong {
  color: var(--vscode-foreground);
}
.result {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  border-top: 1px solid var(--vscode-panel-border);
  margin-top: 8px;
  padding-top: 7px;
}
.result strong,
dd strong {
  color: var(--cpu-data);
}
.result strong {
  font-size: 14px;
}
.fields {
  display: flex;
  gap: 2px;
  text-align: center;
  line-height: 17px;
  min-width: 325px;
}
.field {
  flex-basis: 0;
  min-width: max-content;
  --ink: var(--cpu-value);
}
.opcode {
  --ink: var(--cpu-control);
}
.rj {
  --ink: var(--code-register);
}
.rk {
  --ink: var(--cpu-memory);
}
.rd {
  --ink: var(--cpu-data);
}
.bits {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--ink) 65%, transparent);
  padding: 2px;
}
.bits b {
  display: block;
}
.field strong,
.bits b {
  font-weight: var(--wb-weight);
}
.decode-note {
  margin-top: 2px;
}
@container cpu (width < 425px) {
  dl {
    column-gap: 8px;
  }
  dt {
    min-width: 56px;
  }
  dd,
  .result strong {
    font-size: 12px;
  }
  .fields {
    font-size: 11px;
    min-width: 287px;
  }
  .stage-details {
    padding-inline: 8px;
  }
}
</style>
