# 系统结构

[TEMU Studio](../TEMU/gui/README.md) 位于 `TEMU/gui`。Windows 负责交互和进程管理。WSL 负责读取文件、装载程序和仿真执行。CPU 与 SOC 保留各自的硬件工程，启动桌面调试无需构建 Vivado 项目。

```text
Vue 工作台 → SimulationSession → Mock Adapter → 内置样本
                             ↘ TEMU Adapter
                                ↓ Preload / IPC
                         Service → Observer → Transport
                                                 ↓ wsl.exe
                              Python 启动器 → TEMU Monitor
                                    ↓              ↓
                               ELF / BIN       CPU / Trace
```

## 文件浏览与执行

1. [会话与适配器](../TEMU/gui/src/renderer/src/simulation/adapters.ts)为两种模式提供共同入口。真实模式通过 Electron 桥接层发出请求。[主进程](../TEMU/gui/src/main/index.ts)检查消息来源，[Service](../TEMU/gui/src/main/temu/service.ts)验证路径、命令与参数。
2. [Transport](../TEMU/gui/src/main/temu/transport.ts)通过 `wsl.exe` 传递参数。目录扫描和预览各用独立请求。[启动器](../TEMU/gui/src/main/temu/launch.py)只扫描选定的 TEMU 子树，排除顶层 gui、Git 元数据和符号链接。首次获取目录不会自动执行程序。
3. 加载时固定执行该仓库的 `TEMU/build/temu`。选中的 ELF 只提供指令段和数据段。已有 bin 对通过符号链接使用。WSL 在 `/dev/shm` 内隔离各次会话的镜像、日志与 Trace，正常结束时清理。无需把模拟器或工程复制到 Windows。Electron 自身仍可能写入用户配置与缓存。
4. [Observer](../TEMU/gui/src/main/temu/observer.ts)协调 Monitor 操作，组合 CPU、内存和写回记录。[仿真会话](../TEMU/gui/src/renderer/src/simulation/session.ts)将快照交给寄存器、时间线、汇编和数据通路视图。

## 观察范围

TEMU 提供指令级状态。寄存器与内存可以对照 Monitor，Golden Trace 仅记录真实写回。数据通路中的部分信号由指令和状态推算，无法确定的值标记为 Unknown。流水线级别的硬件时序仍需 RTL 仿真验证。

[适配器与通信细节](../TEMU/gui/docs/GUI-008-B-backend-architecture.md) · [信号与模块](../TEMU/gui/docs/GUI-007-module-inspector.md) · [文件格式和边界](../TEMU/gui/docs/GUI-010-wsl-workspace.md)
