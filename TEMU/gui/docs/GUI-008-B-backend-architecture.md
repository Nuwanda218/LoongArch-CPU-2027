# GUI-008 B · 统一仿真会话与后端接口

## 接入边界

[调研记录](GUI-008-A-temu-research.md)确认了两个独立约束。TEMU 的 Monitor 每次只能完整处理一条命令，一条 GUI 指令却需要多次交互。另一个约束是写回、寄存器差分、执行指令之间没有一一对应关系。因此以一次单步事务作为 UI 的最小发布单位。

```text
Vue 页面 ⇄ useWorkbench ⇄ simulationSession ⇄ BackendAdapter
                                               ├─ MockAdapter → 本地快照
                                               └─ temuAdapter → window.temu
                                                  ↓ contextBridge / invoke
Main  Service.request → Observer → Transport → wsl.exe → launch.py → TEMU
                       ↑ parser       ↑ stdout 提示符      └─ 只读本次 Trace
                       └─ Update → session → describeRecord → project → moduleFrame
```

[共享契约](../src/shared/backend.ts)规定 connect 同时初始化、选择程序并返回初始状态，disconnect 释放资源。可选 step、command、memory、listen、cycle、restore 由能力决定。Step 与 command 返回的 Update 包含当前状态、原始响应文本（去 ANSI 和回显）、可选的指令记录、结束标记和增量写回。CPU 刷新复用事务返回值，用户可另发 info r。输出与状态变化通过 Update、stderr/exit 通知及 Vue 响应式状态传播。新的 Adapter 可以独立实现其支持的子集。

|能力|Mock|TEMU|
|---|---|---|
|指令 Step / 可视化 Run、Pause / Reset|固定快照|真实 si 1 / 会话调度 / 同程序重启|
|架构状态|演示值|info r|
|任意地址内存|仅演示字|按需 x，单次 1–256 字|
|Monitor / Watchpoint|本地演示命令|原生 Monitor，w、info w、d|
|写回|固定事件|增量读取当前文件|
|恢复历史|演示游标可恢复|只读浏览|
|真实周期 / 电气信号|无|无|

[会话](../src/renderer/src/simulation/session.ts)负责调度、游标和数据发布。[两个适配器](../src/renderer/src/simulation/adapters.ts)共用 BackendAdapter。现有工作台布局、选择、缩放与面板逻辑仍在 useWorkbench。为兼容原有测试，观察函数沿用 mock/observation.ts 路径，真实入口 describeRecord 接收真实状态、镜像和单条记录，不索引演示 events。原有演示视图仍以固定序列渲染。

## 数据与时间

- ArchitectureState 保存无符号 PC 和 32 个 GPR。当前 TEMU 没有提供额外可读的体系寄存器。
- InstructionRecord 保存执行前 PC、机器码、汇编、前后状态、变化寄存器编号、可选的访存地址/宽度/读写及前后字、下一 PC、写回与停机原因。地址由 I12 位域和前态推得，访存数据由 x 实测。字节操作采集覆盖它的对齐字。Load 不改内存，后值沿用前值。Store 再读一次。Trace 写回与数值变化分别保留。
- live 指向最近一次真实响应，position 只决定观察对象。浏览历史时 Inspector、源码及图跟随选中记录，状态栏 PC、Memory 和 Trace 仍属于实时进程。此时不能单步或发送 Monitor 命令，可返回实时或复位。五阶段仅改变 stage。复位后的首条只预览取指。
- Run 等待本条事务完成后才安排下一条，TEMU 间隔 110 ms，Mock 650 ms。Pause 取消后续调度，进行中的步骤完成后一次发布。Monitor 的 c 和多条 si 是原生批量操作，无法中途可靠暂停。返回后重读 CPU、Trace，清除上段 Timeline，标明采样中断；下次可观察单步才重建图。保留最近 512 条指令、4096 条写回和 200 条终端消息。
- Reset 与换程序关闭进程并重新连接，清空旧游标、记录、阶段、内存窗口与 Watchpoint。每次重新构建所选源码，若同名程序的指令摘要变化会报告。Memory 只在挂载、地址窗口或执行版本变化时读取 16 字以内，淘汰旧异步响应。
- [信号投影](../src/renderer/src/features/cpu/signals.ts)复用目标指令表、连线、端口宽度和控制矩阵。SignalSnapshot 包含模块、端口、宽度、值、阶段、参与标记与标准来源。Mock 表示示例，TEMU Observed 表示架构量或取指字，Derived 表示位域、选择、地址、功能路径或字节序换算，Unknown 为无依据，RTL Observed 预留。图上的高亮表示本条指令逻辑贡献。真实模式不填流水寄存器端口或冒险、前递控制。ALU 算术结果利用已观察写回，不独立仿真整机。诊断比对取指、写回、预期下一 PC、访存与读写结果，遇到不符停止连续调度并报告，保留真实 CPU。

