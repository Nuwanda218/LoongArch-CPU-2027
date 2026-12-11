#!/usr/bin/env python3
"""Golden Trace 专项测试。

课程要求：记录每条指令的 PC 和写寄存器信息，不包含分支和 Store 指令。
本测试运行现有五组汇编并逐行比较完整写回元组，另检查循环、or、r0、
相同值写回、单步/监视点恢复、运行截断、退出刷新与自定义路径。
"""
import argparse
import json
import os
import re
import subprocess
import struct
import tempfile
from pathlib import Path

TEMU = Path(__file__).resolve().parents[1]
DEFAULT_PREFIX = TEMU.parents[1] / "tools/loongarch32r-linux-gnusf-2022-05-20/bin/loongarch32r-linux-gnusf-"

# 从汇编源码逐条推导的有序 (pc, rd, value)，不从 TEMU 输出生成期望。
CASES = {
    "test_r3": [
        (0x80000000, 4, 0x1000), (0x80000004, 5, 0x123),
        (0x80000008, 12, 0xF0), (0x8000000C, 6, 0x1123),
        (0x80000010, 7, 0x1D3), (0x80000014, 8, 3),
        (0x80000018, 9, 0x918),
    ],
    "test_i12": [
        (0x80000000, 4, 0x2000), (0x80000004, 4, 0x203F),
        (0x80000008, 5, 0x30), (0x8000000C, 6, 0x203E),
        (0x80000010, 7, 0x204F), (0x80000014, 13, 0xFFFFF000),
        (0x80000018, 13, 0xFFFFFFFF), (0x8000001C, 8, 1),
        (0x80000020, 9, 0), (0x80000024, 10, 0),
    ],
    "test_mem": [
        (0x80000000, 4, 0x80400000), (0x80000004, 5, 0x123),
        (0x8000000C, 6, 0x456), (0x80000014, 7, 0x123),
        (0x80000018, 8, 0x456), (0x8000001C, 9, 0x7F),
        (0x80000024, 10, 0x7F), (0x80000028, 11, 0x80),
        (0x80000030, 12, 0xFFFFFF80),
    ],
    "test_pca": [
        (0x80000000, 4, 0x1000), (0x80000004, 5, 0x80001004),
        (0x80000008, 6, 0x7FFFF008),
    ],
    "test_branch": [
        (0x80000000, 4, 5), (0x80000004, 5, 5), (0x80000008, 6, 3),
        (0x80000020, 11, 0x111), (0x80000038, 16, 0x222),
        (0x8000003C, 23, 0xFFFFF000), (0x80000040, 23, 0xFFFFFFFF),
        (0x80000050, 26, 0x444), (0x80000058, 27, 0x555),
    ],
}


def i12(op, rd, rj, imm):
    return (op << 22) | ((imm & 0xFFF) << 10) | (rj << 5) | rd


# ori zero,zero,123; ori a0,zero,3; ori a1,zero,3;
# loop: addi.w a0,a0,-1; bne a0,zero,loop;
# or a2,a1,zero; ori a2,a2,0; trap。
# 同一 PC 必须重复记录，写回值相同也必须记录，写 r0 必须排除。
LOOP_WORDS = [
    i12(0xE, 0, 0, 0x123), i12(0xE, 4, 0, 3), i12(0xE, 5, 0, 3),
    i12(0xA, 4, 4, -1), (0x17 << 26) | (0xFFFF << 10) | (4 << 5),
    (0x2A << 15) | (5 << 5) | 6, i12(0xE, 6, 6, 0), 0x80000000,
]
LOOP_WRITES = [
    (0x80000004, 4, 3), (0x80000008, 5, 3),
    (0x8000000C, 4, 2), (0x8000000C, 4, 1), (0x8000000C, 4, 0),
    (0x80000014, 6, 3), (0x80000018, 6, 3),
]

LINE_RE = re.compile(r"^0x([0-9a-fA-F]{8})\s+0x([0-9a-fA-F]{2})\s+0x([0-9a-fA-F]{8})$")


def run(argv, **kwargs):
    p = subprocess.run([str(x) for x in argv], capture_output=True, text=True, timeout=60, **kwargs)
    if p.returncode:
        raise RuntimeError(p.stdout + p.stderr)
    return p


def parse_trace(path):
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = LINE_RE.match(line)
        if not m:
            raise AssertionError("trace 行格式错误: %r" % line)
        rows.append((int(m.group(1), 16), int(m.group(2), 16), int(m.group(3), 16)))
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", required=True)
    parser.add_argument("--cross-prefix", default=os.environ.get("CROSS_COMPILE", str(DEFAULT_PREFIX)))
    args = parser.parse_args()

    run(["make", "-C", TEMU, "build/temu"])

    records = []

    def check(name, trace_path, expected):
        rows = parse_trace(trace_path)
        assert rows == expected, (name, rows, expected)
        records.append({
            "程序": name, "trace行数": len(rows), "通过": True,
            "trace": [{"pc": "0x%08x" % pc, "rd": rd, "value": "0x%08x" % value}
                      for pc, rd, value in rows],
        })
        print("PASS golden trace " + name)

    # 固定默认路径，不受调用者环境中的 TRACE 覆盖设置影响。
    env = dict(os.environ)
    env.pop("TEMU_TRACE_FILE", None)
    for name, expected in CASES.items():
        run(["make", "-B", "USER_PROGRAM=" + name, "CROSS_COMPILE=" + args.cross_prefix],
            cwd=TEMU / "loongarch_sc")
        execution = run([TEMU / "build/temu", name], input="c\nq\n", cwd=TEMU, env=env)
        assert "HIT GOOD TRAP" in execution.stdout, execution.stdout
        check(name, TEMU / "golden_trace.txt", expected)

    with tempfile.TemporaryDirectory(prefix="temu-trace-") as directory:
        work = Path(directory)
        (work / "inst.bin").write_bytes(struct.pack("<%dI" % len(LOOP_WORDS), *LOOP_WORDS))
        (work / "data.bin").write_bytes(struct.pack("<I", 0))
        default_trace = work / "golden_trace.txt"

        def execute(commands, environment=env):
            return run([TEMU / "build/temu", "trace-boundaries"], input=commands,
                       cwd=work, env=environment)

        output = execute("c\nq\n").stdout
        assert "HIT GOOD TRAP" in output, output
        check("循环、or、r0及相同值写回", default_trace, LOOP_WRITES)

        output = execute("w $a0\nsi\nc\nc\nc\nc\nc\nc\nq\n").stdout
        assert output.count("Old value") == 4 and "HIT GOOD TRAP" in output, output
        check("单步及监视点暂停后继续", default_trace, LOOP_WRITES)

        # 新进程必须截断上次输出；EOF 退出也必须保存已执行的指令。
        execute("si 2\n")
        check("新运行截断及EOF刷新", default_trace, LOOP_WRITES[:1])
        execute("c\nq\n")
        check("重新完整运行不追加旧记录", default_trace, LOOP_WRITES)

        custom_trace = work / "指定路径.txt"
        default_trace.write_text("默认路径保持原样\n", encoding="utf-8")
        execute("c\nq\n", dict(env, TEMU_TRACE_FILE=str(custom_trace)))
        check("环境变量指定输出路径", custom_trace, LOOP_WRITES)
        assert default_trace.read_text(encoding="utf-8") == "默认路径保持原样\n"

        execute("q\n")
        check("未执行指令时只有注释头", default_trace, [])

    Path(args.json).write_text(json.dumps({
        "程序数量": len(records),
        "全部通过": True,
        "记录": records,
    }, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
