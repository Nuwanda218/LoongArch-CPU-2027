# LoongArch32 目标 CPU 架构说明

本文描述实验四目标 CPU 的完整数据通路模型：在现有五级流水线骨架上，补齐 TEMU 已实现的 17 条指令与 `trap` 所需的全部功能部件、控制信号和流水线字段。本模型用于 CPU 可视化高亮，并作为实验四逐步完善 RTL 的设计参照。

本文件只做架构说明；机器可读的部件、连线、控制、流水线、指令索引见同目录的 JSON 文件。

---

## 1. 范围与依据

### 1.1 事实来源

| 类别 | 来源 | 说明 |
| --- | --- | --- |
| 指令语义 | `TEMU/temu/src/cpu/*.c`、`TEMU/tests/test_golden_trace.py` | 唯一权威。17 条指令的译码表与写回期望 |
| 指令编码 | `exec.c` 的三级分发表 + `test_golden_trace.py` 的期望字 | 与 LoongArch32 官方编码一致 |
| 程序布局 | `TEMU/loongarch_sc/default.ld`、`convert.c` | 代码 0x80000000、数据 0x80010000、COE 字节序 |
| 现有 RTL | `CPU/Mcpu/Loongarch32_Lite.srcs/sources_1/new/*` | 模块划分、流水字段、复位值 |
| 存储器 | `sources_1/ip/{inst_rom,data_ram,clkdiv}/*.xci` | 位宽、深度、读写时序 |
| 仿真环境 | `sim_1/new/tb_Loongarch_Lite_FullSyS.sv` | 时钟周期、复位、debug 打印 |
| 课程要求 | 根 `README.md`、`00-项目与提交说明.md` | “17 条所需指令”、实验三评分表 |

实验三、实验四的指导书 PDF **不在仓库中**（全仓库搜索无结果）。因此功能边界只能由 TEMU 实现、五组测试程序和 README 推断；凡依赖指导书原文的要求，均在本模型中标为“未决问题”，不做臆断。

### 1.2 功能边界

目标 CPU 支持：

- **17 条指令**（README 所述“17 条所需指令”）：
  `add.w`、`or`、`xor`、`sll.w`、`addi.w`、`andi`、`ori`、`sltui`、`lu12i.w`、`pcaddu12i`、`ld.b`、`ld.w`、`st.b`、`st.w`、`beq`、`bne`、`bgeu`。
- **1 条仿真终止指令** `trap`（规范编码 `0x80000000`，即 `HIT_GOOD_TRAP`）。它不计入 17 条，但缺省无法让测试程序停机。
- 32 位通用寄存器堆（r0 恒为 0）、16K×32 指令 ROM、16K×32 数据 RAM、单周期五级流水线。

**明确不在目标范围内**（不得因“完整 LoongArch”而加入）：乘除法、移位以外的位操作（revb、bstr 等）、原子访存、非对齐访存、ld.bu/ld.h/st.h、bl/b/blt/bge 等其余分支、异常与中断体系、Cache、MMU/地址翻译、CSR、浮点。

### 1.3 实现状态定义

- `implemented`：当前 RTL 已具备该功能。
- `partial`：当前 RTL 有对应部件或字段，但功能不完整（例如译码只支持 andi）。
- `planned`：目标结构需要，但当前 RTL 完全不存在；设计依据不伪造源码行号。

---

## 2. 指令集目标

### 2.1 编码格式

| 格式 | 位域（高→低） | 使用指令 |
| --- | --- | --- |
| 3R | opcode[31:15] · rk[14:10] · rj[9:5] · rd[4:0] | add.w、or、xor、sll.w |
| 2RI12 | opcode[31:22] · imm12[21:10] · rj[9:5] · rd[4:0] | addi.w、andi、ori、sltui、ld.\*、st.\* |
| 1RI20 | opcode[31:25] · imm20[24:5] · rd[4:0] | lu12i.w、pcaddu12i |
| 2RI16 | opcode[31:26] · offs16[25:10] · rj[9:5] · rd[4:0] | beq、bne、bgeu |
| 系统 | 整字 `0x80000000` | trap |

译码器采用与 TEMU 相同的三级层次：`op1 = inst[31:26]` → `op2 = inst[25:22]` → `op3 = inst[21:15]`。只有 `op1==0 && op2==0` 时 `op3` 才参与译码；I12 类指令的 `imm12[11:5]` 与 `op3` 位域重叠，不能混用。

### 2.2 指令语义表

| 指令 | 编码（[31:26] 等） | 操作数 | 立即数扩展 | ALU 动作 | 访存 | 写回 | PC |
| --- | --- | --- | --- | --- | --- | --- | --- |
| add.w | op1=0, op2=0, op3=0x20 | rd, rj, rk | 无 | rj + rk | 无 | rd ← ALU | +4 |
| or | op3=0x2A | rd, rj, rk | 无 | rj \| rk | 无 | rd ← ALU | +4 |
| xor | op3=0x2B | rd, rj, rk | 无 | rj ^ rk | 无 | rd ← ALU | +4 |
| sll.w | op3=0x2E | rd, rj, rk | 无 | rj << rk[4:0] | 无 | rd ← ALU | +4 |
| addi.w | op2=0x0A | rd, rj, si12 | 符号扩展 | rj + imm | 无 | rd ← ALU | +4 |
| andi | op2=0x0D | rd, rj, ui12 | 零扩展 | rj & imm | 无 | rd ← ALU | +4 |
| ori | op2=0x0E | rd, rj, ui12 | 零扩展 | rj \| imm | 无 | rd ← ALU | +4 |
| sltui | op2=0x09 | rd, rj, si12 | 符号扩展 | (rj < imm) ? 1 : 0，**无符号比较** | 无 | rd ← ALU | +4 |
| lu12i.w | op1=0x05 | rd, si20 | imm20 << 12 | 直通 imm32 | 无 | rd ← ALU | +4 |
| pcaddu12i | op1=0x07 | rd, si20 | imm20 << 12 | PC + imm32 | 无 | rd ← ALU | +4 |
| ld.b | op1=0x0A, op2=0 | rd, rj, si12 | 符号扩展 | rj + imm（地址） | 读 1 字节，符号扩展 | rd ← 内存 | +4 |
| ld.w | op2=2 | rd, rj, si12 | 符号扩展 | rj + imm（地址） | 读 4 字节 | rd ← 内存 | +4 |
| st.b | op2=4 | rd(数据), rj, si12 | 符号扩展 | rj + imm（地址） | 写 1 字节 | 不写 | +4 |
| st.w | op2=6 | rd(数据), rj, si12 | 符号扩展 | rj + imm（地址） | 写 4 字节 | 不写 | +4 |
| beq | op1=0x16 | rj, rd, offs16 | offs16 符号扩展后左移 2 | 比较 rj == rd | 无 | 不写 | 成立时 PC+offset |
| bne | op1=0x17 | rj, rd, offs16 | 同上 | rj != rd | 无 | 不写 | 成立时 PC+offset |
| bgeu | op1=0x1B | rj, rd, offs16 | 同上 | rj >= rd（无符号） | 无 | 不写 | 成立时 PC+offset |
| trap | 整字 0x80000000 | 无 | 无 | 无 | 无 | 不写 | 停机 |

补充事实（由 TEMU 代码与 golden trace 期望确认）：

- `sltui` 的立即数按 **si12 符号扩展**（`i12-type.c:99` 注释引手册），但比较是 **无符号**。`test_i12` 中 `$t1=0xFFFFFFFF` 对 `0x100` 比较结果为 0，排除有符号比较。
- `pcaddu12i` 加的是**本条指令的 PC**，不是 PC+4：`test_pca` 期望 0x80000004 处得到 0x80001004。
- 分支目标 = 本条指令 PC + (signext(offs16) << 2)：`test_branch` 期望与 TEMU 的 `pc + (simm<<2) - 4`（随后 `pc += 4`）等价。
- 写 `$r0` 不产生写回效果，也不出现在 golden trace 中。
- `lu12i.w` / `pcaddu12i` 的 20 位立即数在 32 位数据通路中零扩展与符号扩展结果相同（左移 12 位后丢弃高位），模型统一记为 `imm20 << 12`。

