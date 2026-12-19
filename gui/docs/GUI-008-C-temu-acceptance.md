# GUI-008 C · 真实 TEMU 接入与验收

[源码调研](GUI-008-A-temu-research.md) · [接口和进程设计](GUI-008-B-backend-architecture.md) · [原始 Monitor 样本](gui-008/monitor.txt) · [写回文件](gui-008/trace.txt) · [逐步基准](gui-008/test_mem.json)

## 本机运行

在 Windows 的 gui 目录执行 `npm.cmd run dev`。默认仍是 Mock。将工具栏后端切到 TEMU，等待状态栏显示已连接。推荐从 test_mem 开始，F10 三次，选 MEM，点 DM，打开 Memory 并点最近写。此时 PC 指向下一条，图里仍是刚执行的 st.w。F5 连续运行或暂停，Shift+F5 复位。终端可输入 `w $a0`、`info w`、`si`、`d 1`、`info r`、`x 2 0x80400000`。原生 `c` 没有可视化暂停和逐条历史，`q` 断开。

本机已在 WSL 的 TEMU 目录执行 `make -B build/temu`。启动前要求有 Linux build/temu、Python 3 和 stdbuf。源码测试依赖交叉工具链，优先从 TEMU_TOOL_BIN、WSL PATH 或仓库同级 tools/loongarch*/bin 唯一匹配处获取。无需修改登录脚本。可在启动 Electron 的 PowerShell 中临时覆盖以下配置。

```powershell
$env:TEMU_DISTRO = 'Ubuntu-20.04'
$env:TEMU_USER = 'nuwanda'
$env:TEMU_REPO = '/home/nuwanda/DigitalDesignLab/LoongArch-CPU-2027'
$env:TEMU_TOOL_BIN = '/home/nuwanda/DigitalDesignLab/tools/loongarch32r-linux-gnusf-2022-05-20/bin'
npm.cmd run dev
```

省略配置时发行版默认 Ubuntu-20.04，用户取 Windows 用户名小写，仓库取对应 Linux 用户主目录下的 DigitalDesignLab/LoongArch-CPU-2027。TEMU_REPO 也可以是有 Linux 可执行文件的 Windows 盘符路径。两端 Git 不自动同步。Output 展示实际源路径和 inst.bin 摘要。

## 真实执行结果

Windows Node 24.15.0 通过 wsl.exe 启动 Ubuntu 20.04.6 的原始 TEMU。每个程序各起两个隔离进程，一个走 Service 和 Observer，另一个通过相同管道直接发 Monitor 命令，单独按列取寄存器和内存值。每步比对 PC、全部 GPR、END、已采样内存，最后比对按序写回。两个进程共享启动方式和 Trace 解析器，另用独立的手动管道样本和指定值断言交叉检查。结果证明接入一致性，不能证明 TEMU 或目标 CPU 实现本身正确。

|程序|指令数（含 trap）|写回数|结束 PC|主要覆盖|
|---|---:|---:|---|---|
|test_mem|14|9|0x80000038|字和字节的 Load / Store、符号扩展|
|test_branch|14|9|0x80000060|beq 两种结果、bne、bgeu|
|test_i12|11|10|0x8000002C|andi、ori、addi.w、sltui、lu12i.w|
|test_r3|8|7|0x80000020|add.w、xor、sll.w|
|test_pca|4|3|0x80000010|pcaddu12i 正负偏移|
|logic|5|4|0x80000014|or|
|合计|56|42|全部 GOOD TRAP|18 种目标编码，8 次数据访存|

Electron 测试使用构建后的真实 Main、Preload 和 Vue 窗口。逐条读回 test_mem 的 Inspector DOM，与留存的 14 组 PC、32 个寄存器对照。另核对完整 9 行 Trace 的 PC、rd、value，检查原生 c 后没有伪造 Datapath。test_branch 在 GUI 抽查已跳转分支。

