import { computed, inject, onBeforeUnmount, provide, reactive, type InjectionKey } from 'vue'
import { project } from '../features/cpu/signals'
import { observe } from '../mock/observation'
import { events, files, hex, snapshots } from '../mock/demo'

export type Panel = 'terminal' | 'memory' | 'timeline' | 'trace' | 'output'
export type Activity = 'files' | 'debug' | 'cpu' | 'memory' | 'history' | 'settings'

// Keep the context inferred from the returned reactive state and actions.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createWorkbench() {
  const state = reactive({
    position: 0,
    furthest: 0,
    running: false,
    stage: 0,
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
  const snapshot = computed(() => snapshots[state.position]!)
  const previous = computed(() => snapshots[Math.max(0, state.position - 1)]!)
  // Reset previews the first instruction. Step and timeline show the last commit.
  const observation = computed(() => observe(state.position))
  const projection = computed(() => project(observation.value))
  const status = computed(() =>
    state.running
      ? '运行中'
      : state.position === events.length
        ? '演示完成'
        : state.position
          ? '已暂停'
          : '就绪'
  )
  let timer: ReturnType<typeof setInterval> | undefined

  function log(text: string, kind = 'info'): void {
    state.logs.push({ text, kind })
    if (state.logs.length > 200) state.logs.splice(0, state.logs.length - 200)
  }
  function pause(): void {
    if (timer) clearInterval(timer)
    timer = undefined
    state.running = false
  }
  function step(count = 1): void {
    if (state.running) return
    const end = Math.min(events.length, state.position + Math.max(1, Math.min(100, count)))
    while (state.position < end) {
      log(`${hex(snapshot.value.pc)}  ${events[state.position]!.asm}`, 'success')
      state.position++
    }
    state.furthest = Math.max(state.furthest, state.position)
    state.stage = 0
  }
  function run(): void {
    if (state.running || state.position >= events.length) return
    state.running = true
    timer = setInterval(() => {
      state.running = false
      step()
      if (state.position >= events.length) pause()
      else state.running = true
    }, 650)
  }
  function reset(): void {
    pause()
    state.position = 0
    state.furthest = 0
    state.stage = 0
    log('已复位前端演示序列。', 'muted')
  }
  function seek(position: number): void {
    pause()
    state.position = Math.max(0, Math.min(state.furthest, position))
    state.stage = 0
  }
  function openFile(id: string): void {
    if (!files.some((file) => file.id === id)) return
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
  onBeforeUnmount(pause)
  return {
    state,
    layout,
    snapshot,
    previous,
    observation,
    projection,
    status,
    log,
    step,
    run,
    pause,
    reset,
    seek,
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