---

## 3. 总体结构![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20640%20385%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20x%3D%225%22%20y%3D%2230%22%20width%3D%22124%22%20height%3D%22305%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%22.45%22%20stroke-dasharray%3D%224%204%22%20fill%3D%22none%22%2F%3E%3Ctext%20x%3D%2267%22%20y%3D%2219%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EIF%3C%2Ftext%3E%3Crect%20x%3D%22135%22%20y%3D%2230%22%20width%3D%22188%22%20height%3D%22305%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%22.45%22%20stroke-dasharray%3D%224%204%22%20fill%3D%22none%22%2F%3E%3Ctext%20x%3D%22229%22%20y%3D%2219%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EID%3C%2Ftext%3E%3Crect%20x%3D%22329%22%20y%3D%2230%22%20width%3D%22125%22%20height%3D%22305%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%22.45%22%20stroke-dasharray%3D%224%204%22%20fill%3D%22none%22%2F%3E%3Ctext%20x%3D%22391.5%22%20y%3D%2219%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EEXE%3C%2Ftext%3E%3Crect%20x%3D%22460%22%20y%3D%2230%22%20width%3D%22100%22%20height%3D%22305%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%22.45%22%20stroke-dasharray%3D%224%204%22%20fill%3D%22none%22%2F%3E%3Ctext%20x%3D%22510%22%20y%3D%2219%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EMEM%3C%2Ftext%3E%3Crect%20x%3D%22566%22%20y%3D%2230%22%20width%3D%2268%22%20height%3D%22305%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%22.45%22%20stroke-dasharray%3D%224%204%22%20fill%3D%22none%22%2F%3E%3Ctext%20x%3D%22600%22%20y%3D%2219%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EWB%3C%2Ftext%3E%3Crect%20x%3D%2216%22%20y%3D%22154%22%20width%3D%2232%22%20height%3D%2245%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%22180.5%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EPC%3C%2Ftext%3E%3Crect%20x%3D%2272%22%20y%3D%22139%22%20width%3D%2248%22%20height%3D%2274%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%2296%22%20y%3D%22180%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EIM%3C%2Ftext%3E%3Crect%20x%3D%2258%22%20y%3D%2256%22%20width%3D%2260%22%20height%3D%2228%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%2288%22%20y%3D%2274%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3E%2B4%3C%2Ftext%3E%3Crect%20x%3D%22145%22%20y%3D%2257%22%20width%3D%22164%22%20height%3D%2235%22%20rx%3D%224%22%20stroke%3D%22%23d97706%22%20stroke-opacity%3D%221%22%20fill%3D%22%23d97706%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22227%22%20y%3D%2278.5%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3ECTRL%3C%2Ftext%3E%3Crect%20x%3D%22145%22%20y%3D%22137%22%20width%3D%2266%22%20height%3D%2230%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22178%22%20y%3D%22156%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EFields%3C%2Ftext%3E%3Crect%20x%3D%22244%22%20y%3D%22129%22%20width%3D%2263%22%20height%3D%2291%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22275.5%22%20y%3D%22178.5%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3ERF%3C%2Ftext%3E%3Crect%20x%3D%22145%22%20y%3D%22225%22%20width%3D%2276%22%20height%3D%2232%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22183%22%20y%3D%22245%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EIMMGEN%3C%2Ftext%3E%3Crect%20x%3D%22224%22%20y%3D%22278%22%20width%3D%2288%22%20height%3D%2231%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22268%22%20y%3D%22297.5%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EBR%20ADD%3C%2Ftext%3E%3Crect%20x%3D%22339%22%20y%3D%22270%22%20width%3D%22106%22%20height%3D%2238%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22392%22%20y%3D%22293%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EBR%20CMP%3C%2Ftext%3E%3Crect%20x%3D%22471%22%20y%3D%22139%22%20width%3D%2277%22%20height%3D%2272%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22509.5%22%20y%3D%22179%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EDM%3C%2Ftext%3E%3Crect%20x%3D%22471%22%20y%3D%22233%22%20width%3D%2277%22%20height%3D%2237%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.075%22%2F%3E%3Ctext%20x%3D%22509.5%22%20y%3D%22255.5%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EByte%20Lane%3C%2Ftext%3E%3Cpath%20d%3D%22M14%2056%20l26%208%20v35%20l-26%208Z%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.08%22%2F%3E%3Ctext%20x%3D%2226%22%20y%3D%2285%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3ENPC%3C%2Ftext%3E%3Cpath%20d%3D%22M336%20189%20l26%208%20v35%20l-26%208Z%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.08%22%2F%3E%3Ctext%20x%3D%22348%22%20y%3D%22218%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EB%3C%2Ftext%3E%3Cpath%20d%3D%22M579%20151%20l26%208%20v35%20l-26%208Z%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.08%22%2F%3E%3Ctext%20x%3D%22591%22%20y%3D%22180%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EWB%3C%2Ftext%3E%3Cpath%20d%3D%22M385%20133%20L437%20151%20V205%20L385%20224%20V193%20L400%20178%20L385%20163%20Z%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.08%22%2F%3E%3Ctext%20x%3D%22416%22%20y%3D%22181%22%20font-size%3D%2212%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EALU%3C%2Ftext%3E%3Cpath%20d%3D%22M48%20176%20H72%20M120%20176%20H131%20V152%20H145%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M145%20152%20H138%20V75%20H145%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M211%20146%20H244%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M211%20158%20H227%20V172%20H244%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M178%20167%20V225%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M307%20192%20H336%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M221%20241%20H328%20V223%20H336%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M307%20151%20H385%20M362%20215%20H374%20V202%20H385%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M437%20178%20H471%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M437%20178%20H447%20V110%20H570%20V163%20H579%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M605%20177%20H626%20V355%20H275%20V220%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M548%20175%20H555%20V245%20H548%20M548%20257%20H563%20V190%20H579%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M307%20203%20H320%20V245%20H471%20M510%20233%20V211%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M178%20167%20V294%20H224%20M307%20151%20H316%20V282%20H339%20M307%20192%20H325%20V295%20H339%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M48%20164%20H55%20V70%20H58%20M118%2070%20V42%20H8%20V69%20H14%20M40%2081%20H46%20V116%20H32%20V154%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M268%20309%20V326%20H7%20V93%20H14%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.65%22%20stroke-opacity%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3Cpath%20d%3D%22M255%2092%20V129%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M183%2092%20V225%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M309%2065%20H348%20V189%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M309%2073%20H415%20V133%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M309%2080%20H510%20V139%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M309%2087%20H592%20V151%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Cpath%20d%3D%22M392%20308%20V333%20H10%20V82%20H14%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.3%22%20stroke-dasharray%3D%223%202%22%20opacity%3D%221%22%2F%3E%3Ctext%20x%3D%22456%22%20y%3D%22347%22%20font-size%3D%2210%22%20fill%3D%22%232563eb%22%3ERegister%20Writeback%3C%2Ftext%3E%3Ctext%20x%3D%2283%22%20y%3D%22319%22%20font-size%3D%2210%22%20fill%3D%22%232563eb%22%3EBranch%20Target%3C%2Ftext%3E%3Ctext%20x%3D%22480%22%20y%3D%22377%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3EFunctional%20View%3C%2Ftext%3E%3C%2Fsvg%3E)

保留现有五级流水线：

```
IF → IF/ID → ID → ID/EXE → EXE → EXE/MEM → MEM → MEM/WB → WB
```

