#include "trap.h"
    .org 0x0
    .text
    .global _start
_start:
    ori      $a0, $zero, 0x5
    ori      $a1, $zero, 0x5
    ori      $a2, $zero, 0x3

    beq      $a0, $a1, 0x14
    ori      $a3, $zero, 0xbad
    ori      $a4, $zero, 0xbad
    ori      $a5, $zero, 0xbad
    ori      $a6, $zero, 0xbad
    ori      $a7, $zero, 0x111

    bne      $a0, $a2, 0x14
    ori      $t0, $zero, 0xbad
    ori      $t1, $zero, 0xbad
    ori      $t2, $zero, 0xbad
    ori      $t3, $zero, 0xbad
    ori      $t4, $zero, 0x222

    lu12i.w  $s0, -1
    ori      $s0, $s0, 0xfff
    bgeu     $s0, $a0, 0x0c
    ori      $s1, $zero, 0xbad
    ori      $s2, $zero, 0xbad
    ori      $s3, $zero, 0x444

    beq      $a0, $a2, 0x08
    ori      $s4, $zero, 0x555
    HIT_GOOD_TRAP
