import type { Scene } from './scene'
import { hex } from '../../../mock/demo'

export function pipeline(s: Scene): void {
  const { ports } = s.f
  const rows = ports.filter((p) => p.name.startsWith('out_'))
  const controls = ports.filter(
    (p) => !p.name.includes('_') || p.name === 'rst_n' || p.name === 'write_en'
  )
  s.height = Math.max(278, 94 + rows.length * 32)
  s.text(320, 22, controls.map((p) => p.name + ' ' + p.value).join('    '), 'control')
  s.text(40, 58, 'D   /   IN', 'muted', 13, 'start')
  s.text(320, 58, '字段 · bit', 'normal')
  s.text(600, 58, 'Q   /   OUT', 'muted', 13, 'end')
  rows.forEach((q, i) => {
    const y = 91 + i * 32,
      field = q.name.slice(4)
    const d = ports.find((p) => p.name === 'in_' + field)
    if (d) {
      s.text(40, y, d.value, d.origin === '未知' ? 'muted' : 'value', 14, 'start', d.hint, d.id)
      s.wire('M154 ' + y + 'H209', s.path(d.name, d.width < 5))
    } else s.text(40, y, '内部生成', 'muted', 13, 'start')
    s.box(209, y - 16, 222, 32, q.mode === 'active' || d?.mode === 'active' ? 'data' : 'plain')
    s.text(320, y, field + '  [' + q.width + ']', 'normal', 14)
    s.wire('M431 ' + y + 'H486', s.path(q.name, q.width < 5))
    s.text(600, y, q.value, q.origin === '未知' ? 'muted' : 'value', 14, 'end', q.hint, q.id)
  })
  s.note = '同一指令的逻辑字段 · 时钟、有效位与冲刷状态未采集'
}

export function controls(s: Scene): void {
  const { o, ports, port } = s.f
  const outputs = ports.filter((p) => p.direction === 'output')
  const name = o.spec ? 'is_' + o.spec.id : ''
  s.text(126, 36, '译码命中', 'normal')
  s.box(34, 57, 184, 42, name ? 'control' : 'plain')
  s.text(126, 78, name ? name + ' = ' + port(name).value : '—', 'control')
  s.wire('M126 99V137', name ? 'control' : 'muted')
  s.box(34, 137, 184, 67)
  s.text(126, 158, 'Control', 'normal', 17)
  s.text(126, 184, 'valid  ' + port('valid').value, 'muted')
  s.wire('M218 170H256', name ? 'control' : 'muted')
  s.box(256, 20, 362, 238)
  outputs.forEach((p, i) => {
    const x = i < 8 ? 270 : 449,
      y = 42 + (i % 8) * 28
    s.text(x, y, p.name, p.mode === 'idle' ? 'muted' : 'normal', 13, 'start', p.hint, p.id)
    s.text(x + 151, y, p.value, p.origin === '未知' ? 'muted' : 'control', 14, 'end', p.hint, p.id)
  })
  s.note = '目标控制表 · X 项无指定值，valid 未采集'
}

export function comparator(s: Scene): void {
  const { o, value } = s.f
  s.control('op', 62)
  s.input('a', 104)
  s.input('b', 184)
  s.shape('M226 62H376L414 144L376 226H226Z')
  const names = ['A = B', 'A ≠ B', 'A ≥ B (u)']
  names.forEach((text, i) => {
    const y = 100 + i * 44
    const active = !!o.branch && Number(value('op')) === i
    if (active) s.box(246, y - 17, 126, 34, 'data')
    s.text(309, y, text, active ? 'data' : 'muted', 16)
  })
  s.output('taken', 144, 414, true)
  s.text(320, 251, 'is_branch   ' + value('is_branch'), 'control')
  s.note = o.branch
    ? o.operation + '   ·   ' + (o.branch.taken ? '跳转' : '顺序执行') + '   →   ' + hex(o.after.pc)
    : '本条指令不进行分支比较'
}

