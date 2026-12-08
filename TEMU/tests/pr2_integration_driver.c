/* PR2 集成核验：直接链接真实 CPU、内存、表达式和监视点实现。 */
#include "temu.h"
#include "monitor.h"
#include "expr.h"
#include "watchpoint.h"
#include <stdlib.h>
#include <limits.h>

void init_regex(void);
void init_wp_pool(void);
void init_ddr3(void);
void cpu_exec(uint32_t);
FILE *log_fp;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "FAIL line %d: %s\n", __LINE__, #c); exit(1); } } while (0)
static uint32_t r3(unsigned op, unsigned rd, unsigned rj, unsigned rk) {
    return (op << 15) | (rk << 10) | (rj << 5) | rd;
}
static uint32_t i12(unsigned op, unsigned rd, unsigned rj, int imm) {
    return (op << 22) | (((uint32_t)imm & 0xfff) << 10) | (rj << 5) | rd;
}
static uint32_t branch(unsigned op, unsigned rj, unsigned rd, int words) {
    return (op << 26) | (((uint32_t)words & 0xffff) << 10) | (rj << 5) | rd;
}
static void reset(void) {
    memset(&cpu, 0, sizeof(cpu)); cpu.pc = 0x80000000u; temu_state = STOP;
    init_wp_pool(); init_ddr3();
}
static void step(uint32_t inst) {
    mem_write(cpu.pc & 0x7fffffffu, 4, inst); cpu_exec(1);
}
static void instructions(void) {
    reset(); cpu.a0=0x123; cpu.a1=0xf0;
    step(r3(0x20,6,4,5)); CHECK(cpu.a2==0x213);
    step(r3(0x2a,6,4,5)); CHECK(cpu.a2==0x1f3);
    step(r3(0x2b,6,4,5)); CHECK(cpu.a2==0x1d3);
    cpu.a1=35; step(r3(0x2e,6,4,5)); CHECK(cpu.a2==0x918);
    step(i12(0x0a,6,4,-1)); CHECK(cpu.a2==0x122);
    step(i12(0x0d,6,4,0xf0)); CHECK(cpu.a2==0x20);
    step(i12(0x0e,6,4,0xf0)); CHECK(cpu.a2==0x1f3);
    cpu.a0=0xfffff000; step(i12(0x09,6,4,-1)); CHECK(cpu.a2==1);
    cpu.a0=0xffffffff; step(i12(0x09,6,4,-1)); CHECK(cpu.a2==0);
    step((5u<<26)|(0xfffffu<<5)|6); CHECK(cpu.a2==0xfffff000);
    { uint32_t pc=cpu.pc; step((7u<<26)|(0xfffffu<<5)|6); CHECK(cpu.a2==pc-0x1000); }
    cpu.a0=0x80010000; cpu.a1=0x89abcdef;
    step(i12(0xa0+4,5,4,0)); CHECK(mem_read(0x10000,1)==0xef);
    step(i12(0xa0+0,6,4,0)); CHECK(cpu.a2==0xffffffef);
    step(i12(0xa0+6,5,4,4)); CHECK(mem_read(0x10004,4)==0x89abcdef);
    step(i12(0xa0+2,6,4,4)); CHECK(cpu.a2==0x89abcdef);
    step(i12(0xa0+4,5,4,9)); CHECK(mem_read(0x10009,1)==0xef);
    step(i12(0xa0+0,6,4,9)); CHECK(cpu.a2==0xffffffef);
    step(i12(0xa0+6,5,4,7)); CHECK(mem_read(0x10007,4)==0x89abcdef);
    step(i12(0xa0+2,6,4,7)); CHECK(cpu.a2==0x89abcdef);
    cpu.a0=5; cpu.a1=5;
    {uint32_t pc=cpu.pc;step(branch(0x16,4,5,3));CHECK(cpu.pc==pc+12);}
    {uint32_t pc=cpu.pc;step(branch(0x17,4,5,3));CHECK(cpu.pc==pc+4);}
    cpu.a1=3;
    {uint32_t pc=cpu.pc;step(branch(0x17,4,5,3));CHECK(cpu.pc==pc+12);}
    {uint32_t pc=cpu.pc;step(branch(0x16,4,5,3));CHECK(cpu.pc==pc+4);}
    cpu.a0=0xffffffff;cpu.a1=1;
    {uint32_t pc=cpu.pc;step(branch(0x1b,4,5,2));CHECK(cpu.pc==pc+8);}
    cpu.a0=0;{uint32_t pc=cpu.pc;step(branch(0x1b,4,5,2));CHECK(cpu.pc==pc+4);}
    CHECK(temu_state==STOP); puts("PASS instructions: 17 instruction kinds and edge cases");
}
static void backwards(void) {
    reset(); cpu.pc=0x80000020; cpu.a0=1;cpu.a1=1;
    step(branch(0x16,4,5,-2)); CHECK(cpu.pc==0x80000018);
    cpu.a1=2;step(branch(0x17,4,5,-2));CHECK(cpu.pc==0x80000010);
    cpu.a0=3;step(branch(0x1b,4,5,-2));CHECK(cpu.pc==0x80000008);
    puts("PASS backwards");
}
static void zero(void) {
    reset(); WP *wp=new_wp("$zero");CHECK(wp!=NULL);
    step(i12(0x0e,0,0,0x123)); CHECK(cpu.gpr[0]._32==0); CHECK(wp->old_value==0);
    cpu.a0=7;step(r3(0x20,0,4,4));CHECK(cpu.gpr[0]._32==0);
    puts("PASS zero");
}
static void watchpoints(void) {
    reset();CHECK(new_wp("1/0")==NULL);CHECK(new_wp("1+")==NULL);
    char long_expr[40];memset(long_expr,'1',sizeof(long_expr)-1);long_expr[39]=0;
    CHECK(new_wp(long_expr)==NULL);
    WP *wps[32];int ids[32];int k;
    for(k=0;k<32;k++){wps[k]=new_wp("$a0");CHECK(wps[k]!=NULL);ids[k]=wps[k]->NO;}
    CHECK(new_wp("1")==NULL); CHECK(!free_wp(-1));CHECK(!free_wp(INT_MAX));
    CHECK(!check_watchpoints());cpu.a0=9;CHECK(check_watchpoints());CHECK(!check_watchpoints());
    for(k=0;k<32;k++)CHECK(wps[k]->old_value==9);
    CHECK(free_wp(ids[0]));CHECK(free_wp(ids[16]));CHECK(free_wp(ids[31]));CHECK(!free_wp(ids[0]));
    for(k=0;k<3;k++)CHECK(new_wp("$sp")==NULL?0:1);
    for(k=1;k<31;k++)if(k!=16)CHECK(free_wp(ids[k]));
    display_watchpoints();puts("PASS watchpoints");
}
static void interaction(void) {
    reset();mem_write(0,4,i12(0x0e,4,0,1));mem_write(4,4,i12(0x0a,4,4,1));mem_write(8,4,0x80000000);
    WP *a=new_wp("$a0");WP *pc=new_wp("$pc");CHECK(a&&pc);
    cpu_exec(UINT32_MAX);CHECK(temu_state==STOP&&cpu.pc==0x80000004&&a->old_value==1&&pc->old_value==cpu.pc);
    cpu_exec(1);CHECK(temu_state==STOP&&cpu.pc==0x80000008&&a->old_value==2);
    CHECK(free_wp(pc->NO));cpu_exec(UINT32_MAX);CHECK(temu_state==END&&cpu.pc==0x8000000c);
    puts("PASS interaction");
}
static void memory_watch(void) {
    reset();cpu.a0=0x80010000;cpu.a1=42;mem_write(0x10000,4,0);
    WP *wp=new_wp("*0x80010000");CHECK(wp!=NULL);
    step(i12(0xa0+6,5,4,0));CHECK(temu_state==STOP&&cpu.pc==0x80000004&&wp->old_value==42);
    step(i12(0xa0+6,5,4,0));CHECK(!check_watchpoints());
    puts("PASS memory_watch");
}
static void terminal(void) {
    reset();CHECK(new_wp("$pc")!=NULL);step(0x80000000);
    CHECK(temu_state==END&&cpu.pc==0x80000004);cpu_exec(1);CHECK(temu_state==END&&cpu.pc==0x80000004);
    puts("PASS terminal");
}
static void unchanged_continue(void) {
    reset();mem_write(0,4,i12(0x0e,5,0,1));mem_write(4,4,i12(0x0e,4,0,2));
    CHECK(new_wp("$a0")!=NULL);cpu_exec(UINT32_MAX);
    CHECK(temu_state==STOP&&cpu.pc==0x80000008&&cpu.a0==2&&cpu.a1==1);
    puts("PASS unchanged_continue");
}
static void invalid_watch(void) {
    reset();CHECK(new_wp("*($a0+0x10000)")!=NULL);
    step((5u<<26)|(0x8000u<<5)|4);CHECK(temu_state==STOP&&cpu.pc==0x80000004);
    CHECK(free_wp(1));mem_write(4,4,0x80000000);cpu_exec(1);CHECK(temu_state==END);puts("PASS invalid_watch");
}
int main(int argc,char **argv) {
    CHECK(argc>=2);log_fp=fopen("/dev/null","w");CHECK(log_fp!=NULL);init_regex();reset();
    if(!strcmp(argv[1],"expr")) {bool ok=false;cpu.a0=7;mem_write(0x10000,4,0x11223344);mem_write(HW_MEM_SIZE-4,4,0x55667788);uint32_t v=expr(argc>2?argv[2]:NULL,&ok);printf("RESULT %u %u\n",ok,v);return 0;}
    if(!strcmp(argv[1],"instructions"))instructions();
    else if(!strcmp(argv[1],"backwards"))backwards();
    else if(!strcmp(argv[1],"zero"))zero();
    else if(!strcmp(argv[1],"watchpoints"))watchpoints();
    else if(!strcmp(argv[1],"interaction"))interaction();
    else if(!strcmp(argv[1],"memory_watch"))memory_watch();
    else if(!strcmp(argv[1],"terminal"))terminal();
    else if(!strcmp(argv[1],"invalid_watch"))invalid_watch();
    else if(!strcmp(argv[1],"unchanged_continue"))unchanged_continue();
    else CHECK(0);
    return 0;
}
