#ifndef __TRACE_H__
#define __TRACE_H__

#include "common.h"

/* Golden Trace：记录每条真正写通用寄存器的指令。
 * 格式：每行 "pc rd value"，均为 0x 前缀的十六进制。
 * 分支、Store、trap 不写 GPR，因此不会出现在 trace 中。
 */
void trace_init(void);
void trace_reset(void);
void trace_close(void);
void trace_record(uint32_t pc, uint32_t rd, uint32_t value);

#endif
