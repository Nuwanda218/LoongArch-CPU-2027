#include "trap.h"
    .org 0x0
    .text
    .global _start
_start:
    lu12i.w  $a0, 0x2
    ori      $a0, $a0, 0x03f
    andi     $a1, $a0, 0x0f0
    addi.w   $a2, $a0, -1
    addi.w   $a3, $a0, 0x10
    lu12i.w  $t1, -1
    ori      $t1, $t1, 0xfff
    sltui    $a4, $a1, 0x0ff
    sltui    $a5, $a1, 0x010
    sltui    $a6, $t1, 0x100
    HIT_GOOD_TRAP
