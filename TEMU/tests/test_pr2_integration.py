"""PR2 集成回归：真实组件驱动与 Monitor 黑盒测试，不创建 Git 提交。"""
import argparse
import json
import os
from pathlib import Path
import random
import resource
import re
import struct
import subprocess
import sys
import tempfile
import unittest

resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
TEMU=Path(__file__).resolve().parents[1]
BUILD=TEMU/'build'/'pr2-verification'
DRIVER=BUILD/'driver'
BINARY=TEMU/'build'/'temu'
RUNS=[]

def call(argv, **kwargs):
    p=subprocess.run([str(x) for x in argv],capture_output=True,text=True,timeout=15,**kwargs)
    RUNS.append({'argv':[str(x) for x in argv],'returncode':p.returncode,'stdout':p.stdout,'stderr':p.stderr})
    return p

def build(sanitize=False):
    global DRIVER
    BUILD.mkdir(parents=True,exist_ok=True)
    DRIVER=BUILD/('driver-sanitized' if sanitize else 'driver')
    sources=[]
    for folder in ['cpu','memory']:
        sources.extend(sorted((TEMU/'temu/src'/folder).glob('*.c')))
    sources.extend(TEMU/'temu/src/monitor'/name for name in ['expr.c','watchpoint.c','cpu-exec.c','trace.c'])
    command=['/usr/bin/gcc','-std=gnu11','-Wall','-Werror','-g']
    if sanitize:command+=['-fsanitize=address,undefined','-fno-omit-frame-pointer','-fno-pie','-no-pie']
    command+=[f'-I{TEMU/"temu/include"/part}' for part in ['.','cpu','memory','monitor']]
    p=call(command+[str(TEMU/'tests/pr2_integration_driver.c')]+[str(x) for x in sources]+['-o',str(DRIVER)])
    if p.returncode:raise RuntimeError('组件测试编译失败\n'+p.stdout+p.stderr)

class Components(unittest.TestCase):
    def check_expression(self,expression,expected):
        p=call([DRIVER,'expr',expression])
        self.assertEqual(p.returncode,0,p.stderr+p.stdout[-2000:])
        match=re.search(r'^RESULT (\d+) (\d+)$',p.stdout,re.M)
        self.assertIsNotNone(match,p.stdout[-2000:])
        self.assertEqual(int(match.group(1)),int(expected is not None),p.stdout[-2000:])
        if expected is not None:self.assertEqual(int(match.group(2)),expected & 0xffffffff,expression)

EXPRS=[('0',0),('42',42),('0Xff',255),('1+2*3',7),('20/5/2',2),('9-3-2',4),('((1+2)*(3+4))',21),('-1',0xffffffff),('!-1',0),('!!0',0),('0xffffffff+1',0),('$a0+4',11),('$zero',0),('$pc',0x80000000),('1<2==1',1),('1+2<4&&3!=4',1),('1||0&&0',1),('*0x10000',0x11223344),('*0x80010000',0x11223344),('*0x7fffffc',0x55667788),('*0x7fffffd',None),('*0x7fffffe',None),('*0x7ffffff',None),('*0x8000000',None),('0&&(1/0)',0),('1||(1/0)',1),('0&&*0xffffffff',0),('1||*0xffffffff',1),('0||(0&&(1/0))',0),('0&&(1+)',None),('',None),('  ',None),('1+',None),('1+2)',None),('(1+2',None),('()',None),('1 2',None),('0x',None),('$bad',None),('1/0',None),('2/(3-3)',None),('4294967296',None),('18446744073709551616',None),('0x100000000',None),('1'*32,None),('+'.join(['1']*18),None),('\t1 + 2\t',3)]
rng=random.Random(20261208)
def random_expression(depth):
    if depth==0 or rng.random()<0.35:
        value=rng.randrange(100);return str(value),value
    left,a=random_expression(depth-1);right,b=random_expression(depth-1);op=rng.choice(['+','-','*'])
    value={'+':lambda:a+b,'-':lambda:a-b,'*':lambda:a*b}[op]() & 0xffffffff
    return '('+left+op+right+')',value
EXPRS += [random_expression(3) for _ in range(100)]
for i,(expression,expected) in enumerate(EXPRS):
    def test(self,e=expression,v=expected):self.check_expression(e,v)
    setattr(Components,f'test_expression_{i:03d}',test)
for mode in ['instructions','backwards','zero','watchpoints','interaction','memory_watch','terminal','invalid_watch','unchanged_continue']:
    def test(self,m=mode):
        p=call([DRIVER,m]);self.assertEqual(p.returncode,0,p.stderr+p.stdout[-3000:]);self.assertIn('PASS '+m,p.stdout)
    setattr(Components,'test_'+mode,test)

