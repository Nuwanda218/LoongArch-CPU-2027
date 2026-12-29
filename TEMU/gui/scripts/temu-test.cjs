/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type */
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  ts = require('typescript')
const testMem = require('./test-mem.cjs')
const root = __dirname + '/../'
require.extensions['.ts'] = (mod, path) => {
  const src = fs
    .readFileSync(path, 'utf8')
    .replace(
      "import launcher from './launch.py?raw'",
      'const launcher=' + JSON.stringify(fs.readFileSync(root + 'src/main/temu/launch.py', 'utf8'))
    )
  mod._compile(
    ts.transpileModule(src, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true
      }
    }).outputText,
    path
  )
}
const { Service, validate } = require('../src/main/temu/service.ts')
const { Transport, wslOptions } = require('../src/main/temu/transport.ts')
const p = require('../src/main/temu/parser.ts')
const sample = (name) =>
  fs.readFileSync(root + 'docs/gui-008/' + name + '.txt', 'utf8').replaceAll('\r', '')
const raw = sample('monitor')
const blocks = raw.split('(temu) ')
assert.equal(p.registers(blocks[3]).pc, 0x80000000)
assert.equal(p.registers(blocks.at(-3)).registers[12], 0xffffff80)
assert.deepEqual(p.words(blocks[4], 0x80000000, 3), [0x15008004, 0x03848c05, 0x29800085])
assert.throws(() => p.registers(blocks[3].slice(20)))
assert.throws(() => p.words(blocks[4], 0x80000000, 4))
assert.throws(() => p.words(blocks[7], 0xffffffff, 1))
assert.throws(() => p.trace('0x01'))
assert.equal(p.trace(sample('trace')).length, 9)
assert.match(sample('invalid'), /Assertion/)
assert(p.stopped(raw))
const firstTrap = 'temu: HIT GOOD TRAP at $pc = 0x80000000\n\n       0:   80 00 00 00'
assert.equal(p.assembly(firstTrap, 0x80000000, 0x80000000), 'TEMU TRAP')
assert.throws(() => p.assembly(firstTrap, 0x80000004, 0x80000000))
assert.throws(() => p.assembly(firstTrap, 0x80000000, 0x80000001))
assert.throws(() => p.assembly('0:   80 00 00 00', 0x80000000, 0x80000000))
assert(!p.stopped("Unknown command 'HIT GOOD TRAP'"))
let buf = '',
  n = 0
for (const char of raw) {
  buf += char
  if (p.complete(buf)) {
    n++
    buf = ''
  }
}
assert.equal(n, blocks.length - 1)
for (const text of ['si\nq', 'x 1000 0', 'bash', 'x -1 0', 'w (temu) '])
  assert.throws(() => validate({ action: 'command', text }))
