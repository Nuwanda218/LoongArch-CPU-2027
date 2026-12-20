import { linkById, linkId, pin } from './hardware'

export const width = 1860,
  height = 804
export const columns = [
  { x: 155, label: 'IF' },
  { x: 575, label: 'ID' },
  { x: 1090, label: 'EX' },
  { x: 1490, label: 'MEM' },
  { x: 1740, label: 'WB' }
]
export type BoxKind = 'block' | 'mux' | 'alu' | 'pipe' | 'memory'
export interface Box {
  id: string
  label: string
  short: string
  x: number
  y: number
  w: number
  h: number
  kind: BoxKind
  value?: number
}
function box(
  key: string,
  label: string,
  short: string,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: BoxKind = 'block',
  value?: number
): Box {
  return { id: 'C_' + key, label, short, x, y, w, h, kind, value }
}

// Coordinates live exclusively in this file. The four narrow banks are actual stage boundaries.
export const boxes = [
  box('IF_PC', 'PC', 'PC', 24, 358, 104, 88, 'block', 23),
  box('IF_IMEM', 'I-ROM', 'IM', 168, 358, 110, 88, 'memory', 24),
  box('IF_PC4', 'PC + 4', '+4', 160, 236, 116, 70, 'block', 27),
  box('IF_NPC_MUX', 'NPC', 'NPC', 24, 224, 96, 90, 'mux', 20),
  box('PR_IFID', 'IF / ID', '', 308, 200, 34, 470, 'pipe'),
  box('ID_SWAP', 'Swap', '⇄', 372, 358, 108, 74, 'block', 32),
  box('ID_FIELD', 'Fields', 'Fld', 510, 338, 116, 110, 'block', 57),
  box('ID_DECODE', 'Decode', 'Dec', 380, 220, 136, 68),
  box('ID_CTRL', 'Control', 'Ctrl', 604, 220, 138, 68, 'block', 79),
  box('ID_RA2_MUX', 'RA2', 'R2', 500, 490, 92, 60, 'mux', 61),
  box('ID_REGFILE', 'Regfile', 'RF', 652, 404, 120, 124, 'memory', 72),
  box('ID_SRC1_MUX', 'Src 1', 'S1', 658, 310, 110, 58, 'mux', 70),
  box('ID_IMMGEN', 'ImmGen', 'Imm', 460, 594, 140, 68, 'block', 74),
  box('ID_BR_ADD', 'Branch +', 'B+', 650, 590, 124, 70, 'block', 89),
  box('PR_IDEXE', 'ID / EX', '', 810, 200, 34, 470, 'pipe'),
  box('EXE_FWD_A', 'Fwd A', 'A', 898, 268, 92, 76, 'mux', 106),
  box('EXE_FWD_B', 'Fwd B', 'B', 898, 436, 92, 76, 'mux', 108),
  box('EXE_B_MUX', 'Src 2', 'S2', 1040, 457, 94, 86, 'mux', 115),
  box('EXE_ALU', 'ALU', 'ALU', 1170, 294, 134, 178, 'alu', 130),
  box('EXE_BRCMP', 'Compare', 'Cmp', 1060, 590, 160, 64, 'block', 29),
  box('PR_EXMEM', 'EX / MEM', '', 1340, 200, 34, 470, 'pipe'),
  box('MEM_DMEM', 'D-RAM', 'DM', 1420, 308, 144, 108, 'memory', 141),
  box('MEM_BYTE_LANE', 'Byte lane', 'Byte', 1420, 470, 144, 98, 'block', 149),
  box('PR_MEMWB', 'MEM / WB', '', 1605, 200, 34, 470, 'pipe'),
  box('WB_MUX', 'WB Mux', 'WB', 1690, 298, 128, 110, 'mux', 159),
  box('WB_WEGATE', 'RF enable', 'WE', 1690, 490, 128, 76, 'block', 161),
  box('WB_DEBUG', 'Debug', 'Dbg', 1690, 202, 128, 52),
  box('SOC_PINS', 'SoC', 'IO', 22, 80, 92, 54),
  box('SOC_PLL', 'PLL', 'Clk', 148, 80, 88, 54),
  box('SOC_RSTSYNC', 'Reset', 'Rst', 282, 80, 98, 54),
  box('CONST', 'Const', 'K', 420, 80, 98, 54),
  box('CTRL_HAZARD', 'Hazard', 'Haz', 566, 80, 150, 54),
  box('CTRL_FWD', 'Forward', 'Fwd', 870, 80, 160, 54)
]
export const byBox = new Map(boxes.map((b) => [b.id, b]))

