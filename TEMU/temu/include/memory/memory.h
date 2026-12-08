#ifndef __MEMORY_H__
#define __MEMORY_H__

#include "common.h"

#define HW_MEM_SIZE (128 * 1024 * 1024)  //内存容量

extern uint8_t *hw_mem;  //内存子系统入口指针，定义在dram.c

uint32_t mem_read(uint32_t, size_t);  //读
void mem_write(uint32_t, size_t, uint32_t); //写

#endif
