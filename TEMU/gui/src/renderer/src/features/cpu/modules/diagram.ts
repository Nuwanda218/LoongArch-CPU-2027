import type { ModuleFrame } from './model'
import { Scene } from './scene'
import { alu, mux, pcLogic, registers } from './compute'
import { decodeFields, immediate } from './encoding'
import { memory, lanes } from './memory'
import {
  pipeline,
  controls,
  comparator,
  priority,
  gate,
  interfaceView,
  infrastructure
} from './control'

const renderers: Record<string, (s: Scene) => void> = {
  C_EXE_ALU: alu,
  C_ID_REGFILE: registers,
  C_IF_PC: pcLogic,
  C_IF_PC4: pcLogic,
  C_ID_BR_ADD: pcLogic,
  C_ID_FIELD: decodeFields,
  C_ID_DECODE: decodeFields,
  C_ID_IMMGEN: immediate,
  C_IF_IMEM: memory,
  C_MEM_DMEM: memory,
  C_MEM_BYTE_LANE: lanes,
  C_ID_SWAP: lanes,
  C_ID_CTRL: controls,
  C_EXE_BRCMP: comparator,
  C_CTRL_FWD: priority,
  C_CTRL_HAZARD: priority,
  C_WB_WEGATE: gate,
  C_WB_DEBUG: interfaceView,
  C_SOC_PINS: interfaceView,
  C_CONST: infrastructure,
  C_SOC_PLL: infrastructure,
  C_SOC_RSTSYNC: infrastructure
}
export function diagram(frame: ModuleFrame): Scene {
  const scene = new Scene(frame)
  const render = frame.options ? mux : frame.id.startsWith('C_PR_') ? pipeline : renderers[frame.id]
  if (!render) throw new Error('Missing module diagram: ' + frame.id)
  render(scene)
  return scene
}
