# LoongArch32 TEMU 与处理器课程实验

本仓库是数字设计与计算机体系结构课程实验三、实验四的小组开发和提交仓库。当前已集成 TEMU 的 PR1 与 PR2，后续剩余工作直接在本仓库协作。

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
- 该版本验证结果：联合回归 167 项、组件 ASan/UBSan 156 项、现有汇编测试 5 组通过。课程 Golden Trace 格式专项仍需后续单独验收。

本次协作切换提交更新仓库说明并合入上述原始历史，不增加或改写 TEMU 实现代码。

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
