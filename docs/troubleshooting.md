# 故障排查

先在 PowerShell 的仓库根目录执行 `.\scripts\check-env.ps1`。检查输出中的发行版、Linux 用户、仓库路径和程序列表。界面错误详情位于 **Output**。

| 现象 | 检查与处理 |
| --- | --- |
| 没有 `TEMU/gui` 或启动脚本 | 用 `git branch --show-current` 和 `git log -1 --oneline` 核对当前版本是否包含目录迁移 |
| PowerShell 无法运行脚本 | 可以直接使用[开发指南](development.md)中的 `npm.cmd` 命令，Linux 端用 `bash scripts/check-env.sh` |
| 安装 Electron 失败 | 确认 Node 版本和可用空间，检查 `TEMU/gui/.npmrc` 镜像可达性。在 GUI 目录重新执行 `npm.cmd ci`。npm 11 可能提示自定义镜像键未知，需看进程退出码 |
| Mock 可用，真实模式超时 | 先用 `wsl.exe -l -v` 和 `wsl.exe --exec /usr/bin/python3 --version` 检查 WSL。若命令也卡住，先保存其他 Linux 工作再排查 WSL 服务。GUI 不会自动关闭发行版 |
| 找不到目录或打开了另一份工程 | 显式设置 `TEMU_DISTRO`、`TEMU_USER`、`TEMU_REPO`，在同一终端重启应用。仓库路径应停在 TEMU 的上一级。参阅[环境配置](environment.md) |
| 只有源码、没有可加载目标 | 在 WSL 编译目标，保留已链接的 ELF 或成对 bin，再刷新目录。单独的 `.asm` 和 `.S` 只能预览 |
| 加载失败或 Permission denied | 在对应 WSL 仓库运行 `test -x TEMU/build/temu`，检查 `ldd TEMU/build/temu` 是否缺库。确认挂载目录允许执行、`/dev/shm` 可写 |
| 当前程序与预期不同 | 核对绿色对勾和 Output。共享的 `inst.bin` 会随构建覆盖，改选具体的 ELF。重编译后按 Shift+F5 |
| 汇编未跟随 PC | 使用对应 ELF 同一次生成的 `.asm`。若地址或机器码不一致，工作台会显示机器码 |
| 没有交叉工具链 | 加载已有产物可继续调试。要重新编译课程用例，请将工具链 bin 目录加入实际执行 make 的终端 PATH |
| 运行后看不到每一步 | 使用工具栏 F5 或 F10。原生 Monitor 的 `c` 不采集逐条快照 |