```
                    ┌──────────────────────────────┐
                    │        C_IF_NPC_MUX          │
  C_CONST.pc_init ─▶│ pc_plus4 / br_target         │──▶ next_pc
                    └────────────▲─────────▲───────┘
                          L027   │         │ L028 (EXE 解析的分支目标)
                                 │         │
   ┌────────┐   pc   ┌────────┐  │   ┌─────┴──────────┐
   │ IF_PC  │───────▶│ PC4    │──┘   │ PR_IDEXE       │
   │        │───┬───▶│ IMEM   │──▶ PR_IFID ──▶ ID ...
   └────────┘   │    └────────┘
```

- **分支在 EXE 解析**，分支目标在 ID 计算并经 ID/EXE 寄存器携带到 EXE。取到分支后的两条指令在跳转成立时被清除（2 拍惩罚）。
- **数据前递**覆盖 EXE/MEM 与 MEM/WB 两级，载入-使用冒险由 1 拍暂停解决。
- **每个流水线寄存器带 valid 位**，清空即 valid=0，写回使能由 valid 显式限定。

### 3.1 部件清单

| ID | 名称 | 流水级 | 类型 | 状态 |
| --- | --- | --- | --- | --- |
| C_SOC_PINS | SoC 引脚接口 | SoC | interface | partial |
| C_SOC_PLL | 时钟分频（clkdiv） | SoC | clock | implemented |
| C_SOC_RSTSYNC | 复位同步 | SoC | reset | implemented |
| C_CONST | 常量源（PC_INIT、trap 字） | 全局 | constant | partial |
| C_IF_PC | PC 寄存器 | IF | register | partial |
| C_IF_PC4 | PC+4 加法器 | IF | adder | implemented |
| C_IF_IMEM | 指令 ROM | IF | memory | implemented |
| C_IF_NPC_MUX | 下一条 PC 选择 | IF | mux | planned |
| C_PR_IFID | IF/ID 流水线寄存器 | IF/ID | pipeline_register | partial |
| C_ID_SWAP | 指令字节序归一化 | ID | buffer | implemented |
| C_ID_FIELD | 指令字段提取 | ID | wiring | partial |
| C_ID_DECODE | 指令译码器 | ID | decoder | partial |
| C_ID_CTRL | 控制信号生成 | ID | control_unit | partial |
| C_ID_IMMGEN | 立即数生成 | ID | extender | partial |
| C_ID_SRC1_MUX | 源操作数 1 选择 | ID | mux | planned |
| C_ID_RA2_MUX | 读端口 2 地址选择 | ID | mux | planned |
| C_ID_BR_ADD | 分支目标加法器 | ID | adder | planned |
| C_ID_REGFILE | 通用寄存器堆 | ID/WB | regfile | implemented |
| C_PR_IDEXE | ID/EXE 流水线寄存器 | ID/EXE | pipeline_register | partial |
| C_EXE_FWD_A | 前递选择 A | EXE | mux | planned |
| C_EXE_FWD_B | 前递选择 B | EXE | mux | planned |
| C_EXE_B_MUX | ALU 操作数 B 选择 | EXE | mux | planned |
| C_EXE_ALU | ALU | EXE | alu | partial |
| C_EXE_BRCMP | 分支条件比较器 | EXE | comparator | planned |
| C_PR_EXMEM | EXE/MEM 流水线寄存器 | EXE/MEM | pipeline_register | partial |
| C_MEM_DMEM | 数据 RAM | MEM | memory | planned |
| C_MEM_BYTE_LANE | 字节通道与访存扩展 | MEM | byte_lane | planned |
| C_PR_MEMWB | MEM/WB 流水线寄存器 | MEM/WB | pipeline_register | partial |
| C_WB_MUX | 写回数据选择 | WB | mux | planned |
| C_WB_WEGATE | 写回使能有效位门控 | WB | logic | planned |
| C_WB_DEBUG | 调试输出 | WB | debug | implemented |
| C_CTRL_HAZARD | 冒险/清空控制 | 全局控制 | control_unit | planned |
| C_CTRL_FWD | 前递判定 | 全局控制 | control_unit | planned |

注：功能部件不与 Verilog module 一一对应。`assign`、`case`、`always` 表达的加法器、MUX、扩展器等均单独建模；例如 `C_ID_BR_ADD`、`C_EXE_B_MUX` 当前没有独立模块。

---

## 4. 各级数据通路

### 4.1 IF：取指

- `C_IF_PC` 在 `write_en=1` 时锁存 `next_pc`，复位值为 `0x80000000`。
- `C_IF_IMEM` 是分布式 ROM，**异步读**：地址 `a = iaddr[15:2]`，输出 `spo` 当拍有效。深度 16384 字，覆盖 0x80000000–0x8000FFFF（64 KB）。
- `C_IF_NPC_MUX`：`pc_plus4` 或 `br_target`，选择由 EXE 的 `br_taken` 控制。
- `C_PR_IFID` 同时锁存 `pc` 与 ROM 输出 `inst_raw`。

**取指地址的关键修正**：现有 `if_stage.sv:24` 使用 `iaddr = pc_next`，而 ROM 为异步读。复位释放后的第一个上升沿，IF/ID 锁存的是 `pc=0x80000000` 与 `ROM[1]`（即 0x80000004 处的指令），指令与 PC 相差一条，且 debug 链上的 PC 整体错位。目标设计改为：

```
iaddr = pc（当前 PC）
```

这样 IF/ID 在同一时钟沿锁存同一地址的 PC 与指令，`debug_wb_pc` 与 golden trace 的 `pc` 列对齐。该修改记录在 `implementation.json` 的差异项 I01。

![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20360%20250%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cdefs%3E%3Cmarker%20id%3D%22ifarrow%22%20markerWidth%3D%226%22%20markerHeight%3D%226%22%20refX%3D%225%22%20refY%3D%223%22%20orient%3D%22auto%22%3E%3Cpath%20d%3D%22M0%200%20L5%203%20L0%206Z%22%20fill%3D%22%232563eb%22%2F%3E%3C%2Fmarker%3E%3C%2Fdefs%3E%3Crect%20x%3D%2215%22%20y%3D%22104%22%20width%3D%2266%22%20height%3D%2260%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.08%22%2F%3E%3Ctext%20x%3D%2248%22%20y%3D%22129%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-weight%3D%22600%22%20fill%3D%22currentColor%22%3EPC%3C%2Ftext%3E%3Ctext%20x%3D%2248%22%20y%3D%22145%22%20text-anchor%3D%22middle%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3E32%20bit%3C%2Ftext%3E%3Crect%20x%3D%22132%22%20y%3D%2212%22%20width%3D%2274%22%20height%3D%2234%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.08%22%2F%3E%3Ctext%20x%3D%22169%22%20y%3D%2233%22%20font-size%3D%2213%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E%2B4%3C%2Ftext%3E%3Crect%20x%3D%22132%22%20y%3D%2294%22%20width%3D%2298%22%20height%3D%2283%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.08%22%2F%3E%3Ctext%20x%3D%22181%22%20y%3D%22123%22%20font-size%3D%2213%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EIMEM%3C%2Ftext%3E%3Ctext%20x%3D%22181%22%20y%3D%22140%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EInstruction%20ROM%3C%2Ftext%3E%3Ctext%20x%3D%22181%22%20y%3D%22157%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E16K%20%C3%97%2032%3C%2Ftext%3E%3Cpath%20d%3D%22M22%2012%20L57%2023%20V67%20L22%2078Z%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.08%22%20stroke%3D%22%232563eb%22%2F%3E%3Ctext%20x%3D%2239%22%20y%3D%2248%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EMUX%3C%2Ftext%3E%3Cpath%20d%3D%22M81%20134%20H132%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M101%20134%20V29%20H132%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M206%2029%20H216%20V5%20H5%20V28%20H22%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M57%2045%20H91%20V89%20H48%20V104%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M230%20135%20H337%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M101%20134%20V193%20H337%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Cpath%20d%3D%22M5%20218%20V61%20H22%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23ifarrow)%22%2F%3E%3Ccircle%20cx%3D%22101%22%20cy%3D%22134%22%20r%3D%223%22%20fill%3D%22%232563eb%22%2F%3E%3Ctext%20x%3D%22223%22%20y%3D%22126%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3E%E6%9C%BA%E5%99%A8%E6%8C%87%E4%BB%A4%3C%2Ftext%3E%3Ctext%20x%3D%22246%22%20y%3D%22185%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3E%E6%9C%AC%E6%9D%A1%E6%8C%87%E4%BB%A4%20PC%3C%2Ftext%3E%3Ctext%20x%3D%2217%22%20y%3D%22231%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3E%E6%9D%A5%E8%87%AA%E5%90%8E%E7%BB%AD%E9%98%B6%E6%AE%B5%E7%9A%84%E5%88%86%E6%94%AF%E7%9B%AE%E6%A0%87%E5%9C%B0%E5%9D%80%3C%2Ftext%3E%3Cpath%20d%3D%22M39%2091%20V72%22%20stroke%3D%22%23d97706%22%20stroke-dasharray%3D%223%202%22%2F%3E%3Ctext%20x%3D%2243%22%20y%3D%2287%22%20font-size%3D%229%22%20fill%3D%22%23d97706%22%3Ebr_taken%3C%2Ftext%3E%3Ctext%20x%3D%2292%22%20y%3D%22122%22%20font-size%3D%229%22%20fill%3D%22%232563eb%22%3Epc%3C%2Ftext%3E%3Ctext%20x%3D%22268%22%20y%3D%22157%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3E%E8%BF%9B%E5%85%A5%20ID%3C%2Ftext%3E%3C%2Fsvg%3E)

