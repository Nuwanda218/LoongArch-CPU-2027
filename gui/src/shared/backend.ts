export const programs = [
  'test_mem',
  'test_branch',
  'test_r3',
  'test_pca',
  'test_i12',
  'logic',
  'bin'
] as const
export type Program = (typeof programs)[number]
export interface ArchitectureState {
  pc: number
  registers: number[]
}
export interface TraceEntry {
  pc: number
  register: number
  value: number
}
export interface Instruction {
  pc: number
  word: number
  asm: string
  line?: number
}
export interface ProgramImage {
  name: string
  source: string
  path: string
  instructions: Instruction[]
  dataSize: number
  digest: string
}
export interface MemoryAccess {
  address: number
  size: 1 | 4
  write: boolean
  before: number
  after: number
}
export interface InstructionRecord extends Instruction {
  before: ArchitectureState
  after: ArchitectureState
  nextPc: number
  changed: number[]
  access?: MemoryAccess
  writeback?: TraceEntry
  result: 'step' | 'watchpoint' | 'end'
}
export type Origin = 'Mock' | 'TEMU Observed' | 'Derived' | 'RTL Observed' | 'Unknown'
export interface SignalSnapshot {
  module: string
  port: string
  width: number
  value: string
  active: boolean
  stage: number
  origin: Origin
}
export interface CycleSnapshot {
  cycle: number
  signals: SignalSnapshot[]
  architecture?: ArchitectureState
}
export interface BackendCapabilities {
  step: boolean
  run: boolean
  pause: boolean
  reset: boolean
  registers: boolean
  memory: boolean
  monitor: boolean
  watchpoints: boolean
  trace: boolean
  cycle: boolean
  hardware: boolean
  restore: boolean
}
export interface Update {
  cpu: ArchitectureState
  image?: ProgramImage
  record?: InstructionRecord
  trace: TraceEntry[]
  output: string
  ended: boolean
  gap?: boolean
  warning?: string
}
export type BackendEvent = { type: 'stderr' | 'exit'; text: string }
export type Request =
  | { action: 'open'; program: Program }
  | { action: 'step' | 'close' }
  | { action: 'memory'; address: number; count: number }
  | { action: 'command'; text: string }
export interface Bridge {
  open: (program: Program) => Promise<Update>
  close: () => Promise<void>
  step: () => Promise<Update>
  command: (text: string) => Promise<Update>
  memory: (address: number, count: number) => Promise<number[]>
  listen: (listener: (e: BackendEvent) => void) => () => void
}

// Visual run/pause is composed by SimulationSession at instruction boundaries.
export interface BackendAdapter {
  capabilities: BackendCapabilities
  connect: (program: Program) => Promise<Update>
  disconnect: () => Promise<void>
  step?: () => Promise<Update>
  memory?: Bridge['memory']
  command?: Bridge['command']
  listen?: Bridge['listen']
  cycle?: () => Promise<CycleSnapshot>
  restore?: (index: number) => Promise<ArchitectureState>
}
