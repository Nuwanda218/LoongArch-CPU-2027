import { hex } from '../../../mock/demo'
import { memoryRows } from './model'
import type { Scene } from './scene'

export function memory(s: Scene): void {
  const { id, o, value, stage } = s.f
  const rom = id === 'C_IF_IMEM',
    a = o.access
  const rows = memoryRows(o, rom)
  const addr = rom ? o.event.pc : a?.address
  s.text(320, 25, (rom ? 'I-ROM' : 'D-RAM') + '   ·   16K × 32', 'normal', 16)
  s.text(
    320,
    52,
    addr === undefined ? '无数据访存' : hex(addr) + '   [15:2] → ' + value('addr'),
    'address',
    15
  )
  const row = rows.findIndex((r) => r.active)
  const hit = row < 0 ? 147 : 101 + row * 46
  s.pin('addr', 32, 110, 'start')
  s.wire('M146 110H157V' + (hit - 8) + 'H182', s.path('addr'))
  if (!rom) {
    s.pin('write_data', 32, 194, 'start')
    s.wire('M146 194H168V' + (hit + 8) + 'H182', s.path('write_data'))
    s.text(184, 247, 'clk  ' + value('clk'), 'muted')
    s.text(320, 247, 'we   ' + value('we'), 'control', 14, 'middle', s.f.port('we').hint, 'we')
    s.wire('M320 231V216', s.path('we', true))
  }
  s.box(182, 78, 276, 138)
  rows.forEach((r, i) => {
    const y = 101 + i * 46
    if (r.active) s.box(182, y - 23, 276, 46, 'data')
    s.text(196, y, r.address, r.active ? 'address' : 'muted', 15, 'start')
    s.text(444, y, r.word, r.active ? 'value' : 'muted', 15, 'end')
  })
  if (!rows.length) s.text(320, 147, '—', 'muted')
  s.output(rom ? 'inst_raw' : 'read_data', hit, 458)
  s.note = rom
    ? '阵列显示指令字 · inst_raw 为 ROM 原始字节序'
    : !a
      ? '无数据访存'
      : (a.write ? '写入' : '读取') +
        ' ' +
        a.size +
        ' B   ·   访问前 ' +
        (a.memoryWord === undefined ? '—' : hex(a.memoryWord)) +
        '   →   ' +
        (a.write && (stage < 3 || o.preview) ? '待写入 ' : '') +
        (a.value === undefined ? '—' : hex(a.value))
}

export function lanes(s: Scene): void {
  const { id, o, value, port } = s.f
  const swap = id === 'C_ID_SWAP',
    a = o.access
  const write = !swap && a?.write
  const src = swap ? 'inst_raw' : write ? 'store_data' : 'read_data'
  const dst = swap ? 'inst' : write ? 'write_data' : 'load_value'
  const byte = !swap && a?.size === 1
  const active = swap || !!a
  const low = a ? a.address & 3 : 0
  const label = (name: string, y: number): void =>
    s.text(320, y, name + '   ' + value(name), 'value', 16, 'middle', port(name).hint, name)
  label(src, 22)
  label(dst, 251)
  for (let i = 0; i < 4; i++) {
    const cx = 104 + 144 * i
    const dx = byte ? (write ? 104 + 144 * low : 536) : 640 - cx
    const used = active && (!byte || i === (write ? 3 : low))
    const out = active && (!byte || i === (write ? low : 3))
    const v = (name: string): string =>
      value(name).startsWith('0x') ? value(name).slice(2 + i * 2, 4 + i * 2) : '—'
    s.box(cx - 62, 50, 124, 43, used ? 'data' : 'plain')
    s.text(cx, 72, v(src), used ? 'data' : 'muted', 19)
    s.box(cx - 62, 177, 124, 43, out ? 'data' : 'plain')
    s.text(cx, 199, v(dst), out ? 'data' : 'muted', 19)
    if (!byte || used)
      s.wire(
        'M' +
          cx +
          ' 93C' +
          cx +
          ' ' +
          (104 + 9 * i) +
          ' ' +
          dx +
          ' ' +
          (129 + 9 * i) +
          ' ' +
          dx +
          ' 177',
        used ? 'data' : 'muted'
      )
  }
  s.note = swap
    ? '[7:0]  ·  [15:8]  ·  [23:16]  ·  [31:24]'
    : !a
      ? '无数据访存'
      : byte
        ? 'lane = 3 − ' +
          low +
          ' = ' +
          (3 - low) +
          (write ? '   ·   合并原字 ' + value('read_data') : '   ·   符号扩展到 32 位')
        : 'size = ' + value('size') + '   ·   32 位字节序转换'
}
