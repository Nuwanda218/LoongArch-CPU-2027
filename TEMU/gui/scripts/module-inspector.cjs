/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Electron test entry */
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { components } = require('../docs/cpu-architecture/components.json')
const output = join(__dirname, '../artifacts/module-inspector')
mkdirSync(output, { recursive: true })
// Keep test Chromium storage separate from the running workbench.
app.setPath('userData', join(output, 'profile'))
app.disableHardwareAcceleration()
const wait = (n = 90) => new Promise((resolve) => setTimeout(resolve, n))
const errors = [],
  screens = [],
  overlap = []
let win
const run = (fn, ...args) =>
  win.webContents.executeJavaScript(
    '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
    true
  )
const click = async (id) => {
  await run((key) => {
    const el = document.querySelector('[data-testid="' + key + '"]')
    if (!el) throw new Error(key)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
  }, id)
  await wait(30)
}
const inspect = (id) => click('node-C_' + id)
const capture = async (name) => {
  await wait(125)
  const frame = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('paint timeout')), 5000)
    win.webContents.once('paint', (_, dirty, image) => {
      clearTimeout(timer)
      resolve(image)
    })
    win.webContents.invalidate()
  })
  writeFileSync(join(output, name + '.png'), frame.toPNG())
  screens.push(name)
}
const area = (selector) =>
  run((sel) => document.querySelector(sel)?.getBoundingClientRect().toJSON(), selector)
