// 按当前 test_mem.S 推算写回与单步状态。docs/gui-008 保存旧版实测记录。
const trace = [
  [0x80000000, 4, 0x80010000],
  [0x80000004, 5, 0x123],
  [0x8000000c, 6, 0x456],
  [0x80000014, 7, 0x123],
  [0x80000018, 8, 0x456],
  [0x8000001c, 9, 0x7f],
  [0x80000024, 10, 0x7f],
  [0x80000028, 11, 0x80],
  [0x80000030, 12, 0xffffff80]
].map(([pc, register, value]) => ({ pc, register, value }))

// 14 条指令均顺序执行，四次 Store 和最后的 trap 不写通用寄存器。
const snapshots = []
const registers = Array(32).fill(0)
for (let pc = 0x80000000; pc <= 0x80000034; pc += 4) {
  const write = trace.find((entry) => entry.pc === pc)
  if (write) registers[write.register] = write.value
  snapshots.push({ pc: pc + 4, registers: [...registers] })
}

module.exports = { trace, snapshots }
