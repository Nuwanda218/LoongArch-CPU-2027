# 构建和运行环境

| 目标 | 所需环境 |
| --- | --- |
| 源码启动和 Mock | Windows x64、Node.js 24 和 npm。脚本也接受 Node.js 22.13 及以上的 22.x |
| 已打包的 Windows 应用 | 可直接运行，免装 Node.js。真实模式仍需 WSL 和已构建的后端 |
| 真实调试 | WSL 2、Ubuntu、Python 3.8+、coreutils、可写的 `/dev/shm`、能运行的 `TEMU/build/temu` 及目标文件 |
| 构建模拟器 | Linux GCC、Make、readline 开发库 |
| 自行编译课程汇编 | 课程 LoongArch32 交叉工具链，仓库不附带。仅载入已编译文件可以跳过 |

## 检查环境

在仓库根目录用 PowerShell 运行 `.\scripts\check-env.ps1`。只检查前端用 `-GuiOnly`。在 WSL 的源码根目录运行 `bash scripts/check-env.sh` 可单独检查 Linux 端。脚本只读检查，不会启动模拟器或执行编译。

- `[setup]` 提示尚需安装 GUI 依赖。
- `[required]` 表示缺少真实调试需要的条件。请同时核对实际用户、目录和候选文件。
- `[build only]` 只影响编译。Windows 调用的非交互式 WSL 可能没有加载交互终端的 PATH。用编译所在终端再检查一次。
- 候选列表来自文件头和文件名。完整的节布局、镜像长度和反汇编匹配在加载时检查。

在 Ubuntu 终端按需安装依赖并将课程工具链目录加到当前终端的 PATH。

```bash
sudo apt update
sudo apt install build-essential libreadline-dev python3 coreutils
export PATH="/实际工具链目录/bin:$PATH"
for tool in gcc ld objcopy objdump; do command -v "loongarch32r-linux-gnusf-$tool"; done
```

## 如何选择 WSL 工作区

1. 默认采用 WSL 默认发行版与用户。如果默认用户是 root 且只有一个普通交互账户，启动器会切换到该账户。多用户环境建议显式指定。
2. 设置 `TEMU_REPO` 后只使用指定目录。应指向包含 `TEMU` 的**仓库根目录**，支持 Windows 绝对路径和 Linux 路径。
3. 从源码启动时先找同一仓库的 `TEMU/build/temu`。缺失时检查 `~/DigitalDesignLab/LoongArch-CPU-2027` 中是否已有模拟器。两处都没有时仍可浏览当前源码。独立安装版建议明确设置仓库，否则默认查找上述主目录路径。
4. 首次成功获取目录树后，预览和运行沿用该工作区。切换仓库或用户前请关闭应用并从新环境重新启动。

Windows PowerShell 中可按需配置以下变量。示例值请替换为 `wsl.exe -l -v`、Ubuntu 的 `whoami` 和仓库根目录 `pwd` 显示的内容。

```powershell
$env:TEMU_DISTRO = 'Ubuntu-20.04'
$env:TEMU_USER = 'student'
$env:TEMU_REPO = '/home/student/projects/LoongArch-CPU-2027'
.\scripts\check-env.ps1
.\scripts\start-gui.ps1
```

共用 Windows 源码可将第三行换成 `$env:TEMU_REPO = (Get-Location).Path`。这些变量只影响当前终端及子进程。若使用两个仓库，Git 和编译产物均由开发者分别管理。仅选择自己信任的仓库，加载程序时将执行其中的模拟器。
