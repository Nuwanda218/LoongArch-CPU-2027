# CPU 架构索引（cpu-architecture）

本目录是实验四目标 CPU 的架构数据包：一张完整五级流水线数据通路的结构化描述，供 GUI 做指令级高亮，也作为 RTL 逐步完善的参照。

**本轮不包含绘图，也不修改 RTL 或 GUI 业务代码。**

## 文件关系

```
architecture.md ── 设计说明与决策（先读这个）
     │
     ├─ components.json     功能部件与端口（33 个部件、300 个端口）
     ├─ connections.json    端口级连线（174 条）
     ├─ pipeline_registers.json  四组流水线寄存器的字段（引用 components 的端口）
     ├─ control_signals.json     控制信号、逐指令控制矩阵、派生规则
     └─ instructions.json        18 条指令（17 条 + trap）的编码与逐级路径
implementation.json ── 现有 RTL 与目标结构的差异、缺陷与未决问题
validate.py         ── 一致性校验器
```

数据文件之间的引用关系：

- `connections.json` 的 `source.port` / `target.port` 必须是 `components.json` 中存在的端口 ID。
- `pipeline_registers.json` 的 `id` 必须是 `components.json` 中的流水线寄存器部件；`fields[].name` 对应端口名（或去掉 `in_`/`out_` 前缀后的逻辑名）。
- `control_signals.json` 的 `producer` / `consumers` 必须引用有效端口；`instruction_matrix` 的 `instruction` 必须与 `instructions.json` 的 `id` 一致。
- `instructions.json` 每个阶段列出的 `components` 与 `connections` 必须在对应文件中存在。

## ID 约定

| 对象 | 格式 | 示例 |
| --- | --- | --- |
| 部件 | `C_<区域>_<名称>` | `C_EXE_ALU` |
| 端口 | `<部件ID>.<端口名>` | `C_EXE_ALU.result` |
| 连线 | `L` + 三位序号 | `L117` |
| 指令 | 助记符小写下划线化 | `add_w`、`pcaddu12i`、`trap` |
| 控制信号 | `CTRL_<名称>` | `CTRL_ALU_OP` |
| 派生信号 | `DERIVED_<名称>` | `DERIVED_BR_TAKEN` |

ID 一旦被 GUI 或绘图引用就应保持稳定；新增对象用新 ID，不复用旧 ID。

## 状态取值

所有实体都带 `implementation` 字段：

- `implemented`：现有 RTL 已具备。
- `partial`：现有 RTL 有对应部件/字段，但功能不完整。
- `planned`：目标结构需要，当前 RTL 完全不存在。
- `defect`（仅 `implementation.json`）：现有实现有错误，需要修正。

绘图与 GUI 建议用线型或颜色区分：实线 = implemented，点线 = partial，虚线 = planned；缺陷单独标注。

## 校验

在任意目录运行：

```bash
python -I gui/docs/cpu-architecture/validate.py gui/docs/cpu-architecture
```

校验内容：

1. 部件、端口、连线、指令 ID 全局唯一。
2. 连线两端端口存在、方向正确（输出→输入）。
3. 声明位宽与源/目标切片一致。
4. 每个部件输入端口恰有一条来源；每个输出端口至少有一条去向（显式标记 `observability_only` 的除外）。
5. 指令引用的部件/连线存在；canonical word 的 `word & mask == match`。
6. `instruction_matrix` 与 `instructions.json` 的 control 字段逐项一致。
7. 控制信号的生产/消费端口方向正确。
8. 流水线寄存器字段名与位宽和端口一致。

当前输出：

```
components: 33
ports: 300
connections: 174
instructions: 18
control signals: 26
pipeline registers: 4
errors: 0
warnings: 0
```

修改任何 JSON 后都应重新运行；`errors` 必须为 0。`warnings` 表示某条连线的两个端点都不在该指令列出的部件中，需要人工判断是模板遗漏还是连线归属写错。

## GUI 使用方式

现有 `CpuCanvas.vue` 的高亮是硬编码的九节点、十三条连线。目标模型可以直接支撑数据驱动的高亮：

1. **由指令字查指令**：用 `instructions.json` 的 `encoding.mask/match` 匹配，或按 `decode_keys` 走 op1/op2/op3 三级表。当前固定演示镜像里的五条指令都能匹配（`add.w`、`addi.w`、`lu12i.w`、`ld.w`、`st.w`、`beq`）。
2. **取当前流水级**：GUI 的 `state.stage` 是 0..4，对应 `IF/ID/EXE/MEM/WB`。注意现有 `demo.ts` 的 stage 名称使用 `EX`，JSON 使用 `EXE`，接入时需要映射。
3. **高亮部件**：取 `instructions[].stages[stage].components`，与画布节点 ID 对应。
4. **高亮连线**：取同一条目的 `connections`，按连线 ID 点亮。
5. **条件路径**：`conditional_paths[].condition` 描述运行时才确定的路径（分支成立、前递来源、载入暂停、字节访存）。这些连线不应默认点亮，应按运行时观察数据（branch taken、forwarding select、addr[1:0] 等）选择性高亮。
6. **气泡/暂停**：`pipeline_registers.json` 的 `valid` 字段与 `control_signals.json` 的 `DERIVED_STALL` 可用于显示气泡和暂停。

