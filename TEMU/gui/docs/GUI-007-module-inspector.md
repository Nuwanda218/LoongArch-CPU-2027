# GUI-007 · TEMU GUI 硬件模块观察器

## 从一条指令开始

在 Mock 演示中 Reset，在终端输入 `si 4`，选择 EX，再悬停或点击 ALU。观察指令是 `0x8000000C add.w $t3, $t1, $t2`。输入为 5 和 3，操作码为 `0x18`，写回目标是 r15。右侧 CPU State 显示的 PC 为 `0x80000010`，它指向下一条待执行指令。切换 ID 与 WB 可以对比寄存器写回前后的值，Steps 保持 4 / 9。

![EX 阶段的 ALU 与工作区](gui-007/alu.png)

原先悬停只列少量端口，点击后在右栏重复列出部件说明和端口，很难看出选择器选了哪一路、寄存器读写同哪一行有关。现在 System 和 Datapath 继续负责全局关系，点击部件才打开单个非模态观察窗口。右栏保留架构快照和原有端口、网络检查。没有增加中央标签页、图形库或独立仿真器。

## 交互与渲染

- 鼠标停留 260 ms 后，四列端口表按输入、输出分组。优先靠右或靠左，再尝试上下方向。移出留出 175 ms 跨越间隙，到达浮窗后可滚动。缩放、按下鼠标、点击部件和销毁视图都会清理浮窗。窗口太小且四周都无法容纳最小预览时隐藏浮窗，仍可点开端口表。
- 点击、Enter 或空格打开同一窗口。Vue Teleport 将浮层放至 body，避开画布滚动容器。切换部件保留窗口几何位置。拖标题栏移动，拖右下角调整大小，双击标题栏或点击最大化按钮切换，右上角关闭。窗口最大化保留顶部运行工具栏。切换到 System 时观察窗口随 Datapath 卸载。
- 窗口阶段按钮与画布下方五阶段共用 `state.stage`。指令由工作区 Step、Run、Reset 或 Timeline 选择。详情右上角列表按钮可看全部端口与来源。图中端口文字悬停提供位宽、含义和来源。
- 逻辑图坐标宽 640，SVG 按比例缩放。窄窗口保留最小可读宽度，允许局部滚动。长流水寄存器阵列独立滚动。绿色实线表示有效数据，蓝色虚线表示控制，灰线表示未选或缺少依据。橙色为地址，浅黄为数值。阶段栏和参与标识区分当前阶段与同一指令的其他阶段。

## 文件和推荐阅读顺序

以下路径以 `TEMU/gui/` 为根，CPU 目录为 [src/renderer/src/features/cpu](../src/renderer/src/features/cpu)，所有新增渲染代码位于其 [modules](../src/renderer/src/features/cpu/modules) 子目录。

1. 从修改的 [Datapath.vue](../src/renderer/src/features/cpu/Datapath.vue) 找到节点的 `@click` 和 `inspect`。这里清除悬停并设置 `opened`。端口和连线仍走原有选择机制。由连线详情跳转到端点部件也打开观察窗口。
2. 看新增的 [ModuleInspector.vue](../src/renderer/src/features/cpu/modules/ModuleInspector.vue)。窗口只保存位置、大小和图表切换状态。对照 [PortHover.vue](../src/renderer/src/features/cpu/modules/PortHover.vue) 的定时器与定位、[PortTable.vue](../src/renderer/src/features/cpu/modules/PortTable.vue) 的紧凑与完整模式。
3. 看新增的 [model.ts](../src/renderer/src/features/cpu/modules/model.ts) 中的 `moduleFrame`。按硬件 ID 查部件和端口，关联共享投影，生成值、来源、提示和参与状态。向上追踪 [hardware.ts](../src/renderer/src/features/cpu/hardware.ts)、修改的 [signals.ts](../src/renderer/src/features/cpu/signals.ts) 中的 `project`、[observation.ts](../src/renderer/src/mock/observation.ts) 中的 `describe`。本轮为投影补齐常量、顺序 PC 候选、有效选路以及可确认的写入前 RAM 字。没有在窗口内执行指令。
4. 看新增的 [diagram.ts](../src/renderer/src/features/cpu/modules/diagram.ts) 如何选取绘图函数。例如 ALU 进入 [compute.ts](../src/renderer/src/features/cpu/modules/compute.ts) 的 `alu`。再看同目录的 [encoding.ts](../src/renderer/src/features/cpu/modules/encoding.ts)、[memory.ts](../src/renderer/src/features/cpu/modules/memory.ts)、[control.ts](../src/renderer/src/features/cpu/modules/control.ts)。
5. 新增的 [scene.ts](../src/renderer/src/features/cpu/modules/scene.ts) 组织端口、线条、轮廓和文字。[ModuleDiagram.vue](../src/renderer/src/features/cpu/modules/ModuleDiagram.vue) 把这些元素统一渲染成 SVG。以 `C_EXE_ALU.b` 为例，对照连线 L115、窗口端口表和 EX 操作数。
6. 阅读扩展的 [datapath-test.cjs](../scripts/datapath-test.cjs)、[workbench-smoke.cjs](../scripts/workbench-smoke.cjs) 和新增的 [module-inspector.cjs](../scripts/module-inspector.cjs)。前者检查纯数据，一般工作区回归更新了模块入口断言，最后一个脚本验证实际渲染与窗口操作。

