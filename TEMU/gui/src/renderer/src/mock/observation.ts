import type { ArchitectureState, Instruction, InstructionRecord } from '../../../shared/backend'
import isa from '../../../../docs/cpu-architecture/instructions.json'
import { DATA, events, hex, registerAliases, snapshots } from './demo'

const formats = {
  '1RI20': [
    ['opcode', 7],
    ['si20', 20],
    ['rd', 5]
  ],
  '2RI12': [
    ['opcode', 10],
    ['si12', 12],
    ['rj', 5],
    ['rd', 5]
  ],
  '3R': [
    ['opcode', 17],
    ['rk', 5],
    ['rj', 5],
    ['rd', 5]
  ],
  '2RI16': [
    ['opcode', 6],
    ['offs16', 16],
    ['rj', 5],
    ['rd', 5]
  ]
} as const

function signExtend(raw: number, width: number): number {
  return (raw << (32 - width)) >> (32 - width)
}

function registerName(index: number): string {
  return `r${index} ($${registerAliases[index]})`
}

// Match the design's mask, including the full-word TRAP. JS bitwise ops are signed.
export function decode(word: number): (typeof isa.instructions)[number] | undefined {
  return isa.instructions.find(
    ({ encoding }) => (word & Number(encoding.mask)) >>> 0 === Number(encoding.match)
  )
}

type Frame = ArchitectureState & { memory?: number }
type Entry = (typeof events)[number]
export type Observation = ReturnType<typeof describe>

export function observe(position: number): Observation {
  const index = Math.max(0, position - 1)
  return describe(events[index]!, snapshots[index]!, snapshots[index + 1]!, position === 0)
}

// Pure projection of a recorded transition. Never mutate or advance the machine.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function describe(
  event: Entry,
  before: Frame,
  after: Frame,
  preview = false,
  image?: Instruction[]
) {
  const { word, pc } = event
  const spec = decode(word)
  const ctrl = spec?.control
  const format = spec?.format ?? '未知'
  const name = spec?.mnemonic.toUpperCase() ?? '未知'
  const binary = (word >>> 0).toString(2).padStart(32, '0')
  const bytes = [0, 8, 16, 24].map((shift) => hex((word >>> shift) & 255).slice(-2)).join(' ')
  let cursor = 32
  const layout: readonly (readonly [string, number])[] = formats[
    format as keyof typeof formats
  ] ?? [['word', 32]]
  const fields = layout.map(([key, width]) => {
    const high = cursor - 1
    cursor -= width
    const bits = binary.slice(31 - high, 32 - cursor)
    const raw = parseInt(bits, 2)
    const unsigned = key === 'si12' && ctrl?.imm_sel === '0'
    const value =
      key === 'opcode' || key === 'word'
        ? name
        : key.startsWith('r')
          ? 'r' + raw
          : key === 'si20'
            ? '0x' + raw.toString(16).toUpperCase()
            : String(unsigned ? raw : signExtend(raw, width))
    return { key: unsigned ? 'ui12' : key, width, bits, range: `${high}:${cursor}`, value }
  })

  const rd = word & 31
  const rj = (word >>> 5) & 31
  const rk = (word >>> 10) & 31
  const ra2 = ctrl?.ra2_sel ? rd : rk
  const reg = (n: number): string => `GPR[r${n}] = ${hex(before.registers[n]!)}`
  const a = ctrl?.src1_sel ? pc : ctrl?.rs1_use ? before.registers[rj] : undefined
  const second = ctrl?.rs2_use ? before.registers[ra2] : undefined
  const raw12 = (word >>> 10) & 4095
  const upper = (word >>> 5) & 0xfffff
  const imm =
    ctrl?.imm_sel === '2'
      ? (upper << 12) >>> 0
      : ctrl?.imm_sel === '1'
        ? signExtend(raw12, 12)
        : ctrl?.imm_sel === '0'
          ? raw12
          : undefined
  const b = ctrl?.src2_sel ? imm : second
  const offset = signExtend((word >>> 10) & 65535, 16) * 4
  const branch =
    ctrl?.is_branch && a !== undefined && second !== undefined
      ? {
          target: (pc + offset) >>> 0,
          taken:
            ctrl.branch_op === '0'
              ? a === second
              : ctrl.branch_op === '1'
                ? a !== second
                : a >>> 0 >= second >>> 0
        }
      : undefined
  const write =
    ctrl?.wreg && rd && event.write?.[0] === rd
      ? {
          target: registerName(rd),
          old: before.registers[rd]!,
          value: after.registers[rd]!,
          source: ctrl.wb_sel ? 'Memory' : name === 'LU12I.W' ? 'ALU · PASS_B' : 'ALU'
        }
      : undefined
  const address = a !== undefined && imm !== undefined ? (a + imm) >>> 0 : undefined
  const size = ctrl?.mem_size === '0b01' ? 1 : 4
  // Mock stores a single fixed word. TEMU captures the word for this access.
  const lane = address === undefined ? -1 : image ? (size === 4 ? 0 : address & 3) : address - DATA
  const memoryWord = lane >= 0 && lane + size <= 4 ? before.memory : undefined
  const stored = size === 1 && second !== undefined ? second & 255 : second
  const read =
    size === 1 && memoryWord !== undefined
      ? signExtend((memoryWord >>> (lane * 8)) & 255, 8) >>> 0
      : memoryWord
  const access =
    (ctrl?.mem_read || ctrl?.mem_write) && address !== undefined
      ? {
          address,
          size,
          write: !!ctrl.mem_write,
          value: ctrl.mem_write ? stored : read,
          memoryWord
        }
      : undefined

  // Arithmetic results are recorded writeback values. Loads/stores use the effective address.
  const result = access?.address ?? (ctrl?.wb_sel === 0 ? write?.value : undefined)
  const operation = !spec
    ? '未知'
    : branch || ctrl?.halt
      ? name
      : name === 'LU12I.W'
        ? 'PASS_B'
        : access || ['ADD.W', 'ADDI.W', 'PCADDU12I'].includes(name)
          ? 'ADD'
          : name
  const ex = {
    op: branch ? name + ' · 分支比较' : access ? name + ' · ADD 有效地址' : operation,
    left: a === undefined ? '—' : ctrl?.src1_sel ? 'PC = ' + hex(pc) : reg(rj),
    right:
      b === undefined
        ? '—'
        : imm === undefined
          ? reg(ra2)
          : ctrl?.imm_sel === '2'
            ? `${hex(upper)} << 12 = ${hex(imm)}`
            : `${ctrl?.imm_sel === '1' ? 'SignExt(si12)' : 'ZeroExt(ui12)'} = ${hex(imm)}`,
    result: branch
      ? `${branch.taken ? '跳转' : '顺序执行'} · PC + ${branch.taken ? offset : 4} = ${hex((branch.taken ? branch.target : pc + 4) >>> 0)}`
      : result === undefined
        ? '—'
        : access
          ? `${hex(a!)} + ${imm} = ${hex(result)}`
          : operation === 'ADD'
            ? `${a} + ${b} = ${result}`
            : hex(result)
  }
  return {
    image,
    event,
    before,
    after,
    preview,
    spec,
    bytes,
    fields,
    format,
    binary: binary.match(/.{8}/g)!.join(' '),
    ex,
    access,
    write,
    branch,
    rd,
    rj,
    rk,
    ra2,
    imm,
    a,
    b,
    second,
    result,
    operation
  }
}

