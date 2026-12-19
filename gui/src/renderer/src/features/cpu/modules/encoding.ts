import { hex } from '../../../mock/demo'
import type { Scene, Tone } from './scene'

export function decodeFields(s: Scene): void {
  const { id, o, port, value } = s.f
  const decode = id === 'C_ID_DECODE'
  s.text(32, 25, 'inst  ' + hex(o.event.word), 'value', 16, 'start')
  s.text(608, 25, o.format, 'normal', 15, 'end')
  let x = 32
  for (const f of o.fields) {
    const width = f.width * 18
    const mid = x + width / 2
    const code = f.key === 'opcode' || f.key === 'word'
    const tone: Tone = code ? 'control' : f.key.startsWith('r') ? 'data' : 'value'
    s.text(mid, 58, '[' + f.range + ']', 'muted', 13)
    s.box(x, 75, width, 60, tone)
    s.text(mid, 92, f.key, tone, 15)
    s.text(mid, 116, f.bits, 'normal', 15)
    if (decode) {
      if (code) s.wire('M' + mid + ' 135V184', o.spec ? 'control' : 'muted')
      else s.text(mid, 154, f.value, tone)
    } else {
      const name = f.key.endsWith('12') ? 'imm12' : f.key === 'si20' ? 'imm20' : f.key
      if (!code) {
        const p = port(name)
        s.wire('M' + mid + ' 135V191', s.path(name))
        s.text(mid, 209, p.name, 'normal', 14, 'middle', p.hint, p.id)
        s.text(mid, 236, f.value, 'value', 15, 'middle', p.hint, p.id)
      } else {
        const count = f.width === 17 ? 3 : f.width === 10 ? 2 : 1
        for (let i = 0; i < count; i++) {
          const p = port('op' + (i + 1))
          const cx = x + ((i + 0.5) * width) / count
          s.wire('M' + cx + ' 135V191', s.path(p.name, true))
          s.text(cx, 209, p.name, 'control', 14, 'middle', p.hint, p.id)
          s.text(cx, 236, p.value, 'value', 15, 'middle', p.hint, p.id)
        }
      }
    }
    x += width
  }
  if (decode) {
    const pin = o.spec ? 'is_' + o.spec.id : ''
    s.box(32, 184, 317, 66)
    s.text(
      190,
      204,
      'op1  ' + value('op1') + '   op2  ' + value('op2') + '   op3  ' + value('op3'),
      'control'
    )
    s.text(190, 231, o.spec ? 'mask  ' + o.spec.encoding.mask : '未知编码', 'muted')
    s.wire('M349 217H406', pin ? 'control' : 'muted')
    s.box(406, 191, 202, 52, pin ? 'control' : 'plain')
    s.text(
      507,
      217,
      pin ? pin + ' = ' + value(pin) : '—',
      'normal',
      15,
      'middle',
      pin ? port(pin).hint : '',
      pin
    )
    s.note = o.spec
      ? o.spec.mnemonic.toUpperCase() + '   ·   (inst & mask) = ' + o.spec.encoding.match
      : '没有可确认的译码结果'
  } else s.note = 'op1 [31:26]    op2 [25:22]    op3 [21:15]   ·   端口表含重叠切片'
}

export function immediate(s: Scene): void {
  const { o, value, port } = s.f
  const select = value('imm_sel')
  const upper = select === '2',
    signed = select === '1'
  const raw = upper ? 'imm20' : 'imm12'
  const width = upper ? 20 : 12
  const x = upper ? 32 : 392
  const extra = upper ? 392 : 32
  const bits = Number(value(raw)).toString(2).padStart(width, '0')
  const enabled = o.imm !== undefined
  const fill = signed ? bits[0] : '0'
  s.text(32, 24, 'imm_sel   ' + select, 'control', 15, 'start', port('imm_sel').hint, 'imm_sel')
  s.text(
    608,
    24,
    enabled ? (upper ? '高位拼接' : signed ? '符号扩展' : '零扩展') : '未用',
    'normal',
    15,
    'end'
  )
  if (!enabled) {
    s.input('imm12', 96)
    s.input('imm20', 196)
    s.shape('M226 62L414 104V188L226 230Z')
    s.text(320, 146, 'ImmGen')
    s.output('imm32', 146)
    s.note = '本条指令不使用立即数生成器'
    return
  }
  const mid = x + 9 * width,
    other = extra + 9 * (32 - width)
  s.text(
    mid,
    57,
    raw + (upper ? '  [24:5]' : '  [21:10]'),
    'normal',
    14,
    'middle',
    port(raw).hint,
    raw
  )
  s.box(x, 76, width * 18, 38, 'data')
  s.text(mid, 95, bits, 'data', 18)
  s.wire('M' + mid + ' 114V173', 'data')
  s.text(other, 95, upper ? '12 × 0' : signed ? '20 × imm12[11]' : '20 × 0', 'control', 15)
  s.wire('M' + other + ' 114V173', 'control')
  s.box(extra, 173, (32 - width) * 18, 42, 'control')
  s.box(x, 173, width * 18, 42, 'data')
  s.text(other, 194, fill!.repeat(32 - width), 'control', 18)
  s.text(mid, 194, bits, 'data', 18)
  s.text(320, 248, 'imm32   ' + value('imm32'), 'value', 17, 'middle', port('imm32').hint, 'imm32')
  s.note = upper
    ? 'imm20 << 12   →   ' + value('imm32')
    : (signed ? 'SignExt' : 'ZeroExt') + '(' + raw + ')   →   ' + o.imm
}
