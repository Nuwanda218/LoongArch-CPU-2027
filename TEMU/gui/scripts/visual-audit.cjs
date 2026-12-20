/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Standalone Electron test. */
const { app, BrowserWindow } = require('electron')
const { mkdirSync, writeFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const assert = require('node:assert/strict')

app.disableHardwareAcceleration()
app.commandLine.appendSwitch('force-device-scale-factor', '1')
const phase = process.argv[2] === 'before' ? 'before' : 'after'
const output = join(__dirname, '../artifacts/gui-006/visual', phase)
const report = { electron: process.versions.electron, errors: [], frames: {} }
let win
const wait = () => new Promise((resolve) => setTimeout(resolve, 160))
const run = (fn, arg) =>
  win.webContents.executeJavaScript('(' + fn.toString() + ')(' + JSON.stringify(arg) + ')', true)
const click = (id) =>
  run((key) => document.querySelector('[data-testid="' + key + '"]').click(), id)
const command = (text) =>
  run((value) => {
    const input = document.querySelector('[data-testid="terminal-input"]')
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.closest('form').requestSubmit()
  }, text)

function measure() {
  const result = {}
  function record(key, node) {
    if (!node) return
    const s = getComputedStyle(node)
    const { x, y, width, height } = node.getBoundingClientRect()
    result[key] = {
      x,
      y,
      width,
      height,
      size: s.fontSize,
      line: s.lineHeight,
      font: s.fontFamily,
      weight: s.fontWeight,
      color: s.color,
      background: s.backgroundColor,
      overflow: s.overflow,
      extraX: node.scrollWidth - node.clientWidth,
      extraY: node.scrollHeight - node.clientHeight
    }
  }
  for (const id of [
    'titlebar',
    'activitybar',
    'explorer',
    'editor-area',
    'cpu-canvas',
    'debug-toolbar',
    'bottom-panel',
    'inspector',
    'statusbar',
    'register-0',
    'terminal-input',
    'panel-terminal',
    'inspector-registers',
    'stage-IF',
    'file-asm'
  ]) {
    const node = document.querySelector('[data-testid="' + id + '"]')
    record(id, node)
    record(id + '-control', node?.shadowRoot?.querySelector('[part="base"],[part="wrapper"]'))
  }
  for (const selector of [
    '.resize-handle',
    '.region-title',
    '.file-name',
    '.breadcrumbs',
    '.code-scroll',
    '.canvas-viewport',
    '.node text',
    '.node-sub',
    '.canvas-foot',
    '.register-name small',
    '.panel-body',
    '.panel-header',
    '.side-content',
    '.inspector-body',
    '.activity-bar .app-icon',
    '.terminal-row',
    '.data-table td'
  ]) {
    record(selector, document.querySelector(selector))
  }
  record(
    'run',
    document.querySelector('[data-testid="run-button"]').shadowRoot.querySelector('[part="base"]')
  )
  const graph = document.querySelector('.node text')
  return {
    width: innerWidth,
    height: innerHeight,
    scale: devicePixelRatio,
    nodeFontPx: graph && parseFloat(getComputedStyle(graph).fontSize) * graph.getScreenCTM().a,
    overflow:
      document.documentElement.scrollWidth > innerWidth ||
      document.documentElement.scrollHeight > innerHeight,
    styles: result
  }
}

async function capture(name) {
  await wait()
  await run(async () => {
    await document.fonts.ready
  })
  const frame = await run(measure)
  report.frames[name] = frame
  assert.equal(frame.overflow, false, name + ' overflow')
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No paint: ' + name)), 5000)
    function paint(_event, _dirty, image) {
      if (image.isEmpty()) return setTimeout(() => win.webContents.invalidate(), 50)
      win.webContents.removeListener('paint', paint)
      clearTimeout(timer)
      try {
        assert.deepEqual(image.getSize(), { width: frame.width, height: frame.height })
        writeFileSync(join(output, name + '.png'), image.toPNG())
        resolve()
      } catch (e) {
        reject(e)
      }
    }
    win.webContents.on('paint', paint)
    win.webContents.invalidate()
  })
}

