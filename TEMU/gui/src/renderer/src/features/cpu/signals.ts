import type { SignalSnapshot, Origin } from '../../../../shared/backend'
import { hex } from '../../mock/demo'
import type { Observation } from '../../mock/observation'
import { portById, connections, linkById, linkId, pin } from './hardware'

export interface Reading {
  value: string
  origin: 'TEMU Observed' | 'Mock' | '语义推导' | 'RTL' | '未知'
}
export const unknown: Reading = { value: '—', origin: '未知' }
export type Scope = 'active' | 'used' | 'idle'
export interface Projection {
  readings: Map<string, Reading>
  stages: Map<string, Set<number>>
}
export function scope(frame: Projection, id: string, stage: number): Scope {
  const stages = frame.stages.get(id)
  return stages?.has(stage) ? 'active' : stages ? 'used' : 'idle'
}

const sourceNames: Record<Reading['origin'], Origin> = {
  Mock: 'Mock',
  'TEMU Observed': 'TEMU Observed',
  语义推导: 'Derived',
  未知: 'Unknown',
  RTL: 'RTL Observed'
}
export function signalSnapshot(frame: Projection, id: string, stage: number): SignalSnapshot {
  const p = portById.get(id)!
  const reading = frame.readings.get(id) ?? unknown
  return {
    module: id.split('.')[0]!,
    port: p.name,
    width: p.width,
    value: reading.value,
    active: scope(frame, id, stage) === 'active',
    stage,
    origin: sourceNames[reading.origin]
  }
}

function swap(v: number): number {
  return ((v >>> 24) | ((v >>> 8) & 0xff00) | ((v & 0xff00) << 8) | (v << 24)) >>> 0
}

