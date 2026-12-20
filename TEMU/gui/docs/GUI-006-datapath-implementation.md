# GUI-006 · TEMU GUI 数据通路与工作区

## 快速验收

在 `TEMU/gui` 目录执行 `npm run dev`。打开 Datapath，按右上角最大化按钮，按 Ctrl+B 和 Ctrl+J 收起资源区和底部面板，方便看清完整的信号名与数值。Esc 退出最大化。常规布局下可同时对照源码和 Inspector。

1. 复位后画布预览第一条 `lu12i.w`。Inspector 的 r12 仍为零。切到 WB 能看到预览结果，按 Step 才提交。
2. 复位后在内置终端输入 `si 4`，选择 EX。确认 r13 的 5 和 r14 的 3 进入 ALU，结果为 8。悬浮 ALU，再点击输入端口或线查看位宽、方向和来源。
3. 再 Step 一次，选 MEM。确认 `st.w` 以 r12 为基址，经第二读口取 r15，向 `0x80010000` 写入 8，WB 无寄存器写回。切换 System，.data 显示该字。
4. 再 Step 一次，选 WB。`ld.w` 从内存写回 r16，Memory 不再把这次读取标成修改。
5. 再走两步，选 EX。观察 `beq` 比较器、分支目标与 NPC 回路。观察地址为 `0x8000001C`，架构 PC 已到 `0x80000024`。在 Timeline 回看第 4 步并切换阶段，检查提交计数和寄存器保持不变。
6. 眼睛按钮取消无关路径的淡化。滚轮以鼠标位置为中心缩放，放大后拖动平移。靶心按钮适合画布，100% 表示完整适配。重置视图另会清空选择、退出完整结构显示。工具栏 Reset 负责程序复位。

## 六项交付

| 项目 | 实现与核对点 |
| --- | --- |
| 固定硬件图 | 单张 SVG，五列、四组级间寄存器。33 个部件、300 个端口、174 条逻辑连接。相近信号并束为 116 条正交路径，点击总线可逐项检查。分支点用圆点，单纯交叉不代表连接。 |
| 透明度和选择 | 当前阶段使用主题执行色，其他参与阶段正常显示，无关路径透明度 18%。选中用独立蓝色描边。完整结构按钮只取消淡化。实线表示数据，控制使用虚线，时钟、复位及调试使用点线。淡化仅描述对本条结果的贡献。 |
| 信号值 | 画布根据可用面积给出缩写或部件名和关键值，底部读数随阶段更新。悬停预览，点击查看方向、位宽、条件、来源、实现状态和数值。总线按当前、参与、无关排序。 |
| 阶段详情 | 保留 IF、ID、EX、MEM、WB 布局。取指字节、字段、操作数、存储变化、写回及下一 PC 复用同一观察记录。EX 对应架构文档的 EXE。 |
| 工作区 | 中央只保留 System、Datapath。原 Component 的通用 ALU 示意已由真实输入、运算、输出和按需详情替代。Inspector 保留 PC、32 个编号与别名、HEX/DEC/UDEC、变化标记，可同时看选择详情。最大化时用可关闭的浮层。 |
| 交互与命名 | 复用 VSCode Elements、Codicons 和主题变量。支持滚轮、拖动、缩放比例、适配与重置。标题、终端和演示说明统一为 TEMU GUI。目录和包名沿用 gui。没有新增依赖。 |

原 Changes 的寄存器差异见寄存器悬浮值、WB 和 Timeline。PC 差异见 CPU State 的 PC 行和 Timeline。存储差异见 System 的 DATA 详情、Memory 的高亮和悬浮值、MEM、Timeline。监视点原来只有占位文字，未提供任何可执行功能。保留现有源码下一条与最近提交的两种标记。

## RTL 与目标设计的边界