|检查点|Monitor / 镜像|GUI|
|---|---|---|
|初始|PC 0x80000000，GPR 全零，首字 0x15008004|PC、源码第 6 行和首条反汇编对应|
|监视点|w $a0 后变为 0x80400000|可视化 Run 在第 1 条停下|
|第 3 条|PC 0x80000008，机器码 0x29800085，x 返回 0x00000123|最近提交为 st.w，下一 PC 0x8000000C，Memory 字节 23 01 00 00|
|第 5 条|x 2 返回 0x00000123、0x00000456|暂停于 0x80000014，终端与 Inspector 共用进程|
|第 13 条|ld.b 读 0x80|r12 为 0xFFFFFF80|
|结束|trap 在 0x80000034，最后 PC 0x80000038|已结束，14 条指令，9 条写回，Reset 后 0 条写回|
|test_branch 第 4 条|0x8000000C，r4 与 r5 均为 5|下一 PC 0x80000020，跳过四条指令|

## 页面与截图

System 把装载长度与访问窗口分开展示，使用高位清零映射。选择区域可打开 Memory，支持十六进制、十进制跳转和小端字节查看。上方源码取自本次 WSL 编译，蓝色为下一条，绿色为已完成。无调试映射时只按反汇编地址定位。

![第三条 Store 后的 System 和内存](gui-008/system.png)

Datapath 和 Module Inspector 用同一条执行记录生成五阶段。下面的数据地址为 0x80400000，取 [15:2] 后的目标 D-RAM 行号是 0。架构字 0x00000123 经目标字节交换路径得到 write_data 0x23010000。前者经 Monitor 核验，后者是语义推导。clk 未采集。[查看端口来源表](gui-008/ports.png)

![数据存储器功能路径](gui-008/module.png)

Timeline 选中旧记录后可回放分支比较和下一 PC，状态栏仍保留实时 PC。五阶段切换不会再发送 si。Terminal 在运行中禁用提交，暂停后可输入 Monitor 命令，方向键浏览历史。[查看同一会话的 x 输出](gui-008/terminal.png)和[结束时的 Golden Trace](gui-008/trace.png)。

![条件分支、源码与指令历史](gui-008/branch.png)

## 从点击 Step 开始读源码

以 test_mem 第三条为例，手边保留 `0x80000008`、`0x29800085`、`0x8000000C` 三个值，分别代表执行前 PC、指令字和执行后 PC。行号为本次工作树位置。

