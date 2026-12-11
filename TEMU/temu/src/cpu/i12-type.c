//ori指令实现
//ori rd,rj,ui12 ([31:22],[4:0],[9:5],[21:10])

#include "helper.h"
#include "monitor.h"
#include "reg.h"

extern uint32_t instr;
extern char assembly[80];

/* decode I12-type instrucion with unsigned immediate */
static void decode_ui12_type(uint32_t instr) {

	op_src1->type = OP_TYPE_REG;
	op_src1->reg = (instr >> 5) & 0x0000001F;
	op_src1->val = reg_w(op_src1->reg);

	op_src2->type = OP_TYPE_IMM;
	op_src2->imm = (instr >> 10) & 0x00000FFF;  
	op_src2->val = op_src2->imm;

	op_dest->type = OP_TYPE_REG;
	op_dest->reg = instr & 0x0000001F;

	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
}


/* decode I12-type instrucion with signed immediate */
static void decode_si12_type(uint32_t instr) {

	op_src1->type = OP_TYPE_REG;
	op_src1->reg = (instr >> 5) & 0x0000001F;
	op_src1->val = reg_w(op_src1->reg);

	op_src2->type = OP_TYPE_IMM;
	op_src2->simm = ((int32_t)(instr << 10)) >> 20;
	op_src2->val = op_src2->simm;

	op_dest->type = OP_TYPE_REG;
	op_dest->reg = instr & 0x0000001F;
}


make_helper(ori) {

	decode_ui12_type(instr);
	reg_w(op_dest->reg) = op_src1->val | op_src2->val;
	sprintf(assembly, "ori\t%s,\t%s,\t0x%03x", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->imm);
}


make_helper(ld_w) {

	decode_si12_type(instr);
	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
	uint32_t addr = (op_src1->val + op_src2->val) & 0x7FFFFFFF;
	reg_w(op_dest->reg) = mem_read(addr, 4);
	sprintf(assembly, "ld.w\t%s,\t%s,\t%d", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}

make_helper(ld_b) {

	decode_si12_type(instr);
	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
	uint32_t addr = (op_src1->val + op_src2->val) & 0x7FFFFFFF;
	reg_w(op_dest->reg) = (uint32_t)(int32_t)(int8_t)mem_read(addr, 1);
	sprintf(assembly, "ld.b\t%s,\t%s,\t%d", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}

make_helper(st_w) {

	decode_si12_type(instr);
	uint32_t addr = (op_src1->val + op_src2->val) & 0x7FFFFFFF;
	mem_write(addr, 4, reg_w(op_dest->reg));
	sprintf(assembly, "st.w\t%s,\t%s,\t%d", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}

make_helper(st_b) {

	decode_si12_type(instr);
	uint32_t addr = (op_src1->val + op_src2->val) & 0x7FFFFFFF;
	mem_write(addr, 1, reg_w(op_dest->reg));
	sprintf(assembly, "st.b\t%s,\t%s,\t%d", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}


make_helper(andi) {
	decode_ui12_type(instr);
	reg_w(op_dest->reg) = op_src1->val & op_src2->val;
	sprintf(assembly, "andi\t%s,\t%s,\t0x%03x",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->imm);
}

make_helper(sltui) {
	decode_si12_type(instr); //手册 §2.2.1.5 明确写 tmp = SignExtend(si12, 32)，附录 B编码表里 SLTUI 的字段类型是 si12（不是ui12）
							//改用有符号扩展	
	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
	reg_w(op_dest->reg) = (op_src1->val < op_src2->val) ? 1 : 0;
	sprintf(assembly, "sltui\t%s,\t%s,\t%d",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}

make_helper(addi_w) {
	decode_si12_type(instr);
	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
	reg_w(op_dest->reg) = op_src1->val + op_src2->val;
	sprintf(assembly, "addi.w\t%s,\t%s,\t%d",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), op_src2->simm);
}