| 部件 ID        | 功能                   |
| -------------- | ---------------------- |
| `C_IF_PC`      | 保存当前指令地址       |
| `C_IF_PC4`     | 计算下一条顺序指令地址 |
| `C_IF_IMEM`    | 根据地址读取机器指令   |
| `C_IF_NPC_MUX` | 选择下一条指令地址     |

### 4.2 ID：译码

1. **字节序归一化**（`C_ID_SWAP`）：`inst = {raw[7:0], raw[15:8], raw[23:16], raw[31:24]}`。原因是 `convert.c` 把二进制字节按文件顺序拼成 COE 十六进制字，得到的 32 位字是目标指令字的字节反转。该部件沿用现有 `id_stage.sv:35`。![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20340%20129%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20x%3D%222%22%20y%3D%223%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%2242.5%22%20y%3D%2224%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E23%3C%2Ftext%3E%3Cpath%20d%3D%22M42.5%2034%20C42.5%2068%20297.5%2061%20297.5%2091%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.4%22%20fill%3D%22none%22%2F%3E%3Crect%20x%3D%22257%22%20y%3D%2291%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22297.5%22%20y%3D%22112%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E23%3C%2Ftext%3E%3Crect%20x%3D%2287%22%20y%3D%223%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%230d9488%22%20fill%3D%22%230d9488%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22127.5%22%20y%3D%2224%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E08%3C%2Ftext%3E%3Cpath%20d%3D%22M127.5%2034%20C127.5%2068%20212.5%2061%20212.5%2091%22%20stroke%3D%22%230d9488%22%20stroke-width%3D%221.4%22%20fill%3D%22none%22%2F%3E%3Crect%20x%3D%22172%22%20y%3D%2291%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%230d9488%22%20fill%3D%22%230d9488%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22212.5%22%20y%3D%22112%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E08%3C%2Ftext%3E%3Crect%20x%3D%22172%22%20y%3D%223%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%23d97706%22%20fill%3D%22%23d97706%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22212.5%22%20y%3D%2224%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E10%3C%2Ftext%3E%3Cpath%20d%3D%22M212.5%2034%20C212.5%2068%20127.5%2061%20127.5%2091%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.4%22%20fill%3D%22none%22%2F%3E%3Crect%20x%3D%2287%22%20y%3D%2291%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%23d97706%22%20fill%3D%22%23d97706%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22127.5%22%20y%3D%22112%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E10%3C%2Ftext%3E%3Crect%20x%3D%22257%22%20y%3D%223%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%238b5cf6%22%20fill%3D%22%238b5cf6%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%22297.5%22%20y%3D%2224%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E00%3C%2Ftext%3E%3Cpath%20d%3D%22M297.5%2034%20C297.5%2068%2042.5%2061%2042.5%2091%22%20stroke%3D%22%238b5cf6%22%20stroke-width%3D%221.4%22%20fill%3D%22none%22%2F%3E%3Crect%20x%3D%222%22%20y%3D%2291%22%20width%3D%2281%22%20height%3D%2231%22%20rx%3D%223%22%20stroke%3D%22%238b5cf6%22%20fill%3D%22%238b5cf6%22%20fill-opacity%3D%22.1%22%2F%3E%3Ctext%20x%3D%2242.5%22%20y%3D%22112%22%20text-anchor%3D%22middle%22%20font-size%3D%2214%22%20font-family%3D%22monospace%22%20fill%3D%22currentColor%22%3E00%3C%2Ftext%3E%3C%2Fsvg%3E)
2. **字段提取**（`C_ID_FIELD`）：产生 op1/op2/op3、rd、rj、rk、imm12、imm20、offs16。
3. **译码**（`C_ID_DECODE`）：按 TEMU 的三级表产出 18 个 `is_*` 信号。未实现指令落入“全零控制”的安全空操作。
4. **控制生成**（`C_ID_CTRL`）：见第 5 节。
5. **立即数生成**（`C_ID_IMMGEN`）：`imm_sel` 三档：0 = `{20'b0, imm12}`，1 = `{{20{imm12[11]}}, imm12}`，2 = `{imm20, 12'b0}`。
6. **源操作数**：
   - `src1 = src1_sel ? ifid_pc : rd1`。`pcaddu12i` 用 PC，其余用 rj。
   - `ra1 = rj`（`lu12i.w`/`pcaddu12i`/`trap` 不真正使用，`rs1_use=0`）。
   - `ra2 = ra2_sel ? rd : rk`。3R 取 rk；`st.*` 与分支取 rd（存储数据 / 第二比较操作数）。
   - 送 ID/EXE 的操作数有三条独立通路：`src1`（可前递）、`rd2`（可前递，供 3R 的 B 口、store 数据、分支第二操作数）、`imm32`（不参与前递）。**不能像现有 `id_stage.sv:90` 那样在 ID 把 src2 二选一压成一条**，否则 store 的写数据会丢失。
