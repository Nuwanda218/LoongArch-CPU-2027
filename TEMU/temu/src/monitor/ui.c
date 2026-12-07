#include "monitor.h"
#include "temu.h"
#include "expr.h"
#include "watchpoint.h"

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
	{ "q", "Exit TEMU", cmd_q },
	{ "info", "Print information about the machine state", cmd_info },
	{ "p", "Evaluate an expression and print its value", cmd_p },
	{ "w", "Set a watchpoint on an expression", cmd_w },
	{ "d", "Delete a watchpoint by its number", cmd_d }


	/* TODO: Add more commands */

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

static int cmd_info(char *args) {
	/* extract the first argument */
	char *arg = strtok(NULL, " ");

	if(arg == NULL) {
		/* no argument given: show what 'info' supports */
		printf("info r - Print the state of the registers\n");
	}
	else if(strcmp(arg, "r") == 0) {
		display_reg();
	}
	else if(strcmp(arg, "w") == 0) {
		display_watchpoints();
	}
	else {
		printf("Unknown info type '%s'\n", arg);
	}
	return 0;
}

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
	char *arg = strtok(NULL, " ");
	char *end;
	long no;

	if(arg == NULL) {
		printf("Usage: d NUM\n");
		return 0;
	}

	no = strtol(arg, &end, 10);
	if(end == arg || *end != '\0') {
		printf("Invalid watchpoint number: %s\n", arg);
		return 0;
	}

	if(free_wp((int)no)) {
		printf("Deleted watchpoint %ld\n", no);
	}
	else {
		printf("No watchpoint number %ld\n", no);
	}
	return 0;
}

void ui_mainloop() {
	while(1) {
		char *str = rl_gets();
		char *str_end = str + strlen(str);

		/* extract the first token as the command */
		char *cmd = strtok(str, " ");
		if(cmd == NULL) { continue; }

		/* treat the remaining string as the arguments,
		 * which may need further parsing
		 */
		char *args = cmd + strlen(cmd) + 1;
		if(args >= str_end) {
			args = NULL;
		}

		int i;
		for(i = 0; i < NR_CMD; i ++) {
			if(strcmp(cmd, cmd_table[i].name) == 0) {
				if(cmd_table[i].handler(args) < 0) { return; }
				break;
			}
		}

		if(i == NR_CMD) { printf("Unknown command '%s'\n", cmd); }
	}
}
