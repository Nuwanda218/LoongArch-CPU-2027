import {
  computed,
  inject,
  provide,
  reactive,
  shallowRef,
  ref,
  onBeforeUnmount,
  type InjectionKey
} from 'vue'
import type { WorkspaceTree } from '../../../shared/backend'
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
    logs: [] as { kind: string; text: string }[]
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
  const tree = shallowRef<WorkspaceTree>({ root: '', entries: [] })
  const treeBusy = ref(false)
  const treeError = ref('')
  const selectedEntry = ref('')
  const targets = computed(() =>
    tree.value.entries.filter((e) => e.kind === 'elf' || e.kind === 'bin')
  )
  const targetName = computed(
    () => session.image.value?.name || state.program.split('/').pop() || '未加载'
  )
  let version = 0
  let previewVersion = 0

  function fileError(error: unknown): string {
    const msg = String(error).replace(/^Error: Error invoking remote method 'temu': Error: /, '')
    log(msg, 'error')
    return msg
  }
  async function refreshTree(): Promise<void> {
    if (!state.real || treeBusy.value) return
    const current = ++version
    treeBusy.value = true
    treeError.value = ''
    try {
      const next = await window.temu.tree()
      if (current !== version) return
      tree.value = next
      if (!targets.value.some((t) => t.path === state.selectedTarget))
        state.selectedTarget = state.program
      if (!next.entries.some((e) => e.path === selectedEntry.value)) selectedEntry.value = ''
    } catch (e) {
      if (current === version) treeError.value = fileError(e)
    } finally {
      if (current === version) treeBusy.value = false
    }
  }
  function refreshOnFocus(): void {
    if (state.real && !state.busy && !state.running) void refreshTree()
  }
  window.addEventListener('focus', refreshOnFocus)
  onBeforeUnmount(() => window.removeEventListener('focus', refreshOnFocus))

  async function switchBackend(real: boolean): Promise<void> {
    version++
    previewVersion++
    treeBusy.value = false
    treeError.value = ''
    selectedEntry.value = ''
    tree.value = { root: '', entries: [] }
    await session.connect(real, '')
    if (real) {
      state.activity = 'files'
      layout.explorer = true
      layout.focus = ''
      await refreshTree()
    }
  }
  async function loadTarget(path: string): Promise<void> {
    if (!state.real || state.running || state.busy || !path) return
    previewVersion++
    selectedEntry.value = path
    layout.focus = ''
    await session.connect(true, path)
    if (state.error) showPanel('output')
  }
  async function previewFile(path: string): Promise<void> {
    if (!state.real || state.busy) return
    const current = ++previewVersion
    selectedEntry.value = path
    const attached = files.value.find((f) => f.path === path && !f.id.startsWith('wsl:'))
    if (attached && (attached.id === 'asm' || session.image.value?.listingPath === path)) {
      openFile(attached.id)
      return
    }
    try {
      const file = await window.temu.read(path)
      if (current !== previewVersion || !state.real || state.busy) return
      const id = 'wsl:' + path
      session.previews.value = [
        ...session.previews.value.filter((f) => f.id !== id),
        {
          id,
          path,
          name: path.split('/').pop()!,
          mark: file.binary ? 'B' : 'F',
          language: (file.binary ? 'HEX' : 'UTF-8') + (file.truncated ? ' · 部分预览' : ''),
          lines: file.text.split(/\r?\n/),
          eventLines: []
        }
      ]
      state.editorMode = 'tabs'
      openFile(id)
    } catch (e) {
      if (current === previewVersion) {
        fileError(e)
        showPanel('output')
      }
    }
  }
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
    session.previews.value = session.previews.value.filter((f) => f.id !== id)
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
    if (text === 'clear') {
      state.logs = []
      return
    }
    if (state.real) {
      session.terminal(text)
      return
    }
    log(`(mock) ${text}`, 'command')
    if (text === 'help') log('help   si [1–100]   c/run   pause   reset   info r   clear')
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
    else log(`未知命令 · ${text}`, 'error')
  }
  return {
    state,
    layout,
    ...session,
    tree,
    treeBusy,
    treeError,
    targets,
    selectedEntry,
    refreshTree,
    switchBackend,
    loadTarget,
    previewFile,
    targetName,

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
