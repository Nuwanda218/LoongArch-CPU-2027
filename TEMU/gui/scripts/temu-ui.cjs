/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type */
const { app } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const dir = path.join(__dirname, '../artifacts/gui-008')
fs.mkdirSync(dir, { recursive: true })
app.setPath('userData', fs.mkdtempSync(path.join(dir, 'profile-')))
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const errors = []
app.once('browser-window-created', (_, win) => {
  const wc = win.webContents
  win.setContentSize(1500, 960)
  wc.setBackgroundThrottling(false)
  win.on('show', () => win.hide())
  setTimeout(() => {
    console.error('UI timeout')
    app.exit(2)
  }, 125000)
  wc.on('console-message', (d) => {
    if (d.level === 'error') errors.push(d.message)
  })
  wc.once('did-finish-load', async () => {
    const js = (s) =>
      wc.executeJavaScript(
        "(()=>{const el=id=>document.querySelector('[data-testid=\"'+id+'\"]');" + s + '})()',
        true
      )
    const status = () => js('return el("statusbar")?.innerText')
    const wait = async (expr, timeout = 12000) => {
      const end = Date.now() + timeout
      while (Date.now() < end) {
        if (await js('return ' + expr)) return
        await delay(80)
      }
      throw Error(expr + ' timed out: ' + (await status()))
    }
    const click = async (id) => {
      await js('el("' + id + '").click()')
      await delay(100)
    }
    const choose = async (id, value) => {
      await js(
        'const e=el("' + id + '");e.value="' + value + '";e.dispatchEvent(new Event("change"))'
      )
    }
    const capture = async (name) => {
      console.log('capture', name)
      await delay(200)
      await wc.capturePage(undefined, { stayHidden: true })
      wc.invalidate()
      await delay(1100)
      fs.writeFileSync(
        path.join(dir, name + '.png'),
        (await wc.capturePage(undefined, { stayHidden: true })).toPNG()
      )
    }
    const command = async (s) => {
      await js(
        'const i=el("terminal-input");if(i.disabled)throw Error("disabled");i.value=' +
          JSON.stringify(s) +
          ';i.dispatchEvent(new Event("input"));i.form.requestSubmit()'
      )
      await delay(100)
    }
    const ready = async () =>
      wait('el("statusbar").innerText.includes("已连接")&&!el("reset-button").disabled', 55000)
    try {
      await wait('!!el("backend")')
      assert.match(await status(), /MOCK/)
      assert(await js('return !window.electron&&!window.require&&!!window.temu'))
      await click('step-button')
      assert.match(await status(), /1 \/ 9/)
      await choose('backend', 'temu')
      await wait('!!el("wsl-loongarch_sc/build/test_mem")', 45000)
      assert(await js('return !!el("target-list") && el("run-button").disabled'))
      await capture('targets')
      await click('wsl-loongarch_sc/src')
      await click('wsl-loongarch_sc/src/test_mem.S')
      await wait('!!el("code-wsl:loongarch_sc/src/test_mem.S")')
      assert.match(await js('return el("editor-area").innerText'), /lu12i.w/)
      await js(
        'el("wsl-loongarch_sc/src/logic.S")?.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))'
      )
      if (await js('return !!el("menu-load") && !el("load-loongarch_sc/src/logic.S")')) {
        assert(await js('return el("menu-load").disabled'))
      }
      await js('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))')
      await click('wsl-loongarch_sc/src')
      await click('refresh-tree')
      await choose('program', 'inst.bin')
      await click('load-target')
      await ready()
      const original = await js('return el("code-disasm").textContent')
      await click('reset-button')
      await ready()
      assert.equal(await js('return el("code-disasm").textContent'), original)
      assert.equal(await js('return el("program").value'), 'inst.bin')
      await capture('wsl-image')
      await js(
        'el("wsl-loongarch_sc/build/test_mem.asm").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))'
      )
      await click('set-target')
      assert.equal(await js('return el("program").value'), 'loongarch_sc/build/test_mem')
      assert(await js('return el("step-button").disabled && el("terminal-input").disabled'))
      await click('load-target')
      await ready()
      assert.equal(await js('return el("loaded-target").innerText.trim()'), 'test_mem')
      assert.match(await js('return el("code-disasm").innerText'), /15008004/)
      console.log(await status())
      assert.match(await status(), /0x80000000/)
      await capture('workbench')
      await click('wsl-Makefile')
      await wait('!!el("code-wsl:Makefile")')
      assert.match(await js('return el("code-wsl:Makefile").innerText'), /TEMU_TARGET/)
      assert.match(await status(), /80000000/)
      await click('wsl-loongarch_sc/build/test_mem.asm')
      await wait('!!el("code-disasm")')
      await choose('interval', '250')
      assert.equal(await js('return el("interval").value'), '250')
      await click('activity-debug')
      await js(
        'const i=el("watch-input");i.value="$a0";i.dispatchEvent(new Event("input"));i.form.requestSubmit()'
      )
      await wait('el("bottom-panel").innerText.includes("w $a0")')
      await ready()
      await click('activity-files')
      await click('run-button')
      await wait('el("statusbar").innerText.includes("监视点")')
      assert.match(await js('return el("register-4").innerText'), /80400000/)
      await command('d 1')
      await command('si 1')
      await ready()
      await click('step-button')
      await ready()
      assert.match(await status(), /8000000c/i)
      assert.match(await js('return el("code-disasm").querySelector(".last").textContent'), /st.w/)
      assert.match(
        await js('return el("code-disasm").querySelector(".next").textContent'),
        /8000000c/i
      )
      await click('activity-memory')
      await click('jump-data')
      await wait('el("memory-table").innerText.includes("80010000")')
      await click('activity-files')
      await click('last-access')
      await wait('el("memory-table").innerText.includes("00000123")')
      assert(await js('return !!el("memory-table").querySelector(".changed")'))
      await click('view-system')
      await wait('!!el("node-DATA")')
      await capture('system')
      await click('view-datapath')
      for (const stage of ['ID', 'EX', 'MEM', 'WB', 'IF', 'MEM']) await click('stage-' + stage)
      assert.match(await status(), /8000000c/i)
      await click('activity-cpu')
      await js('const i=el("module-filter");i.value="DMEM";i.dispatchEvent(new Event("input"))')
      assert.equal(
        await js('return document.querySelectorAll("[data-testid^=inspect-]").length'),
        1
      )
      await click('inspect-C_MEM_DMEM')
      await wait('!!el("module-inspector")')
      await capture('module')
      await click('module-ports')
      assert.match(await js('return el("module-inspector").innerText'), /23010000/)
      await capture('ports')
      await click('module-close')
      await click('activity-history')
      await click('history-1')
      assert.match(await js('return el("step-count").innerText'), /历史 1 \/ 3/)
      await click('activity-files')
      assert.match(await status(), /历史观察/)
      assert.match(await status(), /8000000c/i)
      await click('timeline-3')
      await click('run-button')
      await wait('el("step-count").innerText.trim() === "Steps 5"')
      await click('pause-button')
      await ready()
      const paused = await status()
      await delay(390)
      assert.equal(await status(), paused)
      console.log('paused', paused)
      await click('panel-terminal')
      await command('info r')
      await ready()
      await command('x 2 0x80400000')
      await ready()
      assert.match(await js('return el("bottom-panel").innerText'), /0x80400000: 0x00000123/)
      assert.doesNotMatch(await js('return el("bottom-panel").innerText'), /make_token/)
      await click('raw-output')
      assert.match(await js('return el("bottom-panel").innerText'), /make_token/)
      await click('raw-output')
      await capture('terminal')
      await ready()
      await click('run-button')
      await wait('el("statusbar").innerText.includes("已结束")')
      assert.match(await status(), /80000038/)
      assert.match(await js('return el("register-12").innerText'), /FFFFFF80/)
      await click('panel-trace')
      assert.equal(
        await js('return document.querySelectorAll("#panel-content tbody tr").length'),
        9
      )
      const writeRows = await js(
        'return [...document.querySelectorAll("#panel-content tbody tr")].map(r=>[...r.cells].map(c=>Number(c.textContent.replace(/^r/,""))))'
      )
      assert.deepEqual(
        writeRows,
        require('../docs/gui-008/test_mem.json').trace.map((t) => [t.pc, t.register, t.value])
      )
      await capture('trace')
      await click('reset-button')
      await ready()
      assert.match(await status(), /80000000/)
      assert.equal(
        await js('return document.querySelectorAll("#panel-content tbody tr").length'),
        0
      )
      await click('panel-terminal')
      const reference = require('../docs/gui-008/test_mem.json')
      for (const row of reference.steps) {
        await click('step-button')
        await ready()
        const cpu = await js(
          'return {pc:Number(document.querySelector(".pc-row code").textContent),registers:Array.from({length:32},(_,i)=>Number(el("register-"+i).querySelector("code").textContent))}'
        )
        assert.deepEqual(cpu, row.after)
      }
      console.log('All 14 GUI snapshots match raw Monitor')
      await click('reset-button')
      await ready()
      await command('c')
      await ready()
      assert.match(await status(), /80000038/)
      assert(await js('return !el("cpu-canvas")'))
      await command('q')
      await wait('!el("inspector")')
      await click('load-loongarch_sc/build/test_branch')
      await ready()
      await click('run-button')
      await wait('el("step-count").innerText.trim() === "Steps 4"')
      await click('pause-button')
      await ready()
      await click('panel-timeline')
      await click('timeline-4')
      assert.match(await js('return el("bottom-panel").innerText'), /80000020/)
      await click('stage-EX')
      await capture('branch')
      await choose('backend', 'mock')
      await wait('el("statusbar").innerText.includes("MOCK")')
      assert.deepEqual(errors, [])
      console.log('Electron real mode OK')
      app.exit(0)
    } catch (e) {
      console.error(e, errors, await js('return document.body.innerText.slice(-900)'))
      await capture('failure')
      app.exit(1)
    }
  })
})
require('../out/main/index.js')
