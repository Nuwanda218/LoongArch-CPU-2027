#include "trap.h"
    .org 0x0
    .text
    .global _start
_start:
    lu12i.w     $a0, 0x1
    pcaddu12i   $a1, 0x1
    pcaddu12i   $a2, -1
    HIT_GOOD_TRAP
