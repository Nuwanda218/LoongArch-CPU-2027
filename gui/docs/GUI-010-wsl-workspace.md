# GUI-010 · WSL 文件树与程序加载

## 从已有程序开始

1. 在 WSL 中按项目原有流程编译，保留 `TEMU/loongarch_sc/build/<程序名>` 和同名 `.asm`。GUI 不编译、不链接，也不改写仓库文件。
2. 从 Windows 的 `gui` 目录执行 `npm.cmd run dev`，在工具栏切换到 TEMU。初始页列出发现的程序，等待选择，不自动执行。
3. 在左侧树中点击文件名可以只读预览。点击 ELF 旁的三角图标或右键选择“加载到 TEMU”。右键“设置为运行目标”只更新下拉框，仍需点击“加载”。绿色对勾表示已装载的程序。
4. 用 F10 单步，F5 运行或暂停。Shift+F5 重启模拟器并重新读取当前产物。在 WSL 中完成新一轮编译后，回到窗口或点击目录刷新按钮，再重新加载。刷新目录不会替换正在运行的镜像。
5. 在 Output 查看实际程序路径、指令摘要和关联文件。没有可执行目标的源文件可以阅读，不能直接运行。

## 文件关系

| 产物 | 处理方式 |
| --- | --- |
| 已链接的 LoongArch ELF32 小端可执行文件，可无扩展名 | 要求入口和 .text 位于 0x80000000，.data 位于 0x80010000，可省略空数据段。直接读取节表和内容。拒绝不支持的装载布局。 |
| 同目录的 inst.bin 和 data.bin，或同前缀的 name_inst.bin 和 name_data.bin | 通过链接读取两个现有文件。指令段非空、4 字节对齐、最大 64 KiB。数据段允许 0 字节。 |
| TEMU 根目录共享镜像 | 若两个段的内容都与 loongarch_sc/build 中唯一一个 ELF 一致，显示匹配的程序名。多个程序共用一对镜像时，直接选独立 ELF 可以避免加载上次构建的其他程序。 |
| .asm | 比对每条指令地址和机器码后才关联。散装 inst.bin 还可匹配同目录唯一一份一致的 .asm。无匹配时显示机器码。PC 跟随已校验的反汇编行。 |
| .S | 按同名文件或同级 src 目录关联，作为源码参考。源码可能已修改，不能仅凭文件名证明行号对应。 |
| .o、.coe、Makefile、日志等 | 只读预览。文本最多读取 128 KiB，二进制最多显示 4 KiB。 |

## 目录与运行边界

- `TEMU_REPO` 指向包含 TEMU 的仓库根目录，默认在 Ubuntu-20.04 的 `~/DigitalDesignLab/LoongArch-CPU-2027`。发行版和用户名可通过 `TEMU_DISTRO` 和 `TEMU_USER` 配置。
- 只展示 TEMU 子树，忽略 .git、符号链接、特殊文件和不可打印名称。目录快照上限 10000 项、40 层。文件预览失败不会中断 Monitor。
- 只有固定的 `TEMU/build/temu` 会作为模拟器启动。选择 ELF 时在 `/dev/shm` 中生成模拟器所需的两个段文件，原始 bin 对直接链接。日志和 Golden Trace 保留在会话内，正常关闭时清理。请在编译完成后再装载，避免与写入镜像的进程同时操作。
- [文件读取和段提取](../src/main/temu/launch.py) · [进程与通信](../src/main/temu/transport.ts) · [文件树](../src/renderer/src/workbench/WslTree.vue) · [运行会话](../src/renderer/src/simulation/session.ts)

## 复测

离线检查可运行 `python -B scripts/launcher-test.py`，需要支持符号链接。Windows 真实回归使用 `npm.cmd run build`、`npm.cmd run test:temu`、`npm.cmd run test:temu-ui`。后两项需要已编译的 test_mem、test_branch、test_i12、test_r3、test_pca 和项目根镜像。测试中断言失败的非法机器码是隔离测试输入。