以 [架构说明](cpu-architecture/architecture.md)、[部件细化](cpu-architecture/部件细化.md)、[实现差异](cpu-architecture/implementation.json) 和 [Mcpu 工程](../../../CPU/Mcpu/Loongarch32_Lite.srcs/sources_1/new/) 交叉核对。目标模型标为 RTL 已有 7 个、部分实现 12 个、目标设计 14 个。这些状态来自组件索引，悬浮或点击可见，不能据此推断 RTL 已通过仿真。

| 区域 | 图中路径 | 实际源码与处理 |
| --- | --- | --- |
| IF | PC、PC+4、NPC、I-ROM、IF/ID | `if_stage.sv:24` 复位释放后使用 pc_next，`Loongarch32_Lite_FullSyS.sv:53` 取 iaddr[15:2]。图按目标使用观察 PC，避免把下一字的内容配给当前指令。 |
| ID | Swap、Fields、Decode、Control、RA2、Regfile、Src 1、ImmGen、Branch +、ID/EX | `id_stage.sv` 有字节交换和 andi 路径，ra2 固定为零。目标把第二读值和立即数分开传递。现有 `regfile.sv` 对 r4 的演示复位值为 0x01010101，Mock 沿用目标全零复位。 |
| EX | Fwd A/B、Src 2、ALU、Compare、EX/MEM | `exe_stage.sv` 的逻辑运算主要实现 ANDI。目标分支在 ID 加偏移，EX 比较并选择 NPC。前递及冒险部件按目标保留，缺少相邻周期数据时不选取旁路。 |
| MEM | D-RAM、Byte lane、MEM/WB | `mem_stage.sv` 为透传，FullSyS 的数据 RAM 例化仍待完成。目标用地址 [15:2] 作为 14 位字下标。字节通道按架构的 COE 反序约定归一化。 |
| WB | WB Mux、RF enable、Debug、寄存器写端口 | `wb_stage.sv` 已有透传和调试输出。图展示目标的载入选择与逻辑写许可。物理 valid 和真实调试采样未知。 |
| 辅助 | SoC、PLL、Reset、Const、Hazard、Forward | 保留硬件索引中的外围和控制通路。stall、halted 属于仅供观察的端口，没有下游连线。 |

通用阶段清单同时包含选择器的多个候选输入，例如 `ld.w` 的 L156/L157，部分指令还列出无关的第二源和调试线。前端按机器码查控制矩阵，利用记录决定结果路径。例如 LOAD 仅使用 L157，STORE 使用 L131 和 L146，分支成立时走 L028、L029、L030。保留原始参考文件，未修改 RTL。

## 从记录到画面

- `position` 是已提交数量。待执行项是 `events[position]`，序列末尾没有待执行项。已提交时观察 `events[position-1]`，复位时预览第 0 项。所选项前后的快照分别是 `snapshots[i]` 和 `snapshots[i+1]`。Inspector 和 System 核心显示 `snapshots[position]`。
- `describe` 以 mask/match 识别机器字，结合控制矩阵、执行前寄存器、已记录写回、访存和下一 PC 生成描述。未知编码保留取指，后续详情提示未知。前端不执行一套新的指令模拟器。
- `project` 把每条有效连接的阶段记入连接、两端端口和所属部件的集合。共享部件可以属于多个阶段。每条连接单独保存数值来源，源端切片不覆盖原始宽端口。总线取成员的最高参与级别绘制，逐项状态在详情中独立显示。
- 切换阶段只改 `state.stage`。缩放、选中和全图按钮只改变视图。图形固定在 1860 × 804 的逻辑坐标内，窗口缩放改变文字密度，不改变硬件位置。

### 数据可信范围

| 标记 | 含义 |
| --- | --- |
| Mock | 预设程序、执行序列、PC、寄存器、唯一已知数据字及记录的算术写回结果。复位时的下一步结果仅供预览。 |
| 语义推导 | 位域、控制值、有效地址、分支条件、扩展值、字节序、逻辑操作数和写回许可。取指详情显示小端内存字节，ROM 侧显示交换前的目标表示。 |
| 未知 / — | 无法确定的旁路选择、有效位、时钟、暂停、真实调试输出、未提供的内存等。未采集 RTL 波形。 |

