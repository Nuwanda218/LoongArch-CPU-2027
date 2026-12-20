# 从克隆到运行 test_mem

推荐 Windows x64 与 WSL 2 共用一个工作目录。示例采用 `F:\dev\LoongArch-CPU-2027`。已有源码时直接从第 2 步开始。

## 1. 获取包含 GUI 的版本

在 Windows PowerShell 的开发目录中运行。示例使用含此目录布局的 `feat/gui` 分支，合入主线后也可以选用包含相同文件的主线版本。

```powershell
git clone --config core.autocrlf=false --branch feat/gui https://gitee.com/nuwanda218/LoongArch-CPU-2027.git
Set-Location LoongArch-CPU-2027
Test-Path .\TEMU\gui\package-lock.json
Test-Path .\scripts\start-gui.ps1
```

两项都应为 True。若远端分支尚未包含这次迁移，需要先获取维护者提供的对应版本。后续 PowerShell 命令都从仓库根目录开始。

## 2. 先运行界面

安装 Windows 版 Node.js 24 和 npm，执行以下命令。首次下载需要访问 npm 依赖和 Electron 镜像。

```powershell
.\scripts\check-env.ps1 -GuiOnly
.\scripts\start-gui.ps1 -Install
```

默认进入 Mock。可按 F10 单步，在 Datapath 观察状态。体验完关闭窗口。以后启动只需 `.\scripts\start-gui.ps1`。也可用[等价的 npm 命令](development.md)。

## 3. 在 Ubuntu 中准备程序

先在 Windows 运行 `wsl.exe -l -v` 查看发行版。在 WSL 终端切换到同一份源码。缺少依赖或课程工具链时参阅[环境配置](environment.md)。已有可执行的模拟器和目标时，跳过相应的编译步骤。

```bash
cd /mnt/f/dev/LoongArch-CPU-2027
make -C TEMU build/temu
test -x TEMU/build/temu
command -v loongarch32r-linux-gnusf-gcc
```

下面的课程 Makefile 会覆盖 `TEMU/inst.bin` 和 `TEMU/data.bin`。请先保留需要的旧镜像。确认交叉工具链可用再执行。

```bash
make -C TEMU/loongarch_sc USER_PROGRAM=test_mem
ls -l TEMU/loongarch_sc/build/test_mem{,.asm}
bash scripts/check-env.sh
```

## 4. 加载并核对

回到 Windows PowerShell。这里明确指定当前仓库，便于有多个副本时核对。使用独立 WSL 仓库时改填它的 Linux 绝对路径。

```powershell
$env:TEMU_REPO = (Get-Location).Path
.\scripts\check-env.ps1
.\scripts\start-gui.ps1
```

1. 核对检查输出的 Repository 和程序列表。将工具栏的 Mock 切换到 TEMU。
2. 在 Explorer 展开 `loongarch_sc/build`，点击 `test_mem` 旁的三角按钮。加载后 PC 应为 `0x80000000`。
3. 按三次 F10，PC 应为 `0x8000000C`。在 Memory 查看 `0x80400000`，应读到 `0x00000123`。
4. 按 F5 跑到结束，PC 应为 `0x80000038`，Golden Trace 应有 9 条写回。

![载入后的工作台](images/workbench.png)

[更多操作](user-guide.md) · [无法加载时](troubleshooting.md)
