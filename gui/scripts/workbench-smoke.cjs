/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Electron test entry is CommonJS JavaScript. */
/* Run after npm run build: node_modules/electron/dist/electron.exe scripts/workbench-smoke.cjs */
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
// Software offscreen frames keep screenshots independent of desktop GPU state.
app.disableHardwareAcceleration()

const output = join(__dirname, '../artifacts/gui-005-bc')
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
    await win.loadFile(join(__dirname, '../out/renderer/index.html'))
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
        .querySelector('[data-testid="node-ALU"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await settle()
    check(
      'CPU selection updates Inspector',
      await evaluate(() =>
        document.querySelector('[data-testid="inspector"]').textContent.includes('算术逻辑功能块')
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
    await evaluate(() => document.querySelector('[data-testid="inspector-registers"]').click())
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
    await click('stage-MEM')
    check(
      'ADD has no data access',
      (await detail()).includes('无数据访存') &&
        (await evaluate(
          () => !document.querySelector('[data-testid="node-D-MEM"].active, .wire.active')
        ))
    )
    await click('timeline-5')
    await click('stage-MEM')
    const store = await detail()
    check(
      'Store address and value',
      ['Store', '0x80010000', '0x00000008'].every((part) => store.includes(part))
    )
    await captureFrame('mem.png')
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
    await captureFrame('wb.png')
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