class Monitor(unittest.TestCase):
    def run_monitor(self,commands,words=None):
        if not BINARY.is_file():self.skipTest('尚无可编译的 Monitor 二进制')
        with tempfile.TemporaryDirectory(prefix='temu-pr2-') as directory:
            d=Path(directory)
            if words is None:words=[0x03800404,0x02800484,0x80000000]
            (d/'inst.bin').write_bytes(struct.pack('<'+'I'*len(words),*words))
            (d/'data.bin').write_bytes(struct.pack('<I',0x11223344))
            (d/'readline-inputrc').write_text('"\\C-i": self-insert\n',encoding='utf-8')
            env=dict(os.environ,INPUTRC=str(d/'readline-inputrc'))
            p=call([BINARY,'integration-test'],input=commands,cwd=d,env=env)
            self.assertEqual(p.returncode,0,p.stderr+p.stdout[-3000:]);return p.stdout
    def test_source_rebuild(self):
        for changed in ['./temu/src/monitor/expr.c','./temu/include/common.h']:
            p=call(['/usr/bin/make','-n','-W',changed,'build/temu'],cwd=TEMU)
            self.assertEqual(p.returncode,0,p.stderr);self.assertIn('-o build/temu',p.stdout)
    def test_commands(self):
        out=self.run_monitor('help\ninfo r\ninfo w\np 1+2*3\nw $a0\ninfo w\nd 1\ninfo w\nq\n')
        for name in ['help','c','q','si','info','x','p','w','d']:self.assertRegex(out,r'(?m)^'+name+r' - ')
        self.assertIn('0x00000007',out);self.assertIn('Watchpoint 1:',out);self.assertIn('Deleted watchpoint 1',out);self.assertIn('No watchpoints.',out)
    def test_x_expression(self):
        out=self.run_monitor('x 1 ($pc-$pc+0x10000)\nq\n');self.assertIn('0x00010000: 0x11223344',out)
    def test_delete_overflow(self):
        out=self.run_monitor('w $a0\nd 4294967297\ninfo w\nq\n');self.assertNotIn('Deleted watchpoint',out);self.assertIn('Invalid watchpoint number',out);self.assertRegex(out,r'1\s+\$a0\s+0x00000000')
    def test_si_invalid(self):
        for value in ['-1','0','oops','1junk','4294967296']:
            out=self.run_monitor('si '+value+'\np $pc\nq\n');self.assertIn('Usage: si',out);self.assertIn('0x80000000',out)
    def test_eof(self):self.run_monitor('')
    def test_watch_continue(self):
        out=self.run_monitor('w $a0\nc\np $pc\nc\np $pc\nc\nc\nq\n')
        self.assertIn('0x80000004',out);self.assertIn('0x80000008',out);self.assertIn('HIT GOOD TRAP',out);self.assertIn('Program execution has ended',out)
    def test_x_boundaries(self):
        for arg in ['1 0x7fffffd','0 0','-1 0','2 0x7fffffc','1 0xffffffff']:
            out=self.run_monitor('x '+arg+'\nq\n');self.assertRegex(out,r'Usage: x|invalid memory|outside')
    def test_trap_with_pc_watch(self):
        out=self.run_monitor('w $pc\nc\nc\nq\n',[0x80000000]);self.assertIn('Program execution has ended',out)
    def test_invalid_expressions_survive(self):
        out=self.run_monitor('p 1/0\np (1+\np $bad\np *0xffffffff\np 4294967296\nw 1/0\nd 999999999999999999999\np 7\nq\n')
        self.assertIn('division by zero',out);self.assertIn('invalid memory',out);self.assertIn('number out of 32-bit range',out);self.assertIn('0x00000007',out)
    def test_whitespace(self):
        out=self.run_monitor('\tinfo\tw\n  p\t1+2\nd\tbogus\nq\n');self.assertIn('No watchpoints.',out);self.assertIn('0x00000003',out);self.assertNotIn('Unknown command',out)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--components-only',action='store_true');parser.add_argument('--sanitize',action='store_true');parser.add_argument('--json');args=parser.parse_args()
    if args.sanitize:
        os.environ['ASAN_OPTIONS']='detect_leaks=0:halt_on_error=1';os.environ['UBSAN_OPTIONS']='halt_on_error=1:print_stacktrace=1'
    build(args.sanitize)
    suite=unittest.TestSuite([unittest.defaultTestLoader.loadTestsFromTestCase(Components)])
    if not args.components_only:suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(Monitor))
    result=unittest.TextTestRunner(verbosity=1).run(suite)
    if args.json:Path(args.json).write_text(json.dumps({'tests':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'skipped':len(result.skipped),'expression_cases':len(EXPRS),'runs':RUNS},ensure_ascii=False,indent=2),encoding='utf-8')
    sys.exit(not result.wasSuccessful())
