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

// Only the instructions present in the fixed mock image are supported.
function decode(word: number): { name: string; format: keyof typeof formats } {
  if (word >>> 25 === 0x0a) return { name: 'LU12I.W', format: '1RI20' } as const
  if (word >>> 17 === 8) return { name: 'ADD.W', format: '3R' } as const
  if (word >>> 26 === 0x16) return { name: 'BEQ', format: '2RI16' } as const
  const operations: Record<number, string> = { 10: 'ADDI.W', 162: 'LD.W', 166: 'ST.W' }
  const name = operations[word >>> 22]
  if (!name) throw new Error(`Unsupported mock word: ${hex(word)}`)
  return { name, format: '2RI12' } as const
}

interface Execution {
  op: string
  left: string
  right: string
  result: string
}

interface Observation {
  event: (typeof events)[number]
  before: (typeof snapshots)[number]
  after: (typeof snapshots)[number]
  preview: boolean
  bytes: string
  binary: string
  format: keyof typeof formats
  fields: { key: string; width: number; bits: string; range: string; value: string }[]
  ex: Execution
  access?: { address: number; write: boolean; value: number | undefined }
  write?: { target: string; old: number; value: number; source: string }
}

// Reset previews the first transition. EOF retains the last completed one.
export function observe(position: number): Observation {
  const index = Math.max(0, position - 1)
  const event = events[index]!
  const before = snapshots[index]!
  const after = snapshots[index + 1]!
  const { word, pc } = event
  const { name, format } = decode(word)
  const binary = word.toString(2).padStart(32, '0')
  const bytes = [0, 8, 16, 24].map((shift) => hex((word >>> shift) & 255).slice(-2)).join(' ')
  let cursor = 32
  const layout: readonly (readonly [string, number])[] = formats[format]
  const fields = layout.map(([key, width]) => {
    const high = cursor - 1
    cursor -= width
    const bits = binary.slice(31 - high, 32 - cursor)
    const raw = parseInt(bits, 2)
    const value =
      key === 'opcode'
        ? name
        : key.startsWith('r')
          ? 'r' + raw
          : key === 'si20'
            ? `0x${raw.toString(16).toUpperCase()}`
            : String(signExtend(raw, width))
    return { key, width, bits, range: `${high}:${cursor}`, value }
  })

  const rd = word & 31
  const rj = (word >>> 5) & 31
  const rk = (word >>> 10) & 31
  const reg = (n: number): string => `GPR[r${n}] = ${hex(before.registers[n]!)}`
  const a = before.registers[rj]!
  const imm = signExtend((word >>> 10) & 4095, 12)
  const b = name === 'ADD.W' ? before.registers[rk]! : imm
  const address = (a + imm) >>> 0
  const access =
    name === 'LD.W' || name === 'ST.W'
      ? {
          address,
          write: name === 'ST.W',
          value:
            name === 'ST.W' ? before.registers[rd] : address === DATA ? before.memory : undefined
        }
      : undefined
  const write =
    event.write && rd !== 0
      ? {
          target: registerName(rd),
          old: before.registers[rd]!,
          value: after.registers[rd]!,
          source: name === 'LD.W' ? 'Memory' : name === 'LU12I.W' ? '立即数高位' : 'ALU'
        }
      : undefined

  function execution(): Execution {
    if (name === 'LU12I.W') {
      const upper = (word >>> 5) & 0xfffff
      return {
        op: 'LU12I.W',
        left: `si20 = ${hex(upper)}`,
        right: '左移 12 位',
        result: `${hex(upper)} << 12 = ${hex(upper << 12)}`
      }
    }
    if (name === 'BEQ') {
      const offset = signExtend((word >>> 10) & 65535, 16) * 4
      const taken = a === before.registers[rd]
      return {
        op: 'BEQ · 相等比较',
        left: reg(rj),
        right: reg(rd),
        result: `${taken ? '跳转' : '顺序执行'} · PC + ${taken ? offset : 4} = ${hex(pc + (taken ? offset : 4))}`
      }
    }
    return {
      op: access ? `${name} · 有效地址` : 'ADD',
      left: reg(rj),
      right: name === 'ADD.W' ? reg(rk) : `SignExt(si12) = ${hex(imm)}`,
      result: access ? `${hex(a)} + ${imm} = ${hex(address)}` : `${a} + ${b} = ${(a + b) >>> 0}`
    }
  }

  return {
    event,
    before,
    after,
    preview: position === 0,
    bytes,
    fields,
    format,
    binary: binary.match(/.{8}/g)!.join(' '),
    ex: execution(),
    access,
    write
  }
}
