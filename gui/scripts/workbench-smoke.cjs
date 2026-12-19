/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Electron test entry is CommonJS JavaScript. */
/* Run after npm run build: node_modules/electron/dist/electron.exe scripts/workbench-smoke.cjs */
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
// Software offscreen frames keep screenshots independent of desktop GPU state.
app.disableHardwareAcceleration()

const output = join(__dirname, '../artifacts/gui-006', process.env.GUI_DEV_URL ? 'dev' : '.')
mkdirSync(output, { recursive: true })
const report = { checks: [], errors: [], sizes: [] }
let win
const check = (name, condition) => {
  assert.ok(condition, name)
  report.checks.push(name)
}
const evaluate = (fn) => win.webContents.executeJavaScript(`(${fn.toString()})()`, true)
const settle = () => new Promise((resolve) => setTimeout(resolve, 180))
const captureFrame = (name) =>
  new Promise((resolve, reject) => {
    const finish = (_event, _dirty, frame) => {
      clearTimeout(timeout)
      writeFileSync(join(output, name), frame.toPNG())
      resolve()
    }
    const timeout = setTimeout(() => {
      win.webContents.removeListener('paint', finish)
      reject(new Error('Timed out waiting for an offscreen paint frame'))
    }, 5000)
    win.webContents.once('paint', finish)
    win.webContents.invalidate()
  })

