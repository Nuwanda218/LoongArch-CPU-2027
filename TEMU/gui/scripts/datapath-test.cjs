/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Node test harness */
const ts = require('typescript')
const { readFileSync } = require('node:fs')
const assert = require('node:assert/strict')
// Only this test process loads the renderer's pure TS modules directly.
require.extensions['.ts'] = (mod, path) => {
  const compiled = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  })
  mod._compile(compiled.outputText, path)
}
const { boxes, routes, pins, byBox } = require('../src/renderer/src/features/cpu/layout.ts')
const {
  components,
  connections,
  linkById,
  portById
} = require('../src/renderer/src/features/cpu/hardware.ts')
assert.deepEqual(boxes.map((x) => x.id).sort(), components.map((x) => x.id).sort())
assert.equal(portById.size, 300)
assert.deepEqual(new Set(pins.flatMap((p) => p.ids)), new Set(portById.keys()))
assert.deepEqual(routes.flatMap((r) => r.ids).sort(), connections.map((l) => l.id).sort())
const collisions = []
const segments = []
for (const r of routes) {
  const link = linkById.get(r.ids[0])
  for (const id of r.ids) {
    const member = linkById.get(id)
    for (const [key, [x, y]] of [
      ['source', r.start],
      ['target', r.end]
    ]) {
      assert.equal(member[key].component, link[key].component, id)
      const b = byBox.get(member[key].component)
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)
        collisions.push([id, key, b.id, x, y])
    }
  }
  let [x, y] = r.start
  for (const [, dir, num] of r.d.matchAll(/([HV])(\d+)/g)) {
    const nx = dir === 'H' ? +num : x,
      ny = dir === 'V' ? +num : y
    const axis = dir === 'H' ? y : x
    const lo = dir === 'H' ? Math.min(x, nx) : Math.min(y, ny)
    const hi = dir === 'H' ? Math.max(x, nx) : Math.max(y, ny)
    for (const s of segments) {
      if (
        s.dir === dir &&
        s.axis === axis &&
        s.lo < hi &&
        lo < s.hi &&
        (s.link.source.component !== link.source.component ||
          s.link.source.port !== link.source.port)
      )
        collisions.push([s.link.id, link.id, dir, axis])
    }
    segments.push({ dir, axis, lo, hi, link })
    for (const b of boxes) {
      if ([link.source.component, link.target.component].includes(b.id)) continue
      if (
        Math.max(x, nx) > b.x &&
        Math.min(x, nx) < b.x + b.w &&
        Math.max(y, ny) > b.y &&
        Math.min(y, ny) < b.y + b.h
      )
        collisions.push([link.id, b.id, x, y, nx, ny])
    }
    x = nx
    y = ny
  }
}
assert.deepEqual(collisions, [])

const { instructions } = require('../docs/cpu-architecture/instructions.json')
const { observe, describe, decode } = require('../src/renderer/src/mock/observation.ts')
const { events, hex, program, DATA, snapshots } = require('../src/renderer/src/mock/demo.ts')
const { project, scope } = require('../src/renderer/src/features/cpu/signals.ts')
const { linkId } = require('../src/renderer/src/features/cpu/hardware.ts')
const value = (frame, n) => frame.readings.get(linkId(n))?.value
const active = (frame, n, stage) => scope(frame, linkId(n), stage) === 'active'
for (const ins of instructions) {
  const word = Number(ins.encoding.canonical_word)
  assert.equal(decode(word)?.id, ins.id)
  const event = { ...events[0], word, write: undefined }
  const o = describe(event, snapshots[0], snapshots[1])
  const f = project(o)
  assert.equal(o.fields.map((field) => field.bits).join(''), word.toString(2).padStart(32, '0'))
  assert.equal(active(f, 141, 3), !!(ins.control.mem_write || ins.control.mem_read))
  assert.equal(active(f, 131, 2), !!ins.control.mem_write)
  assert.equal(active(f, 107, 2), !!ins.control.is_branch)
  assert.equal(value(f, 117), ins.control.alu_op)
}
assert.equal(observe(0).preview, true)
assert.equal(observe(0).event, observe(1).event)
assert.equal(program.length, 10)
for (const item of program) assert.equal(decode(item.word).mnemonic, item.asm.split(' ')[0])
for (const [i, event] of events.entries()) {
  const o = observe(i + 1)
  const f = project(o)
  assert.equal(o.before.pc, event.pc)
  assert.equal(o.after, snapshots[i + 1])
  assert.equal(value(f, 20), hex(o.after.pc))
  assert.equal(active(f, 159, 4), !!event.write)
  assert.equal(active(f, 141, 3), !!o.access)
  assert.equal(active(f, 156, 4), !!event.write && !o.access)
  assert.equal(active(f, 157, 4), !!o.access && !o.access.write)
  for (const n of [103, 104, 105, 109, 110, 111, 171]) assert.equal(value(f, n), undefined)
  for (const l of connections) {
    if (f.stages.has(l.id)) assert.ok(f.readings.has(l.id), event.asm + ' ' + l.id)
  }
  const frozen = JSON.stringify(snapshots)
  for (let stage = 0; stage < 5; stage++) for (const id of f.stages.keys()) scope(f, id, stage)
  assert.equal(JSON.stringify(snapshots), frozen)
}
const upper = project(observe(1))
assert.equal(value(upper, 74), hex(DATA))
assert.equal(scope(upper, 'C_ID_REGFILE', 1), 'used')
assert(!active(upper, 57, 1))
assert(!active(upper, 106, 2))
assert.equal(value(project(observe(2)), 113), hex(5))
const add = project(observe(4))
assert.equal(value(add, 106), hex(5))
assert.equal(value(add, 115), hex(3))
assert.equal(value(add, 130), hex(8))
assert(!add.stages.has('C_MEM_DMEM'))
const st = project(observe(5)),
  ld = project(observe(6))