7. **分支目标**（`C_ID_BR_ADD`）：`br_target = pc + (signext(offs16) << 2)`，随 ID/EXE 寄存器送 EXE。目标计算不依赖分支是否成立。
8. `C_ID_REGFILE`：32×32，两个异步读口，WB 写口；`ra==0` 读 0，`wa==0 || !we` 不写。目标版本的复位初值全部为 0（现有 `regfile.sv:30` 的 r4=0x01010101 是早期演示用 hack，注释已说明加入 I 型指令后应恢复为 0）。![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20340%20208%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20x%3D%223%22%20y%3D%2215%22%20width%3D%22113%22%20height%3D%2236%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.06%22%20opacity%3D%221%22%2F%3E%3Ctext%20x%3D%2259%22%20y%3D%2237%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3Erj%20%3D%201%3C%2Ftext%3E%3Crect%20x%3D%223%22%20y%3D%2275%22%20width%3D%22113%22%20height%3D%2236%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.06%22%20opacity%3D%221%22%2F%3E%3Ctext%20x%3D%2259%22%20y%3D%2297%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3Erk%20%3D%202%3C%2Ftext%3E%3Crect%20x%3D%223%22%20y%3D%22135%22%20width%3D%22113%22%20height%3D%2236%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20fill%3D%22%2394a3b8%22%20fill-opacity%3D%22.06%22%20opacity%3D%220.35%22%2F%3E%3Ctext%20x%3D%2259%22%20y%3D%22157%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%20opacity%3D%220.45%22%3Erd%20%3D%203%3C%2Ftext%3E%3Cpath%20d%3D%22M116%2033%20H229%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.8%22%2F%3E%3Cpath%20d%3D%22M116%2093%20H140%20V101%20H155%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221.5%22%2F%3E%3Cpath%20d%3D%22M116%20153%20H140%20V143%20H155%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%220.3%22%20stroke-width%3D%221.5%22%2F%3E%3Cpath%20d%3D%22M155%2084%20L188%2099%20V146%20L155%20161%20Z%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.08%22%2F%3E%3Ctext%20x%3D%22170%22%20y%3D%22125%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EMUX%3C%2Ftext%3E%3Ctext%20x%3D%22163%22%20y%3D%22103%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3E0%3C%2Ftext%3E%3Ctext%20x%3D%22163%22%20y%3D%22147%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3E1%3C%2Ftext%3E%3Cpath%20d%3D%22M188%20122%20H229%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.8%22%2F%3E%3Cpath%20d%3D%22M170%20184%20V154%22%20stroke%3D%22%23d97706%22%20stroke-dasharray%3D%223%202%22%2F%3E%3Ctext%20x%3D%22170%22%20y%3D%22199%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22%23d97706%22%3Era2_sel%20%3D%200%3C%2Ftext%3E%3Crect%20x%3D%22229%22%20y%3D%2212%22%20width%3D%22106%22%20height%3D%22158%22%20rx%3D%225%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22240%22%20y%3D%2236%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3Era1%20%3D%201%3C%2Ftext%3E%3Ctext%20x%3D%22240%22%20y%3D%22125%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3Era2%20%3D%202%3C%2Ftext%3E%3Ctext%20x%3D%22282%22%20y%3D%2279%22%20font-size%3D%2214%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3ERF%3C%2Ftext%3E%3Ctext%20x%3D%22282%22%20y%3D%2295%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3E32%20%C3%97%2032%3C%2Ftext%3E%3C%2Fsvg%3E)![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20360%20385%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cdefs%3E%3Cmarker%20id%3D%22ida2%22%20markerWidth%3D%226%22%20markerHeight%3D%226%22%20refX%3D%225%22%20refY%3D%223%22%20orient%3D%22auto%22%3E%3Cpath%20d%3D%22M0%200%20L5%203%20L0%206Z%22%20fill%3D%22%232563eb%22%2F%3E%3C%2Fmarker%3E%3Cmarker%20id%3D%22idc2%22%20markerWidth%3D%226%22%20markerHeight%3D%226%22%20refX%3D%225%22%20refY%3D%223%22%20orient%3D%22auto%22%3E%3Cpath%20d%3D%22M0%200%20L5%203%20L0%206Z%22%20fill%3D%22%23d97706%22%2F%3E%3C%2Fmarker%3E%3C%2Fdefs%3E%3Crect%20x%3D%2288%22%20y%3D%225%22%20width%3D%22184%22%20height%3D%2229%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22180%22%20y%3D%2223.5%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EInstruction%20%C2%B7%2032%20bit%3C%2Ftext%3E%3Crect%20x%3D%2288%22%20y%3D%2248%22%20width%3D%22184%22%20height%3D%2231%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22180%22%20y%3D%2267.5%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EByte%20Swap%3C%2Ftext%3E%3Crect%20x%3D%2288%22%20y%3D%2293%22%20width%3D%22184%22%20height%3D%2231%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22180%22%20y%3D%22112.5%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EField%20Extract%3C%2Ftext%3E%3Crect%20x%3D%227%22%20y%3D%22155%22%20width%3D%22102%22%20height%3D%2239%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%2258%22%20y%3D%22178.5%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EDecoder%3C%2Ftext%3E%3Crect%20x%3D%227%22%20y%3D%22218%22%20width%3D%22102%22%20height%3D%2244%22%20rx%3D%224%22%20stroke%3D%22%23d97706%22%20fill%3D%22%23d97706%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%2258%22%20y%3D%22244%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EControl%20Unit%3C%2Ftext%3E%3Crect%20x%3D%22135%22%20y%3D%22155%22%20width%3D%2277%22%20height%3D%2238%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22173.5%22%20y%3D%22178%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3ERA2%20MUX%3C%2Ftext%3E%3Crect%20x%3D%22135%22%20y%3D%22218%22%20width%3D%2277%22%20height%3D%2277%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22173.5%22%20y%3D%22260.5%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3ERegfile%3C%2Ftext%3E%3Crect%20x%3D%22244%22%20y%3D%22155%22%20width%3D%22108%22%20height%3D%2240%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22298%22%20y%3D%22179%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EIMMGEN%3C%2Ftext%3E%3Crect%20x%3D%22244%22%20y%3D%22218%22%20width%3D%22108%22%20height%3D%2240%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22298%22%20y%3D%22242%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3EBranch%20Adder%3C%2Ftext%3E%3Crect%20x%3D%22130%22%20y%3D%22319%22%20width%3D%2287%22%20height%3D%2232%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22173.5%22%20y%3D%22339%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3ESrc1%20MUX%3C%2Ftext%3E%3Cpath%20d%3D%22M180%2034%20V48%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M180%2079%20V93%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M118%20124%20V140%20H58%20V155%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M58%20194%20V218%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M161%20124%20V155%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M190%20124%20V142%20H226%20V230%20H212%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M173%20193%20V218%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M246%20124%20V140%20H298%20V155%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M272%20110%20H340%20V218%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M173%20295%20V319%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M173%20351%20V371%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M212%20271%20H231%20V371%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M298%20195%20V207%20H359%20V371%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M298%20258%20V371%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.35%22%20marker-end%3D%22url(%23ida2)%22%2F%3E%3Cpath%20d%3D%22M109%20230%20H120%20V180%20H135%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.25%22%20marker-end%3D%22url(%23idc2)%22%2F%3E%3Cpath%20d%3D%22M109%20240%20H235%20V176%20H244%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.25%22%20marker-end%3D%22url(%23idc2)%22%2F%3E%3Cpath%20d%3D%22M58%20262%20V335%20H130%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.25%22%20marker-end%3D%22url(%23idc2)%22%2F%3E%3Cpath%20d%3D%22M34%20262%20V371%22%20fill%3D%22none%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.25%22%20marker-end%3D%22url(%23idc2)%22%2F%3E%3Ctext%20x%3D%2260%22%20y%3D%22137%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Eop1%2F2%2F3%3C%2Ftext%3E%3Ctext%20x%3D%22137%22%20y%3D%22146%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Erk%2Frd%3C%2Ftext%3E%3Ctext%20x%3D%22212%22%20y%3D%22142%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Erj%3C%2Ftext%3E%3Ctext%20x%3D%22289%22%20y%3D%22137%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Eimm%3C%2Ftext%3E%3Ctext%20x%3D%22232%22%20y%3D%22307%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Erd2%3C%2Ftext%3E%3Ctext%20x%3D%22134%22%20y%3D%22312%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3Erd1%3C%2Ftext%3E%3Ctext%20x%3D%2292%22%20y%3D%22313%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3EPC%20%E2%86%92%3C%2Ftext%3E%3Ctext%20x%3D%2234%22%20y%3D%22383%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22%23d97706%22%3E%E6%8E%A7%E5%88%B6%E4%BF%A1%E5%8F%B7%3C%2Ftext%3E%3Ctext%20x%3D%22173%22%20y%3D%22383%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22%232563eb%22%3Esrc1%3C%2Ftext%3E%3Ctext%20x%3D%22231%22%20y%3D%22383%22%20font-size%3D%229%22%20text-anchor%3D%22middle%22%20fill%3D%22%232563eb%22%3Erd2%3C%2Ftext%3E%3Ctext%20x%3D%22295%22%20y%3D%22383%22%20font-size%3D%228.5%22%20text-anchor%3D%22middle%22%20fill%3D%22%232563eb%22%3Ebr_target%3C%2Ftext%3E%3Ctext%20x%3D%22357%22%20y%3D%22383%22%20font-size%3D%228.5%22%20text-anchor%3D%22end%22%20fill%3D%22%232563eb%22%3Eimm32%3C%2Ftext%3E%3C%2Fsvg%3E)



