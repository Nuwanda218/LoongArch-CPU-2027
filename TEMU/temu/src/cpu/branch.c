#include "helper.h"
#include "monitor.h"
#include "reg.h"

extern uint32_t instr;
extern char assembly[80];

/* decode branch-type instrucion: rj, rd, offs16 */
static void decode_branch(uint32_t instr) {

	op_src1->type = OP_TYPE_REG;
	op_src1->reg = (instr >> 5) & 0x0000001F;      /* rj */
	op_src1->val = reg_w(op_src1->reg);

	op_src2->type = OP_TYPE_REG;
	op_src2->reg = instr & 0x0000001F;             /* rd */
	op_src2->val = reg_w(op_src2->reg);

	op_dest->type = OP_TYPE_JUMP;
	op_dest->simm = ((int32_t)(instr << 6)) >> 16; /* offs16，符号扩展 */
}

make_helper(beq) {
	decode_branch(instr);
	if (op_src1->val == op_src2->val)
		cpu.pc = cpu.pc + ((uint32_t)op_dest->simm << 2) - 4;
	sprintf(assembly, "beq\t%s,\t%s,\t%d",
			REG_NAME(op_src1->reg), REG_NAME(op_src2->reg), op_dest->simm * 4);
}

make_helper(bne) {
	decode_branch(instr);
	if (op_src1->val != op_src2->val)
		cpu.pc = cpu.pc + ((uint32_t)op_dest->simm << 2) - 4;
	sprintf(assembly, "bne	%s,\t%s,\t%d",
			REG_NAME(op_src1->reg), REG_NAME(op_src2->reg), op_dest->simm * 4);
}

make_helper(bgeu) {
	decode_branch(instr);
	if (op_src1->val >= op_src2->val)
		cpu.pc = cpu.pc + ((uint32_t)op_dest->simm << 2) - 4;
	sprintf(assembly, "bgeu	%s,\t%s,\t%d",
			REG_NAME(op_src1->reg), REG_NAME(op_src2->reg), op_dest->simm * 4);
}
