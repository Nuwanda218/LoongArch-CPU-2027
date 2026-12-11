//or指令实现
//or rd,rj,rk

#include "helper.h"
#include "monitor.h"
#include "reg.h"

extern uint32_t instr;
extern char assembly[80];  //反汇编

/* decode 3R-type instrucion */
//解码
static void decode_3r_type(uint32_t instr) {

	op_src1->type = OP_TYPE_REG;
	op_src1->reg = (instr >> 5) & 0x0000001F;   //提取rj编号,9-5位
	op_src1->val = reg_w(op_src1->reg);  //取值
	
	op_src2->type = OP_TYPE_REG;
	op_src2->reg = (instr >> 10) & 0x0000001F; //修复字段名
	op_src2->val = reg_w(op_src2->reg); 

	op_dest->type = OP_TYPE_REG;
	op_dest->reg = instr & 0x0000001F;  //提取rd编号,4-0位

	ops_decoded.wb = true;
	ops_decoded.wb_reg = op_dest->reg;
}

make_helper(or) {

	decode_3r_type(instr); //解码
	reg_w(op_dest->reg) = (op_src1->val | op_src2->val); //或运算实现
	sprintf(assembly, "or\t%s,\t%s,\t%s", REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), REG_NAME(op_src2->reg));
}

make_helper(add_w) {
	decode_3r_type(instr);
	reg_w(op_dest->reg) = op_src1->val + op_src2->val;
	sprintf(assembly, "add.w\t%s,\t%s,\t%s",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), REG_NAME(op_src2->reg));
}

make_helper(xor) {
	decode_3r_type(instr);
	reg_w(op_dest->reg) = op_src1->val ^ op_src2->val;
	sprintf(assembly, "xor\t%s,\t%s,\t%s",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), REG_NAME(op_src2->reg));
}

make_helper(sll_w) {
	decode_3r_type(instr);
	reg_w(op_dest->reg) = op_src1->val << (op_src2->val & 0x1F);
	sprintf(assembly, "sll.w\t%s,\t%s,\t%s",
			REG_NAME(op_dest->reg), REG_NAME(op_src1->reg), REG_NAME(op_src2->reg));
}