### 4.3 EXE：执行

- **前递选择**：`fwd_a_sel` / `fwd_b_sel`：
  - `0`：使用 ID/EXE 寄存器里的值；
  - `1`：使用 MEM/WB 的写回值 `wb_wdata`；
  - `2`：使用 EXE/MEM 的 ALU 结果。
  优先级：EXE/MEM（2）高于 MEM/WB（1）。若 EXE/MEM 是 load，其 ALU 结果只是地址，转发无效——该情形由载入-使用暂停保证不会发生。
- **B 口选择**（`C_EXE_B_MUX`）：`src2_sel ? imm32 : fwd_rd2`。3R 用寄存器，I 型/访存用立即数，store 的 ALU B 用立即数而写数据走 `fwd_rd2`。
- **ALU**（`C_EXE_ALU`）按 `alu_op` 执行：ADD、AND、OR、XOR、SLL、SLTU、PASS_B（lu12i.w）。LD/ST 的 `alu_op` 也执行 ADD（地址计算）；`pcaddu12i` 执行 A+B，其中 A=PC。
- **分支比较器**（`C_EXE_BRCMP`）：`is_branch` 有效时比较 `fwd_src1` 与 `fwd_rd2`，`taken` 送 NPC 选择与冒险单元。ALU 与比较器并行，ALU 结果对分支无意义。
- **分支目标位置**：在 ID 计算、EXE 判定。理由见 7.1。
- 结果、写数据、PC 与控制信号进入 EXE/MEM 寄存器。

### 4.4 MEM：访存

- 数据 RAM（`C_MEM_DMEM`）：深度 16384、宽度 32、**异步读 + 同步写**、**无字节写使能**。端口 `a = addr[15:2]`。
- `C_MEM_BYTE_LANE` 负责：
  - `ld.w`：取回字；因数据 COE 与指令 COE 用同一 `convert.c` 生成，字内字节顺序是反的，需做整字字节反转。
  - `ld.b`：字节通道 = `3 - addr[1:0]`（与上一条同源），取出后按 `mem_signed` 符号扩展（现有指令集中 ld.b 恒为符号扩展）。
  - `st.w`：写数据做整字字节反转。
  - `st.b`：由于 RAM 无字节使能，采用**同拍读改写**：异步读回原字，替换 `3 - addr[1:0]` 通道的字节，组合后送写数据口，`we=1` 在时钟沿写入。分布式 RAM 的读优先于写，同址读改写安全。
- `we = mem_write`（st.b/st.w），load 时 `we=0`。
- 访存结果与 ALU 结果一起进入 MEM/WB。

**地址映射**：数据 RAM 只用 `addr[15:2]`，即每 64 KB 镜像一次。`0x80010000`（链接脚本 .data 基址）与 `0x80400000`（旧版 `test_mem` 使用的数据基址）都映射到 RAM 字 0。二者同时使用会别名冲突；现有测试每组只用一个数据基址，故不触发。该限制来自 IP 深度，记录为未决问题 Q02。![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20340%20184%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cdefs%3E%3Cmarker%20id%3D%22memar%22%20markerWidth%3D%226%22%20markerHeight%3D%226%22%20refX%3D%225%22%20refY%3D%223%22%20orient%3D%22auto%22%3E%3Cpath%20d%3D%22M0%200%20L5%203%20L0%206Z%22%20fill%3D%22%232563eb%22%2F%3E%3C%2Fmarker%3E%3C%2Fdefs%3E%3Crect%20x%3D%22118%22%20y%3D%2218%22%20width%3D%22125%22%20height%3D%22151%22%20rx%3D%225%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22180%22%20y%3D%2279%22%20text-anchor%3D%22middle%22%20font-size%3D%2215%22%20font-weight%3D%22600%22%20fill%3D%22currentColor%22%3EData%20RAM%3C%2Ftext%3E%3Ctext%20x%3D%22180%22%20y%3D%2297%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%3E16K%20%C3%97%2032%3C%2Ftext%3E%3Cpath%20d%3D%22M5%2041%20H118%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23memar)%22%2F%3E%3Ctext%20x%3D%227%22%20y%3D%2234%22%20font-size%3D%2211%22%20fill%3D%22%232563eb%22%3EALU%20Result%3C%2Ftext%3E%3Ctext%20x%3D%22125%22%20y%3D%2245%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3EAddress%3C%2Ftext%3E%3Cpath%20d%3D%22M5%20120%20H118%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23memar)%22%2F%3E%3Ctext%20x%3D%227%22%20y%3D%22113%22%20font-size%3D%2211%22%20fill%3D%22%232563eb%22%3Erd2%3C%2Ftext%3E%3Ctext%20x%3D%22125%22%20y%3D%22124%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3EWrite%20Data%3C%2Ftext%3E%3Cpath%20d%3D%22M5%20151%20H118%22%20stroke%3D%22%23d97706%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23memar)%22%2F%3E%3Ctext%20x%3D%227%22%20y%3D%22144%22%20font-size%3D%2211%22%20fill%3D%22%23d97706%22%3Emem_write%3C%2Ftext%3E%3Ctext%20x%3D%22125%22%20y%3D%22155%22%20font-size%3D%229%22%20fill%3D%22currentColor%22%3EWE%3C%2Ftext%3E%3Cpath%20d%3D%22M243%2052%20H333%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.5%22%20marker-end%3D%22url(%23memar)%22%2F%3E%3Ctext%20x%3D%22249%22%20y%3D%2245%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%3ERead%20Data%3C%2Ftext%3E%3Ctext%20x%3D%22248%22%20y%3D%2270%22%20font-size%3D%229%22%20fill%3D%22%232563eb%22%3E%E8%BF%9B%E5%85%A5%E5%AD%97%E8%8A%82%E5%A4%84%E7%90%86%3C%2Ftext%3E%3C%2Fsvg%3E)

### 4.5 WB：写回

