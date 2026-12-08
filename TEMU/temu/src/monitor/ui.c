#include "monitor.h"
#include "temu.h"

#include <stdlib.h>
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
	int n = 1; //默认1条
	if (args != NULL) { 
		n = atoi(args);  // "10" → 10 把字符串转换为整数
		if (n < 0){
			printf("Usage: si [N], N must be positive\n");
	        return 0;	
		} //修复负数转换后无限次执行的问题
	}
	cpu_exec(n); //交给执行引擎，执行n条指令
	return 0;
}

static int cmd_info(char *args) {
	if (args == NULL) {
		printf("Usage: info r|w\n");
		return 0;
	}
	char *arg = strtok(args, " ");
	if (arg == NULL) {
		printf("Usage: info r|w\n");
	} else if (strcmp(arg, "r") == 0) { //展示寄存器
		display_reg();
	} else if (strcmp(arg, "w") == 0) { //展示监视点
		printf("TODO\n"); //当前检查点还没完成
	} else {
		printf("Unknown subcommand '%s'\n", arg);
	}
	return 0;
}

static int cmd_x(char *args) { //扫描内存
	int n, i;
	uint32_t addr;
	if (args == NULL || sscanf(args, "%d %x", &n, &addr) != 2) {
		printf("Usage: x N EXPR\n");
		return 0;
	}
	for (i = 0; i < n; i ++) {
		uint32_t a = (addr + 4 * i) & 0x7FFFFFFF;
		printf("0x%08x: 0x%08x\n", addr + 4 * i, mem_read(a, 4)); //mem_read()读取内存 
	}
	return 0;
}

static int cmd_help(char *args);

static struct {
	char *name;
	char *description;
	int (*handler) (char *);
} cmd_table [] = {
	{ "help", "Display informations about all supported commands", cmd_help },
	{ "c", "Continue the execution of the program", cmd_c },
	{ "q", "Exit TEMU", cmd_q },
	{ "si",   "si [N]: execute N instructions (default 1)", cmd_si },
	{ "info", "info r|w: display registers / watchpoints",  cmd_info },
	{ "x",    "x N EXPR: examine N words starting at EXPR", cmd_x },

};

#define NR_CMD (sizeof(cmd_table) / sizeof(cmd_table[0]))

static int cmd_help(char *args) {
	/* extract the first argument */
	char *arg = strtok(NULL, " ");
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

void ui_mainloop() {
	while(1) {
		char *str = rl_gets(); //返回用户输入一整行（不包含换行）
		char *str_end = str + strlen(str); //记下这一行的末尾位置，之后判断有没有参数需要用这个
		/* extract the first token as the command */
		char *cmd = strtok(str, " "); //从输入中得到命令名
		if(cmd == NULL) { continue; }

		/* treat the remaining string as the arguments,
		 * which may need further parsing
		 */
		char *args = cmd + strlen(cmd) + 1; //算出参数的起始位置
		if(args >= str_end) {
			args = NULL;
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
