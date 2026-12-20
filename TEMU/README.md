# TEMU 与 TEMU Studio

[gui/](gui/README.md) 是 Windows 图形调试器，与命令行共用同一个 Linux 模拟器。GUI 只读取编译产物。使用图形界面时，在 WSL 仓库根目录执行 `make -C TEMU build/temu`，再准备目标 ELF 或成对的 bin 文件。无需提前运行 `make run`。

[图形界面快速开始](../docs/quick-start.md) · [选择与刷新程序](../docs/user-guide.md) · [环境检查](../docs/environment.md)

以下为命令行流程。GUI 的 Trace 存放在独立会话中，直接在 Golden Trace 面板查看。

# 1. TEMU工程目录介绍

· 目录结构：

	+--loongarch_sc/        	: 测试程序目录
   	|        
   	|--temu/		        	: temu源程序目录
  	|
   	|--Makefile			        : make脚本

· 目录"loongarch_sc"用于保存测试程序，并对其进行编译，包含build和src文件夹，convert.c，default.ld， Makefile文件。
目前测试程序仅支持汇编形式。

# 2. TEMU的使用步骤

· (1). 在终端进入目录”loongarch_sc“，输入“make”，编译测试程序。此时，在TEMU工程根目录下生成两个可加载的二进制文件“inst.bin”和“data.bin”，分别对应测试程序的指令段和数据段。

· (2). 在终端退回TEMU工程根目录，输入“make run”，编译temu指令集仿真器并启动。

· (3). 如果需要重新编译测试程序和temu仿真器源代码，请在TEMU工程根目录下输入“make clean”，然后重复前两步。

· (4). 如果只想编译temu仿真器源代码，请在TEMU工程根目录下输入“make clean-temu”，然后再输入“make run”即可。

# 3. Golden Trace

每次运行 TEMU 都会在 TEMU 工作目录生成 `golden_trace.txt`。格式为每行 `pc rd value`：

```text
# pc rd value
0x80000000 0x04 0x80400000
```

- 只记录真正写通用寄存器的指令；分支、`st.w`/`st.b`、`trap` 不记录，写 `$r0` 不记录。
- PC 是虚拟地址，`rd` 是寄存器编号（0-31），`value` 是写回值。
- 可用 `TEMU_TRACE_FILE` 环境变量指定其他输出路径。

运行现有汇编程序后，在 `(temu)` 提示符输入 `c` 跑完，再输入 `q` 退出，即可在 TEMU 根目录看到该文件。

专项测试：

```bash
python3 TEMU/tests/test_golden_trace.py --json /tmp/golden-trace.json
```

专项测试逐条核对五组汇编的 PC、寄存器号和写回值；另验证循环重复 PC、or、写 r0 排除、相同值写回、单步和监视点恢复、退出刷新、运行截断及指定路径。阶段检查点见[项目根目录 README](../README.md)。