### 现有画布节点与目标部件的映射

| 现有节点 ID | 目标部件 |
| --- | --- |
| `PC` | `C_IF_PC` |
| `I-MEM` | `C_IF_IMEM` |
| `Next PC` | `C_IF_NPC_MUX`、`C_IF_PC4` |
| `Decode` | `C_ID_SWAP`、`C_ID_FIELD`、`C_ID_DECODE`、`C_ID_IMMGEN` |
| `Control` | `C_ID_CTRL`、`C_CTRL_HAZARD`、`C_CTRL_FWD` |
| `GPR` | `C_ID_REGFILE` |
| `ALU` | `C_EXE_ALU`、`C_EXE_B_MUX`、`C_EXE_FWD_A`、`C_EXE_FWD_B`、`C_EXE_BRCMP` |
| `D-MEM` | `C_MEM_DMEM`、`C_MEM_BYTE_LANE` |
| `WB MUX` | `C_WB_MUX`、`C_WB_WEGATE` |
| （现有画布没有） | `C_PR_IFID`、`C_PR_IDEXE`、`C_PR_EXMEM`、`C_PR_MEMWB` |

现有九节点视图没有流水线寄存器；目标图需要把四组寄存器画在相邻流水级之间，否则跨级连线会被误画成单周期直连。

### 建议的高亮粒度

- **指令语义路径**（`stages[].connections`）：每条指令固定经过的连线，默认点亮。
- **条件路径**（`conditional_paths`）：根据运行时信号点亮，例如 `taken==1` 时点亮 `L028/L029/L030`。
- **前递路径**：`fwd_a_sel`/`fwd_b_sel` 的取值决定点亮 `L103/L104` 或 `L109/L110`；未发生前递时只点亮 `L102/L108`。
- **气泡**：某级的流水寄存器 `valid=0` 时，该级部件不着色，只标出寄存器本身。

## 绘图 Agent 使用方式

1. 读 `architecture.md` 的第 3–7 节，确定流水级与设计决策。
2. 以 `components.json` 为节点清单：`stage` 决定列/行，`kind` 决定图形（寄存器用矩形、MUX 用梯形、ALU 用 V 形、存储器用双线框、流水线寄存器用窄框）。
3. 以 `connections.json` 为边清单：`source`/`target` 是端口，`width` 标在线旁；`type` 决定线型（clock/reset 虚线、control 细线、data 粗线、forwarding 高亮色、debug 点线）。
4. 所有跨流水级信号必须经过 `C_PR_*`；不要把 `L070` 这类 ID→ID/EXE 的连线直接画到 EXE 部件上。
5. 控制信号不要逐根画满，按 `control_signals.json` 的 `registered_in` 画成经流水线寄存器的总线；每个信号标出产生部件与消费部件。
6. 用 `implementation` 字段区分实线/点线/虚线，用 `implementation.json` 的差异项编号（`I01`、`S03`、`D18` 等）标注。

## 修改流程

1. 先确定改动属于哪个文件：新增部件改 `components.json`，新增连接改 `connections.json`，控制规则改 `control_signals.json`，指令路径改 `instructions.json`。
2. 新增端口必须同时出现在 `components.json` 和至少一条连线中；新增连线两端必须有效。
3. 若新增指令，同时在 `instructions.json`、`control_signals.json` 的 `instruction_matrix` 与 `validate.py` 的 `REQUIRED` 集合中更新。
4. 运行校验，`errors` 必须为 0；把新的计数写回 `architecture.md` 第 9 节和本文件。
5. 不要伪造 RTL 行号。`planned` 部件的 `source` 只写设计依据（TEMU 文件、测试期望或 `architecture.md` 章节）。

## 已知限制

- 实验三、四指导书不在仓库，功能边界由 TEMU 与五组测试推断；超出部分的指令未纳入。
- 数据 RAM 只有 16K 字，`0x80010000` 与 `0x80400000` 别名；目标模型不承诺区分二者。
- 非对齐字访存未定义；目标模型按字地址截断。
- `trap` 用整字匹配，TEMU 用 op1=0x20 整组；工具链只产生 `0x80000000`，实际等价。
- 未实现指令在目标模型中为安全空操作，TEMU 则报 invalid opcode 并终止。
