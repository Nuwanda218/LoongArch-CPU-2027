#include "trap.h"
    .org 0x0
    .text
    .global _start
_start:
    lu12i.w  $a0, -0x7fff0    # a0 = 0x80010000 (.data)
    ori      $a1, $zero, 0x123
    st.w     $a1, $a0, 0x00
    ori      $a2, $zero, 0x456
    st.w     $a2, $a0, 0x04
    ld.w     $a3, $a0, 0x00
    ld.w     $a4, $a0, 0x04
    ori      $a5, $zero, 0x7f
    st.b     $a5, $a0, 0x08
    ld.b     $a6, $a0, 0x08
    ori      $a7, $zero, 0x80
    st.b     $a7, $a0, 0x09
    ld.b     $t0, $a0, 0x09
    HIT_GOOD_TRAP
