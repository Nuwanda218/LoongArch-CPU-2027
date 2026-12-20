/** Fixed UI fixtures. These events are not produced by TEMU or an RTL simulation. */
export const BASE = 0x80000000
export const DATA = 0x80010000
export const hex = (value: number | undefined): string =>
  value === undefined ? '—' : `0x${(value >>> 0).toString(16).padStart(8, '0').toUpperCase()}`

export interface DemoEvent {
  asm: string
  word: number
  description: string
  write?: [number, number]
  memory?: number
  skipped?: boolean
}

// Fixed program image, including the instruction bypassed by the taken BEQ.
// The event list below is its recorded path, not a simulator.
const image: DemoEvent[] = [
  {
    word: 0x1500020c,
    asm: 'lu12i.w  $t0, 0x80010',
    description: '建立示例数据地址',
    write: [12, DATA]
  },
  {
    word: 0x0280140d,
    asm: 'addi.w   $t1, $zero, 5',
    description: '载入常数 5',
    write: [13, 5]
  },
  {
    word: 0x02800c0e,
    asm: 'addi.w   $t2, $zero, 3',
    description: '载入常数 3',
    write: [14, 3]
  },
  {
    word: 0x001039af,
    asm: 'add.w    $t3, $t1, $t2',
    description: '将示例操作数相加',
    write: [15, 8]
  },
  {
    word: 0x2980018f,
    asm: 'st.w     $t3, $t0, 0',
    description: '写入示例内存',
    memory: 8
  },
  {
    word: 0x28800190,
    asm: 'ld.w     $t4, $t0, 0',
    description: '读取示例内存',
    write: [16, 8]
  },
  {
    word: 0x02800204,
    asm: 'addi.w   $a0, $t4, 0',
    description: '复制示例结果',
    write: [4, 8]
  },
  {
    word: 0x580009f0,
    asm: 'beq      $t3, $t4, 8',
    description: '结果相等，跳过失败路径'
  },
  {
    word: 0x02bffc05,
    asm: 'addi.w   $a1, $zero, -1',
    description: '失败路径',
    skipped: true
  },
  {
    word: 0x02800405,
    asm: 'addi.w   $a1, $zero, 1',
    description: '演示序列结束',
    write: [5, 1]
  }
]
export const program = image.map((item, index) => ({ ...item, index, pc: BASE + index * 4 }))
export const events = program.filter((item) => !item.skipped)

export const snapshots = Array.from({ length: events.length + 1 }, (_, position) => {
  const registers = Array<number>(32).fill(0)
  let memory = 0
  for (const event of events.slice(0, position)) {
    if (event.write) registers[event.write[0]] = event.write[1]
    if (event.memory !== undefined) memory = event.memory
  }
  return { pc: events[position]?.pc ?? BASE + program.length * 4, registers, memory }
})

export const registerAliases = [
  'zero',
  'ra',
  'tp',
  'sp',
  'a0',
  'a1',
  'a2',
  'a3',
  'a4',
  'a5',
  'a6',
  'a7',
  't0',
  't1',
  't2',
  't3',
  't4',
  't5',
  't6',
  't7',
  't8',
  'r21',
  'fp',
  's0',
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  's7',
  's8'
]

export interface DemoFile {
  id: string
  name: string
  path: string
  language: string
  mark: string
  lines: string[]
  /** Explicit fixture mapping. Never interpreted as a real debug/source map. */
  eventLines: number[]
}

export const files: DemoFile[] = [
  {
    id: 'c',
    name: 'sum_check.c',
    path: 'src / sum_check.c',
    language: 'C',
    mark: 'C',
    lines: [
      '// sum_check.c',
      'volatile int *result = (int *)0x80010000;',
      '',
      'int main(void) {',
      '    int a = 5;',
      '    int b = 3;',
      '    int sum = a + b;',
      '    *result = sum;',
      '    int value = *result;',
      '    return value;',
      '}'
    ],
    eventLines: [2, 5, 6, 7, 8, 9, 10, 10, 10]
  },
  {
    id: 'asm',
    name: 'sum_check.S',
    path: 'src / sum_check.S',
    language: 'LoongArch ASM',
    mark: 'S',
    lines: [
      '# sum_check.S',
      '.section .text',
      '.global _start',
      '_start:',
      ...program.map((event) => `    ${event.asm}`),
      ''
    ],
    eventLines: events.map(({ index }) => index + 5)
  },
  {
    id: 'disasm',
    name: 'sum_check.disasm',
    path: 'artifacts / sum_check.disasm',
    language: 'Disassembly',
    mark: 'D',
    lines: [
      '; .text · LoongArch32',
      ...program.map((event) => `${hex(event.pc)}  ${hex(event.word)}  ${event.asm}`),
      ''
    ],
    eventLines: events.map(({ index }) => index + 2)
  },
  {
    id: 'readme',
    name: 'README.md',
    path: 'README.md',
    language: 'Markdown',
    mark: 'M',
    lines: [
      '# sum_check',
      '',
      'Mock · LoongArch32',
      '',
      '| Symbol | Address |',
      '| --- | --- |',
      '| _start | 0x80000000 |',
      '| result | 0x80010000 |',
      '',
      'result = 5 + 3'
    ],
    eventLines: []
  }
]

export const stages = [
  { name: 'IF', label: '取指', hint: 'PC · 指令字' },
  { name: 'ID', label: '译码', hint: '位域 · 寄存器' },
  { name: 'EX', label: '执行', hint: 'ALU · 分支' },
  { name: 'MEM', label: '访存', hint: '地址 · 读写数据' },
  { name: 'WB', label: '写回', hint: '目标寄存器 · 下一 PC' }
]