export function priority(s: Scene): void {
  const { id, value } = s.f
  const hazard = id === 'C_CTRL_HAZARD'
  const rows = hazard
    ? [
        ['br_taken', '分支重定向', '冲刷 IF/ID、ID/EX'],
        ['halt_req', '停机请求', '冻结 PC、清空'],
        ['stall', 'Load-use', '保持 PC、插入气泡'],
        ['', '默认', '顺序传递']
      ]
    : [
        ['', 'EX/MEM 命中', '2   in_mem'],
        ['', 'MEM/WB 命中', '1   in_wb'],
        ['', '默认', '0   in_exe']
      ]
  s.text(
    320,
    22,
    hazard ? '优先级   ·   halted 后保持至复位' : '匹配非零写地址   ·   排除 EX/MEM 的 Load',
    'normal'
  )
  rows.forEach(([key, cond, out], i) => {
    const y = 62 + i * 51
    const selected = hazard && i === 0 && value('br_taken') === '1'
    if (i) s.wire('M306 ' + (y - 34) + 'V' + (y - 17), 'muted')
    s.box(193, y - 17, 226, 34, selected ? 'control' : 'plain')
    s.text(306, y, cond!, 'normal', 14)
    s.wire('M419 ' + y + 'H462', selected ? 'control' : 'muted')
    s.text(476, y, out!, selected ? 'control' : 'muted', 13, 'start')
    if (key)
      s.text(
        24,
        y,
        key + '  ' + value(key),
        'control',
        13,
        'start',
        s.f.port(key).hint,
        s.f.port(key).id
      )
  })
  if (!hazard) {
    s.text(320, 221, 'rs1   ' + value('rs1') + '       rs2   ' + value('rs2'), 'value')
    s.text(
      320,
      251,
      'fwd_a_sel   ' + value('fwd_a_sel') + '     fwd_b_sel   ' + value('fwd_b_sel'),
      'control'
    )
  }
  s.note = hazard
    ? ['pc_write_en', 'ifid_write_en', 'ifid_flush', 'idexe_flush']
        .map((name) => name + ' ' + value(name))
        .join('   ')
    : 'A 需排除 PC 来源 · 缺少相邻指令与流水线时序'
}

export function gate(s: Scene): void {
  s.input('wreg', 93, 226, true)
  s.input('valid', 146, 226, true)
  s.input('wa', 199, 226)
  s.shape('M226 58H326A88 88 0 0 1 326 234H226Z')
  s.text(310, 146, 'AND', 'normal', 21)
  s.text(270, 199, '≠ 0', 'control')
  s.output('rf_we', 146, 414, true)
  s.note = 'wreg ∧ valid ∧ (wa ≠ 0)   ·   rf_we 表示指令写回许可'
}

// The boundary has no internal logic. Debug is a one-to-one port mapping.
export function interfaceView(s: Scene): void {
  const { id, ports } = s.f
  const debug = id === 'C_WB_DEBUG'
  const inputs = ports.filter((p) => p.direction === 'input')
  const outputs = ports.filter((p) => p.direction === 'output')
  if (debug) {
    inputs.forEach((p, i) => {
      const y = 43 + i * 62,
        q = outputs[i]!
      s.pin(p.name, 32, y, 'start')
      s.wire('M158 ' + y + 'H434', 'muted')
      s.pin(q.name, 608, y, 'end')
    })
    s.note = 'WB → Debug   ·   未采集调试引脚'
  } else {
    s.box(230, 45, 180, 184)
    s.text(320, 138, 'SoC', 'normal', 20)
    inputs.forEach((p, i) => {
      const y = 54 + i * 56
      s.pin(p.name, 30, y, 'start')
      s.wire('M182 ' + y + 'H230', 'muted')
    })
    outputs.forEach((p, i) => s.output(p.name, 93 + i * 88, 410))
    s.note = '板级接口 · 未采集引脚电平'
  }
}
export function infrastructure(s: Scene): void {
  if (s.f.id === 'C_CONST') {
    for (const [i, p] of s.f.ports.entries()) {
      const y = 86 + 106 * i
      s.box(94, y - 26, 218, 52)
      s.text(203, y, i ? 'TRAP' : 'PC_INIT', 'normal', 17)
      s.output(p.name, y, 312)
    }
    s.note = '目标设计常量'
    return
  }
  const clock = s.f.id === 'C_SOC_PLL'
  s.input(clock ? 'clk_in' : 'cpu_clk', 96, 226, true)
  s.input(clock ? 'resetn' : 'locked', 190, 226, true)
  s.box(226, 54, 188, 178)
  s.text(320, 126, clock ? 'clkdiv' : 'Reset', 'normal', 18)
  s.text(320, 163, clock ? '× 10 / 20' : '↓ locked → 0', 'control', 15)
  s.output(clock ? 'clk_out' : 'cpu_rst_n', clock ? 96 : 144, 414, true)
  if (clock) s.output('locked', 190, 414, true)
  s.note = clock
    ? '设计频率 100 MHz → 50 MHz · 无电平采样'
    : 'locked 拉低时异步复位，时钟上升沿释放'
}