export interface Route {
  ids: string[]
  d: string
  control: boolean
  auxiliary: boolean
  start: number[]
  end: number[]
}
// Related wires share a visual bus, never an electrical net. Each member retains both
// original pins, width, logical stage, value and a separately selectable inspector row.
function route(numbers: number | number[], d: string): Route {
  const ids = (Array.isArray(numbers) ? numbers : [numbers]).map(linkId)
  const t = linkById.get(ids[0]!)!.type
  const points = d.match(/\d+/g)!.map(Number)
  let x = points[0]!,
    y = points[1]!
  for (const [i, dir] of [...d.matchAll(/[HV]/g)].entries()) {
    if (dir[0] === 'H') x = points[i + 2]!
    else y = points[i + 2]!
  }
  return {
    ids,
    d: 'M' + d,
    control: t === 'control' || t === 'reset' || t === 'clock',
    auxiliary: ['clock', 'reset', 'debug'].includes(t),
    start: points.slice(0, 2),
    end: [x, y]
  }
}
export const routes = [
  // Board clock and reset distribution. Parallel fan-out tracks share a trunk.
  route(1, '114 96H148'),
  route(2, '114 118H148'),
  route(3, '236 96H282'),
  route(4, '236 118H282'),
  route(5, '202 134V152H12V382H24'),
  route(6, '202 134V152H318V200'),
  route(7, '202 134V152H798V514H772'),
  route(8, '202 134V152H820V200'),
  route(9, '202 134V152H1350V200'),
  route(10, '202 134V152H1492V308'),
  route(11, '202 134V152H1615V200'),
  route(173, '202 134V152H580V134'),
  route(12, '330 134V164H6V422H24'),
  route(13, '330 134V164H332V200'),
  route(14, '330 134V164H804V524H772'),
  route(15, '330 134V164H834V200'),
  route(16, '330 134V164H1364V200'),
  route(17, '330 134V164H1629V200'),
  route(174, '330 134V164H600V134'),
  route(18, '440 134V180H18V366H24'),
  route(19, '610 134V190H136V436H128'),
  // IF and PC feedback
  route(20, '74 304V358'),
  route(21, '128 390H148V268H160'),
  route(22, '128 390H168'),
  route(23, '128 426H146V464H292V430H308'),
  route(24, '278 390H308'),
  route([25, 26], '626 134V186H298V240H308'),
  route(27, '160 252H120'),
  route(28, '844 636H862V710H14V290H24'),
  route(29, '1060 622H1028V730H4V252H24'),
  route(30, '1060 622H1028V730H360V176H650V134'),
  // ID instruction fields, controls, register ports and operand selectors
  route(31, '342 390H372'),
  route(32, '480 390H510'),
  route(33, '480 390H494V316H412V288'),
  route([34, 35, 36], '558 338V308H470V288'),
  route(37, '460 134V220'),
  route(
    Array.from({ length: 18 }, (_, i) => 38 + i),
    '516 252H604'
  ),
  route(56, '342 232H364V206H640V220'),
  route(57, '626 424H652'),
  route(58, '534 448V490'),
  route(59, '568 448V496'),
  route(60, '618 288V302H636V476H492V520H500'),
  route(61, '592 520H628V492H652'),
  route(62, '718 404V362'),
  route(63, '342 430H354V326H646V324H658'),
  route(64, '694 288V314'),
  route([65, 66], '510 416H490V576H530V594'),
  route(67, '664 288V298H486V564H474V594'),
  route(68, '342 430H354V682H688V660'),
  route(69, '602 448V564H670V590'),
  route(70, '768 340H810'),
  route(71, '626 424H640V386H784V376H810'),
  route(72, '772 466H810'),
  route(73, '592 520H628V548H790V490H810'),
  route(74, '600 624H618V580H786V534H810'),
  route([75, 76, 77, 78, 79, 81, 82, 83, 84, 85, 86, 87, 88], '742 252H810'),
  route(80, '568 448V460H646V394H792V410H810'),
  route(89, '774 636H810'),
  route(90, '342 430H354V682H790V656H810'),
  route(91, '342 232H364V206H780V216H810'),
  route(92, '674 134V188H800V234H810'),
  route(93, '342 232H364V206H564V184H658V134'),
  route(94, '626 424H640V386H784V172H684V134'),
  route(95, '592 520H628V548H790V180H694V134'),
  route([96, 97, 101], '720 220V196H666V134'),
  route([98, 99, 100], '810 270H774V176H706V134'),
  // EX and bypass inputs
  route(102, '844 290H898'),
  route(103, '1374 372H1388V216H876V310H898'),
  route(104, '1818 352H1836V176H888V330H898'),
  route(105, '918 134V270'),
  route(106, '990 304H1100V334H1170'),
  route(107, '990 304H1010V574H1090V590'),
  route(108, '844 458H898'),
  route(109, '1374 372H1388V216H876V478H898'),
  route(110, '1818 352H1836V176H888V496H898'),
  route(111, '972 134V198H1002V422H944V441'),
  route(112, '990 474H1040'),
  route(113, '844 542H1026V520H1040'),
  route(114, '844 514H864V554H1084V538'),
  route(115, '1134 500H1152V430H1170'),
  route(116, '990 474H1016V582H1190V590'),
  route(117, '844 252H1240V304'),
  route([118, 119], '844 604H1060'),
  route([120, 121, 122, 123, 124], '844 224H858V142H900V134'),
  route([125, 126, 127], '1340 238H1324V190H1016V134'),
  route([128, 129], '1605 244H1586V64H970V80'),
  route(130, '1304 372H1340'),
  route(131, '990 474H1000V566H1320V506H1340'),
  route(132, '844 656H868V678H1318V656H1340'),
  route(133, '844 410H1146V484H1340'),
  route([134, 135, 136, 137, 138, 139, 140], '844 268H1320V270H1340'),
  // MEM and WB
  route(141, '1374 372H1420'),
  route(142, '1374 372H1404V490H1420'),
  route(143, '1374 270H1450V308'),
  route(144, '1460 470V416'),
  route(145, '1524 416V470'),
  route(146, '1374 492H1390V524H1420'),
  route([147, 148], '1374 288H1398V552H1420'),
  route(149, '1564 520H1584V392H1605'),
  route(150, '1374 372H1388V278H1576V332H1605'),
  route(151, '1374 656H1605'),
  route(152, '1374 590H1605'),
  route([153, 154, 155], '1374 616H1605'),
  route(156, '1639 332H1690'),
  route(157, '1639 392H1690'),
  route(158, '1639 428H1754V403'),
  route(159, '1818 352H1846V786H780V574H694V528'),
  route(160, '1639 590H1666V768H792V560H714V528'),
  route(161, '1818 526H1828V750H804V544H734V528'),
  route(162, '1639 226H1690'),
  route(163, '1818 526H1828V242H1818'),
  route(164, '1639 590H1666V244H1690'),
  route(165, '1818 352H1836V216H1818'),
  route([166, 167, 168, 169], '1754 202V52H68V80'),
  route([170, 171], '1639 516H1690'),
  route(172, '1639 590H1666V548H1690')
]