- `C_WB_MUX`：`wb_sel ? load_value : alu_result`。
- `C_WB_WEGATE`：`rf_we = wreg && valid && wa != 0`，同时驱动寄存器堆写使能与 `debug_wb_rf_wen`。排除 `wa=0` 使 debug 观察值与 TEMU golden trace“写 r0 不记录”的规则一致。
- `C_WB_DEBUG`：输出 `debug_wb_pc / debug_wb_rf_wen / debug_wb_rf_wnum / debug_wb_rf_wdata`，与 testbench 及 golden trace 的 `pc rd value` 对齐。![img](data:image/svg+xml;charset=utf-8,%3Csvg%20font-family%3D%22-apple-system-body%2C%20ui-sans-serif%2C%20-apple-system%2C%20system-ui%2C%20%26quot%3BSegoe%20UI%26quot%3B%2C%20Helvetica%2C%20%26quot%3BApple%20Color%20Emoji%26quot%3B%2C%20Arial%2C%20sans-serif%2C%20%26quot%3BSegoe%20UI%20Emoji%26quot%3B%2C%20%26quot%3BSegoe%20UI%20Symbol%26quot%3B%22%20font-weight%3D%22400%22%20data-d-component%3D%22svg%22%20fill%3D%22currentColor%22%20style%3D%22color%3Argb(13%2C%2013%2C%2013)%22%20viewBox%3D%220%200%20340%20166%22%20width%3D%22100%25%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20x%3D%223%22%20y%3D%228%22%20width%3D%22112%22%20height%3D%2243%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.09%22%2F%3E%3Ctext%20x%3D%2259%22%20y%3D%2225%22%20text-anchor%3D%22middle%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3EALU%20Result%3C%2Ftext%3E%3Ctext%20x%3D%2259%22%20y%3D%2241%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%20opacity%3D%221%22%3E30%3C%2Ftext%3E%3Crect%20x%3D%223%22%20y%3D%2298%22%20width%3D%22112%22%20height%3D%2243%22%20rx%3D%224%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%220.35%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%220.015%22%2F%3E%3Ctext%20x%3D%2259%22%20y%3D%22115%22%20text-anchor%3D%22middle%22%20font-size%3D%2210%22%20fill%3D%22currentColor%22%20opacity%3D%220.4%22%3ELoad%20Value%3C%2Ftext%3E%3Ctext%20x%3D%2259%22%20y%3D%22131%22%20text-anchor%3D%22middle%22%20font-size%3D%2211%22%20fill%3D%22currentColor%22%20opacity%3D%220.4%22%3E100%3C%2Ftext%3E%3Cpath%20d%3D%22M115%2029%20H137%20V53%20H154%22%20fill%3D%22none%22%20stroke%3D%22%232563eb%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221.6%22%2F%3E%3Cpath%20d%3D%22M115%20119%20H137%20V101%20H154%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-opacity%3D%220.25%22%20stroke-width%3D%221.6%22%2F%3E%3Cpath%20d%3D%22M154%2033%20L198%2053%20V101%20L154%20121Z%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.07%22%2F%3E%3Ctext%20x%3D%22176%22%20y%3D%2281%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3EMUX%3C%2Ftext%3E%3Cpath%20d%3D%22M198%2077%20H237%22%20stroke%3D%22%232563eb%22%20stroke-width%3D%221.6%22%2F%3E%3Crect%20x%3D%22237%22%20y%3D%2240%22%20width%3D%22100%22%20height%3D%2275%22%20rx%3D%224%22%20stroke%3D%22%232563eb%22%20fill%3D%22%232563eb%22%20fill-opacity%3D%22.09%22%2F%3E%3Ctext%20x%3D%22287%22%20y%3D%2259%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3ERegfile%3C%2Ftext%3E%3Ctext%20x%3D%22287%22%20y%3D%2278%22%20font-size%3D%2211%22%20text-anchor%3D%22middle%22%20fill%3D%22currentColor%22%3Erd%20%3D%203%3C%2Ftext%3E%3Ctext%20x%3D%22287%22%20y%3D%2299%22%20font-size%3D%2214%22%20text-anchor%3D%22middle%22%20fill%3D%22%232563eb%22%3Ewd%20%3D%2030%3C%2Ftext%3E%3Cpath%20d%3D%22M176%20146%20V112%22%20stroke%3D%22%23d97706%22%20stroke-dasharray%3D%223%202%22%2F%3E%3Ctext%20x%3D%22176%22%20y%3D%22160%22%20font-size%3D%2210%22%20text-anchor%3D%22middle%22%20fill%3D%22%23d97706%22%3Ewb_sel%20%3D%200%3C%2Ftext%3E%3C%2Fsvg%3E)

---

## 5. 控制信号

控制信号由 `C_ID_CTRL` 统一生成，随 ID/EXE、EXE/MEM 寄存器逐级传递。完整取值表在 `control_signals.json`，摘要如下：

| 信号 | 宽度 | 含义 |
| --- | --- | --- |
| `alu_op` | 8 | ALU 功能码，沿用 `defines.v` 的内部 aluop 编码 |
| `wreg` | 1 | 写通用寄存器 |
| `mem_read` | 1 | 读数据 RAM |
| `mem_write` | 1 | 写数据 RAM |
| `mem_size` | 2 | `00` 字，`01` 字节 |
| `mem_signed` | 1 | 载入符号扩展 |
| `wb_sel` | 1 | `0` 写 ALU，`1` 写内存 |
| `imm_sel` | 2 | `0` 零扩展 12 位，`1` 符号扩展 12 位，`2` imm20<<12 |
| `src1_sel` | 1 | `0` rd1，`1` PC |
| `src2_sel` | 1 | `0` 寄存器，`1` 立即数 |
| `ra2_sel` | 1 | `0` rk，`1` rd |
| `rs1_use` | 1 | 指令真正读取 rj（用于前递/冒险门控） |
| `rs2_use` | 1 | 指令真正读取第二个寄存器 |
| `is_branch` | 1 | 分支指令 |
| `branch_op` | 2 | `00` eq，`01` ne，`10` geu |
| `halt` | 1 | trap 且当前有效 |

冒险/前递相关：`pc_write_en`、`ifid_write_en`、`ifid_flush`、`idexe_flush`、`stall`（`C_CTRL_HAZARD`），`fwd_a_sel`、`fwd_b_sel`（`C_CTRL_FWD`），`br_taken`（`C_EXE_BRCMP`）。

气泡值：所有控制清零，`alu_op=0x00`（ALU 输出 0），`mem_*` 为 0，`wreg=0`。

---

## 6. 冒险处理

### 6.1 数据前递

- 前递源：EXE/MEM 的 `alu_result`（优先级高）、MEM/WB 的写回值。
- 前递目标：EXE 的 A 口（rj/PC）、B 口（rk / store 数据 / 分支第二操作数）。
- 条件：`wa != 0`、`wreg=1`、寄存器号匹配、对应 `rs*_use=1`；A 口在 `src1_from_pc=1` 时禁止前递；EXE/MEM 为 load 时不从其 `alu_result` 前递。
- 三个连续 ALU 指令链（如 `lu12i → ori → add.w`）全部由 EXE/MEM 前递零停顿解决。

### 6.2 载入-使用暂停

条件：ID/EXE 中是指令为 load（`mem_read=1`），其 `wa != 0`，且与 IF/ID 中指令实际使用的源寄存器（`ra1`/`ra2`，受 `rs1_use`/`rs2_use` 限定）相同。

动作 1 拍：`pc_write_en=0`、`ifid_write_en=0`（PC 与 IF/ID 保持），`idexe_flush=1`（ID/EXE 插入气泡）。下一步 load 到达 MEM/WB，前递通路补齐。

`st.w rd, rj, ...` 的源 rd 也走第二条前递通路，因此“load 后立即 store 该值”同样被暂停覆盖。

### 6.3 分支清空

`br_taken=1` 时：`pc_write_en=1`（PC 装分支目标）、`ifid_flush=1`、`idexe_flush=1`。分支后的两条指令被清除，惩罚 2 拍。分支未成立时无额外开销。

分支在 EXE、trap 在 ID 时，分支是更老的指令。若分支成立，ID 中的 trap 属于错误路径，必须被清空而不能触发停机，因此**分支成立的优先级高于停机请求**。

### 6.4 停机

`trap` 在 ID 译码为 `halt=1`，`C_CTRL_HAZARD` 在当拍没有分支成立时把它锁存为**粘滞的 `halted` 状态**（保持到复位）：`pc_write_en=0`，IF/ID 与 ID/EXE 清空，PC 冻结，流水线排空。粘滞是必要的——若只在一拍内使用 `halt`，下一拍 IF/ID 已被清空、`halt` 回落到 0，PC 会从 trap 之后继续取指。trap 不写回、不访存，golden trace 不记录。

### 6.5 valid 位

四个流水线寄存器各带 1 位 `valid`。作用：区分“清空/暂停产生的气泡”与“真实的不写回指令”；写回使能由 `wreg && valid && wa!=0` 显式门控；GUI 可据此显示气泡。

关键约束：**valid=0 时控制字段必须为 0**。ID/EXE 清空时 `wreg/mem_read/mem_write/is_branch` 一并清零；EXE/MEM 与 MEM/WB 在 `in_valid=0` 时把 `out_wreg/out_mem_read/out_mem_write` 强制为 0。否则气泡携带的旧控制可能让 `mem_write` 误写数据 RAM，或让 `is_branch` 误触发清空。数据字段仍可保留，但不得产生副作用。

---

