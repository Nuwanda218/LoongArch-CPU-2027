#ifndef __REG_H__
#define __REG_H__

#include "common.h"

typedef struct {
     union {
	union {
		uint32_t _32;
		uint16_t _16;
		uint8_t _8;
	} gpr[32];
	//内层union,按需取低16位/低8位

	/* Do NOT change the order of the GPRs' definitions. */
	struct {
		uint32_t zero, ra, tp, sp, a0, a1, a2, a3;
		uint32_t a4, a5, a6, a7, t0, t1, t2, t3;
		uint32_t t4, t5, t6, t7, t8, x, fp, s0;
		uint32_t s1, s2, s3, s4, s5, s6, s7, s8; };
     	};

	/*外层union为gpr[32]数组和32个寄存器组成结构体，提供了两种寄存器访问方式。
	1.cpu.gpr[4]._32，cpu.a0。*/

	uint32_t pc;        //程序计数器

} CPU_state;
//union为联合体，共用同一块内存空间，同一时刻只有一个值有效



//定义全局cpu状态
extern CPU_state cpu;  

//判断index在0到31之间
static inline int check_reg_index(int index) {
	assert(index >= 0 && index < 32);
	return index;
}

//定义访问寄存器的宏
#define reg_w(index) (cpu.gpr[check_reg_index(index)]._32)

extern const char* regfile[];

#endif