演示内存只记录 DATA 起始的一个字。System 中连续的两个 64 KiB 区间仅表示展示映射，虚拟到物理的示例映射与目标 RAM 内部字下标分开。比如 `0x80010000` 对应示例物理偏移 `0x00010000` 和目标 RAM 字下标 0。架构文档的 RAM 别名和字节序约定仍需硬件验证。

## 指令与验收结果

| 执行序号 | 观察对象 | 核对结果 |
| --- | --- | --- |
| 1 | lu12i.w | imm20 左移 12 位，ALU 取 PASS_B，r12 得到 0x80010000，读寄存器路径未参与 |
| 2、3、7、9 | addi.w | 立即数符号扩展进入 B 口，分别写 r13=5、r14=3、r4=8、r5=1 |
| 4 | add.w | r13、r14 相加，ALU 结果绕过 RAM，经 WB 送回 r15 |
| 5 | st.w | 地址 0x80010000，rd 指定写入源 r15，写入 8，RAM 侧按目标约定为 0x08000000，无寄存器写回 |
| 6 | ld.w | 同址读取并归一化，WB 选载入值，r16 从 0 变为 8 |
| 8 | beq | r15 与 r16 相等，偏移 8 字节，跳过失败路径。独立测试改变操作数后验证未跳转路径 |
| 镜像中未执行 | addi.w -1 | 保留地址 0x80000020 和译码，未生成虚假的提交记录 |
| 其他 | 指令表其余编码 | 对全部 18 个标准样例验证匹配、字段拼接及若干路径条件，未对每条执行完整硬件仿真。未知编码降级测试通过 |

[实验指令表](cpu-architecture/instructions.json) 及 [TEMU 分发表](../../temu/src/cpu/exec.c) 提供 BEQ、BNE、BGEU。缺少独立的 B、BL、JIRL 指令及相关目标路径，因此跳转场景验证限于条件分支。未增加虚拟跳转模块。

### 可复现检查

在 `TEMU/gui` 下运行。开发版检查需先在另一个窗口启动 `npm run dev`，再将 `GUI_DEV_URL` 设为该次开发服务器输出的本地地址。生产版检查时不要设置该变量。

| 命令或检查 | 结果 |
| --- | --- |
| `python -I docs/cpu-architecture/validate.py docs/cpu-architecture` | 0 错误、0 警告，含 26 个控制信号和 4 组流水寄存器 |
| `npm run typecheck`、`npm run build` | Node、Web 类型检查和三个构建目标通过 |
| `npm run test:datapath` | 通过。逐项核对部件、端口、连接 ID、端点所在部件、穿框与不同源共线冲突，以及上表数据 |
| `npm run dev`、`npm run test:ui` | 实际启动 TEMU GUI。开发服务器和构建版分别通过 62 项 Electron 检查，均无渲染错误。覆盖 9 条记录 × 5 个阶段，固定坐标、状态一致性、源码、System、寄存器、内存、选择、缩放、平移、Run、Pause、Reset、Step 和历史回看 |
| `.\\node_modules\\.bin\\electron.cmd scripts/visual-audit.cjs` | 16 帧和 15 项交互检查通过。测试窗口为 1440×900、1200×760、900×640、800×500 |
| 本次改动的 TS、Vue 和测试脚本 | ESLint 零警告，Prettier 通过，Git 差异空白检查通过 |

开发环境出现 Lit 开发模式和 vscode-button 额外更新提示。npm 提示已有 Electron 镜像配置键在后续版本可能不受支持。本轮未调整依赖或安装配置。原始运行记录写入本地 `artifacts/gui-006/` 下的 `verification.json`、`dev/verification.json` 和 `visual/after/metrics.json`，该目录受 Git 忽略。下方代表截图另存于文档目录。

