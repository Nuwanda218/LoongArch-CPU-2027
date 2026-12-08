#include "trap.h"
    .org 0x0
    .text
    .global _start
_start:
    lu12i.w  $a0, 0x1            # a0 = 0x00001000
    ori      $a1, $zero, 0x123   # a1 = 0x00000123
    ori      $t0, $zero, 0x0f0   # t0 = 0x000000f0
    add.w    $a2, $a0, $a1       # a2 = 0x00001123
    xor      $a3, $a1, $t0       # a3 = 0x000001d3
    ori      $a4, $zero, 0x3     # a4 = 3
    sll.w    $a5, $a1, $a4       # a5 = 0x00000918
    HIT_GOOD_TRAP