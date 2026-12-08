"""使用仓库现有五组汇编程序和实际交叉工具链核对 TEMU。"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys

TEMU=Path(__file__).resolve().parents[1]
DEFAULT_PREFIX=TEMU.parents[1]/'tools/loongarch32r-linux-gnusf-2022-05-20/bin/loongarch32r-linux-gnusf-'
CASES={
 'test_r3': {'a0':0x1000,'a1':0x123,'a2':0x1123,'a3':0x1d3,'a4':3,'a5':0x918},
 'test_i12':{'a0':0x203f,'a1':0x30,'a2':0x203e,'a3':0x204f,'t1':0xffffffff,'a4':1,'a5':0,'a6':0},
 'test_mem':{'a0':0x80400000,'a1':0x123,'a2':0x456,'a3':0x123,'a4':0x456,'a5':0x7f,'a6':0x7f,'a7':0x80,'t0':0xffffff80},
 'test_pca':{'a0':0x1000,'a1':0x80001004,'a2':0x7ffff008},
 'test_branch':{'a0':5,'a1':5,'a2':3,'a3':0,'a4':0,'a5':0,'a6':0,'a7':0x111,'t0':0,'t1':0,'t2':0,'t3':0,'t4':0x222,'s0':0xffffffff,'s1':0,'s2':0,'s3':0x444,'s4':0x555},
}
def run(argv,**kwargs):
 p=subprocess.run([str(x) for x in argv],capture_output=True,text=True,timeout=40,**kwargs)
 if p.returncode:raise RuntimeError(p.stdout+p.stderr)
 return p
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--json',required=True);parser.add_argument('--cross-prefix',default=os.environ.get('CROSS_COMPILE',str(DEFAULT_PREFIX)));args=parser.parse_args()
 records=[]
 for name,expected in CASES.items():
  build=run(['/usr/bin/make','-B','USER_PROGRAM='+name,'CROSS_COMPILE='+args.cross_prefix],cwd=TEMU/'loongarch_sc')
  commands='c\ninfo r\n'+('x 3 0x80400000\n' if name=='test_mem' else '')+'c\nq\n'
  execution=run([TEMU/'build/temu',name],input=commands,cwd=TEMU)
  output=execution.stdout
  assert 'HIT GOOD TRAP' in output and 'Program execution has ended' in output,name
  values={key:int(value,16) for key,value in re.findall(r'(?m)^\$?(\w+)\s+0x([0-9a-fA-F]{8})\s+',output)}
  for key,value in expected.items():assert values.get(key)==value,(name,key,values.get(key),value)
  assert values['zero']==0,name
  if name=='test_mem':
   for line in ['0x80400000: 0x00000123','0x80400004: 0x00000456','0x80400008: 0x0000807f']:assert line in output,(name,line)
  extra={}
  if name=='test_mem':
   step=run([TEMU/'build/temu',name],input='si 10\np $pc\nq\n',cwd=TEMU)
   instruction_lines=re.findall(r'(?m)^\s*[0-9a-fA-F]+:\s+(?:[0-9a-fA-F]{2} ){4}',step.stdout)
   assert len(instruction_lines)==10,len(instruction_lines)
   assert '0x80000028' in step.stdout,step.stdout
   extra={'si10指令输出数量':len(instruction_lines),'si10输出':step.stdout}
  records.append({'程序':name,'通过':True,'寄存器期望':expected,'编译命令':build.args,'编译输出':build.stdout+build.stderr,'运行输入':commands,'运行输出':output+execution.stderr,**extra})
  print('PASS existing '+name)
 Path(args.json).write_text(json.dumps({'程序数量':len(records),'全部通过':True,'记录':records},ensure_ascii=False,indent=2),encoding='utf-8')
