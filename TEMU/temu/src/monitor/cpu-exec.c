#include "monitor.h"
#include "watchpoint.h"
#include "helper.h"

/* The assembly code of instructions executed is only output to the screen
 * when the number of instructions executed is less than this value.
 * This is useful when you use the `si' command.
 * You can modify this value as you want.
 */
#define MAX_INSTR_TO_PRINT 10

int temu_state = STOP;

void exec(uint32_t);

char assembly[80];
char asm_buf[128];

void print_bin_instr(uint32_t pc) {
	int i;
	int l = sprintf(asm_buf, "%8x:   ", pc);
	for(i = 3; i >= 0; i --) {
		l += sprintf(asm_buf + l, "%02x ", instr_fetch(pc + i, 1));
	}
	sprintf(asm_buf + l, "%*.s", 8, "");
}

/* Simulate how the MiniMIPS32 CPU works. */
void cpu_exec(volatile uint32_t n) {
	
	uint32_t pc;
	if(temu_state == END) {
		printf("Program execution has ended. To restart the program, exit TEMU and run again.\n");
		return;
	}
	temu_state = RUNNING;

#ifdef DEBUG
	volatile uint32_t n_temp = n;
#endif

	for(; n > 0; n --) { //程序主循环

		pc = cpu.pc & 0x7FFFFFFF;  //map the virtual address to the physical address, e.g. the highest bit in cpu.pc are cleared
		//把虚拟地址映射到物理地址 cpu.pc 是0x80000000, 0x80000000 & 0x7FFFFFFF = 0x00000000
#ifdef DEBUG
		uint32_t pc_temp = pc;
		if((n & 0xffff) == 0) {
			
			fputc('.', stderr);
		}
#endif

		/* Execute one instruction, including instruction fetch,
		 * instruction decode, and the actual execution. */
		exec(pc); //交给执行引擎，执行一条指令

		cpu.pc += 4; //程序计数器加4, 指令长度为4字节

#ifdef DEBUG
		print_bin_instr(pc_temp);
		strcat(asm_buf, assembly);
		Log_write("%s\n", asm_buf);
		if(n_temp <= MAX_INSTR_TO_PRINT) { //修复 si 10 应该打印 10 条指令 < -> <=
			printf("%s\n", asm_buf);
		}
#endif

		/* 终止/异常状态优先，不能由监视点将 END 覆盖为 STOP。 */
		if(temu_state != RUNNING) { return; }

		/* 每执行完一条指令就检查所有监视点。
		 * 一旦有表达式的值发生变化，就打印 Old/New 并暂停执行，
		 * 把控制权交回给 (temu) 提示符。
		 */
		if(check_watchpoints()) {
			temu_state = STOP;
			return;
		}


		if(temu_state != RUNNING) { return; }
	}

	if(temu_state == RUNNING) { temu_state = STOP; }
}
