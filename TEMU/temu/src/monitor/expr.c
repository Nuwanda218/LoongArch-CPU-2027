#include "temu.h"

/* We use the POSIX regex functions to process regular expressions.
 * Type 'man regex' for more information about POSIX regex functions.
 */
#include <sys/types.h>
#include <regex.h>
#include <stdlib.h>
#include <errno.h>

/*
 * TEMU 表达式求值，分两个阶段：
 *   1) make_token(): 用 POSIX 正则把输入串切成 token 序列
 *   2) eval_xxx()  : 递归下降，按优先级把 token 序列算成一个 32 位值
 *
 * 支持的语法（优先级由低到高）：
 *      ||
 *      &&
 *      ==  !=
 *      <   >   <=  >=
 *      +   -
 *      *   /            二元乘除
 *      -   !   *        一元负号 / 逻辑非 / 内存解引用
 *      ( )  数字  寄存器
 *
 * 约定：
 *   - 所有运算按 32 位无符号处理（与 cpu.gpr[] 的 uint32_t 一致）。
 *   - 寄存器名大小写敏感，形如 $a0 / $sp / $pc。
 *   - 解引用 *addr 会先把地址的最高位清掉（虚拟地址 -> 物理地址），
 *     所以 *0x80010000 和 *0x00010000 等价。
 */

enum {
	NOTYPE = 256,
	EQ, NEQ, LE, GE,		/* == != <= >= */
	AND, OR,			/* && || */
	REG,				/* $a0 */
	HEX, DEC			/* 0x.. / 123 */
};

static struct rule {
	char *regex;
	int token_type;
} rules[] = {

	/* 匹配规则按数组顺序逐条尝试，先命中先赢。
	 * 因此更"具体"、更"长"的规则必须排在前面：
	 *   ① 空白必须最先，用来跳过
	 *   ② 0x.. 必须排在 [0-9]+ 之前
	 *   ③ 双字符运算符必须排在其单字符版本之前
	 */

	/* ① 空白 */
	{"[[:space:]]+",		NOTYPE},

	/* ② 数字：长的在前 */
	{"0[xX][0-9a-fA-F]+",		HEX},
	{"[0-9]+",			DEC},

	/* ③ 寄存器：$ 开头。正则里 $ 是行尾锚点，必须转义成 \$ */
	{"\\$[a-zA-Z_][a-zA-Z0-9_]*",	REG},

	/* ④ 双字符运算符：必须排在对应单字符之前 */
	{"==",				EQ},
	{"!=",				NEQ},
	{"<=",				LE},
	{">=",				GE},
	{"&&",				AND},
	{"\\|\\|",			OR},

	/* ⑤ 单字符运算符 */
	{"\\+",				'+'},
	{"-",				'-'},
	{"\\*",				'*'},
	{"/",				'/'},
	{"\\(",				'('},
	{"\\)",				')'},
	{"<",				'<'},
	{">",				'>'},
	{"!",				'!'}
};

#define NR_REGEX (sizeof(rules) / sizeof(rules[0]) )

static regex_t re[NR_REGEX];

/* Rules are used for many times.
 * Therefore we compile them only once before any usage.
 */
void init_regex() {
	int i;
	char error_msg[128];
	int ret;

	for(i = 0; i < NR_REGEX; i ++) {
		ret = regcomp(&re[i], rules[i].regex, REG_EXTENDED);
		if(ret != 0) {
			regerror(ret, &re[i], error_msg, 128);
			Assert(ret == 0, "regex compilation failed: %s\n%s", error_msg, rules[i].regex);
		}
	}
}

typedef struct token {
	int type;
	char str[32];
} Token;

#define NR_TOKEN 32

Token tokens[NR_TOKEN];
int nr_token;