## 7. 关键设计决策

### 7.1 分支在 EXE 判定，目标在 ID 计算

- **判定放 EXE**：分支需要两个已读出的寄存器值，而这两值可能刚由前一个 ALU 指令产生。前递网络天然收敛在 EXE，比较器放 EXE 可直接复用前递结果；若放 ID，需要额外把 EXE/MEM 结果前递回 ID，路径更长。判定放 MEM 则惩罚 3 拍且需要更宽的流水字段。
- **目标计算放 ID**：`pc + (signext(offs16)<<2)` 不依赖分支是否成立，指令一进 ID 即可算，随 ID/EXE 携带到 EXE，与比较器并行后再选 PC。这样 EXE 无需再放一个 32 位加法器，也不需要把 PC 专门带到 EXE（PC 本来就要为 debug 和 pcaddu12i 携带）。
- **代价**：分支成立时 2 拍惩罚。五组测试程序的分支密度低，可接受。

### 7.2 前递 + 载入暂停，而非纯暂停

至少需要支持测试程序中的紧密依赖链（`test_r3` 的 `ori → add.w`、`test_branch` 的 `ori → beq`）。纯暂停方案需要 2 拍停顿且控制复杂；前递网络只是两个 32 位 3 选 1 MUX 加一个判定单元，代价低、行为确定，且 GUI 可以把“前递路径”作为独立高亮对象。保留 1 拍载入暂停处理 load 数据晚到的情形。

### 7.3 数据字节序在 MEM 归一化，而不修改 TEMU 工具

`convert.c` 同时生成指令与数据 COE，字节顺序都是反的。指令侧已由 `id_stage.sv:35` 在 RTL 归一化，数据侧采用对称做法（`C_MEM_BYTE_LANE` 做整字反转与字节通道映射），保持 TEMU 工具链不动，保证 GUI/TEMU 生成的镜像与 RTL 加载流程一致。替代方案（改 `convert.c` 输出小端字）更省逻辑，但会使指令侧的现有交换失去对称性，故不采用。此取舍记录为本文 7.3；字节序风险由 `implementation.json` 的 Q03 追踪。

### 7.4 数据 RAM 不扩字节使能，st.b 用同拍读改写

`data_ram` IP 是单写使能的 dist_mem_gen，改 IP 会牵动 Vivado 工程与 COE 重新生成。同拍“异步读 + 组合合并 + 同步写”不增加流水级，也不需要额外拍；仅 st.b 需要读口。保留 IP 原样。

### 7.5 IF 取指地址改为 pc

见 4.1。现有模板用 `pc_next` 取指，只有在 ROM 有一拍读延迟时才自洽；实际 IP 为异步读，必须改成 `pc`。这是本模型对现有 RTL 最重要的修正。

### 7.6 流水线字段显式化

现有流水线寄存器只携带 `aluop` 让 MEM 判断是否访存；目标改为显式携带 `mem_read/mem_write/mem_size/mem_signed/wb_sel`，MEM/WB 不再需要猜测 opcode。控制信号在 ID 一级集中生成，后续各级只传递，不重复译码。

---

## 8. 现有 RTL 与目标结构的差异

完整清单见 `implementation.json`，摘要：

| 区域 | 现状 | 目标 |
| --- | --- | --- |
| 取指 | `iaddr = pc_next`，与异步 ROM 错位一条 | `iaddr = pc`；增加 NPC MUX 与 PC 写使能 |
| IF/ID | 只有 pc/inst/debug_pc | 增加 valid、flush、write_en |
| 译码 | 只识别 andi | 18 条指令的完整译码与控制 |
| 立即数 | 12 位零/符号扩展 | 增加 imm20<<12 |
| 源操作数 | src1=rd1，src2 在 ID 二选一，ra2=0 | src1 可选 PC；rd2 与 imm32 分路；ra2 可选 rd |
| 分支 | 无 | ID 目标加法器 + EXE 比较器 + 清空 |
| ALU | 只有 ANDI | ADD/AND/OR/XOR/SLL/SLTU/PASS_B |
| 转发/冒险 | 无 | 两级前递 + 载入暂停 + valid |
| 访存 | mem_stage 直通，无 data_ram | 实例化 RAM，字节通道，符号扩展 |
| 写回 | 直通 | ALU/内存选择 + valid 门控 |
| 寄存器堆 | r4 复位为 0x01010101 | 全部复位为 0 |
| SoC | data_ram 未例化 | 例化并以 addr[15:2] 访问 |

已知模板缺陷：

- **I01**：`if_stage.sv:24` 取指地址错位（见 4.1）。
- **S03**：`CPU/Mcpu/.../new/top.v` 的端口（`clk/locked/rxd/txd`）与 `Loongarch32_Lite_FullSyS.sv`（`sys_clk/sys_rst_n`）不匹配，直接上板会端口错误；`SOC/` 工程另有带 UART 的 SoC 模板，同样待补 CPU 例化。
- **S04**：`Loongarch32_Lite_FullSyS.sv:21-24` 在 `always_ff` 中用阻塞赋值且复位异步释放，建议改为同步复位或标准异步复位同步释放。
- **D18**：`regfile.sv:30` 的 r4 初值是演示 hack，目标版本恢复为 0。

---

## 9. 自检结果

对同目录的 JSON 运行了 `validate.py`：

- 部件 ID、端口 ID、连线 ID 全局唯一。
- 所有连线两端引用有效端口，方向正确（输出→输入）。
- 所有声明了 `width` 的连线，源位宽（含切片）与目标位宽一致。
- 每个部件输入端口都有唯一来源；常量（PC_INIT、trap 字）与板级引脚均已建模。
- 18 条指令（17 条 + trap）的译码键、控制取值与 TEMU 实现逐条对照。
- 所有控制信号的产生端口与消费端口均可解析；每条指令引用的部件与连线 ID 均存在。

校验统计：33 个部件、300 个端口、174 条连线、18 条指令、26 个控制信号（16 个 ID 级 + 10 个派生）、4 组流水线寄存器，0 错误、0 警告。复现命令：

```bash
python -I gui/docs/cpu-architecture/validate.py gui/docs/cpu-architecture
```

---

## 10. 未决问题

| ID | 问题 | 影响 | 当前处理 |
| --- | --- | --- | --- |
| Q01 | 实验四指导书不在仓库，是否有超出 TEMU 的指令要求未知 | 功能边界 | 以 TEMU + 五组测试为准；超出部分不加入 |
| Q02 | 数据 RAM 只有 64 KB，`0x80010000` 与 `0x80400000` 别名 | 同时使用两个数据基址的程序会出错 | 测试程序未触发；如需区分需换更大 IP |
| Q03 | 数据 COE 字节序依赖 `convert.c` 现状 | 若工具改成小端输出，MEM 字节通道需同步调整 | 决策见 7.3，在 RTL 侧处理 |
| Q04 | `trap` 判定用整字匹配 0x80000000，TEMU 用 op1=0x20 整组 | 非规范编码的 trap 行为不同 | 工具链只产生 0x80000000，实际等价 |
| Q05 | 非对齐 ld.w/st.w 行为未定义（TEMU 允许，RTL 会按字地址截断） | 非对齐程序结果不同 | 现有测试全部对齐；目标不承诺支持 |
| Q06 | 未实现指令的处理方式未规定（TEMU 打印 invalid opcode 并 assert） | 错误程序的诊断 | 目标设计为全零控制的安全空操作；是否加非法指令停机待定 |
| Q07 | trap 在 ID 还是 MEM 停机尚未与实验要求对齐 | 流水线排空时刻 | 选 ID 停机（最早、最简单）；不影响测试结果 |
| Q08 | 上板 SoC 的 UART/数码管是否需展示寄存器或结果 | 实验四验收 | 本模型只保留 debug 输出；外设接入待实验要求明确 |

以上问题不影响五组测试程序的正确执行，但需要在实验四开始前与指导书核对。
