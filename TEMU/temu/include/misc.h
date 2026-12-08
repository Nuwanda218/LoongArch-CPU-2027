#ifndef __LIB_MISC_H__
#define __LIB_MISC_H__

#include "common.h"

//带掩码的内存拷贝(选择性写入数据)
//dest为目标缓冲区，src为源缓冲区
inline static void memcpy_with_mask(void *dest, const void *src, size_t len, uint8_t *mask) {
	int i;
	for(i = 0; i < len; i ++) {
		if(mask[i]) {
			((uint8_t *)dest)[i] = ((uint8_t *)src)[i]; //void *不能直接解引用
		}
	}
}
//在dram.c里调用

#endif
