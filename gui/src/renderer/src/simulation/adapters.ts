import type { BackendAdapter, BackendCapabilities, Update } from '../../../shared/backend'
import { events, snapshots } from '../mock/demo'

const common: BackendCapabilities = {
  step: true,
  run: true,
  pause: true,
  reset: true,
  registers: true,
  memory: false,
  monitor: false,
  watchpoints: false,
  trace: true,
  cycle: false,
  hardware: false,
  restore: false
}
export class MockAdapter implements BackendAdapter {
  capabilities = { ...common, restore: true }
  position = 0
  async connect(): Promise<Update> {
    this.position = 0
    return { cpu: snapshots[0]!, trace: [], output: 'MOCK session ready.', ended: false }
  }
  async disconnect(): Promise<void> {
    this.position = 0
  }
  async step(): Promise<Update> {
    const i = this.position++
    const before = snapshots[i]!,
      after = snapshots[i + 1]!,
      event = events[i]!
    const writeback = event.write
      ? { pc: event.pc, register: event.write[0], value: event.write[1] }
      : undefined
    const ended = this.position === events.length
    return {
      cpu: after,
      trace: writeback ? [writeback] : [],
      output: event.asm,
      ended,
      record: {
        ...event,
        before,
        after,
        nextPc: after.pc,
        changed: before.registers.flatMap((v, n) => (after.registers[n] !== v ? [n] : [])),
        writeback,
        result: ended ? 'end' : 'step'
      }
    }
  }
  async restore(index: number): Promise<(typeof snapshots)[number]> {
    this.position = index
    return snapshots[index]!
  }
}

export function temuAdapter(): BackendAdapter {
  const api = window.temu
  return {
    capabilities: { ...common, memory: true, monitor: true, watchpoints: true },
    connect: api.open,
    disconnect: api.close,
    step: api.step,
    memory: api.memory,
    command: api.command,
    listen: api.listen
  }
}
