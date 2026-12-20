# GUI-008 A · TEMU 源码与实测

开工时 Windows feat/gui 在 ce1e7eb，领先跟踪分支 4 个提交，已有 signals.ts 修改和未跟踪的 modules、配置、资源、文档。工作过程中另有 Datapath 和模块图文件陆续写入。Ubuntu-20.04 (20.04.6, nuwanda) 的 /home/nuwanda/DigitalDesignLab/LoongArch-CPU-2027 在 main 81ea5fc，干净。两端 HEAD:TEMU 都是 37149e4a10931c5a36d1f67390f813512258bdbd。以下行号相对 TEMU/temu/src，依据现场代码与普通管道验证。

## 从 ELF 到第一条指令

main.c:6–16 先 init_monitor，再 restart，最后 ui_mainloop。monitor/monitor.c:14–42 用 argv[1] 打印欢迎词，当前目录 log.txt 写模式打开，然后初始化 Trace、正则、监视点。45–80 固定读 inst.bin 到物理 0，data.bin 到 0x10000。前者不能为空，后者可空但文件必须存在。没有 ELF、COE 或任意路径加载选项，也没有镜像越界检查。restart 截断 Trace，PC 设为 0x80000000，初始化 DRAM。cpu/reg.c:4 的静态存储期对象在新进程中清零，restart 自身不清 GPR。

在 WSL 仓库执行下列命令（交叉工具目录在 PATH）。这次用现有 test_mem ELF，工具位于同级 tools/loongarch32r-linux-gnusf-2022-05-20/bin。loongarch_sc/Makefile:36–62 也是 objcopy 分段，默认 all 会覆盖父目录 bin，测试不要直接用 all。

```bash
cd TEMU
make -B build/temu
root=$PWD
cd "$(mktemp -d)"
for pair in text:inst data:data; do
  loongarch32r-linux-gnusf-objcopy -O binary -j ".${pair%:*}" "$root/loongarch_sc/build/test_mem" "${pair#*:}.bin"
done
TEMU_TRACE_FILE=golden_trace.txt "$root/build/temu" test_mem
```

## Monitor 逐项核查

monitor/ui.c:18–32,118–139,214–末尾使用 readline，普通管道也有命令回显，提示符为行首 `(temu) `，无换行。EOF/退出返回 0。下表命令均同步，除了 c、长 si 外通常立即回提示符，q 不回提示符。常规错误在 stdout。均可供 GUI 终端用，自动解析只取格式明确的行。

|命令及 ui.c 附近行号|行为和 stdout|失败与接入注意|
|---|---|---|
|help [名字] 140|只读，逐行 name - description|Unknown command，描述不作协议|
|c 35|cpu_exec(UINT32_MAX)，改变 CPU，遇 END/监视点停|无可靠外部暂停，大量指令不打印明细，可能长期占用|
|q 40|退出进程，无 CPU 操作|无结束提示，以退出码判断|
|si [N] 44|默认 1，改变 CPU，打印物理 PC、四个高位在前的字节和汇编|Usage: si [N]，N 为正十进制 uint32，超过 10 不打印单条，END 后提示 Program execution has ended|
|info r 61|只读，32 行别名、0x 八位值、有符号十进制，再一行 $pc|Usage 或 Unknown subcommand，ra、a0 无 $，按顺序和名称校验|
|info w 71|只读，Num Expression Value 或 No watchpoints.|同上，表达式可有空格|
|x N EXPR 80|只读，每行 0x地址: 0x字，步长 4|Usage、invalid memory range 或表达式错误，先清 bit31，再检查整个范围|
|p EXPR 165|只读，十六进制、无符号、有符号三列|Usage、division by zero 等|
|w EXPR 181|改变监视点池，Watchpoint N 及 initial value|Usage、表达式过长、池满等|
|d NO 194|删除监视点，Deleted watchpoint N|Usage、Invalid watchpoint number、No watchpoint number|

monitor/expr.c:41–83,114–167,187–末尾支持整数、寄存器、括号、算术、比较、布尔短路和解引用，token 有上限。DEBUG 在 include/common.h:5 定义，表达式会夹带 ANSI 彩色 match rules 日志。monitor/watchpoint.c:103–146 逐条重求值，变化打印 Old/New，求值失败也可停。无 reset、pause、反向或周期命令。

## 执行与写回

monitor/cpu-exec.c:19–84 用局部倒计数，没有累计计数接口。RUNNING 时屏蔽 PC 最高位，cpu/exec.c:66–156 取四字节，按主码及子码分派。cpu/3r-type.c:30–55 实现 add.w、or、xor、sll.w，i12-type.c:30–115 实现 ori、andi、addi.w、sltui、ld/st.b、ld/st.w，i20-type.c:24–38 实现 lu12i.w、pcaddu12i。branch.c:20–45 的 beq、bne、bgeu 成立时先加有符号偏移乘 4 再减 4，外层一律加 4。无独立 b/jirl 实现。memory/memory.c:7–20 访问 dram.c，include/memory/memory.h:6 定义 128 MiB，小端，虚拟 0x80000000–0x87ffffff 和低地址别名共用。ld.b 符号扩展。

cpu/special.c:7–30 非法指令 assert，主码 0x20 打印 HIT GOOD TRAP 并置 END。外层仍加 4 再返回，END 优先于监视点。trap 未更新 assembly，打印行可能沿用上一条文本。单步应核对执行前 info r 和 x、si 1 的物理地址及字节、执行后 info r，必要时前后 x。不能把 si 打印的物理地址直接当虚拟 PC。

cpu/exec.c:141–150 在写回标志成立时调用 monitor/trace.c:10–51，之后 r0 归零。TEMU_TRACE_FILE 或工作目录 golden_trace.txt，每次 init 和 restart 以 w 打开，两个 # 头，0x八位PC 0x两位rd 0x八位值，逐条 fflush，atexit 关闭。r0 不记录，同值写回可记录，分支、Store、trap 不记录。不能用寄存器差分或 Trace 代替指令历史。

## 管道实测

[完整命令与输出](gui-008/monitor.txt)（stderr 空）和 [真实 Trace](gui-008/trace.txt) 来自同一进程。w $a0 后 c 在 0→0x80400000 暂停，d 1 后两次单步，x 读到 0x123。继续至 trap 0x80000034，PC 0x80000038，r12 为 0xffffff80，9 条写回。q 成功退出。单独在临时目录用四字节 ff 和 stdbuf -o0 触发 [断言](gui-008/invalid.txt)，退出码 134。未改动原程序。另测单纯 -g 对 .S 无行号，传 -Wa,--gdwarf-2 后 objdump -dl 将前三条定位到 test_mem.S 第 6、7、8 行。

## GUI 现状与接入点

调查时没有独立 Simulation Session。workbench/useWorkbench.ts 从 mock/demo.ts 的 image、events、snapshots 取数，setInterval 每 650 ms 改 position，暂停清定时器，Reset 清位置。文件、终端和 Timeline 都在本地。EditorArea、Explorer、DebugToolbar、StatusBar、BottomPanel、CpuCanvas 直接引用固定序列或地址。Inspector 读前后快照。mock/observation.ts 从编码和架构状态构造五阶段，features/cpu/hardware.ts 读目标架构 JSON，signals.ts 投影到拓扑，Datapath、SelectionDetails 和 modules/model.ts 消费端口。PC、GPR、内存归执行会话，端口值与参与阶段归逻辑观察，缩放、选中、布局和页签只归 UI。应保留这些组件和拓扑，把实时状态与历史游标分开。