assert.throws(() => validate({ action: 'open', program: '../bad' }))
console.log('Parser / IPC OK')
const { describeRecord, diagnose } = require('../src/renderer/src/mock/observation.ts')
const { project, signalSnapshot } = require('../src/renderer/src/features/cpu/signals.ts')
const { moduleFrame } = require('../src/renderer/src/features/cpu/modules/model.ts')
const { components } = require('../src/renderer/src/features/cpu/hardware.ts')
const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(8, '0')
function checkSignals(r, image) {
  const o = describeRecord(r, r.after, image),
    f = project(o)
  assert.equal(diagnose(o), undefined)
  assert.equal(f.readings.get('C_IF_PC.pc').value, hex(r.pc))
  assert(![...f.readings.values()].some((s) => s.origin === 'Mock'))
  for (const id of ['C_CTRL_HAZARD.pc_write_en', 'C_EXE_FWD_A.sel', 'C_PR_IFID.out_valid'])
    assert.equal(signalSnapshot(f, id, 2).origin, 'Unknown')
  for (const part of components)
    for (let stage = 0; stage < 5; stage++) moduleFrame(part.id, o, f, stage)
  if (r.access) {
    assert.equal(o.access.address, r.access.address)
    assert.equal(o.access.size, r.access.size)
    assert.equal(f.readings.get('C_EXE_ALU.result').value, hex(r.access.address))
  }
  if (r.pc === 0x80000008 && r.asm.startsWith('st.w')) {
    assert.equal(f.readings.get('C_MEM_DMEM.write_data').value, '0x23010000')
    assert.equal(o.access.value, 0x123)
  }
  if (r.pc === 0x80000024 && r.asm.startsWith('ld.b')) {
    assert.equal(r.access.address, 0x80010008)
    assert.equal(o.access.value, 0x7f)
  }
  if (r.pc === 0x80000030 && r.asm.startsWith('ld.b')) {
    assert.equal(r.access.address, 0x80010009)
    assert.equal(o.access.value, 0xffffff80)
  }
  if (r.asm.startsWith('sll.w')) assert.equal(o.result, 0x918)
  if (o.branch) assert.equal(o.branch.taken, r.nextPc !== r.pc + 4)
}
const service = new Service(console.log)
const request = (action, extra) => service.request({ action, ...extra })
const cmd = (text) => request('command', { text })
const target = (name) => 'loongarch_sc/build/' + name
async function compare(program) {
  const ref = new Transport(target(program), console.log)
  try {
    const [start] = await Promise.all([request('open', { program: target(program) }), ref.start()])
    const cpu = async () => {
      const rows = (await ref.send('info r'))
        .trim()
        .split('\n')
        .map((row) => Number(row.split(/\s+/)[1]))
      assert.equal(rows.length, 33)
      return { pc: rows.pop(), registers: rows }
    }
    assert.deepEqual(start.cpu, await cpu())
    const trace = [],
      steps = []
    let u = start
    while (!u.ended) {
      assert(steps.length < 50)
      const [next, out] = await Promise.all([request('step'), ref.send('si 1')])
      assert.deepEqual(next.record.before, u.cpu)
      assert.deepEqual(next.cpu, await cpu())
      assert.equal(next.ended, out.includes('HIT GOOD TRAP'))
      assert.equal(next.warning, undefined)
      const a = next.record.access
      if (a) {
        const address = a.size === 1 ? (a.address & ~3) >>> 0 : a.address
        const expected = Number(
          (await ref.send('x 1 0x' + address.toString(16))).trim().split(' ').at(-1)
        )
        assert.equal(a.after, expected)
        assert.deepEqual(await request('memory', { address, count: 1 }), [expected])
      }
      checkSignals(next.record, start.image.instructions)
      trace.push(...next.trace)
      steps.push(next.record)
      u = next
    }
    assert.deepEqual(trace, await ref.delta())
    if (program === 'test_mem') assert.deepEqual(trace, testMem.trace)
    console.log(
      program,
      steps.length,
      trace.length,
      u.cpu.pc.toString(16),
      steps.map((s) => s.asm.split(' ')[0]).join(' ')
    )
    return { program, steps, trace }
  } finally {
    await ref.close(true)
  }
}
async function test() {
  const tree = await request('tree')
  const targets = tree.entries.filter((e) => e.kind === 'elf').map((e) => e.path)
  console.log('Workspace', tree.root)
  assert(!tree.entries.some((entry) => entry.path.split('/')[0] === 'gui'))
  console.log('ELF', targets)
  assert(targets.includes(target('test_mem')))
  const raw = await request('open', { program: 'inst.bin' })
  assert(raw.image.dataPath.endsWith('/data.bin'))
  assert(
    (await request('read', { path: 'loongarch_sc/build/test_mem.asm' })).text.includes('80000000')
  )
  await assert.rejects(request('read', { path: 'missing-file' }))
  assert.equal((await cmd('info r')).cpu.pc, 0x80000000)
  console.log('Tree, binary, independent read OK', raw.image.name)
  const data = []
  for (const program of ['test_mem', 'test_branch', 'test_i12', 'test_r3', 'test_pca'])
    data.push(await compare(program))
  fs.mkdirSync(root + 'artifacts/gui-008', { recursive: true })
  fs.writeFileSync(root + 'artifacts/gui-008/steps.json', JSON.stringify(data, null, 2))
  await request('close')
  await request('open', { program: target('test_mem') })
  assert.match((await cmd('si 0')).output, /Usage/)
  assert.match((await cmd('x 1 0xffffffff')).output, /invalid memory range/)
  assert.match((await cmd('p 1/0')).output, /division by zero/)
  await cmd('w $a0')
  const [one, query] = await Promise.all([cmd('si'), cmd('info r')])
  assert.equal(one.record.result, 'watchpoint')
  assert.equal(query.cpu.registers[4], 0x80010000)
  await cmd('d 1')
  const end = await cmd('c')
  assert(end.ended && end.gap && !end.record)
  assert.equal(end.trace.length, 8)
  console.log('watch / queue / native c / reconnect OK')
  await request('close')
  const { execFileSync } = require('node:child_process')
  const path = require('node:path')
  const fixture = fs.mkdtempSync(path.join(root, 'artifacts/gui-008/invalid test-'))
  const repo = process.env.TEMU_REPO
  const binary = path.join(fixture, 'TEMU', 'build', 'temu')
  fs.mkdirSync(path.dirname(binary), { recursive: true })
  const linux = execFileSync(path.join(process.env.SystemRoot, 'System32', 'wsl.exe'), [
    ...wslOptions(),
    '/bin/cat',
    tree.root + '/build/temu'
  ])
  fs.writeFileSync(binary, linux)
  fs.writeFileSync(path.join(fixture, 'TEMU', 'inst.bin'), Buffer.alloc(4, 255))
  fs.writeFileSync(path.join(fixture, 'TEMU', 'data.bin'), '')
  try {
    process.env.TEMU_REPO = fixture
    await request('open', { program: 'inst.bin' })
    await assert.rejects(
      request('step'),
      (e) => /invalid opcode|Assertion/.test(e.message) && !e.message.includes('超时')
    )
    // Only the test-owned folder is used. One valid test_pca word followed by trap.
    fs.writeFileSync(path.join(fixture, 'TEMU', 'inst.bin'), Buffer.from('2400001400000080', 'hex'))
    const start = await request('open', { program: 'inst.bin' })
    assert.equal(start.image.source, '')
    assert.equal((await request('step')).cpu.registers[4], 4096)
    assert((await request('step')).ended)
    await request('close')
    const folder = path.join(fixture, 'TEMU', '新程序 01')
    fs.mkdirSync(folder)
    const custom = '新程序 01/inst.bin'
    const exists = async () => (await request('tree')).entries.some((e) => e.target === custom)
    assert.equal(await exists(), false)
    fs.writeFileSync(path.join(folder, 'inst.bin'), Buffer.from('00000080', 'hex'))
    fs.writeFileSync(path.join(folder, 'data.bin'), '')
    fs.writeFileSync(path.join(folder, 'run.asm'), '80000000: 80000000 trap\n')
    assert.equal(await exists(), true)
    const customStart = await request('open', { program: custom })
    assert.equal(customStart.image.listingPath, '新程序 01/run.asm')
    assert((await request('step')).ended)
    await request('close')
    fs.unlinkSync(path.join(folder, 'data.bin'))
    assert.equal(await exists(), false)
    console.log('Dynamic WSL tree / new target / paired ASM / deletion OK')
  } finally {
    if (repo) process.env.TEMU_REPO = repo
    else delete process.env.TEMU_REPO
  }
  await request('open', { program: target('test_pca') })
  assert.equal((await request('step')).cpu.pc, 0x80000004)
  console.log('Windows path / invalid opcode / raw bin / reconnect OK')
  // Withhold one real response to exercise the deadline without running a guest loop.
  const stream = service.io.child.stdout
  stream.pause()
  const resume = setTimeout(() => stream.resume(), 16000)
  try {
    await assert.rejects(cmd('info r'), /等待响应超时/)
    assert.equal(service.io, undefined)
  } finally {
    clearTimeout(resume)
    stream.resume()
  }
  console.log('15s response timeout / disposal OK')
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => service.dispose())
