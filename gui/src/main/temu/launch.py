"""WSL supervisor. Only inherited pipes and files in a fresh working directory."""
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import select
import shutil
import subprocess as sp
import sys
import tempfile

resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
root, name, tools = sys.argv[1:]
if re.match(r"^[a-zA-Z]:[\\/]", root):
    root = sp.check_output(["wslpath", "-u", root], text=True).strip()
repo = Path(root).expanduser().resolve()
temu = repo / "TEMU"
sc = temu / "loongarch_sc"
prefix = "loongarch32r-linux-gnusf-"


def tool(cmd):
    if tools != "-":
        return str(Path(tools) / (prefix + cmd))
    found = shutil.which(prefix + cmd)
    if found:
        return found
    matches = list((repo.parent / "tools").glob("loongarch*/bin/" + prefix + cmd))
    if len(matches) != 1:
        raise RuntimeError("Set TEMU_TOOL_BIN to the WSL cross-toolchain bin directory")
    return str(matches[0])


def prepare():
    source = ""
    listing = {}
    if name == "bin":
        for segment in ("inst.bin", "data.bin"):
            shutil.copyfile(temu / segment, segment)
        try:
            objdump = tool("objdump")
        except RuntimeError:
            objdump = None
        if objdump:
            args = [objdump, "-D", "-b", "binary", "-m", "loongarch",
                    "--adjust-vma=0x80000000", "inst.bin"]
            for row in sp.check_output(args, text=True).splitlines():
                ins = re.match(r"^\s*([0-9a-f]+):\s+([0-9a-f]{8})\s+(.+)", row)
                if ins:
                    listing[int(ins[1], 16)] = (int(ins[2], 16), " ".join(ins[3].split()), None)
    else:
        filename = name + ".S"
        source = (sc / "src" / filename).read_text()
        Path(filename).write_text(source)
        sp.check_call([tool("gcc"), "-nostdinc", "-nostdlib", "-fno-builtin", "-mabi=ilp32s",
                       "-I", str(sc / "include"), "-Wa,--gdwarf-2", "-c", filename, "-o", "test.o"])
        sp.check_call([tool("ld"), "-T", str(sc / "default.ld"), "test.o", "-o", "test.elf"])
        for section, out in [(".text", "inst.bin"), (".data", "data.bin")]:
            sp.check_call([tool("objcopy"), "-O", "binary", "-j", section, "test.elf", out])
        line = None
        for row in sp.check_output([tool("objdump"), "-dl", "-j", ".text", "test.elf"], text=True).splitlines():
            location = re.match(r"^(.+):(\d+)$", row)
            if location:
                line = int(location[2]) if Path(location[1]).resolve() == Path(filename).resolve() else None
            ins = re.match(r"^([0-9a-f]+):\s+([0-9a-f]{8})\s+(.+)", row)
            if ins:
                listing[int(ins[1], 16)] = (int(ins[2], 16), " ".join(ins[3].split()), line)
    code = Path("inst.bin").read_bytes()
    size = Path("data.bin").stat().st_size
    if not code or len(code) % 4 or len(code) > 65536 or size > 0x7ff0000:
        raise ValueError("Invalid or overlapping TEMU segments")
    instructions = []
    for offset in range(0, len(code), 4):
        pc = 0x80000000 + offset
        word = int.from_bytes(code[offset:offset+4], "little")
        expected, asm, line = listing.get(pc, (word, ".word 0x%08x" % word, None))
        if word != expected:
            raise ValueError("Disassembly does not match inst.bin")
        item = dict(pc=pc, word=word, asm=asm)
        if line:
            item["line"] = line
        if word >> 26 == 0x20:
            item.pop("line", None)
            item["asm"] = "TEMU TRAP"
        instructions.append(item)
    print(json.dumps(dict(name=name, path=str(sc / "src" / filename if source else temu / "inst.bin"),
                          source=source, instructions=instructions, dataSize=size,
                          digest=hashlib.sha256(code).hexdigest())), flush=True)


def supervise(child, session):
    # TEMU owns stdout directly. Only read the trace after Main has received a prompt.
    cursor = 0
    while child.poll() is None:
        if not select.select([0], [], [], 0.1)[0]:
            continue
        command = sys.stdin.buffer.readline()
        if not command:
            # WSL crash reporting can keep wait() blocked after a native assertion.
            # Release only our private directory before waiting on the dying child.
            session.cleanup()
            break
        if command == b"\x01\n":
            with open("golden_trace.txt", "rb") as trace:
                trace.seek(cursor)
                data = trace.read(1024 * 1024 + 1)
                if len(data) > 1024 * 1024:
                    raise RuntimeError("Trace delta exceeds 1 MiB")
                cursor = trace.tell()
                sys.stdout.buffer.write(data + b"\x1e")
                sys.stdout.buffer.flush()
        else:
            child.stdin.write(command)
            child.stdin.flush()
    if child.poll() is None:
        child.terminate()
    return child.wait()


session_dir = tempfile.TemporaryDirectory(prefix="temu-gui-")
with session_dir as folder:
    os.chdir(folder)
    prepare()
    os.environ["TEMU_TRACE_FILE"] = "golden_trace.txt"
    with sp.Popen(["/usr/bin/stdbuf", "-o0", str(temu / "build/temu"), name], stdin=sp.PIPE) as proc:
        try:
            status = supervise(proc, session_dir)
        finally:
            if proc.poll() is None:
                proc.kill()
    sys.exit(status if status >= 0 else 128 - status)