// Paths describe contributions to the observed result, not simultaneous electrical activity.
// Numbered entries are stable Lxxx identifiers in connections.json. A shared pin/component
// can contribute in several logical stages (notably PC, pipeline registers and the RF).
export function project(o: Observation): Projection {
  const {
    spec,
    event: { pc, word },
    branch,
    write,
    access,
    rd,
    rj,
    rk,
    ra2,
    a,
    b,
    imm,
    second,
    result
  } = o
  const stages: Projection['stages'] = new Map()
  const readings: Projection['readings'] = new Map()
  function mark(stage: number, ...ids: number[]): void {
    for (const n of ids) {
      const l = linkById.get(linkId(n))!
      for (const id of [
        l.id,
        pin(l.source),
        pin(l.target),
        l.source.component,
        l.target.component
      ]) {
        if (o.image && /^(C_CTRL_HAZARD|C_CTRL_FWD|C_EXE_FWD_)/.test(id)) continue
        if (!stages.has(id)) stages.set(id, new Set())
        stages.get(id)!.add(stage)
      }
    }
  }
  function set(
    ids: number[],
    value: number | string | undefined,
    origin: Reading['origin'] = '语义推导'
  ): void {
    if (value === undefined || value === 'X') return
    for (const n of ids) {
      const l = linkById.get(linkId(n))!
      const reading = {
        value: typeof value === 'number' && l.width === 32 ? hex(value) : String(value),
        origin
      }
      // The instruction supplies functional values, never a sample of a pipeline latch
      // or hazard/forwarding decision. Keep the consumer's logical operand visible.
      const cycleOnly = (component: string): boolean =>
        !!o.image && /^(C_PR_|C_CTRL_HAZARD|C_CTRL_FWD|C_EXE_FWD_)/.test(component)
      if (!cycleOnly(l.target.component)) {
        readings.set(l.id, reading)
        readings.set(pin(l.target), reading)
      }
      if (!l.source_slice && !cycleOnly(l.source.component)) readings.set(pin(l.source), reading)
    }
  }
  const observed = o.image ? 'TEMU Observed' : 'Mock'
  mark(0, 22, 23, 24)
  set([18], 0x80000000)
  set([37], 0x80000000)
  set([22], (pc >>> 2) & 0x3fff)
  set([23, 63, 68, 90, 132, 151, 162], pc, observed)
  set([24, 31], swap(word))
  set([32, 33], word, observed)
  set([21], pc, observed)
  set([27], (pc + 4) >>> 0)
  set([34], word >>> 26)
  set([35], (word >>> 22) & 15)
  set([36], (word >>> 15) & 127)
  if (!spec || (o.image && o.preview)) return { stages, readings }
  const ctrl = spec.control
  const load = !!ctrl.mem_read,
    store = !!ctrl.mem_write
  const alu = !branch && !ctrl.halt
  const useA = !!(ctrl.rs1_use || ctrl.src1_sel)
  const useB = !!ctrl.rs2_use
  const isReg = spec.format === '3R'
  // The JSON stage lists include don't-care inputs and both mux alternatives.
  // Resolve the decoded one-hot line from the matrix, then select only effective legs.
  const decoder = connections.find(
    (l) => l.source.port === 'is_' + spec.id && l.source.component === 'C_ID_DECODE'
  )
  mark(1, 31, 32, 34)
  if (decoder) mark(1, Number(decoder.id.slice(1)))
  if (isReg || spec.format === '2RI12') mark(1, 35)
  if (isReg) mark(1, 36)
  if (ctrl.halt) {
    mark(1, 33, 37, 101)
  } else if (!branch?.taken) mark(0, 21, 27, 20)
  if (ctrl.rs1_use) mark(1, 57, 62, 71, 77)
  if (useA) mark(1, 64, 70, 75)
  if (ctrl.src1_sel) mark(1, 63)
  if (useB) mark(1, ctrl.ra2_sel ? 59 : 58, 60, 61, 72, 73, 78)
  if (imm !== undefined) mark(1, ctrl.imm_sel === '2' ? 66 : 65, 67, 74)
  if (useA) mark(2, 102, branch ? 107 : 106)
  if (useB) mark(2, 108, branch ? 116 : store ? 131 : 112)
  if (branch) {
    mark(1, 68, 69, 87, 88, 89)
    mark(2, 118, 119, 29)
    if (branch.taken) mark(2, 28, 30, 20)
  }
  if (alu) {
    mark(1, 76, 79)
    mark(2, 114, 115, 117, 130)
    if (ctrl.src2_sel) mark(2, 113)
  }
  if (access) {
    mark(1, load ? 82 : 83, 84)
    mark(2, load ? 135 : 136, 137)
    mark(3, 141, 147)
    if (access.size === 1) mark(3, 142)
    if (store) mark(3, 143, 144, 146)
    if (load || access.size === 1) mark(3, 145)
    if (load) {
      mark(3, 149)
      if (access.size === 1) {
        mark(1, 85)
        mark(2, 138)
        mark(3, 148)
      }
    }
  }
  if (write) {
    mark(1, 80, 81, 86)
    mark(2, 133, 134, 139)
    mark(3, 152, 153, 154)
    if (!load) mark(3, 150)
    mark(4, load ? 157 : 156, 158, 159, 160, 161, 170, 172)
  }

  if (!ctrl.halt) set([20], o.after.pc, observed)
  for (const l of connections) {
    const n = Number(l.id.slice(1))
    if (l.source.component === 'C_ID_DECODE') set([n], Number(l === decoder))
    if (l.source.component === 'C_ID_CTRL') {
      set([n], ctrl[l.source.port as keyof typeof ctrl])
    }
  }
  set([57, 71, 94, 120], rj)
  set([58], rk)
  set([59, 80], rd)
  if (ctrl.wreg) set([100, 133, 152, 160, 164, 172], rd)
  if (useB) {
    set([61, 73, 95, 121], ra2)
    set([72, 108], second, observed)
    set([branch ? 116 : store ? 131 : 112], second)
  }
  if (ctrl.rs1_use) set([62], a, observed)
  if (useA) set([70, 102, branch ? 107 : 106], a)
  set([65], (word >>> 10) & 4095)
  set([66], (word >>> 5) & 0xfffff)
  set([69], (word >>> 10) & 65535)
  set([74, 113], imm)
  set([28, 89], branch?.target)
  // Effective NPC choice in the observed transition, not a sampled hazard state.
  if (!ctrl.halt) set([29, 30], Number(!!branch?.taken))
  set([114], ctrl.src2_sel)
  set([117], ctrl.alu_op)
  set([118], ctrl.branch_op)
  set([119], ctrl.is_branch)
  set([122], ctrl.rs1_use)
  set([123], ctrl.rs2_use)
  set([124], ctrl.src1_sel)
  set([134, 153, 170], ctrl.wreg)
  set([99, 135], ctrl.mem_read)
  set([136, 143], ctrl.mem_write)
  set([137, 147], ctrl.mem_size)
  set([138, 148], ctrl.mem_signed)
  set([139, 154, 158], ctrl.wb_sel)
  if (alu) set([115], b)
  set([130], result, access || o.image ? '语义推导' : 'Mock')
  if (access) {
    const { address, value, memoryWord, size } = access
    set([150], address)
    set([141], (address >>> 2) & 0x3fff)
    set([142], address & 3)
    set([145], memoryWord === undefined ? undefined : swap(memoryWord))
    if (store) {
      set([146], second)
      if (size === 4 && second !== undefined) set([144], swap(second))
      else if (memoryWord !== undefined && value !== undefined) {
        const shift = (address & 3) * 8
        set([144], swap((memoryWord & ~(255 << shift)) | (value << shift)))
      }
    } else set([149, 157], value, size === 4 ? observed : '语义推导')
  }
  if (write) {
    if (!load) set([150, 156], result, o.image ? '语义推导' : 'Mock')
    set([159, 165], write.value, observed)
  }
  // Architectural write permission of this record, not the physical valid/clock levels.
  // Hazard, forwarding selectors, side-band debug samples and valid bits remain unknown.
  if (!ctrl.wreg || !rd || write) set([161, 163], Number(!!write))
  return { stages, readings }
}