async function checkInteractions() {
  win.setContentSize(800, 500)
  await wait()
  const checks = await run(async () => {
    const byId = (id) => document.querySelector('[data-testid="' + id + '"]')
    const tick = () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
      )
    const key = (el, value) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })
      )
    const inside = (el, parent) => {
      const r = el.getBoundingClientRect(),
        box = parent.getBoundingClientRect()
      return (
        r.x >= box.x - 1 &&
        r.right <= box.right + 1 &&
        r.y >= box.y - 1 &&
        r.bottom <= box.bottom + 1
      )
    }
    const results = {}
    results.icons =
      Array.from(document.fonts).some((f) => f.family === 'codicon' && f.status === 'loaded') &&
      [...document.querySelectorAll('.app-icon')].every(
        (el) => getComputedStyle(el, '::before').content !== 'none'
      )
    results.inspectorRegisters =
      document.querySelectorAll('.register-name').length === 32 &&
      !document.querySelector('.inspector [role=tab]')
    results.terminalLocal = byId('terminal-input').closest('.panel-body').scrollTop > 2000
    byId('toggle-panel').click()
    await tick()
    byId('toggle-panel').click()
    await tick()
    const body = document.querySelector('.panel-body')
    results.reopenedInput = inside(byId('terminal-input'), body)
    byId('panel-memory').click()
    await tick()
    body.scrollTop = 20
    byId('step-button').click()
    await tick()
    results.memoryScroll = body.scrollTop === 20
    const width = byId('explorer').clientWidth
    const sash = document.querySelector('.resize-handle')
    key(sash, 'ArrowRight')
    await tick()
    results.resizeExplorer = byId('explorer').clientWidth === width + 10
    key(sash, 'ArrowLeft')
    const header = document.querySelector('.side-section')
    header.click()
    await tick()
    results.collapseTree = byId('file-asm').offsetHeight === 0
    header.click()
    byId('toggle-editor-mode').click()
    await tick()
    const source = byId('source-asm')
    source.focus()
    key(source, 'End')
    await tick()
    const last = byId('source-disasm')
    results.tabFocus = last === document.activeElement && last.ariaSelected === 'true'
    results.closeVisible = inside(byId('close-disasm'), last.parentElement)
    key(last, 'Home')
    await tick()
    results.firstTab = byId('source-c') === document.activeElement
    byId('panel-memory').focus()
    key(byId('panel-memory'), 'ArrowLeft')
    await tick()
    results.tablist = document.activeElement === byId('panel-terminal')
    byId('panel-trace').click()
    await tick()
    key(byId('panel-trace'), 'ArrowLeft')
    await tick()
    results.tablist = results.tablist && document.activeElement === byId('panel-timeline')
    byId('panel-terminal').click()
    const select = document.querySelector('.inspector select')
    select.value = 'dec'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await tick()
    results.signed = document.querySelector('.pc-row code').textContent.startsWith('-')
    select.value = 'unsigned'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await tick()
    results.unsigned = Number(document.querySelector('.pc-row code').textContent) > 2147483647
    for (const id of ['c', 'asm', 'disasm']) {
      byId('close-' + id).click()
      await tick()
    }
    byId('maximize-editor').click()
    await tick()
    results.emptyEditor = !!document.querySelector('.empty-state') && !byId('cpu-canvas')
    document.querySelector('.empty-state vscode-button').click()
    await tick()
    results.reopenEditor = !!byId('code-asm') && !!byId('cpu-canvas')
    return results
  })
  report.interactions = checks
  for (const [name, ok] of Object.entries(checks)) assert.ok(ok, name)
  for (const name of ['workbench', 'size-1200', 'size-900', 'size-800']) {
    const frame = report.frames[name]
    assert.ok(frame.nodeFontPx >= 11, name + ' CPU labels')
    assert.equal(frame.styles['.canvas-viewport'].extraY, 0, name + ' CPU viewport')
    assert.equal(frame.styles['.canvas-viewport'].extraX, 0, name + ' CPU viewport')
  }
}

