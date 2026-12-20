import { componentById, statusText, type Port } from '../hardware'
import {
  signalSnapshot,
  scope,
  unknown,
  type Projection,
  type Reading,
  type Scope
} from '../signals'
import type { Observation } from '../../../mock/observation'
import { DATA, hex, program } from '../../../mock/demo'

export type Terminal = Port &
  Reading & {
    signal: ReturnType<typeof signalSnapshot>
    mode: Scope
    hint: string
  }
export type ModuleFrame = ReturnType<typeof moduleFrame>
export const muxes: Record<string, string[]> = {
  C_ID_SRC1_MUX: ['rd1', 'pc'],
  C_ID_RA2_MUX: ['rk', 'rd'],
  C_EXE_B_MUX: ['reg_value', 'imm_value'],
  C_IF_NPC_MUX: ['pc_plus4', 'br_target'],
  C_WB_MUX: ['alu_result', 'load_value'],
  C_EXE_FWD_A: ['in_exe', 'in_wb', 'in_mem'],
  C_EXE_FWD_B: ['in_exe', 'in_wb', 'in_mem']
}

// Unknown electrical states and semantically unused operands are different.
function unused(id: string, o: Observation): boolean {
  const c = o.spec?.control
  if (!c) return false
  switch (id) {
    case 'C_EXE_ALU.a':
      return (!c.rs1_use && !c.src1_sel) || !!o.branch
    case 'C_EXE_ALU.b':
    case 'C_EXE_ALU.result':
      return !!o.branch || !!c.halt
    case 'C_ID_REGFILE.rd1':
      return !c.rs1_use
    case 'C_ID_REGFILE.rd2':
    case 'C_ID_REGFILE.ra2':
      return !c.rs2_use
    case 'C_ID_REGFILE.wa':
    case 'C_ID_REGFILE.wd':
      return !c.wreg
    case 'C_MEM_DMEM.addr':
      return !o.access
    case 'C_MEM_DMEM.write_data':
      return !c.mem_write
    case 'C_MEM_DMEM.read_data':
      return !c.mem_read && !(o.access?.write && o.access.size === 1)
    case 'C_ID_IMMGEN.imm32':
      return o.imm === undefined
    default:
      return false
  }
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function moduleFrame(id: string, o: Observation, projection: Projection, stage: number) {
  const part = componentById.get(id)!
  const mode = scope(projection, id, stage)
  const ports: Terminal[] = part.ports
    .map((p) => {
      const sample = projection.readings.get(p.id) ?? unknown
      const value = sample === unknown && unused(p.id, o) ? '未用' : sample.value
      const hint = [
        p.id + ' · ' + p.width + ' bit',
        p.meaning,
        value === '未用' ? '本条指令不使用' : value + ' · ' + sample.origin
      ].join('\n')
      return {
        ...p,
        ...sample,
        signal: signalSnapshot(projection, p.id, stage),
        value,
        hint,
        mode: scope(projection, p.id, stage)
      }
    })
    .sort((a, b) => Number(a.direction === 'output') - Number(b.direction === 'output'))
  const byName = new Map(ports.map((p) => [p.name, p]))
  function port(name: string): Terminal {
    const terminal = byName.get(name)
    if (!terminal) throw new Error(id + '.' + name)
    return terminal
  }
  const value = (name: string): string => port(name).value
  const status = statusText[part.implementation]
  const options = muxes[id]
  const selector = id === 'C_IF_NPC_MUX' ? 'sel_taken' : 'sel'
  const selected = options && mode !== 'idle' ? options[Number(value(selector))] : undefined
  return { id, part, mode, stage, ports, port, value, o, status, options, selector, selected }
}

export function memoryRows(
  o: Observation,
  rom: boolean
): { address: string; word: string; active: boolean }[] {
  const addr = rom ? o.event.pc : o.access?.address
  if (addr === undefined) return []
  const base = (addr & ~3) >>> 0
  const start = (base >>> 16) * 65536
  const first = Math.min(Math.max(start, base - 4), start + 65536 - 12)
  return [0, 4, 8].map((offset) => {
    const a = first + offset
    const word = rom
      ? (o.image ?? program).find((instr) => instr.pc === a)?.word
      : a === (o.image ? base : DATA)
        ? o.before.memory
        : undefined
    return { address: hex(a), word: word === undefined ? '—' : hex(word), active: a === base }
  })
}

export function operationLabel(o: Observation): string {
  const operation: Record<string, string> = {
    ANDI: 'AND',
    ORI: 'OR',
    'SLL.W': 'SLL',
    SLTUI: 'SLTU'
  }
  return operation[o.operation] ?? o.operation
}

export function aluExpression(o: Observation): string {
  if (o.result === undefined || o.b === undefined) return '无有效 ALU 结果'
  if (o.operation === 'PASS_B') return 'B → ' + hex(o.result)
  const op = operationLabel(o)
  const operators: Record<string, string> = { OR: '|', XOR: '^', AND: '&', SLL: '<<', SLTU: '<ᵤ' }
  if (op === 'ADD') return o.ex.result
  return (
    hex(o.a!) +
    ' ' +
    operators[op] +
    ' ' +
    (op === 'SLL' ? o.b & 31 : hex(o.b)) +
    ' → ' +
    hex(o.result)
  )
}
