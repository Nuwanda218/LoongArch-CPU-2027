#include "monitor.h"
#include "temu.h"
#include "expr.h"
#include "watchpoint.h"

#include <stdlib.h>
#include <errno.h>
#include <limits.h>
#include <ctype.h>
#include <readline/readline.h>
#include <readline/history.h>

void cpu_exec(uint32_t);

void display_reg();

/* We use the `readline' library to provide more flexibility to read from stdin. */
char* rl_gets() {
	static char *line_read = NULL;

	if (line_read) {
		free(line_read);
		line_read = NULL;
	}

	line_read = readline("(temu) ");

	if (line_read && *line_read) {
		add_history(line_read);
	}

	return line_read;
}

static int cmd_c(char *args) {
	cpu_exec(-1);
	return 0;
}

static int cmd_q(char *args) {
	return -1;
}

static int cmd_si(char *args) {
	unsigned long n = 1; //默认1条
	if(args != NULL) {
		char *end;
		errno = 0;
		n = strtoul(args, &end, 10);
		while(isspace((unsigned char)*end)) { end ++; }
		if(*args == '-' || end == args || *end != '\0' ||
			errno == ERANGE || n == 0 || n > UINT32_MAX) {
			printf("Usage: si [N], N must be positive\n");
			return 0;
		}
	}
	cpu_exec((uint32_t)n); //交给执行引擎，执行n条指令
	return 0;
}

static int cmd_info(char *args) {
	if (args == NULL) {
		printf("Usage: info r|w\n");
		return 0;
	}
	char *arg = strtok(args, " \t");
	if (arg == NULL) {
		printf("Usage: info r|w\n");
	} else if (strcmp(arg, "r") == 0) { //展示寄存器
		display_reg();
	} else if (strcmp(arg, "w") == 0) { //展示监视点
		display_watchpoints(); /* PR2: 保留监视点查询 */
	} else {
		printf("Unknown subcommand '%s'\n", arg);
	}
	return 0;
}

static int cmd_x(char *args) { //扫描内存，保留 PR1 入口并接入 PR2 表达式
	char *end;
	unsigned long n;
	uint32_t addr, physical, i;
	bool success;
	if(args == NULL) { printf("Usage: x N EXPR\n"); return 0; }
	errno = 0;
	n = strtoul(args, &end, 10);
	if(*args == '-' || end == args || !isspace((unsigned char)*end) ||
		errno == ERANGE || n == 0 || n > UINT32_MAX) {
		printf("Usage: x N EXPR\n"); return 0;
	}
	while(isspace((unsigned char)*end)) { end ++; }
	if(*end == '\0') { printf("Usage: x N EXPR\n"); return 0; }
	addr = expr(end, &success);
	if(!success) { return 0; }
	physical = addr & 0x7FFFFFFFu;
	if(physical > (uint32_t)HW_MEM_SIZE - 4u ||
		n > ((uint32_t)HW_MEM_SIZE - physical) / 4u) {
		printf("invalid memory range\n"); return 0;
	}
	for(i = 0; i < n; i ++) {
		printf("0x%08x: 0x%08x\n", addr + 4 * i, mem_read(physical + 4 * i, 4));
	}
	return 0;
}

static int cmd_help(char *args);

static int cmd_info(char *args);

//打印表达式的值
static int cmd_p(char *args); 

//打印监视点信息
static int cmd_w(char *args);

//删除监视点
static int cmd_d(char *args);

static struct {
	char *name;
	char *description;
	int (*handler) (char *);
} cmd_table [] = {
	{ "help", "Display informations about all supported commands", cmd_help },
	{ "c", "Continue the execution of the program", cmd_c },
	/* PR1 */
	{ "q", "Exit TEMU", cmd_q },
	{ "si",   "si [N]: execute N instructions (default 1)", cmd_si },
	{ "info", "info r|w: display registers / watchpoints",  cmd_info },
	{ "x",    "x N EXPR: examine N words starting at EXPR", cmd_x },

	/* PR2 */ //统一化命令格式为cmd_[字母缩写]
	{ "p", "p EXPR: evaluate an expression and print its value", cmd_p },
	{ "w", "w EXPR: set a watchpoint on an expression", cmd_w },
	{ "d", "d NO: delete a watchpoint by its number", cmd_d }

};

#define NR_CMD (sizeof(cmd_table) / sizeof(cmd_table[0]))

static int cmd_help(char *args) {
	/* extract the first argument */
	char *arg = args == NULL ? NULL : strtok(args, " \t");
	int i;

	if(arg == NULL) {
		/* no argument given */
		for(i = 0; i < NR_CMD; i ++) {
			printf("%s - %s\n", cmd_table[i].name, cmd_table[i].description);
		}
	}
	else {
		for(i = 0; i < NR_CMD; i ++) {
			if(strcmp(arg, cmd_table[i].name) == 0) {
				printf("%s - %s\n", cmd_table[i].name, cmd_table[i].description);
				return 0;
			}
		}
		printf("Unknown command '%s'\n", arg);
	}
	return 0;
}

/* PR2: info w 已融入上方 PR1 的 cmd_info，共用入口，避免重复定义。 */

static int cmd_p(char *args) {
	bool success;
	uint32_t val;

	if(args == NULL) {
		printf("Usage: p EXPR\n");
		return 0;
	}

	val = expr(args, &success);
	if(success) {
		printf("0x%08x\t%u\t%d\n", val, val, (int32_t)val);
	}
	return 0;
}

static int cmd_w(char *args) {
	WP *wp;

	if(args == NULL) { printf("Usage: w EXPR\n"); return 0; }

	wp = new_wp(args);
	if(wp == NULL) { return 0; }        /* 失败原因已打印 */

	printf("Watchpoint %d: %s (initial value = 0x%08x)\n",
			wp->NO, wp->exp, wp->old_value);
	return 0;
}

static int cmd_d(char *args) {
	char *end;
	long no;
	if(args == NULL) { printf("Usage: d NUM\n"); return 0; }
	errno = 0;
	no = strtol(args, &end, 10);
	while(isspace((unsigned char)*end)) { end ++; }
	if(end == args || *end != '\0' || errno == ERANGE || no <= 0 || no > INT_MAX) {
		printf("Invalid watchpoint number: %s\n", args); return 0;
	}
	if(free_wp((int)no)) {
		printf("Deleted watchpoint %ld\n", no);
	} else {
		printf("No watchpoint number %ld\n", no);
	}
	return 0;
}

void ui_mainloop() {
	while(1) {
		char *str = rl_gets(); //返回用户输入一整行（不包含换行）
		if(str == NULL) { return; } /* EOF 不是一条命令。 */
		char *str_end = str + strlen(str); //记下这一行的末尾位置，之后判断有没有参数需要用这个
		/* extract the first token as the command */
		char *cmd = strtok(str, " \t"); //从输入中得到命令名
		if(cmd == NULL) { continue; }

		/* treat the remaining string as the arguments,
		 * which may need further parsing
		 */
		char *args = cmd + strlen(cmd) + 1; //算出参数的起始位置
		if(args >= str_end) {
			args = NULL;
		} else {
			while(isspace((unsigned char)*args)) { args ++; }
			if(*args == '\0') { args = NULL; }
		}

		int i;
		for(i = 0; i < NR_CMD; i ++) {
			if(strcmp(cmd, cmd_table[i].name) == 0) { //查询指令表 cmd_table
				if(cmd_table[i].handler(args) < 0) { return; }//找到同名指令就会调用指令的handler函数
				break;
			}
		}

		if(i == NR_CMD) { printf("Unknown command '%s'\n", cmd); }
	}
}
