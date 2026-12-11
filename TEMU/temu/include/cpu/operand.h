#ifndef __OPERAND_H__
#define __OPERAND_H__

#include "common.h"

//操作数类型枚举，依次为寄存器操作数、立即数操作数、跳转
enum { OP_TYPE_REG, OP_TYPE_IMM, OP_TYPE_JUMP };

//反汇编字符串缓冲区的建议长度40
#define OP_STR_SIZE 40

//单个操作数
typedef struct {
	uint32_t type;  //类型
	
	union {
		uint32_t reg;  //寄存器寻址
		uint32_t imm;  //立即数寻址（零扩展）
		int32_t simm;  //立即数寻址（符号扩展）
		int32_t instr_index;  //指令索引，用于跳转指令
	};

	uint32_t val; //值
} Operand;


//单条指令内的全部操作数
typedef struct {
	//三个操作码
	uint32_t opcode1; 
	uint32_t opcode2;
	uint32_t opcode3;
	Operand src1, src2, dest; //三个操作数

	/* Golden Trace：本条指令是否写通用寄存器，以及目标寄存器号。
	 * 由译码函数/helper 显式设置，避免在 trace 层猜测 opcode。 */
	bool wb;
	uint32_t wb_reg;
} Operands;

#endif