// Collect colocated bus pins; all individual members remain addressable.
const anchors = new Map<string, { x: number; y: number; ids: string[] }>()
for (const route of routes) {
  for (const end of ['source', 'target'] as const) {
    const [x, y] = end === 'source' ? route.start : route.end
    const key = x + ',' + y
    const ids = route.ids.map((id) => pin(linkById.get(id)![end]))
    anchors.set(key, {
      x: x!,
      y: y!,
      ids: [...new Set([...(anchors.get(key)?.ids ?? []), ...ids])]
    })
  }
}
// Observation-only pins have no downstream wire in the architecture index.
export const pins = [
  ...anchors.values(),
  { x: 716, y: 96, ids: ['C_CTRL_HAZARD.stall'] },
  { x: 716, y: 118, ids: ['C_CTRL_HAZARD.halted'] }
]
export const junctions = [
  [148, 390, 21, 22],
  [494, 390, 32, 33],
  [354, 430, 63, 68, 90],
  [364, 206, 56, 91, 93],
  [568, 460, 59, 80],
  [640, 424, 57, 71, 94],
  [628, 520, 61, 73],
  [1010, 304, 106, 107],
  [1000, 474, 112, 116, 131],
  [1028, 730, 29, 30],
  [1388, 372, 141, 150, 103, 109],
  [1404, 372, 141, 142],
  [1666, 590, 160, 164, 172],
  [1666, 548, 164, 172],
  [1836, 352, 159, 165, 104, 110],
  [1836, 216, 165, 104, 110],
  [1828, 526, 161, 163]
].map(([x, y, ...ids]) => ({ x, y, at: x + ',' + y, ids: ids.map(linkId) }))
