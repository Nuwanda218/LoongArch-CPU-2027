import { inject, provide, reactive, type InjectionKey } from 'vue'
import { hex } from '../mock/demo'
import { initialSession, simulationSession } from '../simulation/session'
export type Panel = 'terminal' | 'memory' | 'timeline' | 'trace' | 'output'
export type Activity = 'files' | 'debug' | 'cpu' | 'memory' | 'history' | 'settings'

// Keep the context inferred from the returned reactive state and actions.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createWorkbench() {
  const state = reactive({
    ...initialSession(),
    selectedNode: '',
    fullGraph: false,
    viewReset: 0,
    canvasView: 'datapath' as 'system' | 'datapath',
    zoom: 1,
    format: 'hex',
    activity: 'files' as Activity,
    panel: 'terminal' as Panel,
    openFiles: ['c', 'asm', 'disasm'],
    activeFile: 'asm',
    editorMode: 'stack' as 'stack' | 'tabs',
    logs: [
      { kind: 'muted', text: 'TEMU GUI · 本地前端演示' },
      { kind: 'info', text: 'MOCK session ready. 输入 help 查看可用命令。' }
    ]
  })
  const layout = reactive({
    //响应式数据 数据发生变化后，使用它的页面可以跟着更新
    explorer: true,
    inspector: true,
    panel: true,
    explorerWidth: 200,
    inspectorWidth: 240,
    editorRatio: 0.37,
    panelHeight: 185,
    expandedPanel: false,
    focus: '' as '' | 'editor' | 'cpu'
  })
  function log(text: string, kind = 'info'): void {
    state.logs.push({ text, kind })
    if (state.logs.length > 200) state.logs.splice(0, state.logs.length - 200)
  }
  const session = simulationSession(state, log)
  const { files, snapshot, pause, step, run, reset } = session
  function openFile(id: string): void {
    if (!files.value.some((file) => file.id === id)) return
    if (!state.openFiles.includes(id)) state.openFiles.push(id)
    state.activeFile = id
    layout.focus = ''
  }
  function closeFile(id: string): void {
    const index = state.openFiles.indexOf(id)
    if (index < 0) return
    state.openFiles.splice(index, 1)
    if (state.activeFile === id)
      state.activeFile = state.openFiles[Math.min(index, state.openFiles.length - 1)] ?? ''
  }
  function showPanel(panel: Panel): void {
    state.panel = panel
    layout.panel = true
  }
  function selectActivity(activity: Activity): void {
    if (state.activity === activity) layout.explorer = !layout.explorer
    else {
      state.activity = activity
      layout.explorer = true
    }
    if (activity === 'memory') showPanel('memory')
    if (activity === 'history') showPanel('timeline')
  }
  function selectNode(node: string): void {
    state.selectedNode = node
    if (node && !layout.focus) layout.inspector = true
  }
  function resetLayout(): void {
    Object.assign(layout, {
      explorer: true,
      inspector: true,
      panel: true,
      explorerWidth: 200,
      inspectorWidth: 240,
      editorRatio: 0.37,
      panelHeight: 185,
      expandedPanel: false,
      focus: ''
    })
    state.editorMode = 'stack'
    state.zoom = 1
    state.viewReset++
    state.selectedNode = ''
    state.fullGraph = false
  }
  function command(raw: string): void {
    const text = raw.trim()
    if (!text) return
    if (state.real) {
      session.terminal(text)
      return
    }
    log(`(mock) ${text}`, 'command')
    if (text === 'help')
      log(
        '本地演示命令：help · si [1–100] · c/run · pause · reset · info r · clear。不会执行系统命令。'
      )
    else if (/^si(?:\s+\d+)?$/.test(text)) {
      const count = Number(text.split(/\s+/)[1] ?? 1)
      if (count < 1 || count > 100) log('单步次数须为 1–100。', 'error')
      else {
        pause()
        step(count)
      }
    } else if (text === 'c' || text === 'run') run()
    else if (text === 'pause') pause()
    else if (text === 'reset') reset()
    else if (text === 'info r')
      log(
        snapshot.value.registers
          .map((value, index) => `r${index.toString().padEnd(2)} ${hex(value)}`)
          .join('\n')
      )
    else if (text === 'clear') state.logs = []
    else log(`未支持的前端演示命令：${text}。输入 help 查看说明。`, 'error')
  }
  return {
    state,
    layout,
    ...session,
    log,
    openFile,
    closeFile,
    showPanel,
    selectActivity,
    selectNode,
    resetLayout,
    command
  }
}

type WorkbenchContext = ReturnType<typeof createWorkbench>
const key: InjectionKey<WorkbenchContext> = Symbol('workbench')
export function provideWorkbench(): WorkbenchContext {
  const context = createWorkbench()
  provide(key, context)
  return context
}
export function useWorkbench(): WorkbenchContext {
  const context = inject(key)
  if (!context) throw new Error('Workbench context is unavailable')
  return context
}