## 页面截图

![ADD 执行路径与放大的数据通路](gui-006/add-focus.png)

![显示同一张图的完整硬件结构](gui-006/full.png)

![点击 ALU，同时检查端口和架构状态](gui-006/probe.png)

![Store 的独立写入通路与内存变化](gui-006/mem.png)

![分支比较和下一 PC 回路](gui-006/branch.png)

[System 同步](gui-006/system.png) · [Load 写回](gui-006/wb.png) · [900×640 工作区](gui-006/workbench-900x640.png) · [800×500 工作区](gui-006/workbench-800x500.png)

## 修改清单与推荐阅读顺序

下表路径以 `TEMU/gui/src/renderer/src/` 为基准，按从状态到画面的顺序阅读。

| 顺序 | 文件 | 阅读重点 |
| --- | --- | --- |
| 1 | [mock/demo.ts](../src/renderer/src/mock/demo.ts)、[mock/observation.ts](../src/renderer/src/mock/observation.ts) | 固定镜像、执行记录、快照和 describe。移除了旧的单节点提示字段 |
| 2 | [workbench/useWorkbench.ts](../src/renderer/src/workbench/useWorkbench.ts) | observation 与 projection 两个计算属性，区分观察和执行 |
| 3 | 新增 [hardware.ts](../src/renderer/src/features/cpu/hardware.ts)、[signals.ts](../src/renderer/src/features/cpu/signals.ts) | 稳定 ID 与 project。先跟踪一条 L131，再读各个条件分支 |
| 4 | 新增 [layout.ts](../src/renderer/src/features/cpu/layout.ts)、[Datapath.vue](../src/renderer/src/features/cpu/Datapath.vue) | 固定坐标、正交路径、总线端口、视觉状态 |
| 5 | [CpuCanvas.vue](../src/renderer/src/features/cpu/CpuCanvas.vue)、[StageDetails.vue](../src/renderer/src/features/cpu/StageDetails.vue)、新增 [useViewport.ts](../src/renderer/src/features/cpu/useViewport.ts) | 视图、五阶段与滚轮锚点 |
| 6 | 新增 [SelectionDetails.vue](../src/renderer/src/features/cpu/SelectionDetails.vue)、[Inspector.vue](../src/renderer/src/features/inspector/Inspector.vue)、[BottomPanel.vue](../src/renderer/src/workbench/BottomPanel.vue) | 选择详情、寄存器及历史差异 |
| 7 | workbench/TitleBar.vue、Explorer.vue、Workspace.vue 和上层 src/renderer/index.html | 应用命名、操作提示及过时注释清理 |

工程层修改了 `TEMU/gui/package.json` 和 `TEMU/gui/tsconfig.web.json`。新增 [datapath-test.cjs](../scripts/datapath-test.cjs)，更新 [workbench-smoke.cjs](../scripts/workbench-smoke.cjs) 和 [visual-audit.cjs](../scripts/visual-audit.cjs)。未修改 Main、Preload、TEMU、CPU、SOC 或架构参考数据，没有提交、推送或暂存。

## 遗留事项

- 现有架构包在本次工作开始前尚未纳入 Git。构建直接读取 [components.json](cpu-architecture/components.json)、[connections.json](cpu-architecture/connections.json) 和 [instructions.json](cpu-architecture/instructions.json)。后续分批提交时应先纳入架构包，否则干净检出缺少构建输入。
- 窄窗优先显示完整结构与缩写。密集总线的单个端口适合放大后检查，也可通过部件详情进入。图中数据按逻辑阶段显示，不呈现并发指令、停顿周期或冲刷波形。
- 后续可用真实执行记录替换固定快照。需要独立的周期级有效位、相邻指令及选择信号，才能可靠标记前递、冒险控制和具体时序。