1. [DebugToolbar.vue](../src/renderer/src/workbench/DebugToolbar.vue#L52) 的 click 调用 step。[useWorkbench.ts](../src/renderer/src/workbench/useWorkbench.ts) 将会话和布局一起提供给子组件。
2. [session.ts](../src/renderer/src/simulation/session.ts#L261) 从 step 进入 advance 和 guard，确认一次只发布一条完整的结果。[BackendAdapter](../src/shared/backend.ts#L105) 描述可调用的方法，[temuAdapter](../src/renderer/src/simulation/adapters.ts#L59) 绑定窗口接口。
3. [preload](../src/preload/index.ts#L5) 发送 step 请求。[Main](../src/main/index.ts#L40) 检查发送者，[Service.request](../src/main/temu/service.ts#L49) 将整项工作放进队列。
4. [Observer.step](../src/main/temu/observer.ts#L41) 依次读 info r、x 取指，识别 st.w 并采样目标字，发 si 1，再采集寄存器、目标字和 Trace。跟进 [Transport.send](../src/main/temu/transport.ts) 看如何收集无换行提示符，再看 [launch.py](../src/main/temu/launch.py) 如何转交原始输入。
5. WSL 内部从 [cmd_si](../../TEMU/temu/src/monitor/ui.c#L44) 到 [cpu_exec](../../TEMU/temu/src/monitor/cpu-exec.c#L29)、[exec](../../TEMU/temu/src/cpu/exec.c#L141)、[st_w](../../TEMU/temu/src/cpu/i12-type.c#L75)。本条改变内存，不写寄存器。对照 [trace.c](../../TEMU/temu/src/monitor/trace.c) 理解为什么没有新增写回。
6. 返回 [parser.ts](../src/main/temu/parser.ts)，看 assembly 如何用清最高位后的地址核对机器码。Observer 组装 InstructionRecord。[session.apply](../src/renderer/src/simulation/session.ts#L211) 发布，历史游标定位到这条记录。
7. [describeRecord](../src/renderer/src/mock/observation.ts#L213) 提取位域、操作数和访存信息，[signals.ts](../src/renderer/src/features/cpu/signals.ts#L28) 的 project 与 signalSnapshot 生成阶段路径和端口来源。[Datapath](../src/renderer/src/features/cpu/Datapath.vue) 消费路径，[moduleFrame](../src/renderer/src/features/cpu/modules/model.ts#L62) 和 [ModuleInspector](../src/renderer/src/features/cpu/modules/ModuleInspector.vue) 负责模块图和端口表。切换 EX、MEM 时观察 stage，确认 position 和实时 PC 不动。

## 实现范围与复现

- 新增 src/shared/backend.ts、src/main/temu/{transport,parser,observer,service}.ts、raw.d.ts、launch.py 和 src/renderer/src/simulation/{adapters,session}.ts。修改 Main、Preload 和类型声明。
- 页面接入涉及 workbench/{useWorkbench,DebugToolbar,StatusBar,Workspace,Explorer,BottomPanel}，新增 LiveMemory.vue，修改 EditorArea、Inspector、CpuCanvas、SelectionDetails、StageDetails、signals、mock/{demo,observation}。在同期模块工作基础上接入 modules/{model,ModuleInspector,PortTable}。Datapath 和原有测试脚本也有同期修改，未将这些全部归作本轮新增。未跟踪的 modules 目录为当前构建依赖，后续分批提交请保留整组。
- package.json 增加两个脚本，测试位于 scripts/temu-test.cjs 与 scripts/temu-ui.cjs。无需添加 npm 依赖。下列命令均从 gui 运行。

```powershell
npm.cmd run build
npm.cmd run test:datapath
npm.cmd run test:temu
npm.cmd run test:temu-ui
npm.cmd run test:ui
.\node_modules\.bin\electron.cmd scripts/module-inspector.cjs
npm.cmd run lint
```

本机通过 Node/Web 类型检查与三个 Vite 构建、Mock 工作台回归、数据通路测试、真实后端测试、Electron 实测和模块观察器检查。模块专项覆盖 33 个窗口、300 个端口、16 帧。真实记录另外遍历 56 × 33 × 5 个模块阶段组合，断言 Store 字节序、移位、Load 符号扩展、分支结果及部分未知端口。遍历不等于每一个端口都经过独立 RTL 核验。lint 无错误，仍有 3 条非本轮文件的格式警告，其中两条来自 artifacts 下的并行检查副本。npm 还提示现有镜像配置的兼容性。

解析器样本逐字符切分，测试不完整响应、非法范围、格式错误、ANSI、Trace 与结束识别。集成测试覆盖同时提交 si 与 info r、监视点、断开重连、含空格的 Windows 路径、临时合法及非法 bin。通过在测试端暂停接收真实 stdout 模拟丢失响应，验证 15 秒超时路径。异常测试中的 Assertion 来自有意构造的非法机器码。完整本机逐步记录在 artifacts/gui-008/steps.json，重新运行 test:temu 可生成。

## 限制和下一步

- 真实模式仅对上述六个源码测试及仓库 TEMU 下的 bin 对提供入口，不提供任意文件执行。没有可用行号的 trap 宏、裸镜像或 C 源不猜行号。未验证任意 ELF、运行时自修改代码或超大镜像。目标 RTL 的数组布局与 TEMU 的统一 RAM 不同。
- TEMU 没有原生可靠中断、历史恢复、独立无条件跳转指令、真实流水周期或端口采样。没有实现反向执行、RTL Adapter 或板级调试。可视化 Run 以完整记录为先，长程序吞吐、长期内存压力和安装包未验收。
- 后续先用真实 RTL 退役流与有序写回比对，再接入时钟、流水寄存器、冲刷、停顿和前递选择。若要长时间跑程序，可先加分段持久化和 Timeline 虚拟列表，避免扩大内存常驻历史。
- Windows 保持 feat/gui，WSL 保持 main。没有提交、推送、切换或合并。功能改动在 gui 内。WSL 原有 inst.bin、data.bin、golden_trace.txt、log.txt 在测试前后摘要相同。