assert.equal(value(st, 61), '15')
assert.equal(value(st, 131), hex(8))
assert.equal(value(st, 144), '0x08000000')
assert.equal(value(st, 141), '0')
assert.equal(value(st, 130), hex(DATA))
assert.equal(value(st, 143), '1')
assert(!st.stages.has('C_WB_MUX'))
assert.equal(value(ld, 145), '0x08000000')
assert.equal(value(ld, 149), hex(8))
assert.equal(value(ld, 158), '1')
assert.equal(value(ld, 160), '16')
assert.equal(value(ld, 159), hex(8))
assert(!active(ld, 144, 3))
const beq = observe(8),
  taken = project(beq)
assert.equal(value(taken, 28), '0x80000024')
assert.equal(value(taken, 29), '1')
assert(active(taken, 28, 2) && !taken.stages.has('C_EXE_ALU'))
const next = beq.event.pc + 4
const before = { ...beq.before, registers: [...beq.before.registers] }
before.registers[15] = 0
const fall = project(describe(beq.event, before, { ...before, pc: next }))
assert(!fall.stages.has('L028') && active(fall, 27, 0))
assert.equal(value(fall, 29), '0')
const invalid = project(
  describe({ ...beq.event, word: 0xffffffff }, before, { ...before, pc: next })
)
assert(!invalid.stages.has('C_EXE_ALU') && !invalid.stages.has('L159'))
assert.equal(value(invalid, 20), undefined)
const { moduleFrame, memoryRows } = require('../src/renderer/src/features/cpu/modules/model.ts')
const { diagram } = require('../src/renderer/src/features/cpu/modules/diagram.ts')
const frameFor = (id, index, stage = 2) => {
  const o = observe(index)
  return moduleFrame(id, o, project(o), stage)
}
const frozen = JSON.stringify(snapshots)
for (let pos = 0; pos <= events.length; pos++) {
  const o = observe(pos),
    f = project(o)
  for (const c of components)
    for (let stage = 0; stage < 5; stage++) {
      const m = moduleFrame(c.id, o, f, stage)
      assert.equal(m.ports.length, c.ports.length)
      for (const p of m.ports) {
        if (f.readings.has(p.id)) assert.equal(p.value, f.readings.get(p.id).value)
        assert.equal(p.mode, scope(f, p.id, stage))
      }
      const scene = diagram(m)
      assert(scene.paths.length && scene.labels.length)
      assert(!/undefined|NaN/.test(JSON.stringify([scene.labels, scene.paths, scene.note])), c.id)
    }
}
assert.equal(JSON.stringify(snapshots), frozen)
assert.equal(frameFor('C_EXE_ALU', 0).value('a'), '未用')
assert.equal(frameFor('C_EXE_ALU', 2).value('a'), hex(0))
assert.equal(frameFor('C_EXE_FWD_A', 4).value('sel'), '—')
assert.equal(frameFor('C_EXE_FWD_A', 4).selected, undefined)
assert.equal(frameFor('C_EXE_B_MUX', 4).selected, 'reg_value')
assert.equal(frameFor('C_EXE_B_MUX', 5).selected, 'imm_value')
assert.equal(frameFor('C_IF_NPC_MUX', 8).selected, 'br_target')
assert.equal(frameFor('C_IF_NPC_MUX', 4).selected, 'pc_plus4')
assert.equal(frameFor('C_WB_MUX', 5).selected, undefined)
assert.equal(frameFor('C_WB_MUX', 6).selected, 'load_value')
assert.equal(diagram(frameFor('C_EXE_ALU', 4)).note, '5 + 3 = 8')
assert.match(diagram(frameFor('C_ID_REGFILE', 4, 1)).note, /待写入/)
assert.match(diagram(frameFor('C_ID_REGFILE', 4, 4)).note, /记录已写回/)
assert.match(diagram(frameFor('C_ID_REGFILE', 0, 4)).note, /待写入/)
assert.equal(memoryRows(observe(5), false)[0].word, hex(0))
assert.equal(memoryRows(observe(6), false)[0].word, hex(8))
assert.equal(memoryRows(observe(6), false)[1].word, '—')
console.log(
  'Verified 1650 module frames, port consistency, mux selection, ALU, memory and writeback'
)
console.log(
  'Verified 33 components, 300 ports, 174 links, geometry, 18 encodings, 10 words, 9 transitions, both BEQ outcomes and unknown opcode'
)
