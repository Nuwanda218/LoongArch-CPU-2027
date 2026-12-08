#ifndef __WATCHPOINT_H__
#define __WATCHPOINT_H__

#include "common.h"

typedef struct watchpoint {
	int NO;				/* 监视点编号，给用户看 */
	struct watchpoint *next;	/* 串起"使用中"和"空闲"两条链 */

	char exp[32];			/* 被监视的表达式，如 "$s0" 或 "$a0 + 4" */
	uint32_t old_value;		/* 上一次求值的结果，用来判断"有没有变" */

} WP;

/* 从空闲池里取一个监视点并监视 exp。
 * 失败（池满 / 表达式非法 / 太长）返回 NULL。
 */
WP *new_wp(char *exp);

/* 按用户看到的编号删除监视点；删除成功返回 true。 */
bool free_wp(int NO);

/* 检查所有监视点：有值变化（或表达式已无法求值）就打印并返回 true，
 * 调用方应当暂停 CPU。
 */
bool check_watchpoints(void);

/* 打印当前所有监视点。 */
void display_watchpoints(void);

#endif