const dialog = '.module-window'
const content = () => run(() => document.querySelector('.module-window').innerText)
const drag = async (sel, dx, dy) => {
  const box = await area(sel)
  const x = Math.round(box.left + box.width / 2),
    y = Math.round(box.top + box.height / 2)
  for (const [type, a, b] of [
    ['mouseMove', x, y],
    ['mouseDown', x, y],
    ['mouseMove', x + dx, y + dy],
    ['mouseUp', x + dx, y + dy]
  ]) {
    win.webContents.sendInputEvent({
      type,
      x: a,
      y: b,
      button: 'left',
      clickCount: 1,
      modifiers: type === 'mouseMove' && a !== x ? ['leftButtonDown'] : []
    })
    await wait(55)
  }
}
async function audit() {
  const issues = await run(() => {
    const svg = document.querySelector('.module-plot svg')
    const view = svg.viewBox.baseVal
    const labels = [...svg.querySelectorAll('text')].map((e) => ({
      r: e.getBBox(),
      t: e.lastChild.textContent.trim()
    }))
    const issues = []
    for (const [i, { r, t }] of labels.entries()) {
      if (r.x < 0 || r.y < 0 || r.x + r.width > view.width || r.y + r.height > view.height)
        issues.push(t)
      for (const b of labels.slice(i + 1)) {
        const q = b.r
        if (
          Math.min(q.x + q.width, r.x + r.width) - Math.max(q.x, r.x) > 1 &&
          Math.min(q.y + q.height, r.y + r.height) - Math.max(q.y, r.y) > 2
        )
          issues.push([t, b.t])
      }
    }
    return issues
  })
  if (issues.length)
    overlap.push([await run(() => document.querySelector('.module-window').dataset.module), issues])
}
app.whenReady().then(async () => {
  try {
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      show: false,
      webPreferences: { offscreen: true, contextIsolation: true, sandbox: false }
    })
    win.webContents.on('console-message', (d) => {
      if (d.level === 'error') errors.push(d.message)
    })
    await win.loadFile(join(__dirname, '../out/renderer/index.html'))
    await wait(400)
    for (let i = 0; i < 4; i++) await click('step-button')
    await click('stage-EX')
    for (const c of components) {
      const selector = '[data-testid=node-' + c.id + ']'
      const r = await area(selector)
      await run(
        (sel) =>
          document.querySelector(sel).dispatchEvent(new MouseEvent('mousemove', { bubbles: true })),
        selector
      )
      await wait(320)
      const box = await area('.port-hover')
      assert.equal(await run(() => document.querySelectorAll('.port-hover th').length), 4)
      assert(box && box.width > 0, c.id + ' hover')
      assert(
        box.right <= 1441 && box.bottom <= 901 && box.left >= 0 && box.top >= 0,
        c.id + ' within viewport'
      )
      assert(
        box.left >= r.right || box.right <= r.left || box.bottom <= r.top || box.top >= r.bottom,
        c.id + ' clear'
      )
      const rows = await run(() =>
        [...document.querySelectorAll('.port-hover tbody tr')].map((tr) => tr.dataset.port)
      )
      assert.deepEqual(
        rows,
        c.ports
          .slice()
          .sort((a, b) => a.direction.localeCompare(b.direction))
          .map((p) => p.id)
      )
      if (c.id === 'C_EXE_ALU') await capture('hover')
      if (c.id === 'C_IF_PC') {
        await run(
          (sel) => document.querySelector(sel).dispatchEvent(new MouseEvent('mouseleave')),
          selector
        )
        await wait(220)
        assert(!(await area('.port-hover')))
      }
      if (c.id === 'C_PR_IDEXE')
        assert(
          await run(() => {
            const el = document.querySelector('.port-hover .rows')
            el.scrollTop = 150
            return el.scrollTop > 0
          })
        )
      await click('node-' + c.id)
      assert(
        await run(
          (id) =>
            !document.querySelector('.port-hover') &&
            document.querySelectorAll('.module-window').length === 1 &&
            document.querySelector('.module-window').dataset.module === id,
          c.id
        ),
        c.id + ' open'
      )
      await audit()
      await click('module-close')
    }
    console.log('33 hover tables, placement, 300 ports and 33 windows verified')
    await inspect('EXE_ALU')
    assert.match(await content(), /5 \+ 3 = 8/)
    await capture('alu')
    const a = await area(dialog)
    await drag('.module-title', 46, 37)
    const b = await area(dialog)
    assert(b.x !== a.x && b.y !== a.y, 'drag ' + JSON.stringify([a, b]))
    await drag('.grip', -66, 40)
    const d = await area(dialog)
    assert(
      d.width < b.width && d.height > b.height,
      'resize ' + JSON.stringify([a, b, d, await area('.grip')])
    )
    await click('module-max')
    assert((await area(dialog)).width > d.width)
    await click('module-max')
    assert.deepEqual(await area(dialog), d)
    await click('module-ports')
    assert.equal(
      await run(
        () => document.querySelector('[data-port="C_EXE_ALU.result"] td:nth-child(4)').textContent
      ),
      '0x00000008'
    )
    await click('module-ports')
    await click('module-close')
    await click('maximize-cpu')
    await inspect('EXE_B_MUX')
    await capture('mux')
    await inspect('ID_REGFILE')
    await click('stage-WB')
    await capture('regfile')
    assert.match(await content(), /记录已写回/)
    await run(() => document.querySelector('.phases button:nth-child(2)').click())
    assert(
      await run(
        () =>
          document.querySelector('[data-testid=stage-ID]').getAttribute('aria-pressed') === 'true'
      )
    )
    assert.match(await content(), /待写入/)
    await inspect('ID_DECODE')
    await capture('decoder')
    await inspect('ID_FIELD')
    await capture('fields')
    await inspect('ID_CTRL')
    await capture('control')
    await inspect('PR_IDEXE')
    await capture('pipeline')
    await click('step-button')
    await click('stage-MEM')
    await inspect('MEM_DMEM')
    await capture('store')
    await click('step-button')
    assert.match(await content(), /ld.w/)
    await click('stage-MEM')
    await inspect('MEM_BYTE_LANE')
    await capture('load')
    await click('step-button')
    await click('step-button')
    await click('stage-EX')
    await inspect('EXE_BRCMP')
    await capture('branch')
    await inspect('IF_NPC_MUX')
    assert.match(await content(), /br_target/)
    await capture('npc')
    await click('reset-button')
    await inspect('ID_IMMGEN')
    await click('stage-ID')
    await capture('imm')
    await inspect('EXE_ALU')
    assert.match(await content(), /首条预览/)
    await click('stage-EX')
    await capture('pass-b')
    await click('run-button')
    await wait(780)
    await click('pause-button')
    const txt = await content()
    assert.match(txt, /记录 1/)
    await wait(720)
    assert.equal(await content(), txt)
    await click('step-button')
    assert.match(await content(), /addi.w/)
    await click('stage-EX')
    await click('maximize-cpu')
    for (const [w, h] of [
      [1024, 700],
      [800, 500]
    ]) {
      win.setContentSize(w, h)
      await wait(200)
      const rect = await area(dialog)
      assert(rect.left >= 0 && rect.top >= 67 && rect.right <= w + 1 && rect.bottom <= h + 1)
      await audit()
      await capture('small-' + w)
    }
    await click('module-close')
    assert(!(await area(dialog)))
    assert.deepEqual(errors, [])
    assert.deepEqual(overlap, [])
    console.log('Module Inspector checks passed', screens.length, 'frames')
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  } finally {
    writeFileSync(
      join(output, 'check.json'),
      JSON.stringify({ screens, errors, overlap, passed: !process.exitCode }, null, 2)
    )
    app.exit(process.exitCode || 0)
  }
})
