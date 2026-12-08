#ifndef __HELPER_H__
#define __HELPER_H__

#include "temu.h"
#include "operand.h"

//寄存器编号转名字，用于生成反汇编字符串
#define REG_NAME(index) regfile[index]  //regfile定义见reg.c

#define concat(x, y) concat_temp(x, y)

/* All function defined with 'make_helper' return the length of the operation. */
#define make_helper(name) void name(uint32_t pc)

static inline uint32_t instr_fetch(uint32_t addr, size_t len) {
	return mem_read(addr, len);
}

/* shared by all helper function */
extern Operands ops_decoded;

#define op_src1 (&ops_decoded.src1)  //取src1的内存地址,op_src1为指向该内存地址的指针
#define op_src2 (&ops_decoded.src2)
#define op_dest (&ops_decoded.dest)

#ifdef DEBUG
#define print_asm(...) Assert(snprintf(assembly, 80, __VA_ARGS__) < 80, "buffer overflow!")
#else
#define print_asm(...)
#endif


#endif
