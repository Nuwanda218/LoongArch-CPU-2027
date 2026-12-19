import type { ModuleFrame } from './model'

export type Tone = 'data' | 'control' | 'muted' | 'address' | 'value' | 'normal' | 'plain'
type Anchor = 'start' | 'middle' | 'end'

// Logical units. The SVG viewport scales every glyph and wire together.
export class Scene {
  height = 278
  note = ''
  paths: { d: string; tone: Tone; solid: boolean; arrow: boolean }[] = []
  labels: {
    x: number
    y: number
    text: string
    tone: Tone
    size: number
    anchor: Anchor
    hint: string
    pin: string
  }[] = []
  constructor(readonly f: ModuleFrame) {}
  text(
    x: number,
    y: number,
    text: string,
    tone: Tone = 'normal',
    size = 14,
    anchor: Anchor = 'middle',
    hint = '',
    pin = ''
  ): void {
    this.labels.push({ x, y, text, tone, size, anchor, hint, pin })
  }
  shape(d: string, tone: Tone = 'plain'): void {
    this.paths.push({ d, tone, solid: true, arrow: false })
  }
  box(x: number, y: number, w: number, h: number, tone: Tone = 'plain'): void {
    this.shape('M' + x + ' ' + y + 'h' + w + 'v' + h + 'h-' + w + 'Z', tone)
  }
  wire(d: string, tone: Tone = 'muted', arrow = true): void {
    this.paths.push({ d, tone, solid: false, arrow })
  }
  path(name: string, control = false): Tone {
    return this.f.port(name).mode === 'idle' ? 'muted' : control ? 'control' : 'data'
  }
  pin(name: string, x: number, y: number, anchor: Anchor = 'middle', control = false): void {
    const p = this.f.port(name)
    const tone = control ? 'control' : /pc|addr|target/.test(name) ? 'address' : 'value'
    this.text(x, y - 11, name, control ? 'control' : 'normal', 13, anchor, p.hint, p.id)
    this.text(x, y + 10, p.value, p.origin === '未知' ? 'muted' : tone, 16, anchor, p.hint, p.id)
  }
  // External ports terminate at the edges of the internal logic.
  input(name: string, y: number, end = 226, control = false): void {
    this.pin(name, 32, y, 'start', control)
    this.wire('M146 ' + y + 'H' + end, this.path(name, control))
  }
  output(name: string, y: number, start = 414, control = false): void {
    this.pin(name, 608, y, 'end', control)
    this.wire('M' + start + ' ' + y + 'H494', this.path(name, control))
  }
  control(name: string, end: number, x = 320): void {
    this.text(
      x,
      21,
      name + '  ' + this.f.value(name),
      'control',
      14,
      'middle',
      this.f.port(name).hint,
      this.f.port(name).id
    )
    this.wire('M' + x + ' 34V' + end, this.path(name, true))
  }
}
