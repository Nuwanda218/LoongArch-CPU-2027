# LoongArch32 TEMU 与处理器课程实验

本仓库是数字设计与计算机体系结构课程实验三、实验四的小组开发和提交仓库。当前已集成 TEMU 的 PR1 与 PR2，后续剩余工作直接在本仓库协作。

## TEMU Studio

在 Windows 上浏览 WSL 里的真实 TEMU 文件，选择已编译程序，单步检查寄存器、内存、数据通路与 Golden Trace。模拟器和课程程序在 WSL 中编译，桌面应用位于 [TEMU/gui](TEMU/gui/README.md)。

[快速开始](docs/quick-start.md) · [环境配置](docs/environment.md) · [使用手册](docs/user-guide.md) · [架构](docs/architecture.md) · [开发与测试](docs/development.md) · [故障排查](docs/troubleshooting.md)

Windows 安装 Node.js 24 和 npm 后，在仓库根目录用 PowerShell 执行。首次启动使用 Mock，可先体验界面。

```powershell
.\scripts\start-gui.ps1 -Install
```

后续直接执行 `.\scripts\start-gui.ps1`。连接真实 TEMU 前先按[快速开始](docs/quick-start.md)准备目标，在仓库根目录执行 `.\scripts\check-env.ps1` 核对实际工作区。

![TEMU Studio 单步调试工作台](docs/images/workbench.png)

| 目录 | 用途 |
| --- | --- |
| [TEMU](TEMU/README.md) | 指令集仿真器、课程程序和调试界面 |
| [CPU](CPU) 与 [SOC](SOC) | 处理器核心与 SoC 硬件工程 |
| [docs](docs/README.md) | 环境、使用与开发指南 |
| [scripts](scripts) | 环境检查与桌面启动脚本 |

## 唯一协作入口

**请在 Gitee 作业仓库提交 PR，目标分支为 `main`。**

- Gitee 主协作仓库：<https://gitee.com/nuwanda218/LoongArch-CPU-2027>
- GitHub 同历史镜像：<https://github.com/Nuwanda218/LoongArch-CPU-2027>
- 原 loongarch-lite：保留历史参考，后续不再向它提交新功能或 PR。

两个作业地址对应同一套项目历史。小组统一在 Gitee 讨论、评审和合并，维护者将相同提交与阶段标签发布到 GitHub，避免两端各自合并同一功能。

## 当前成果

- 张路通 PR1：17 条 LoongArch32 指令及 si、info r、x 等基础调试命令，已完成修复与集成。
- 赵璟愉 PR2：表达式求值、监视点及 p/w/d、info w，已完成联合核验并正式合并。
- 原始 PR2 合并提交：`2de4e12855724635558dfc4fb20d2fccb73337dd`；原始作者、提交者、两种日期与合并关系保持不变。
- 该版本验证结果：联合回归 167 项、组件 ASan/UBSan 156 项、现有汇编测试 5 组通过。
- Golden Trace：每次运行在 `TEMU/golden_trace.txt` 输出 `pc rd value`；分支、Store、trap 和写 `$r0` 不记录。专项测试 `TEMU/tests/test_golden_trace.py` 已通过五组汇编逐条完整写回核对，以及六项边界与生命周期场景。

当时的协作切换提交更新仓库说明并合入上述原始历史，不增加或改写 TEMU 实现代码。

## 小组成员开始工作

1. 在 Gitee Fork 本仓库。原来只 Fork 了 loongarch-lite 的成员，请为后续工作使用新的作业仓库 Fork。
2. 克隆自己的新 Fork，并添加小组仓库为 upstream：

```bash
git clone https://gitee.com/你的账号/LoongArch-CPU-2027.git
cd LoongArch-CPU-2027
git remote add upstream https://gitee.com/nuwanda218/LoongArch-CPU-2027.git
git fetch upstream
```

3. 从最新 upstream/main 建立功能分支，例如：

```bash
git switch -c feat/temu-next upstream/main
```

4. 开发、测试后创建中文提交，推送到自己的 Fork：

```bash
git status
git add <本次确认要提交的文件>
git commit -m "功能：说明本次完成的内容"
git push -u origin feat/temu-next
```

5. 在 Gitee 创建从自己的功能分支到小组 `main` 的 PR，说明修改范围、实际测试结果和未完成事项。维护者审查并使用保留原始提交的合并方式。