export function describeRecord(
  record: InstructionRecord | undefined,
  cpu: ArchitectureState,
  image: Instruction[]
): Observation {
  const pc = record?.pc ?? cpu.pc
  const index = image.findIndex((i) => i.pc === pc)
  const instr = record ?? image[index]!
  const wb = record?.writeback
  return describe(
    {
      pc,
      index,
      asm: instr.asm,
      word: instr.word,
      description: 'TEMU',
      write: wb ? [wb.register, wb.value] : undefined
    },
    { ...(record?.before ?? cpu), memory: record?.access?.before },
    { ...(record?.after ?? cpu), memory: record?.access?.after },
    !record,
    image
  )
}

// Compare semantic expectations with the observed transition, never feed them back.
export function diagnose(o: Observation): string | undefined {
  const { event, after, access, branch, write, rd, spec } = o
  const issues: string[] = []
  if (!spec) issues.push('目标指令表未匹配')
  if (after.pc !== (branch?.taken ? branch.target : event.pc + 4) >>> 0) issues.push('下一 PC')
  if (spec?.control.wreg && rd && !write) issues.push('缺少写回')
  if (event.write && !write) issues.push('非预期写回')
  if (access?.write && access.value !== undefined && access.memoryWord !== undefined) {
    const shift = (access.address & 3) * 8
    const expected =
      access.size === 4
        ? access.value
        : ((access.memoryWord & ~(255 << shift)) | (access.value << shift)) >>> 0
    if (expected !== after.memory) issues.push('Store 内存变化')
  }
  if (access && !access.write && write && access.value !== write.value) issues.push('Load 写回')
  if (issues.length) return hex(event.pc) + ' · 语义核验异常 ' + issues.join(' / ')
  return undefined
}
