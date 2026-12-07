//公共基础层
#ifndef __COMMON_H__
#define __COMMON_H__

#define DEBUG
#define LOG_FILE

#include "debug.h"
#include "macro.h"

#include <stdint.h>
#include <assert.h>
#include <string.h>

typedef uint8_t bool;  //自定义bool类型，实为uint8_t

#pragma pack (1)  //1字节对齐，即非对齐访问
typedef union {
	uint32_t _4;
	uint32_t _3	: 24;
	uint16_t _2;
	uint8_t _1;
} unalign;
#pragma pack ()
/*用法：将地址强制类型转换为unaligh *类型的指针
#define unalign_rw(addr, len)  (((unalign *)(addr))->concat(_, len)) (见macro.h)
unalign_rw(temp + offset, 4)
*/

#define false 0
#define true 1

#endif

//指针
/*
	int a = 10;
	int *p = &a;
	(p存放a的地址，*p=a)
	(例如，&a=0x1000,那么p=0x1000,*p=10,但p自己也有对应的地址,为&p)
*/

