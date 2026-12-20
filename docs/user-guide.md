# 使用 TEMU Studio

## 选择程序

在顶部将 Mock 切换到 TEMU。首次打开时可浏览文件与候选列表，等待你选择程序。如果列表为空，先看[环境检查](environment.md)。

![WSL 文件与候选程序](images/targets.png)

| 操作 | 结果 |
| --- | --- |
| 单击文件名 | 只读预览，不改变正在运行的目标 |
| 单击 ELF 或镜像旁的三角按钮 | 加载目标，绿色对勾表示已装载 |
| 右键设置为运行目标 | 更新下拉选择，点击“加载”后生效 |
| 在 WSL 重新编译后刷新 Explorer | 重新扫描磁盘，已加载的会话保持原状 |

优先选择 `loongarch_sc/build/<程序名>` 下对应的 ELF 文件，例如 `loongarch_sc/build/test_mem`。同名 `.asm` 在地址和机器码均匹配时用于逐行跟随 PC。`.S` 用于阅读源码，修改后应重新编译。

也可以加载同一目录的 `inst.bin` 和 `data.bin`，或 `名称_inst.bin` 和 `名称_data.bin`。根目录的 bin 对通常对应最后一次构建。存在多个程序时，直接选择目标 ELF 可避免误用共享镜像。支持的节地址与长度见[文件格式](../TEMU/gui/docs/GUI-010-wsl-workspace.md)。

## 运行与定位

| 快捷键 | 功能 |
| --- | --- |
| F10 | 单步执行 |
| F5 | 运行或暂停 |
| Shift+F5 | 重新读取当前目标并复位 |
| Ctrl+B / Ctrl+J | 显示或隐藏侧栏 / 底部面板 |

- **Datapath** 查看各阶段的指令信息，选中组件可查看相关端口。右侧检查 PC 和通用寄存器。
- **Memory** 观察读写地址及数据。**Timeline** 回看已采集的步骤，选择历史记录不会回滚模拟器。
- **Golden Trace** 查看寄存器写回。分支、Store、trap 和写入零寄存器不会新增记录。
- **Terminal** 可输入 `info r`、`x 2 0x80400000`、`w $a0`、`info w`、`d 1`、`si`。原生 `c` 会连续执行，期间没有 GUI 暂停和逐条历史。输入 `q` 断开。
- **Output** 核对目标来源、镜像信息和连接错误。重新编译后请在写入完成时再加载或复位。

![test_mem 完成后的写回记录](images/trace.png)

![分支指令的历史记录](images/branch.png)
