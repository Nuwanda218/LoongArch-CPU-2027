import { hex, registerAliases } from '../../../mock/demo'
import { aluExpression, operationLabel } from './model'
import type { Scene, Tone } from './scene'

export function alu(s: Scene): void {
  const { o, mode } = s.f
  const enabled = mode !== 'idle'
  s.shape('M218 44L422 88V208L218 252V176L251 148L218 120Z')
  s.control('op', 66)
  s.input('a', 88, 218)
  s.input('b', 208, 218)
  s.output('result', 148, 422)
  s.wire('M218 88H266V148H284', s.path('a'))
  s.wire('M218 208H266V148H284', s.path('b'))
  s.box(284, 127, 106, 42, enabled ? 'data' : 'plain')
  s.text(337, 148, enabled ? operationLabel(o) : '—', enabled ? 'data' : 'muted', 20)
  s.wire('M390 148H422', s.path('result'), false)
  s.text(337, 101, 'ALU', 'normal', 16)
  s.note = enabled ? aluExpression(o) : '本条指令不使用 ALU 结果'
}

export function mux(s: Scene): void {
  const { options, selector, selected, ports, mode } = s.f
  const output = ports.find((p) => p.direction === 'output')!
  s.shape('M226 44L414 81V219L226 256Z')
  s.control(selector, 62)
  options!.forEach((name, i) => {
    const y = options!.length === 3 ? 82 + i * 68 : 98 + i * 104
    const tone: Tone = selected === name ? 'data' : 'muted'
    s.pin(name, 32, y, 'start')
    s.wire('M146 ' + y + 'H226', tone)
    s.text(248, y, String(i), tone, 16)
    s.wire('M266 ' + y + 'L388 150', tone, false)
  })
  s.output(output.name, 150)
  s.wire('M388 150H414', selected ? 'data' : 'muted', false)
  s.note = selected
    ? selector +
      ' = ' +
      s.f.value(selector) +
      '   ·   ' +
      selected +
      ' → ' +
      output.name +
      '   ' +
      output.value
    : mode === 'idle'
      ? '本条指令不使用该选择器'
      : '选择信号未知 · 无法从指令记录确定前递来源'
}

export function registers(s: Scene): void {
  const { o, stage } = s.f
  const c = o.spec?.control
  const rows = [
    ...new Set(
      [c?.rs1_use ? o.rj : null, c?.rs2_use ? o.ra2 : null, o.write ? o.rd : null].filter(
        (r): r is number => r !== null
      )
    )
  ]
  const wb = !!o.write && !o.preview && stage === 4
  s.text(320, 20, 'GPR   32 × 32', 'normal', 16)
  s.text(320, 46, 'clk  ' + s.f.value('clk') + '     rst_n  ' + s.f.value('rst_n'), 'muted', 13)
  s.input('ra1', 82, 202)
  s.input('ra2', 148, 202)
  s.input('wd', 214, 202)
  s.output('rd1', 82, 438)
  s.output('rd2', 148, 438)
  s.pin('wa', 516, 214, 'middle')
  s.pin('we', 594, 214, 'middle', true)
  s.wire('M490 214H438', s.path('wa'))
  s.wire('M594 236V246H407V235', s.path('we', true))
  s.box(202, 59, 236, 176)
  if (!rows.length) s.text(320, 145, '无 GPR 访问', 'muted')
  rows.forEach((r, i) => {
    const y = 82 + i * 66
    const write = !!o.write && o.rd === r
    const value = write && wb ? o.after.registers[r] : o.before.registers[r]
    const a = c?.rs1_use && r === o.rj,
      b = c?.rs2_use && r === o.ra2
    s.box(
      222,
      y - 19,
      196,
      38,
      (stage === 4 && write) || (stage === 1 && (a || b)) ? 'data' : 'plain'
    )
    s.text(232, y, 'r' + r + ' $' + registerAliases[r], 'normal', 13, 'start')
    s.text(408, y, hex(value!), 'value', 15, 'end')
    for (const [enabled, py] of [
      [a, 82],
      [b, 148],
      [write, 214]
    ] as const) {
      if (!enabled) continue
      s.wire('M202 ' + py + 'H212V' + y + 'H222', 'data', false)
      if (py !== 214) s.wire('M418 ' + y + 'H428V' + py + 'H438', 'data', false)
    }
  })
  s.note = o.write
    ? 'r' +
      o.rd +
      '   写前 ' +
      hex(o.write.old) +
      '   →   ' +
      (wb ? '记录已写回 ' : '待写入 ') +
      hex(o.write.value)
    : '无寄存器写回'
}

export function pcLogic(s: Scene): void {
  const { id, value, o } = s.f
  if (id === 'C_IF_PC') {
    s.input('next_pc', 115)
    s.input('initial_pc', 195)
    s.control('write_en', 74)
    s.box(226, 74, 188, 154)
    s.wire('M226 204l12 10 -12 10', 'plain', false)
    s.text(320, 137, 'PC', 'normal', 19)
    s.text(320, 173, value('pc'), 'address', 16)
    s.output('pc', 150)
    s.text(320, 252, 'clk  ' + value('clk') + '    rst_n  ' + value('rst_n'), 'muted')
    s.note =
      '组合候选 ' +
      value('next_pc') +
      '   ·   架构快照 PC ' +
      hex(o.preview ? o.before.pc : o.after.pc)
    return
  }
  const branch = id === 'C_ID_BR_ADD'
  s.input('pc', 90, 204)
  if (branch) s.input('offs16', 200, 175)
  else {
    s.text(88, 200, '32′d4', 'value', 16)
    s.wire('M146 200H257', s.path('pc'))
  }
  if (branch) {
    s.box(175, 179, 128, 42, 'plain')
    s.text(239, 200, 'SExt << 2', 'normal', 15)
    s.wire('M303 200H315V180', s.path('offs16'))
  }
  s.shape('M279 140a41 41 0 1 0 82 0a41 41 0 1 0 -82 0')
  s.wire('M204 90H320V99', s.path('pc'))
  if (!branch) s.wire('M257 200H320V181', s.path('pc'))
  s.text(320, 140, '+', 'normal', 32)
  s.output(branch ? 'br_target' : 'pc_plus4', 140, 361)
  s.note = branch
    ? o.branch
      ? hex(o.event.pc) +
        ' + ' +
        ((o.branch.target - o.event.pc) | 0) +
        ' = ' +
        hex(o.branch.target)
      : '本条指令无分支目标'
    : 'PC + 4 = ' + value('pc_plus4')
}
