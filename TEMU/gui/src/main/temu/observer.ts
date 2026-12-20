import type { ArchitectureState, MemoryAccess, Update } from '../../shared/backend'
import { Transport } from './transport'
import { registers, words, assembly, stopped } from './parser'

export function checkRange(address: number, count: number): void {
  if (
    !Number.isInteger(address) ||
    address < 0 ||
    address > 0xffffffff ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 256 ||
    (address & 0x7fffffff) + count * 4 > 0x8000000
  )
    throw Error('超出 TEMU 内存范围')
}
export class Observer {
  private ended = false
  constructor(private io: Transport) {}
  private async cpu(): Promise<ArchitectureState> {
    return registers(await this.io.send('info r'))
  }
  async memory(address: number, count: number): Promise<number[]> {
    checkRange(address, count)
    return words(await this.io.send('x ' + count + ' 0x' + address.toString(16)), address, count)
  }
  async open(): Promise<Update> {
    const welcome = await this.io.start()
    const cpu = await this.cpu()
    if ((await this.memory(cpu.pc, 1))[0] !== welcome.image.instructions[0]?.word)
      throw Error('初始指令与装载镜像不一致')
    return { ...welcome, cpu, trace: await this.io.delta(), ended: false }
  }
  async command(text: string): Promise<Update> {
    if (/^si(?: +0*1)?$/.test(text) && !this.ended) return this.step()
    const output = await this.io.send(text)
    const gap = !this.ended && /^(c|si)(?: |$)/.test(text) && !output.includes('Usage:')
    if (gap) this.ended ||= stopped(output)
    return { output, cpu: await this.cpu(), ended: this.ended, gap, trace: await this.io.delta() }
  }
  async step(): Promise<Update> {
    if (this.ended) throw Error('程序已结束')
    const before = await this.cpu(),
      pc = before.pc
    const word = (await this.memory(pc, 1))[0]!
    // TEMU i12-type.c. Capture the containing word for a byte access.
    const opcode = word >>> 22
    let access: MemoryAccess | undefined
    let base = 0
    if ([0xa0, 0xa2, 0xa4, 0xa6].includes(opcode)) {
      const address = (before.registers[(word >>> 5) & 31]! + ((word << 10) >> 20)) >>> 0
      const size = opcode & 2 ? 4 : 1
      base = size === 1 ? (address & ~3) >>> 0 : address
      const value = (await this.memory(base, 1))[0]!
      access = { address, size, write: !!(opcode & 4), before: value, after: value }
    }
    const output = await this.io.send('si 1')
    this.ended = stopped(output)
    const asm = assembly(output, pc, word)
    const after = await this.cpu()
    if (access?.write) access.after = (await this.memory(base, 1))[0]!
    const trace = await this.io.delta()
    const changed = before.registers.flatMap((r, i) => (r === after.registers[i] ? [] : [i]))
    const wb = trace[0]
    const mismatch =
      trace.length > 1 ||
      (wb && (wb.pc !== pc || after.registers[wb.register] !== wb.value)) ||
      changed.some((i) => i !== wb?.register)
    const result = this.ended ? 'end' : /^Watchpoint \d+:/m.test(output) ? 'watchpoint' : 'step'
    return {
      cpu: after,
      output,
      trace,
      ended: this.ended,
      warning: mismatch ? 'Trace 与架构状态不一致' : undefined,
      record: {
        pc,
        word,
        asm,
        before,
        after,
        changed,
        access,
        nextPc: after.pc,
        writeback: mismatch ? undefined : wb,
        result
      }
    }
  }
}