app.whenReady().then(async () => {
  try {
    win = new BrowserWindow({
      show: false,
      width: 1440,
      height: 900,
      webPreferences: { sandbox: false, contextIsolation: true, offscreen: true }
    })
    win.webContents.on('console-message', (details) => {
      if (details.level === 'error') report.errors.push(details.message)
    })
    win.webContents.on('render-process-gone', (_event, details) =>
      report.errors.push(JSON.stringify(details))
    )
    if (process.env.GUI_DEV_URL) {
      const url = new URL(process.env.GUI_DEV_URL)
      assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
      await win.loadURL(url.href)
    } else await win.loadFile(join(__dirname, '../out/renderer/index.html'))
    await settle()
    check(
      'Workbench landmark is rendered',
      await evaluate(() => !!document.querySelector('[data-testid="workbench"]'))
    )
    check(
      'VSCode Elements is registered',
      await evaluate(() => !!customElements.get('vscode-button'))
    )
    check(
      'Mock boundary is visible',
      await evaluate(() => document.body.textContent.includes('MOCK'))
    )
    for (const [width, height] of [
      [1440, 900],
      [1200, 760],
      [900, 640],
      [800, 500]
    ]) {
      win.setContentSize(width, height)
      await settle()
      const geometry = await evaluate(() => {
        const ids = [
          'titlebar',
          'activitybar',
          'explorer',
          'debug-toolbar',
          'workspace',
          'editor-area',
          'cpu-canvas',
          'inspector',
          'bottom-panel',
          'statusbar'
        ]
        return {
          width: innerWidth,
          height: innerHeight,
          rootOverflow:
            document.documentElement.scrollWidth > innerWidth ||
            document.documentElement.scrollHeight > innerHeight,
          regions: ids.map((id) => {
            const node = document.querySelector(`[data-testid="${id}"]`)
            if (!node) return { id, missing: true }
            const r = node.getBoundingClientRect()
            return {
              id,
              x: r.x,
              y: r.y,
              width: r.width,
              height: r.height,
              right: r.right,
              bottom: r.bottom
            }
          })
        }
      })
      report.sizes.push(geometry)
      check(`${width}x${height}: no document overflow`, !geometry.rootOverflow)
      check(
        `${width}x${height}: all regions fit viewport`,
        geometry.regions.every(
          (r) =>
            !r.missing &&
            r.width > 0 &&
            r.height > 0 &&
            r.x >= -1 &&
            r.y >= -1 &&
            r.right <= width + 1 &&
            r.bottom <= height + 1
        )
      )
      await captureFrame(`workbench-${width}x${height}.png`)
    }
    win.setContentSize(1440, 900)
    await settle()
    await evaluate(() => document.querySelector('[data-testid="step-button"]').click())
    await settle()
    check(
      'Step advances the shared mock session',
      await evaluate(() =>
        document.querySelector('[data-testid="step-count"]').textContent.includes('1')
      )
    )
    await evaluate(() => document.querySelector('[data-testid="reset-button"]').click())
    await settle()
    check(
      'Reset restores the initial session',
      await evaluate(() =>
        document.querySelector('[data-testid="step-count"]').textContent.includes('0')
      )
    )
    await evaluate(() => document.querySelector('[data-testid="toggle-explorer"]').click())
    await settle()
    check(
      'Explorer collapses without leaving a blank column',
      await evaluate(
        () =>
          !document.querySelector('[data-testid="explorer"]') &&
          document.querySelector('[data-testid="debug-toolbar"]').getBoundingClientRect().x < 60
      )
    )
    await evaluate(() => document.querySelector('[data-testid="toggle-explorer"]').click())
    await settle()
    await evaluate(() => document.querySelector('[data-testid="panel-memory"]').click())
    await settle()
    check(
      'Memory tab displays sample memory',
      await evaluate(() => !!document.querySelector('[data-testid="memory-table"]'))
    )
    await evaluate(() => document.querySelector('[data-testid="panel-terminal"]').click())
    await settle()
    await evaluate(() => {
      const input = document.querySelector('[data-testid="terminal-input"]')
      input.value = 'si 2'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await settle()
    check(
      'Terminal uses the same mock session as the toolbar',
      await evaluate(() =>
        document.querySelector('[data-testid="step-count"]').textContent.includes('2')
      )
    )
    await evaluate(() => document.querySelector('[data-testid="close-asm"]').click())
    await settle()
    check(
      'A source pane closes',
      await evaluate(() => !document.querySelector('[data-file-id="asm"]'))
    )
    await evaluate(() =>
      document
        .querySelector('[data-testid="file-asm"]')
        .shadowRoot.querySelector('[part="wrapper"]')
        .click()
    )
    await settle()
    check(
      'The real Elements tree event reopens the source',
      await evaluate(() => !!document.querySelector('[data-file-id="asm"]'))
    )
    await evaluate(() => document.querySelector('[data-testid="stage-EX"]').click())
    await settle()
    check(
      'Stage replay does not commit an instruction',
      await evaluate(() =>
        document.querySelector('[data-testid="step-count"]').textContent.includes('2')
      )
    )
    await evaluate(() =>
      document
        .querySelector('[data-testid="node-C_EXE_ALU"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await settle()
    check(
      'CPU selection opens a non-modal Module Inspector',
      await evaluate(() =>
        document
          .querySelector('[data-testid="module-inspector"]')
          .textContent.includes('算术逻辑单元')
      )
    )
    await evaluate(() => {
      for (let i = 0; i < 8; i++) document.querySelector('[title="放大画布"]').click()
    })
    await settle()
    check(
      'Zoomed CPU remains accessible by local scrolling',
      await evaluate(() => {
        const el = document.querySelector('.canvas-viewport')
        return el.scrollWidth > el.clientWidth && getComputedStyle(el).overflow === 'auto'
      })
    )
    await evaluate(() => document.querySelector('[title="适合画布"]').click())
    await evaluate(() => document.querySelector('[data-testid="maximize-cpu"]').click())
    await settle()
    check(
      'CPU can maximize without a leftover grid column',
      await evaluate(
        () =>
          !document.querySelector('[data-testid="editor-area"]') &&
          !document.querySelector('[data-testid="inspector"]')
      )
    )
    await evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    )
    await settle()
    check(
      'Escape restores the workspace',
      await evaluate(
        () =>
          !!document.querySelector('[data-testid="editor-area"]') &&
          !!document.querySelector('[data-testid="inspector"]')
      )
    )
    const oldWidth = await evaluate(
      () => document.querySelector('[data-testid="explorer"]').clientWidth
    )
    await evaluate(() =>
      document
        .querySelector('[aria-label="调整资源管理器宽度"]')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    )
    await settle()
    check(
      'Resize separators support the keyboard',
      (await evaluate(() => document.querySelector('[data-testid="explorer"]').clientWidth)) >
        oldWidth
    )
    await evaluate(() => document.querySelector('[data-testid="run-button"]').click())
    await new Promise((resolve) => setTimeout(resolve, 740))
    await evaluate(() => document.querySelector('[data-testid="pause-button"]').click())
    await settle()
    const paused = await evaluate(
      () => document.querySelector('[data-testid="step-count"]').textContent
    )
    await new Promise((resolve) => setTimeout(resolve, 740))
    check(
      'Pause stops playback',
      (await evaluate(() => document.querySelector('[data-testid="step-count"]').textContent)) ===
        paused && !paused.includes('Steps 2 /')
    )
    await evaluate(() => {
      const input = document.querySelector('[data-testid="terminal-input"]')
      input.value = 'si 100'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await settle()
    check(
      'End of fixture is bounded and r0 remains zero',
      await evaluate(
        () =>
          document.querySelector('[data-testid="step-count"]').textContent.includes('9 / 9') &&
          document
            .querySelector('[data-testid="register-0"]')
            ?.textContent.includes('0x00000000') !== false
      )
    )
    await evaluate(() => document.querySelector('[data-testid="module-close"]').click())
    await settle()
    check(
      'Registers reflect the shared fixture',
      await evaluate(
        () =>
          document
            .querySelector('[data-testid="register-15"]')
            .textContent.includes('0x00000008') &&
          document.querySelector('[data-testid="register-0"]').textContent.includes('0x00000000')
      )
    )
    // Inspect each instruction without committing it again.
    const click = async (id) => {
      await win.webContents.executeJavaScript(
        `document.querySelector('[data-testid="${id}"]').click()`
      )
      await settle()
    }
    const detail = () => evaluate(() => document.querySelector('.stage-details').innerText)
    await click('panel-timeline')
    await click('timeline-1')
    await click('stage-ID')
    check(
      'Upper immediate fields',
      (await detail()).includes('1RI20') && (await detail()).includes('0x80010')
    )
    await click('timeline-3')
    check('IF bytes match the displayed instruction', (await detail()).includes('0E 0C 80 02'))
    await captureFrame('if.png')
    await click('stage-ID')
    check(
      'ID splits all 32 bits',
      await evaluate(
        () =>
          [...document.querySelectorAll('.bits')]
            .map((el) => el.lastChild.textContent.trim())
            .join('') === (0x02800c0e).toString(2).padStart(32, '0')
      )
    )
    await captureFrame('id.png')
    await click('timeline-4')
    await click('stage-ID')
    check('Register fields', (await detail()).includes('3R') && (await detail()).includes('r15'))
    await click('stage-EX')
    check('ADD reads pre-commit operands', (await detail()).includes('5 + 3 = 8'))
    await captureFrame('ex.png')
    await evaluate(() =>
      document
        .querySelector('[data-testid="node-C_EXE_ALU"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await settle()
    check(
      'ALU ports use committed inputs',
      await evaluate(() =>
        ['0x00000005', '0x00000003', '0x00000008', '0x18'].every((s) =>
          document.querySelector('[data-testid=module-inspector]').textContent.includes(s)
        )
      )
    )
    await captureFrame('probe.png')
    await click('module-close')
    await evaluate(() =>
      document
        .querySelector('[data-ports~="C_EXE_ALU.a"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await settle()
    check(
      'Individual ALU input is selectable',
      await evaluate(() =>
        document.querySelector('[data-testid=selection]').textContent.includes('C_EXE_ALU.a')
      )
    )
    await evaluate(() =>
      document
        .querySelector('[data-links~="L106"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await settle()
    check(
      'Signal detail identifies pins and width',
      await evaluate(() =>
        ['L106', '32 bit', 'EXE_FWD_A.out', 'EXE_ALU.a'].every((s) =>
          document.querySelector('[data-testid=selection]').textContent.includes(s)
        )
      )
    )
    await click('close-selection')
    await evaluate(() => {
      const el = document.querySelector('.canvas-viewport')
      el.dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, deltaY: -100, clientX: 780, clientY: 255 })
      )
    })
    await settle()
    check(
      'Wheel zoom',
      await evaluate(() => document.querySelector('.zoom-controls').textContent.includes('120%'))
    )
    check(
      'Pan and hover do not issue a step',
      await evaluate(() => {
        const el = document.querySelector('.canvas-viewport')
        const left = el.scrollLeft
        const send = (type, x) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 20,
              clientX: x,
              clientY: 260,
              buttons: type === 'pointerup' ? 0 : 1,
              bubbles: true
            })
          )
        send('pointerdown', 780)
        send('pointermove', 720)
        send('pointerup', 720)
        document
          .querySelector('[data-testid=node-C_EXE_ALU]')
          .dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 800, clientY: 230 }))
        return (
          el.scrollLeft > left &&
          document.querySelector('[data-testid=step-count]').textContent.includes('4 / 9')
        )
      })
    )
    await settle()
    await settle()
    check(
      'Hover exposes source',
      await evaluate(() =>
        document.querySelector('[role=tooltip]')?.textContent.includes('C_EXE_ALU')
      )
    )
    await evaluate(() => document.querySelector('[title="重置视图"]').click())
    await settle()
    check(
      'Reset view fits without changing EX',
      await evaluate(
        () =>
          document.querySelector('.canvas-viewport').scrollLeft === 0 &&
          document.querySelector('.zoom-controls').textContent.includes('100%') &&
          document.querySelector('[data-testid="stage-EX"]').getAttribute('aria-pressed') === 'true'
      )
    )

    await click('maximize-cpu')
    await click('toggle-panel')
    await click('toggle-explorer')
    check(
      'Zoomed labels stay in component bounds',
      await evaluate(() =>
        [...document.querySelectorAll('.node:not(.pipe)')].every((n) => {
          const box = n.querySelector('.shape').getBoundingClientRect()
          const texts = [...n.querySelectorAll('text')].map((t) => t.getBoundingClientRect())
          return (
            texts.every(
              (t) =>
                t.x >= box.x - 1 &&
                t.right <= box.right + 1 &&
                t.y >= box.y - 1 &&
                t.bottom <= box.bottom + 1
            ) &&
            (texts.length < 2 || texts[0].bottom <= texts[1].top + 1)
          )
        })
      )
    )
    await captureFrame('add-focus.png')
    await click('full-graph')
    await captureFrame('full.png')
    check(
      'All hardware IDs are present in the rendered SVG',
      await evaluate(() => {
        const ids = (attr) =>
          new Set(
            [...document.querySelectorAll('[' + attr + ']')].flatMap((n) =>
              n.getAttribute(attr).split(' ')
            )
          )
        return (
          document.querySelectorAll('.datapath .node').length === 33 &&
          ids('data-ports').size === 300 &&
          ids('data-links').size === 174
        )
      })
    )
    check(
      'Full hardware keeps active paths and register history',
      await evaluate(
        () =>
          document.querySelector('.datapath.full [data-links~="L106"].active') &&
          document.querySelector('.net.idle') &&
          getComputedStyle(document.querySelector('.net.idle')).opacity === '1' &&
          document.querySelector('.instruction').textContent.includes('0x8000000C')
      )
    )
    await click('full-graph')
    await click('maximize-cpu')
    await click('toggle-panel')
    await click('toggle-explorer')
    await click('stage-MEM')
    check(
      'ADD has no data access',
      (await detail()).includes('无数据访存') &&
        (await evaluate(
          () =>
            !document.querySelector(
              '[data-testid="node-C_MEM_DMEM"]:is(.active,.used), [data-links~="L141"]:is(.active,.used)'
            )
        ))
    )
    await click('timeline-5')
    await click('stage-MEM')
    const store = await detail()
    check(
      'Store address and value',
      ['Store', '0x80010000', '0x00000008'].every((part) => store.includes(part))
    )
    check(
      'Store uses forwarded rd, not a load or register write',
      await evaluate(
        () =>
          !!document.querySelector('[data-links~="L131"].used') &&
          !!document.querySelector('[data-links~="L144"].active') &&
          !!document.querySelector('[data-links~="L159"].idle')
      )
    )
    await captureFrame('mem.png')
    await click('panel-memory')
    check(
      'Memory highlights only the latest change',
      await evaluate(
        () => !!document.querySelector('[data-testid=memory-table] .changed[title*="0x00000008"]')
      )
    )
    await click('panel-timeline')
    await click('stage-WB')
    check('Store has no register write', (await detail()).includes('无寄存器写回'))
    await click('view-system')
    check(
      'System tracks the store',
      await evaluate(
        () =>
          document.querySelectorAll('.memory-row.lit').length === 2 &&
          document.querySelector('.system-cpu').textContent.includes('0x80000014') &&
          document.querySelector('.mapping').textContent.includes('0x00010000')
      )
    )
    await captureFrame('system.png')
    await click('view-datapath')
    await click('timeline-6')
    await click('stage-MEM')
    check(
      'Load reads the stored word',
      (await detail()).includes('Load') && (await detail()).includes('0x00000008')
    )
    await click('stage-WB')
    const wb = await detail()
    check(
      'Load writeback uses memory',
      ['r16', 'Memory', '0x00000000', '0x00000008'].every((part) => wb.includes(part))
    )
    check(
      'WB selects load rather than ALU',
      await evaluate(
        () =>
          !!document.querySelector('[data-links~="L157"].active') &&
          !!document.querySelector('[data-links~="L156"].idle')
      )
    )
    await captureFrame('wb.png')
    await click('panel-memory')
    check(
      'Load has no memory delta',
      await evaluate(() => !document.querySelector('[data-testid=memory-table] .changed'))
    )
    await click('panel-timeline')
    await click('timeline-8')
    check(
      'Branch address matches the observed instruction',
      await evaluate(
        () =>
          document.querySelector('[data-testid="timeline-8"]').textContent.includes('0x8000001C') &&
          document.querySelector('[data-file-id="asm"] .last').textContent.includes('beq')
      )
    )
    await click('stage-ID')
    check(
      'Branch fields',
      (await detail()).includes('2RI16') && (await detail()).includes('offs16')
    )
    await click('stage-EX')
    check('Taken branch target', (await detail()).includes('PC + 8 = 0x80000024'))
    check(
      'Comparator redirects next PC without ALU',
      await evaluate(
        () =>
          !!document.querySelector('[data-links~="L028"].active') &&
          !!document.querySelector('[data-testid="node-C_EXE_ALU"].idle')
      )
    )
    await captureFrame('branch.png')
    await click('stage-WB')
    check(
      'Branch skips the failure path without writing GPR',
      (await detail()).includes('无寄存器写回') && (await detail()).includes('0x80000024')
    )
    await click('timeline-9')
    check(
      'End retains observed PC',
      await evaluate(() =>
        document.querySelector('.instruction').textContent.includes('0x80000024')
      )
    )
    check(
      'All recorded stages preserve architecture and fixed geometry',
      await evaluate(async () => {
        const byId = (id) => document.querySelector('[data-testid="' + id + '"]')
        const press = async (id) => {
          byId(id).click()
          await Promise.resolve()
        }
        const geometry = () =>
          [...document.querySelectorAll('.node')].map((n) => n.getAttribute('transform')).join()
        const baseline = geometry()
        const status = () =>
          [
            byId('step-count'),
            byId('inspector'),
            document.querySelector('.instruction'),
            byId('editor-area')
          ]
            .map((e) => e.textContent)
            .join()
        for (let i = 1; i <= 9; i++) {
          await press('timeline-' + i)
          const before = status()
          for (const stage of ['IF', 'ID', 'EX', 'MEM', 'WB']) {
            await press('stage-' + stage)
            if (
              byId('stage-' + stage).getAttribute('aria-pressed') !== 'true' ||
              status() !== before ||
              geometry() !== baseline ||
              !byId('stage-details').textContent.trim()
            )
              return false
          }
        }
        return true
      })
    )
    await click('panel-terminal')
    win.setContentSize(800, 500)
    await settle()
    await evaluate(() => document.querySelector('[data-testid="reset-button"]').click())
    await settle()
    check(
      'Current source line is visible in short split panes',
      await evaluate(() =>
        [...document.querySelectorAll('.code-scroll')].every((scroll) => {
          const line = scroll.querySelector('.next')
          if (!line) return true
          const r = line.getBoundingClientRect()
          const p = scroll.getBoundingClientRect()
          return r.top >= p.top - 1 && r.bottom <= p.bottom + 1
        })
      )
    )
    check(
      'Source scrolling stays inside its pane',
      await evaluate(() => {
        const el = document.querySelector('[data-testid="code-asm"]')
        el.scrollTop = 100
        return (
          el.scrollTop > 0 &&
          document.documentElement.scrollTop === 0 &&
          document.body.scrollTop === 0
        )
      })
    )
    win.setContentSize(1440, 900)
    await settle()
    await evaluate(() => document.querySelector('[title="恢复默认布局"]').click())
    await settle()
    await captureFrame('workbench-final.png')
    check('No renderer errors', report.errors.length === 0)
    report.ok = true
  } catch (error) {
    report.ok = false
    report.failure = error.stack
    process.exitCode = 1
  } finally {
    writeFileSync(join(output, 'verification.json'), JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report, null, 2))
    if (win) win.destroy()
    app.exit(report.ok ? 0 : 1)
  }
})