## 图示覆盖及依据

硬件 ID 与端口参见 [components.json](cpu-architecture/components.json)，拓扑参见 [connections.json](cpu-architecture/connections.json)，编码和控制参见 [instructions.json](cpu-architecture/instructions.json) 及 [架构说明](cpu-architecture/architecture.md)。下表省略统一前缀 `C_`。RTL 相对目录为 [CPU/Mcpu/Loongarch32_Lite.srcs/sources_1/new](../../../CPU/Mcpu/Loongarch32_Lite.srcs/sources_1/new)。

| 部件 | 数量 | 内部图示和依据 |
|---|---:|---|
| EXE_ALU | 1 | 凹口 ALU 图与功能路径。defines.v 的 8 位编码，exe_stage.sv 24–35 当前只实现 ANDI。ADD、PASS_B 等按目标控制表解释 |
| ID_SRC1_MUX、ID_RA2_MUX、EXE_B_MUX、IF_NPC_MUX、WB_MUX、EXE_FWD_A、EXE_FWD_B | 7 | 二选一或三选一。id_stage.sv 87–90 仅有部分源选择逻辑。其余按目标设计，前递 2 选 MEM、1 选 WB、0 选本级，缺少选择信号时不点亮任何候选 |
| ID_REGFILE | 1 | regfile.sv 24–86 的双读、非零地址写入。局部阵列使用记录前值，WB 且非预览时显示已写回值 |
| ID_FIELD、ID_DECODE、ID_IMMGEN | 3 | id_stage.sv 35–90 及目标指令表。分别绘制切片到端口、编码匹配到单热输出、零扩展或符号扩展及高位拼接。位宽按 3R、2RI12、1RI20、2RI16 分配 |
| IF_PC、IF_PC4、ID_BR_ADD | 3 | if_stage.sv 13–26 和 defines.v 的 PC_INIT。寄存器与加法器分开。分支目标使用 PC 加符号扩展后左移两位的偏移。当前 RTL 的 iaddr 接 pc_next，图中用目标架构的取指语义 |
| IF_IMEM、MEM_DMEM | 2 | Loongarch32_Lite_FullSyS.sv 31–56 实例化 inst_rom，data_ram 仍为 TODO。地址 [15:2] 对应字索引，显示局部阵列和访问前内容，D-RAM 为目标设计 |
| ID_SWAP、MEM_BYTE_LANE | 2 | id_stage.sv 35 的指令字节重排和目标访存通道。字访问反序，字节访问使用 3 − addr_lsb。目标 RAM 只有 we，字节写采用读改写，没有虚构独立字节使能端口 |
| PR_IFID、PR_IDEXE、PR_EXMEM、PR_MEMWB | 4 | ifid_reg.sv、idexe_reg.sv、exemem_reg.sv、memwb_reg.sv 与 [目标级间字段](cpu-architecture/pipeline_registers.json)。按字段配对 D/Q，展示位宽和已有控制脚 |
| ID_CTRL、EXE_BRCMP、CTRL_HAZARD、CTRL_FWD、WB_WEGATE | 5 | id_stage.sv 53–72 的部分译码及目标控制规则。控制扇出、比较条件、冲刷与前递优先级、写使能门控。真实停顿和前递判定尚不可知 |
| SOC_PLL、SOC_RSTSYNC、CONST | 3 | Loongarch32_Lite_FullSyS.sv 10–24、defines.v 24 和目标 TRAP 编码。展示分频、复位条件和常量输出 |
| WB_DEBUG | 1 | wb_stage.sv 22–29 的四组输入输出直通关系，未采集外部调试值 |
| SOC_PINS | 1 | **端口框图回退**。Loongarch32_Lite.sv 和 FullSyS 的外部接口集合，无内部运算逻辑 |

共 33 个部件，32 个有对应功能表达，1 个接口框图。图示覆盖数量和 RTL 完成度分别统计，窗口标题下方沿用架构清单的实现状态。

## 观察数据和可靠性

