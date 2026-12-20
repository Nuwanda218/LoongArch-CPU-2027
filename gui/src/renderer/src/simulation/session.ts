import { computed, onBeforeUnmount, reactive, shallowRef } from 'vue'
import type {
  BackendAdapter,
  Instruction,
  InstructionRecord,
  Program,
  ProgramImage,
  TraceEntry,
  Update
} from '../../../shared/backend'
import {
  events,
  files as demoFiles,
  program as demoProgram,
  hex,
  snapshots,
  type DemoFile
} from '../mock/demo'
import { observe, describeRecord, diagnose } from '../mock/observation'
import { project } from '../features/cpu/signals'
import { MockAdapter, temuAdapter } from './adapters'

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function initialSession() {
  return {
    real: false,
    connected: true,
    busy: false,
    running: false,
    interval: 0,
    ended: false,
    position: 0,
    furthest: 0,
    stage: 0,
    error: '',
    reason: '',
    program: '' as Program,
    selectedTarget: '',
    revision: 0,
    offset: 0,
    gap: false,
    memoryAddress: 0x80000000
  }
}

type State = ReturnType<typeof initialSession> & {
  openFiles: string[]
  activeFile: string
  selectedNode: string
  logs: { kind: string; text: string }[]
}
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function simulationSession(state: State, log: (text: string, kind?: string) => void) {
  let adapter: BackendAdapter = new MockAdapter()
  const capabilities = shallowRef(adapter.capabilities)
  const live = shallowRef<Update>()
  const image = shallowRef<ProgramImage>()
  const records = reactive<InstructionRecord[]>([])
  const writes = reactive<TraceEntry[]>([])
  const record = computed(() => records[state.position - 1])
  const historic = computed(() => state.real && state.position !== records.length)
  const available = computed(() => state.connected && (!state.real || !!live.value))
  const program = computed<Instruction[]>(() =>
    state.real ? (image.value?.instructions ?? []) : demoProgram
  )
  const previews = shallowRef<DemoFile[]>([])
  const files = computed<DemoFile[]>(() => {
    if (!state.real) return demoFiles
    const img = image.value
    if (!img) return previews.value
    const result: DemoFile[] = [
      {
        id: 'disasm',
        name: img.listingPath?.split('/').pop() || img.name + '.disasm',
        mark: 'D',
        path: img.listingPath || state.program,
        language: 'LoongArch32',
        eventLines: [],
        lines:
          img.listing?.split(/\r?\n/) ??
          img.instructions.map((i) => hex(i.pc) + '  ' + hex(i.word).slice(2) + '  ' + i.asm)
      }
    ]
    if (img.source)
      result.unshift({
        id: 'asm',
        name: img.sourcePath!.split('/').pop()!,
        path: img.sourcePath!,
        mark: 'S',
        language: 'WSL · Assembly',
        lines: img.source.split(/\r?\n/),
        eventLines: []
      })
    return [...result, ...previews.value]
  })
  const snapshot = computed(() =>
    state.real
      ? { ...(record.value?.after ?? live.value!.cpu), memory: record.value?.access?.after }
      : snapshots[state.position]!
  )
  const previous = computed(() =>
    state.real
      ? { ...(record.value?.before ?? live.value!.cpu), memory: record.value?.access?.before }
      : snapshots[Math.max(0, state.position - 1)]!
  )
  const hasObservation = computed(
    () => !state.real || !!record.value || (!state.ended && !state.gap && !!image.value)
  )
  const observation = computed(() =>
    state.real
      ? describeRecord(record.value, live.value!.cpu, image.value!.instructions)
      : observe(state.position)
  )
  const projection = computed(() => project(observation.value))
  const pendingTarget = computed(() => state.real && state.selectedTarget !== state.program)
  const canStep = computed(
    () =>
      available.value &&
      !pendingTarget.value &&
      capabilities.value.step &&
      !state.busy &&
      !state.running &&
      !state.ended &&
      !historic.value
  )
  const status = computed(() =>
    state.error
      ? '连接异常'
      : !available.value
        ? state.busy
          ? '加载中'
          : state.real && !state.program
            ? '未加载'
            : '已断开'
        : historic.value
          ? '历史观察'
          : state.running
            ? '运行中'
            : state.ended
              ? state.real
                ? '已结束'
                : '已结束'
              : state.busy
                ? '执行中'
                : state.reason || (state.position ? '已暂停' : '就绪')
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  let unsubscribe: (() => void) | undefined
  function pause(): void {
    clearTimeout(timer)
    state.running = false
  }
  function clear(): void {
    pause()
    live.value = undefined
    image.value = undefined
    previews.value = []
    records.splice(0)
    writes.splice(0)
    Object.assign(state, {
      connected: false,
      position: 0,
      offset: 0,
      furthest: 0,
      stage: 0,
      selectedNode: '',
      ended: false,
      gap: false,
      reason: '',
      memoryAddress: 0x80000000,
      openFiles: [],
      activeFile: ''
    })
    state.revision++
  }
  function fail(error: unknown): void {
    clear()
    state.error = String(error)
    log(state.error, 'error')
  }
  async function guard(task: () => Promise<void>): Promise<void> {
    if (state.busy) return
    state.busy = true
    try {
      await task()
    } catch (e) {
      fail(e)
      await adapter.disconnect().catch(() => {})
    } finally {
      state.busy = false
    }
  }
  async function connect(real: boolean, program = state.program): Promise<void> {
    await guard(async () => {
      const previousImage = program === state.program ? image.value?.digest : undefined
      unsubscribe?.()
      clear()
      state.logs = []
      state.error = ''
      await adapter.disconnect()
      state.real = real
      state.program = program
      state.selectedTarget = program
      adapter = real ? temuAdapter() : new MockAdapter()
      capabilities.value = adapter.capabilities
      unsubscribe = adapter.listen?.((event) => {
        if (event.type === 'exit') fail(event.text)
        else log(event.text, 'error')
      })
      if (real && !program) return
      const initial = await adapter.connect(program)
      image.value = initial.image
      if (initial.image?.warning) log(initial.image.warning, 'error')
      live.value = initial
      state.connected = true
      state.openFiles = real ? files.value.map((f) => f.id) : ['c', 'asm', 'disasm']
      state.activeFile = real ? 'disasm' : 'asm'

      if (previousImage && image.value && previousImage !== image.value.digest)
        log('WSL 镜像已更改，已按新的镜像重新装载。', 'error')
    })
  }
  function apply(u: Update, terminal = false): void {
    live.value = u
    state.ended = u.ended
    if (u.output)
      log(
        terminal || state.real ? u.output : hex(u.record!.pc) + '  ' + u.output,
        terminal ? 'info' : 'success'
      )
    if (u.gap) {
      records.splice(0)
      state.stage = state.position = state.furthest = state.offset = 0
      state.gap = true
      state.selectedNode = ''
      log('批量执行 · 历史分段', 'muted')
    }
    if (state.real) {
      writes.push(...u.trace)
      if (writes.length > 4096) {
        writes.splice(0, writes.length - 4096)
        log('仅保留最近 4096 条写回', 'muted')
      }
    }
    if (u.record) {
      if (state.real) {
        records.push(u.record)
        if (records.length > 512) {
          records.shift()
          state.offset++
        }
        state.position = records.length
        const problem = u.warning || diagnose(observation.value)
        if (problem) {
          log(problem, 'error')
          state.reason = '推导不一致'
          pause()
        }
      } else state.position++
      state.furthest = Math.max(state.furthest, state.position)
      state.stage = 0
    }
    if (
      u.record?.result === 'watchpoint' ||
      (u.gap && !u.ended && u.output.includes('Watchpoint'))
    ) {
      state.reason = '监视点'
      pause()
    }
    if (u.ended) pause()
    if (u.record || u.gap) state.revision++
  }
  async function advance(count: number): Promise<void> {
    await guard(async () => {
      state.reason = ''
      for (let i = 0; i < count && !state.ended; i++) {
        const u = await adapter.step!()
        apply(u)
        if (state.reason) break
      }
    })
  }
  function step(count = 1): void {
    if (canStep.value) void advance(count)
  }
  function run(): void {
    if (!canStep.value || !capabilities.value.run) return
    state.running = true
    async function tick(): Promise<void> {
      if (!state.running) return
      await advance(1)
      if (state.running) timer = setTimeout(tick, state.interval || (state.real ? 110 : 650))
    }
    timer = setTimeout(tick, state.real ? 0 : state.interval || 650)
  }
  function reset(): void {
    if (
      !state.busy &&
      capabilities.value.reset &&
      (!state.real || (state.program && state.selectedTarget === state.program))
    )
      void connect(state.real)
  }
  function seek(position: number): void {
    if (state.busy) return
    pause()
    state.position = Math.max(state.real ? 1 : 0, Math.min(state.furthest, position))
    if (!state.real) {
      void adapter.restore?.(state.position)
      state.ended = state.position === events.length
    }
    state.stage = 0
  }
  function terminal(text: string): void {
    if (!available.value || pendingTarget.value || state.running || state.busy || historic.value) {
      log('当前状态不可执行', 'error')
      return
    }
    log('(temu) ' + text, 'command')
    if (text === 'q') {
      void guard(async () => {
        await adapter.disconnect()
        clear()
        log('TEMU 已断开')
      })
      return
    }
    if (!capabilities.value.monitor) return
    void guard(async () => {
      try {
        const update = await adapter.command!(text)
        if (update.gap || update.record) state.reason = ''
        apply(update, true)
      } catch (e) {
        if (String(e).includes('仅支持单行')) log(String(e), 'error')
        else throw e
      }
    })
  }
  async function readMemory(address: number, count: number): Promise<number[]> {
    if (!capabilities.value.memory || !available.value) throw Error('不可读取')
    try {
      return await adapter.memory!(address, count)
    } catch (e) {
      if (!state.busy) fail(e)
      throw e
    }
  }
  onBeforeUnmount(() => {
    pause()
    unsubscribe?.()
    void adapter.disconnect()
  })
  return {
    capabilities,
    canStep,
    pendingTarget,
    live,
    image,
    program,
    files,
    previews,
    records,
    writes,
    record,
    historic,
    available,
    hasObservation,
    observation,
    projection,
    snapshot,
    previous,
    status,
    connect,
    step,
    pause,
    run,
    reset,
    seek,
    terminal,
    readMemory
  }
}