已开展但尚未提交的工作先保留并核对，不要直接覆盖或重新克隆到原目录。已有本地修改的迁移应单独处理，不能靠强制重置丢弃。

## 构建与测试

Linux/WSL 环境需要 GCC、Make、readline 开发库；汇编程序回归另外需要课程 LoongArch32 交叉工具链。

```bash
make -C TEMU build/temu
python3 TEMU/tests/test_pr2_integration.py
python3 TEMU/tests/test_pr2_integration.py --components-only --sanitize
```

运行现有汇编程序回归时，指定本机实际工具链前缀：

```bash
python3 TEMU/tests/test_existing_programs.py --cross-prefix /实际工具链目录/bin/loongarch32r-linux-gnusf- --json /tmp/temu-assembly-result.json
```

## Golden Trace

从 TEMU 目录运行命令行版本时，默认在该目录生成 `golden_trace.txt`。格式为每行 `pc rd value`：

```text
# pc rd value
0x80000000 0x04 0x80400000
```

- 只记录真正写通用寄存器的指令；分支、`st.w`/`st.b`、`trap` 不记录，写 `$r0` 不记录。
- PC 是虚拟地址，`rd` 是寄存器编号（0-31），`value` 是写回值。
- 可用 `TEMU_TRACE_FILE` 环境变量指定其他输出路径。

```bash
python3 TEMU/tests/test_golden_trace.py --json /tmp/golden-trace.json
```

## 实验三阶段检查点（2026年12月11日）

附注标签：`实验三-命令行与GoldenTrace完成`。标签标记本次核验后的 main 集成版本，在推送前创建，记录主要更改、验证结果与未完成项。

| 评分项目 | 分值 | 当前状态及证据 |
| --- | --- | --- |
| 17 条所需指令 | 35 | 联合回归覆盖 17 类指令及边界，五组现有汇编回归通过 |
| 单步、寄存器查询、内存扫描 | 15 | si、info r、x 联合回归通过 |
| 表达式求值 | 15 | 联合回归包含正常、非法输入及随机表达式 |
| 监视点设置和删除 | 15 | 创建、显示、删除、触发、资源边界及恢复执行回归通过 |
| Golden Trace | 15 | 五组汇编完整 PC/寄存器号/写回值核对，另有六项边界与生命周期场景通过 |
| 图形界面 | 5 | 该检查点尚未包含 GUI，当前版本见上方 TEMU Studio |

该检查点实测：Golden Trace 11 场景、联合回归 167 项、ASan/UBSan 组件检查 156 项、现有汇编 5 组均通过。前五项对应评分表 95 分范围，实际评分以课程验收为准。Trace 当前采用带注释头的三列十六进制格式，符合课程所述信息要求；与实验四 CPU 的最终对比器对接尚未验证。

## 分支与历史

`main` 是唯一长期分支，用于后续开发、PR 合并和作业提交。已经完成集成的 master、PR1/PR2 开发及核验分支已清理；原始开发提交和合并关系仍在 main 中，阶段标签保留对应版本。两个旧平台预合并节点分别由 `归档/PR1预合并`、`归档/PR2预合并` 标签保留。后续按任务临时创建功能分支，合并后可以清理。

教师源码与成员原始 Commit Hash、Author Date、Committer Date 及合并父子关系完整保留。后续不以 Cherry-pick、Rebase 或 Squash 重建已经完成的开发记录。具体来源和历史分支说明见 [项目与提交说明](00-项目与提交说明.md)。

## 维护者双端发布

在本机已配置的作业仓库中，先同步 Gitee 最新 main，再发布到两个作业远程：

```bash
git switch main
git pull --ff-only
git publish
```

`git publish` 是本机配置的 Git 别名，按顺序将同一 main 和全部阶段标签推送到 Gitee、GitHub。队友不需要使用这个本机别名，只向自己的 Fork 推送并在 Gitee 发起 PR。

这不是服务器端自动镜像；每次 Gitee 合并 PR 后，维护者仍需执行上述发布步骤。两个平台无法跨站原子更新，单端成功时如实记录并补齐另一端。按课程要求，阶段性更新间隔不超过三天，主要变更使用附注标签说明。

## 教师原始工程说明

· CPU：LoongArch32_Lite处理器核心

· SoC：基于LoongArch32_Lite处理器的SoC

· TEMU：LoongArch32指令集仿真器
