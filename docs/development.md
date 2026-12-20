# 开发与测试

## 前端

在 Windows PowerShell 的仓库根目录执行。Node 依赖、锁文件与打包配置都在 `TEMU/gui`。首次安装或依赖变更时使用 `npm.cmd ci`，会按锁文件重建本地依赖。

```powershell
Set-Location .\TEMU\gui
npm.cmd ci
npm.cmd run dev
```

也可从仓库根目录执行 `.\scripts\start-gui.ps1 -Install -Dev`。后续开发时省略 `-Install`。默认启动脚本会先构建再预览，`-CheckOnly` 只做前端启动条件检查。脚本不会调用 WSL 的 Makefile。

## 离线回归

以下命令从 Windows 的 `TEMU/gui` 执行。先构建才能运行 Electron 界面测试。

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run test:datapath
npm.cmd run test:ui
.\node_modules\.bin\electron.cmd scripts/module-inspector.cjs
.\node_modules\.bin\electron.cmd scripts/visual-audit.cjs
```

构建包含主进程和渲染进程的 TypeScript 检查。文件解析测试可在支持符号链接的 Windows 环境执行 `python -B scripts/launcher-test.py`。也可在 WSL 的仓库根目录执行 `python3 -B TEMU/gui/scripts/launcher-test.py`。

## 真实后端回归

在独立工作目录中运行以下命令。先依据[环境配置](environment.md)准备工具链。在 WSL 仓库根目录顺序编译，Makefile 会覆盖根镜像，避免并行构建多个程序。

```bash
make -C TEMU build/temu
for program in test_mem test_i12 test_pca test_r3 test_branch; do
  make -C TEMU/loongarch_sc USER_PROGRAM="$program" || break
done
bash scripts/check-env.sh
```

回到 Windows 的仓库根目录，核对检查输出与构建目录一致。先前已完成前端构建时可以省略 build。

```powershell
.\scripts\check-env.ps1
Set-Location .\TEMU\gui
npm.cmd run build
npm.cmd run test:temu
npm.cmd run test:temu-ui
```

第一项真实测试对照独立 Monitor 进程的 PC、通用寄存器、内存及写回，并验证异常断开、刷新、超时和重连。测试会在隔离目录构造非法机器码，出现对应 Assertion 属于预期。以退出码和最终检查项为准。第二项使用真实 Electron 窗口核对 `test_mem` 的 14 步状态并验证分支历史。截图和测试数据写入 `artifacts/`。

## Windows x64 打包

在 `TEMU/gui` 运行 `npm.cmd run build:win`，得到 `dist/TEMU-Studio-1.0.0-x64-Setup.exe` 和 `dist/win-unpacked/`。仅需展开目录可执行 `npm.cmd run build:unpack`。分发展开版时保留整个目录。

打包复用 npm 安装的 Electron，首次使用还需下载打包工具。默认禁止自动发布。未配置证书时生成未签名安装包。安装包不含 WSL、模拟器和课程工具链，启动前按[环境配置](environment.md)指定自己的仓库。