app.whenReady().then(async () => {
  try {
    assert.ok(
      phase !== 'before' || !existsSync(join(output, 'metrics.json')),
      'Keep the original baseline'
    )
    mkdirSync(output, { recursive: true })
    win = new BrowserWindow({
      frame: false,
      show: false,
      width: 1440,
      height: 900,
      webPreferences: {
        sandbox: false,
        preload: join(__dirname, '../out/preload/index.js'),
        offscreen: true
      }
    })
    win.webContents.on('console-message', (e) => {
      if (e.level === 'error') report.errors.push(e.message)
    })
    await win.loadFile(join(__dirname, '../out/renderer/index.html'))
    await capture('workbench')
    for (const [width, height] of [
      [1200, 760],
      [900, 640],
      [800, 500]
    ]) {
      win.setContentSize(width, height)
      await capture('size-' + width)
    }
    win.setContentSize(1440, 900)
    await wait()
    await click('toggle-editor-mode')
    await click('stage-EX')
    await command('si 4')
    await click('stage-EX')
    await capture('registers-tabs')
    await run(() =>
      document
        .querySelector('[data-testid="node-C_EXE_ALU"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await click('full-graph')
    await click('panel-trace')
    await capture('component-trace')
    await click('view-system')
    await run(() =>
      document
        .querySelector('.system-cpu')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    )
    await click('panel-timeline')
    await capture('system-timeline')
    await click('view-datapath')
    await click('panel-terminal')
    await command('si')
    await click('stage-MEM')
    await click('panel-memory')
    await capture('memory')
    await click('panel-output')
    await click('maximize-cpu')
    await capture('cpu-output')
    await click('maximize-cpu')
    await click('toggle-explorer')
    await click('toggle-panel')
    await click('toggle-inspector')
    await capture('collapsed')
    await run(() => document.querySelector('[title="恢复默认布局"]').click())
    assert.ok(await run(() => document.querySelector('[data-testid=selection]') === null))
    await click('panel-terminal')
    for (const [i, key] of ['files', 'debug', 'cpu', 'memory', 'history', 'settings'].entries()) {
      if (!i) continue
      await run((n) => document.querySelectorAll('.activity-bar vscode-button')[n].click(), i)
      await capture('side-' + key)
    }
    await run(() => document.querySelector('.activity-bar vscode-button').click())
    await click('panel-terminal')
    win.setContentSize(900, 640)
    await wait()
    for (let i = 0; i < 8; i++) await command('info r')
    await run(() => {
      // DOM-only stress fixture. No file or store mutation.
      for (const el of document.querySelectorAll(
        '[data-testid="file-asm"], .file-name, .open-files > :first-child'
      )) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          if (walker.currentNode.textContent.includes('sum_check.'))
            walker.currentNode.textContent = 'very-long-directory-name-'.repeat(8) + 'sum_check.S'
        }
      }
      const rows = document.querySelector('.inspector-body')
      rows.scrollTop = rows.scrollHeight
    })
    await capture('stress')
    assert.ok(report.frames.stress.styles['.panel-body'].extraY > 2000)
    if (phase === 'after') await checkInteractions()
    assert.deepEqual(report.errors, [])
    report.ok = true
  } catch (e) {
    report.failure = e.stack
  } finally {
    if (existsSync(output) && !(phase === 'before' && existsSync(join(output, 'metrics.json'))))
      writeFileSync(join(output, 'metrics.json'), JSON.stringify(report, null, 2))
    console.log(report.failure || Object.keys(report.frames).length + ' frames verified')
    win?.destroy()
    app.exit(report.ok ? 0 : 1)
  }
})
