# TEMU Studio

LoongArch32 指令调试工作台。Windows 上的 Electron 负责界面，WSL 内的 TEMU 负责指令执行。可以单独运行 Mock，或连接真实模拟器。

[快速开始](../../docs/quick-start.md) · [环境配置](../../docs/environment.md) · [使用手册](../../docs/user-guide.md) · [开发测试](../../docs/development.md) · [故障排查](../../docs/troubleshooting.md)

![TEMU Studio 载入 test_mem](../../docs/images/workbench.png)

## 本目录运行

使用 Windows PowerShell 和 Node.js 24。首次安装执行 `npm.cmd ci`。开发时执行 `npm.cmd run dev`。预览生产版先执行 `npm.cmd run build`，再执行 `npm.cmd start`。

从仓库根目录也可执行 `.\scripts\start-gui.ps1 -Install`。真实模式需要 WSL 内已有 `TEMU/build/temu` 和编译好的程序。GUI 不调用 Makefile。

## 源码入口

| 位置 | 职责 |
| --- | --- |
| [src/main](src/main) | 窗口、IPC、WSL 文件访问和 Monitor 会话 |
| [src/preload](src/preload) 与 [src/shared](src/shared) | 受限桥接和共享数据类型 |
| [src/renderer/src](src/renderer/src) | Vue 工作台、仿真会话、数据通路和检查器 |
| [scripts](scripts) | 离线与联调回归 |
| [docs](docs) | 模块资料、设计记录和分阶段测试证据 |

[数据通路](docs/GUI-006-datapath-implementation.md) · [模块观察](docs/GUI-007-module-inspector.md) · [后端架构](docs/GUI-008-B-backend-architecture.md) · [Monitor 对照记录](docs/GUI-008-C-temu-acceptance.md) · [文件管理](docs/GUI-010-wsl-workspace.md)

早期记录中的分支、机器路径和执行结果均对应当时的实验环境。当前启动流程以仓库级文档为准。