- 预览没有提交。演示中 position 为 0 时预览首条，其他位置观察上一条完成记录。历史查看时用所选记录的 before / after，不能用最新寄存器值反推读操作数。寄存器堆的“待写入”描述该逻辑阶段，右栏是所选记录边界上的架构快照。
- 端口按同一个 `projection.readings` 取数。Mock 值来自固定记录，语义推导来自控制表、切片、扩展、地址与字节序规则。`未用` 代表指令明确不使用该输入或结果，`—` 表示没有可靠数据，真实 0 按位宽显示。已知但未选的候选可以保留数值，线路弱化。
- 前递来源、有效位、时钟沿、真实复位电平、暂停与冲刷、外部 debug 引脚未采集。时序寄存器两侧是同一条记录的字段投影。硬件状态未知时保留结构。rf_we 表示架构写回许可。阵列只有演示程序与已知数据字，缺失位置不补零。
- 界面消费工作区给出的记录，不启动后端。后续指令级接入应由工作区提供程序镜像、执行前后状态和访存记录，沿用同一投影入口。周期级接入需另带周期、流水级、端口稳定 ID、位宽、数值及有效性，再以 RTL 来源标明实采样本。保留语义推导作对照，不能把指令序号当周期号。

## 验收

以本地提交 `ce1e7eb` 加 GUI-007 改动隔离复测。工作区同时出现 GUI-008 开发，以下截图和功能结果限定于 Mock 模式。Electron 使用真实 Chromium 离屏窗口，节点覆盖使用 DOM 事件，拖动和缩放手柄使用 Electron 指针输入。没有连接真实硬件。

| 检查 | 结果 |
|---|---|
| npm run build，含两项 typecheck | 通过，npm 有既有镜像配置警告 |
| npm run test:datapath | 通过。18 种编码、9 条执行记录、分支取与不取、未知指令。另检查 33 × 10 个观察位置 × 5 阶段共 1,650 组模块图及端口一致性 |
| npm run test:ui | 62 项通过，渲染错误 0。包括 System、Datapath、Memory、Registers、终端和运行控制 |
| electron scripts/module-inspector.cjs | 33 个部件悬停、四列表格、300 个端口排序、点击打开、窗口复用、关闭、移动、调整尺寸、最大化与恢复通过。验证 Step、Run、Pause、Reset 及双向阶段切换，16 张截图。抽检 SVG 文字边界及相交，无报告项 |
| electron scripts/visual-audit.cjs | 既有工作区 16 帧与交互检查通过 |

共享工作区复核也通过了 build、test:datapath、test:ui（62 项，0 个渲染错误）和观察器专项脚本。专项脚本使用独立 Chromium 用户目录，避免与运行中的 Electron 共享缓存。GUI-008 的后端、执行会话和工作区变更不属于本轮验收范围。两批改动涉及同一份 signals.ts，后续提交需按差异块核对。Windows 工作区的该文件使用 CRLF，默认 git diff --check 会报告行尾空白，按 cr-at-eol 检查通过。

在 `TEMU/gui` 目录运行前述 npm 脚本。Windows 下后两项可用 `./node_modules/.bin/electron.cmd scripts/module-inspector.cjs` 和 `./node_modules/.bin/electron.cmd scripts/visual-audit.cjs`。观察器脚本将截图及 check.json 写入 artifacts/module-inspector。视觉检查覆盖普通工作区、Datapath 最大化和 1440×900、1024×700、800×500 请求尺寸。极窄窗口和长阵列允许图内滚动。自动文字相交检查不能替代所有缩放比例下的人工判读。

## 截图与演示核对点

| 操作 | 观察结果 |
|---|---|
| Reset，选择 EX | [PASS_B](gui-007/pass-b.png) 的 A 未用，B 直达结果。[ImmGen](gui-007/imm.png) 将 20 位字段补 12 个低位零 |
| 记录 2 | [小窗 800](gui-007/small-800.png) 与 [1024](gui-007/small-1024.png) 中 ADDI.W 读取真实零并加 5 |
| 记录 4 | [四列悬停](gui-007/hover.png)、[MUX](gui-007/mux.png)、[寄存器堆](gui-007/regfile.png)、[Fields](gui-007/fields.png)、[Decoder](gui-007/decoder.png)、[Control](gui-007/control.png)、[级间寄存器](gui-007/pipeline.png) 共用 ADD.W 记录 |
| 记录 5、6 | [ST.W](gui-007/store.png) 将 8 写到 0x80010000，无寄存器写回。[LD.W](gui-007/load.png) 将原始字 0x08000000 还原为 8 |
| 记录 8 | [BEQ](gui-007/branch.png) 比较 8 和 8，[NPC](gui-007/npc.png) 选取 0x80000024，跳过 0x80000020 |