static bool make_token(char *e) {
	int position = 0;
	int i;
	regmatch_t pmatch;

	nr_token = 0;

	while(e[position] != '\0') {
		/* Try all rules one by one. */
		for(i = 0; i < NR_REGEX; i ++) {
			if(regexec(&re[i], e + position, 1, &pmatch, 0) == 0 && pmatch.rm_so == 0) {
				char *substr_start = e + position;
				int substr_len = pmatch.rm_eo;

				Log("match rules[%d] = \"%s\" at position %d with len %d: %.*s", i, rules[i].regex, position, substr_len, substr_len, substr_start);
				position += substr_len;

				/* 记录识别到的 token */
				switch(rules[i].token_type) {
					case NOTYPE:
						/* 空白：直接丢弃 */
						break;

					default:
						if(nr_token >= NR_TOKEN) {
							printf("expression has too many tokens (max %d)\n", NR_TOKEN);
							return false;
						}
						if(substr_len >= (int)sizeof(tokens[0].str)) {
							printf("token too long: %.*s\n", substr_len, substr_start);
							return false;
						}
						tokens[nr_token].type = rules[i].token_type;
						strncpy(tokens[nr_token].str, substr_start, (size_t)substr_len);
						tokens[nr_token].str[substr_len] = '\0';
						nr_token ++;
						break;
				}

				break;
			}
		}

		if(i == NR_REGEX) {
			printf("no match at position %d\n%s\n%*.s^\n", position, e, position, "");
			return false;
		}
	}

	return true;
}

/* ====================== 求值部分 ====================== */

static int cur;			/* 当前正在处理的 token 下标 */
static bool eval_ok;		/* 求值过程是否成功 */
static bool eval_enabled; /* 短路分支仍解析语法，但不执行内存访问或除法。 */

/* 前向声明：primary 里遇到 '(' 要回头调用 expr 的入口 */
static uint32_t eval_expr(void);

/* 取当前 token；已经读到末尾则返回 NULL */
static Token *cur_token(void) {
	if(cur >= nr_token) {
		return NULL;
	}
	return &tokens[cur];
}

/* 寄存器名 -> 下标，返回 -1 表示不存在。
 * 注意 regfile[] 里的 '$' 前缀并不统一（"ra"、"a0" 没有 $），
 * 所以两边都去掉 '$' 后再比较。
 */
static int find_reg(const char *name) {
	int i;

	if(name[0] == '$') {
		name ++;
	}

	for(i = 0; i < 32; i ++) {
		const char *r = regfile[i];

		if(r[0] == '$') {
			r ++;
		}
		if(strcmp(name, r) == 0) {
			return i;
		}
	}

	return -1;
}

/* primary: 数字 / 寄存器 / '(' expr ')' */
static uint32_t eval_primary(void) {
	Token *tok;
	uint32_t v;

	if(!eval_ok) {
		return 0;
	}

	tok = cur_token();
	if(tok == NULL) {
		printf("expression ended unexpectedly\n");
		eval_ok = false;
		return 0;
	}

	/* ( expr ) */
	if(tok->type == '(') {
		cur ++;
		v = eval_expr();
		tok = cur_token();
		if(tok == NULL || tok->type != ')') {
			if(eval_ok) {
				printf("missing ')'\n");
				eval_ok = false;
			}
			return 0;
		}
		cur ++;
		return v;
	}

	/* 数字必须能表示为一个 32 位值，不能静默截断溢出。 */
	if(tok->type == HEX || tok->type == DEC) {
		char *end;
		unsigned long long number;
		errno = 0;
		number = strtoull(tok->str, &end, tok->type == HEX ? 16 : 10);
		if(errno == ERANGE || *end != '\0' || number > UINT32_MAX) {
			printf("number out of 32-bit range: %s\n", tok->str);
			eval_ok = false;
			return 0;
		}
		cur ++;
		return (uint32_t)number;
	}

	/* 寄存器 */
	if(tok->type == REG) {
		int idx;

		if(strcmp(tok->str, "$pc") == 0) {
			v = cpu.pc;
			cur ++;
			return v;
		}

		idx = find_reg(tok->str);
		if(idx < 0) {
			printf("unknown register '%s'\n", tok->str);
			eval_ok = false;
			return 0;
		}

		v = reg_w(idx);
		cur ++;
		return v;
	}

	printf("unexpected token '%s'\n", tok->str);
	eval_ok = false;
	return 0;
}

/* unary: '-' unary | '!' unary | '*' unary | primary */
static uint32_t eval_unary(void) {
	Token *tok;
	uint32_t v;
	uint32_t addr;

	if(!eval_ok) {
		return 0;
	}

	tok = cur_token();
	if(tok == NULL) {
		/* 交给 primary 去报错 */
		return eval_primary();
	}

	if(tok->type == '-') {
		cur ++;
		v = eval_unary();
		return 0u - v;			/* 取负：无符号回绕，等价于补码取负 */
	}

	if(tok->type == '!') {
		cur ++;
		v = eval_unary();
		return (v == 0) ? 1u : 0u;
	}

	if(tok->type == '*') {
		cur ++;
		addr = eval_unary();
		if(!eval_ok) {
			return 0;
		}
		if(!eval_enabled) { return 0; }
		addr = addr & 0x7FFFFFFFu;	/* 虚拟地址 -> 物理地址 */
		if(addr > (uint32_t)HW_MEM_SIZE - 4u) {
			printf("invalid memory address 0x%08x\n", addr);
			eval_ok = false;
			return 0;
		}
		return mem_read(addr, 4);
	}

	return eval_primary();
}