## 进程、协议与文件

1. 切到 TEMU 时先列出真实目录。Renderer 传递相对于 TEMU 的目标路径，Preload 的 tree 和 read 接口只提供目录和只读预览，不暴露通用 IPC 或 shell。目录读取独立于 Monitor 队列，失败不关闭已加载的程序。Main 检查窗口和主 frame，拒绝页面导航，保持 sandbox、contextIsolation 和关闭 nodeIntegration。只允许已知命令和可打印 ASCII 单行，最多 160 字符，禁止伪造提示符，x 和内存地址有范围检查。q 走有序关闭。
2. Main 用参数数组启动系统 wsl.exe，配置只取启动环境。固定 Python 监督程序作为构建资源嵌入，Base64 用于完整传递多行 Python。没有 shell 插值、HTTP、套接字或 PTY。仓库、工具链和 WSL 环境必须受信任。Windows 盘符路径通过 wslpath 转换。
3. [launch.py](../src/main/temu/launch.py) 直接启动仓库中的 `TEMU/build/temu`。选择 ELF 时从节表读取已链接的 .text 和 .data，选择 bin 对时用符号链接引用原始文件。WSL 的 `/dev/shm` 临时目录隔离会话的输入、日志和 Trace。GUI 不调用 make、编译器、链接器或交叉工具链。详见 [WSL 文件树和运行目标](GUI-010-wsl-workspace.md)。
4. 第一行是监督程序的镜像元数据，之后 TEMU 直接写 stdout。Main UTF-8 流解码后累积到行首且位于末尾的提示符。stderr 独立通知。stdout 中保留普通诊断与程序输出，解析只认相应结构行。收到完整提示符后，Main 以单独控制字节请求监督程序读取已刷新的 Trace 增量，以记录分隔符结束。这些控制字节和元数据不进入 TEMU，Monitor 只收到原生文本。命令队列包住整项事务，避免另一个按钮或 Memory 请求插入其中。
5. 启动超时 45 秒，单次响应 15 秒，响应上限 400 万字符，单次 Trace 增量上限 1 MiB。失败关闭会话，不自动重试可能已经执行过的指令。正常关闭发送 q，超时关闭 stdin，监督程序在 EOF 后只终止自己持有的子进程，Main 最后仅对本次 wsl.exe 句柄兜底。关闭窗口、重载或渲染进程消失时释放服务。没有全局 kill 或 WSL shutdown。

## RTL 接入位置

未来由独立 Adapter 实现 cycle，返回 CycleSnapshot 和带周期来源的 SignalSnapshot。会话需要增加周期游标和退役事件关联，选中阶段不代表时钟推进。只有实际采集到的端口才能标记为 RTL Observed，检查点恢复同样需要独立的 restore 能力。现有枚举只用于 TEMU 示例选择，接入不同程序格式时需扩充装载描述和后端选择器。当前没有可执行 RTL 入口。
