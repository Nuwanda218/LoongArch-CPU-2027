#include "watchpoint.h"
#include "expr.h"

/*
 * 监视点（watchpoint）的实现。
 *
 * 数据结构是"静态池 + 两条链"：
 *   free_  : 空闲链，所有还没被分配的节点
 *   head   : 使用中链，用户设置了的监视点
 *
 * 分配 = 从 free_ 摘一个挂到 head；释放 = 从 head 摘下来还回 free_。
 *
 * 检测机制（没有硬件支持，纯软件模拟）：
 *   每执行完一条指令，就把使用链上每个监视点的表达式重新求值一次，
 *   和上次的结果比较。一旦不同，打印 Old/New 并让 CPU 暂停。
 *   代价是每条指令 O(监视点数) 次表达式求值，所以池子上限 32 个。
 */

#define NR_WP 32

static WP wp_pool[NR_WP];
static WP *head, *free_;

static int next_no;			/* 单调递增的监视点编号，从 1 开始 */

void init_wp_pool() {
	int i;
	for(i = 0; i < NR_WP; i ++) {
		wp_pool[i].NO = i;
		wp_pool[i].next = &wp_pool[i + 1];
	}
	wp_pool[NR_WP - 1].next = NULL;

	head = NULL;
	free_ = wp_pool;
	next_no = 0;
}

WP *new_wp(char *exp) {
	WP *wp;
	bool success;
	uint32_t val;
	int maxlen = (int)sizeof(wp_pool[0].exp) - 1;

	if(exp == NULL) {
		printf("empty expression\n");
		return NULL;
	}

	if((int)strlen(exp) > maxlen) {
		printf("expression too long (max %d characters)\n", maxlen);
		return NULL;
	}

	if(free_ == NULL) {
		printf("no more watchpoints (max %d)\n", NR_WP);
		return NULL;
	}

	/* 先求一次值：既验证表达式合法性，也拿到初始值。
	 * 表达式非法时 expr() 自己会打印具体原因。
	 */
	val = expr(exp, &success);
	if(!success) {
		return NULL;
	}

	/* 从空闲链摘一个，插到使用链头部 */
	wp = free_;
	free_ = free_->next;

	strcpy(wp->exp, exp);		/* 长度上面已经检查过 */
	wp->old_value = val;
	wp->NO = ++ next_no;

	wp->next = head;
	head = wp;

	return wp;
}

bool free_wp(int NO) {
	WP **pp;
	WP *wp;

	/* 用"指向指针的指针"遍历，这样摘掉 head 节点时不需要特判。
	 * pp 始终指向"指向当前节点的那个指针"。
	 */
	for(pp = &head; *pp != NULL; pp = &(*pp)->next) {
		if((*pp)->NO == NO) {
			wp = *pp;
			*pp = wp->next;		/* 从使用链上摘下来 */

			wp->next = free_;	/* 插回空闲链头部 */
			free_ = wp;

			return true;
		}
	}

	return false;
}

bool check_watchpoints(void) {
	WP *wp;
	bool hit = false;

	for(wp = head; wp != NULL; wp = wp->next) {
		bool success;
		uint32_t val = expr(wp->exp, &success);

		if(!success) {
			/* 表达式已经求不出值了（例如解引用的地址越界）。
			 * 这也是需要让用户知道的情况，所以同样暂停。
			 */
			printf("\nWatchpoint %d: expression '%s' can no longer be evaluated\n",
					wp->NO, wp->exp);
			hit = true;
			continue;
		}

		if(val != wp->old_value) {
			printf("\nWatchpoint %d: %s\n", wp->NO, wp->exp);
			printf("Old value = 0x%08x (%d)\n", wp->old_value, (int32_t)wp->old_value);
			printf("New value = 0x%08x (%d)\n", val, (int32_t)val);

			wp->old_value = val;	/* 更新基准值，下次从新值开始比 */
			hit = true;
		}
	}

	return hit;
}

void display_watchpoints(void) {
	WP *wp;

	if(head == NULL) {
		printf("No watchpoints.\n");
		return;
	}

	printf("%-4s %-32s %s\n", "Num", "Expression", "Value");
	for(wp = head; wp != NULL; wp = wp->next) {
		printf("%-4d %-32s 0x%08x\n", wp->NO, wp->exp, wp->old_value);
	}
}
