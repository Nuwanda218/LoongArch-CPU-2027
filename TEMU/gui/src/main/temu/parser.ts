import type { ArchitectureState, TraceEntry } from '../../shared/backend'

export function clean(raw: string): string {
  // eslint-disable-next-line no-control-regex -- TEMU emits ANSI colors in DEBUG builds.
  return raw.replace(/\r/g, '').replace(/\x1b\[[0-9;]*m/g, '')
}
export function complete(raw: string): boolean {
  return /(?:^|\n)\(temu\) $/.test(raw)
}
export function registers(raw: string): ArchitectureState {
  const rows = [...clean(raw).matchAll(/^(\$?\w+)\s+0x([\da-f]{8})[ \t]+-?\d+$/gim)]
  const names =
    'zero ra tp sp a0 a1 a2 a3 a4 a5 a6 a7 t0 t1 t2 t3 t4 t5 t6 t7 t8 x fp s0 s1 s2 s3 s4 s5 s6 s7 s8 pc'
  if (rows.map((r) => r[1]!.replace('$', '')).join(' ') !== names)
    throw Error('info r 响应不完整或顺序异常')
  const values = rows.map((r) => parseInt(r[2]!, 16))
  return { pc: values.pop()!, registers: values }
}
export function words(raw: string, address: number, count: number): number[] {
  const rows = [...clean(raw).matchAll(/^0x([\da-f]{8}): 0x([\da-f]{8})$/gim)]
  if (rows.length !== count || rows.some((r, i) => parseInt(r[1]!, 16) !== address + i * 4))
    throw Error('x 响应缺失或地址不符')
  return rows.map((r) => parseInt(r[2]!, 16))
}
export function trace(raw: string): TraceEntry[] {
  return raw
    .split(/\r?\n/)
    .filter((s) => s && !s.startsWith('#'))
    .map((line) => {
      if (!/^0x[\da-f]{8} 0x[\da-f]{2} 0x[\da-f]{8}$/i.test(line)) throw Error('Trace 行损坏')
      const [pc, register, value] = line.split(' ').map(Number)
      if (!register || register > 31) throw Error('Trace 寄存器越界')
      return { pc: pc!, register, value: value! }
    })
}
export function stopped(raw: string): boolean {
  return /^(?:temu: HIT GOOD TRAP at \$pc = 0x[\da-f]{8}|Program execution has ended\.)/im.test(
    clean(raw)
  )
}
export function assembly(raw: string, pc: number, word: number): string {
  // When TRAP is the first instruction TEMU prints only the four bytes.
  const row = clean(raw).match(/^ *([\da-f]+): +((?:[\da-f]{2} ){3}[\da-f]{2})(?: +(.*))?$/im)
  const ended = stopped(raw)
  if (
    !row ||
    (!ended && !row[3]?.trim()) ||
    parseInt(row[1]!, 16) !== (pc & 0x7fffffff) ||
    parseInt(row[2]!.replaceAll(' ', ''), 16) !== word
  )
    throw Error('si 与取指地址或机器码不符')
  return ended ? 'TEMU TRAP' : row[3]!.trim().replace(/\s+/g, ' ')
}