/* mul: unary { ('*' | '/') unary } */
static uint32_t eval_mul(void) {
	uint32_t v;
	uint32_t rhs;
	Token *tok;

	v = eval_unary();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == '*') {
			cur ++;
			v = v * eval_unary();
		}
		else if(tok->type == '/') {
			cur ++;
			rhs = eval_unary();
			if(!eval_ok) {
				break;
			}
			if(rhs == 0 && eval_enabled) {
				printf("division by zero\n");
				eval_ok = false;
				break;
			}
			v = eval_enabled ? v / rhs : 0;
		}
		else {
			break;
		}
	}

	return v;
}

/* add: mul { ('+' | '-') mul } */
static uint32_t eval_add(void) {
	uint32_t v;
	Token *tok;

	v = eval_mul();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == '+') {
			cur ++;
			v = v + eval_mul();
		}
		else if(tok->type == '-') {
			cur ++;
			v = v - eval_mul();
		}
		else {
			break;
		}
	}

	return v;
}

/* rel: add { ('<' | '>' | '<=' | '>=') add } */
static uint32_t eval_rel(void) {
	uint32_t v;
	Token *tok;

	v = eval_add();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == '<') {
			cur ++;
			v = (v < eval_add()) ? 1u : 0u;
		}
		else if(tok->type == '>') {
			cur ++;
			v = (v > eval_add()) ? 1u : 0u;
		}
		else if(tok->type == LE) {
			cur ++;
			v = (v <= eval_add()) ? 1u : 0u;
		}
		else if(tok->type == GE) {
			cur ++;
			v = (v >= eval_add()) ? 1u : 0u;
		}
		else {
			break;
		}
	}

	return v;
}

/* eq: rel { ('==' | '!=') rel } */
static uint32_t eval_eq(void) {
	uint32_t v;
	Token *tok;

	v = eval_rel();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == EQ) {
			cur ++;
			v = (v == eval_rel()) ? 1u : 0u;
		}
		else if(tok->type == NEQ) {
			cur ++;
			v = (v != eval_rel()) ? 1u : 0u;
		}
		else {
			break;
		}
	}

	return v;
}

/* and: eq { '&&' eq }
 * 短路分支必须吃完语法，但不能执行右侧的运行时访问。
 */
static uint32_t eval_and(void) {
	uint32_t v;
	uint32_t rhs;
	Token *tok;

	v = eval_eq();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == AND) {
			bool saved = eval_enabled;
			cur ++;
			eval_enabled = saved && (v != 0);
			rhs = eval_eq();
			eval_enabled = saved;
			v = ((v != 0) && (rhs != 0)) ? 1u : 0u;
		}
		else {
			break;
		}
	}

	return v;
}

/* or: and { '||' and } */
static uint32_t eval_or(void) {
	uint32_t v;
	uint32_t rhs;
	Token *tok;

	v = eval_and();

	while(eval_ok) {
		tok = cur_token();
		if(tok == NULL) {
			break;
		}

		if(tok->type == OR) {
			bool saved = eval_enabled;
			cur ++;
			eval_enabled = saved && (v == 0);
			rhs = eval_and();
			eval_enabled = saved;
			v = ((v != 0) || (rhs != 0)) ? 1u : 0u;
		}
		else {
			break;
		}
	}

	return v;
}

/* expr: or */
static uint32_t eval_expr(void) {
	return eval_or();
}

uint32_t expr(char *e, bool *success) {
	uint32_t v;

	*success = false;
	if(e == NULL) { printf("empty expression\n"); return 0; }

	if(!make_token(e)) {
		return 0;
	}

	if(nr_token == 0) {
		printf("empty expression\n");
		return 0;
	}

	cur = 0;
	eval_ok = true;
	eval_enabled = true;
	v = eval_expr();

	if(!eval_ok) {
		return 0;
	}

	/* 必须把整个表达式都吃干净，否则形如 "1+2)" 会被静默接受 */
	if(cur < nr_token) {
		printf("unexpected '%s' after the end of the expression\n", tokens[cur].str);
		return 0;
	}

	*success = true;
	return v;
}
