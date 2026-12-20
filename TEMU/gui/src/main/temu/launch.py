"""Read a WSL TEMU workspace. Only the fixed simulator runs as a process."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import select
import struct
import subprocess as sp
import sys
import tempfile

BASE = 0x80000000
DATA = BASE + 0x10000
MAX_DATA = 0x8000000 - 0x10000
MAX_PREVIEW = 128 * 1024


def check_sizes(text, data):
    if not text or text % 4 or text > 65536 or data > MAX_DATA:
        raise ValueError("镜像为空、指令未对齐或超过 TEMU 装载范围")


def is_elf(header):
    return (len(header) >= 52 and header[:7] == b"\x7fELF\x01\x01\x01"
            and struct.unpack_from("<HHII", header, 16) == (2, 258, 1, BASE))


def elf_sections(path):
    # Same two PROGBITS sections as the project's linker script. No execution
    # of a user-selected file and no invocation of a compiler or linker.
    with path.open("rb") as f:
        size = os.fstat(f.fileno()).st_size

        def read(offset, length):
            if offset + length > size:
                raise ValueError("ELF 文件不完整")
            f.seek(offset)
            data = f.read(length)
            if len(data) != length:
                raise ValueError("ELF 在读取期间发生变化")
            return data

        header = read(0, 52)
        if not is_elf(header):
            raise ValueError("请选择入口为 0x80000000 的 LoongArch ELF32 可执行文件")
        offset, = struct.unpack_from("<I", header, 32)
        stride, count, strings = struct.unpack_from("<HHH", header, 46)
        if stride != 40 or not 0 < strings < count <= 4096:
            raise ValueError("ELF 节表无效")
        sections = list(struct.iter_unpack("<10I", read(offset, count * stride)))
        table = sections[strings]
        if table[1] != 3 or table[5] > 1024 * 1024:
            raise ValueError("ELF 字符串表无效")
        names = read(table[4], table[5])
        found = {}
        for index, kind, flags, addr, start, length, *_ in sections:
            if not (flags & 2) or not length:
                continue
            end = names.find(b"\0", index)
            if end < 0:
                raise ValueError("ELF 节名无效")
            key = names[index:end]
            if kind == 8 and key == b".bss" and DATA <= addr <= BASE + 0x8000000 - length:
                continue
            expected = {b".text": BASE, b".data": DATA}
            if kind != 1 or key not in expected or addr != expected[key] or key in found:
                raise ValueError("ELF 节布局与 TEMU 不兼容")
            found[key] = (start, length)
        text = found.get(b".text", (0, 0))
        data = found.get(b".data", (0, 0))
        check_sizes(text[1], data[1])
        return read(*text), read(*data)


def regular(path):
    return not path.is_symlink() and path.is_file()


def data_file(path):
    if path.name == "inst.bin":
        return path.with_name("data.bin")
    if path.name.endswith("_inst.bin") and len(path.name) > 9:
        return path.with_name(path.name[:-9] + "_data.bin")
    return None


def companion_paths(target):
    base = target.with_suffix("") if target.suffix == ".elf" else target
    if target.name.endswith("_inst.bin") and len(target.name) > 9:
        base = target.with_name(target.name[:-9])
    source = base.with_name(base.name + ".S")
    if base.parent.name == "build":
        src = base.parent.parent / "src"
        if not src.is_symlink() and regular(src / source.name):
            source = src / source.name
    return source, base.with_name(base.name + ".asm")


def parse_listing(text, code):
    lines = {}
    for n, row in enumerate(text.split("\n"), 1):
        match = re.match(r"^\s*([0-9a-fA-F]+):\s+([0-9a-fA-F]{8})\s+(.+)", row)
        if not match:
            continue
        pc = int(match[1], 16)
        if not BASE <= pc < BASE + len(code):
            continue
        if pc in lines or (pc - BASE) % 4 or int(match[2], 16) != struct.unpack_from("<I", code, pc - BASE)[0]:
            return {}
        lines[pc] = (n, " ".join(match[3].split()))
    return lines if len(lines) * 4 == len(code) else {}


def raw_listing(target):
    # With no ELF, only use a unique match covering every instruction.
    if target.name != "inst.bin":
        return None
    listings = [p for p in target.parent.glob("*.asm") if regular(p)]
    if not listings or target.stat().st_size > 65536:
        return None
    code = target.read_bytes()
    match = None
    for path in listings:
        if path.stat().st_size <= 1024 * 1024 and parse_listing(path.read_text(errors="replace"), code):
            if match is not None:
                return None
            match = path
    return match


class Workspace:
    def __init__(self, root):
        if root.is_symlink() or not root.is_dir():
            raise ValueError("找不到 TEMU 目录")
        self.root = root.resolve()

    def rel(self, path):
        return path.relative_to(self.root).as_posix()

    def file(self, relative):
        if relative.split("/", 1)[0].casefold() == "gui":
            raise ValueError("GUI 目录不属于 TEMU 工作区")
        path = self.root
        for part in relative.split("/"):
            if part in ("", ".", "..", ".git") or "\\" in part or ":" in part or not part.isprintable():
                raise ValueError("无效的 TEMU 相对路径")
            path = path / part
            if path.is_symlink():
                raise ValueError("不跟随符号链接")
        if not regular(path):
            raise ValueError("文件不存在，请刷新目录")
        return path

    def tree(self):
        entries = {}
        targets = []
        def scan(folder):
            items = (p for p in folder.iterdir()
                     if folder != self.root or p.name.casefold() != "gui")
            for item in sorted(items, key=lambda p: (not p.is_dir(), p.name.lower())):
                if item.name == ".git" or not item.name.isprintable() or item.is_symlink():
                    continue
                if len(entries) >= 10000 or len(item.parts) - len(self.root.parts) > 40:
                    raise ValueError("TEMU 文件树过大")
                path = self.rel(item)
                if item.is_dir():
                    entries[path] = dict(path=path, kind="folder")
                    scan(item)
                elif item.is_file():
                    kind = "file"
                    data = data_file(item)
                    if data and regular(data):
                        kind = "bin"
                    elif item.stat().st_size >= 52:
                        with item.open("rb") as stream:
                            if is_elf(stream.read(52)):
                                kind = "elf"
                    entries[path] = dict(path=path, kind=kind)
                    if kind != "file":
                        targets.append(item)

        scan(self.root)
        links = {}
        for target in targets:
            key = self.rel(target)
            entries[key]["target"] = key
            aliases = companion_paths(target)
            if target.name == "inst.bin":
                listing = raw_listing(target)
                aliases = [listing] if listing else []
            for alias in aliases:
                links.setdefault(self.rel(alias), []).append(key)
            data = data_file(target)
            if data:
                links.setdefault(self.rel(data), []).append(key)
        for path, keys in links.items():
            if path in entries and len(keys) == 1 and entries[path]["kind"] == "file":
                entries[path]["target"] = keys[0]
        return dict(root=str(self.root), entries=list(entries.values()))

    def read(self, relative):
        file = self.file(relative)
        with file.open("rb") as stream:
            raw = stream.read(MAX_PREVIEW + 1)
        binary = b"\0" in raw or file.suffix in (".bin", ".o", ".elf")
        limit = 4096 if binary else MAX_PREVIEW
        if binary:
            text = "\n".join("%08x  %s" % (i, raw[i:i+16].hex(" "))
                             for i in range(0, min(limit, len(raw)), 16))
        else:
            text = raw[:limit].decode("utf8", "replace")
        return dict(text=text, binary=binary, truncated=len(raw) > limit)

    def identify(self, code, data):
        # Only attach a name to the shared pair when both sections match uniquely.
        folder = self.root / "loongarch_sc" / "build"
        if folder.is_symlink() or folder.parent.is_symlink() or not folder.is_dir():
            return None
        matches = []
        for path in folder.iterdir():
            if not regular(path):
                continue
            try:
                text, segment = elf_sections(path)
                if text == code and len(segment) == data.stat().st_size and segment == data.read_bytes():
                    matches.append(path)
            except (OSError, ValueError):
                continue
        return matches[0] if len(matches) == 1 else None

    def prepare(self, relative, output):
        target = self.file(relative)
        pair = data_file(target)
        origin = target
        if pair:
            if not regular(pair):
                raise ValueError("缺少 " + pair.name)
            check_sizes(target.stat().st_size, pair.stat().st_size)
            code = target.read_bytes()
            (output / "inst.bin").symlink_to(target)
            (output / "data.bin").symlink_to(pair)
            if relative == "inst.bin":
                origin = self.identify(code, pair) or target
        else:
            code, data = elf_sections(target)
            (output / "inst.bin").write_bytes(code)
            (output / "data.bin").write_bytes(data)
        size = (output / "data.bin").stat().st_size
        check_sizes(len(code), size)
        image = dict(name=origin.name, path=str(target), source="", dataSize=size,
                     digest=hashlib.sha256(code).hexdigest(), instructions=[])
        if pair:
            image["dataPath"] = str(pair)
        if origin != target:
            image["matched"] = self.rel(origin)
        source, asm = companion_paths(origin)
        if origin.name == "inst.bin":
            asm = raw_listing(origin)
            source = asm.with_suffix(".S") if asm else None
        rows = {}
        if asm and regular(asm) and asm.stat().st_size <= 1024 * 1024:
            listing = asm.read_text(errors="replace")
            rows = parse_listing(listing, code)
            if rows:
                image.update(listing=listing, listingPath=self.rel(asm))
            else:
                image["warning"] = asm.name + " 与镜像不匹配，已按机器码显示"
        if source and regular(source) and source.stat().st_size <= MAX_PREVIEW:
            image.update(source=source.read_text(errors="replace"), sourcePath=self.rel(source))
        for offset in range(0, len(code), 4):
            pc = BASE + offset
            word, = struct.unpack_from("<I", code, offset)
            line, mnemonic = rows.get(pc, (None, ".word 0x%08x" % word))
            item = dict(pc=pc, word=word, asm="TEMU TRAP" if word >> 26 == 0x20 else mnemonic)
            if line:
                item["listingLine"] = line
            image["instructions"].append(item)
        return image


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


def select_user(explicit):
    # WSL imports often default to root. Prefer the sole interactive account.
    import pwd
    if not explicit and os.geteuid() == 0:
        users = [u for u in pwd.getpwall() if 1000 <= u.pw_uid < 60000
                 and not u.pw_shell.endswith(("/false", "/nologin"))]
        if len(users) == 1:
            user = users[0]
            os.initgroups(user.pw_name, user.pw_gid)
            os.setgid(user.pw_gid)
            os.setuid(user.pw_uid)
            os.environ.update(HOME=user.pw_dir, USER=user.pw_name, LOGNAME=user.pw_name)
    return pwd.getpwuid(os.geteuid()).pw_name


def check_environment(repo):
    print("[info] Repository", repo)
    missing = []
    root = repo / "TEMU"
    if not root.is_dir() or root.is_symlink():
        raise ValueError("[required] Check TEMU_REPO (repository root containing TEMU)")
    if not (root / "build/temu").is_file() or not os.access(root / "build/temu", os.X_OK):
        missing.append("Run make -C TEMU build/temu in the repository")
    else:
        print("[info] Simulator", root / "build/temu")
    targets = [e["path"] for e in Workspace(root).tree()["entries"] if e["kind"] in ("bin", "elf")]
    print("[info] Program candidates (%d)" % len(targets), ", ".join(targets[:12]))
    if not targets:
        missing.append("Build a program or provide a compatible ELF32 or paired .bin files")
    if not os.access("/dev/shm", os.W_OK):
        missing.append("Allow session files under /dev/shm")
    for reason in missing:
        print("[required]", reason)
    return int(bool(missing))


def main():
    import resource
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    root, action, encoded, mode, user_mode = sys.argv[1:]
    user = select_user(user_mode == "fixed")
    if action == "check":
        print("[info] Linux user", user)
    if re.match(r"^[a-zA-Z]:[\\/]", root):
        root = sp.check_output(["wslpath", "-u", root], text=True).strip()
    repo = Path(root).expanduser().resolve()
    if mode == "auto" and not (repo / "TEMU/build/temu").is_file():
        home = Path.home() / "DigitalDesignLab/LoongArch-CPU-2027"
        if (home / "TEMU/build/temu").is_file():
            repo = home
    if action == "check":
        return check_environment(repo)
    ws = Workspace(repo / "TEMU")
    path = base64.b64decode(encoded).decode("utf8")
    if action in ("tree", "read"):
        print(json.dumps(ws.tree() if action == "tree" else ws.read(path)))
        return 0
    if action != "open":
        raise ValueError("无效操作")
    session_dir = tempfile.TemporaryDirectory(prefix="temu-gui-", dir="/dev/shm")
    with session_dir as folder:
        image = ws.prepare(path, Path(folder))
        print(json.dumps(image), flush=True)
        os.environ["TEMU_TRACE_FILE"] = "golden_trace.txt"
        os.chdir(folder)
        with sp.Popen(["/usr/bin/stdbuf", "-o0", str(ws.root / "build/temu"), image["name"]],
                      stdin=sp.PIPE) as proc:
            try:
                status = supervise(proc, session_dir)
            finally:
                if proc.poll() is None:
                    proc.kill()
        return status if status >= 0 else 128 - status


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError) as error:
        sys.exit(str(error))
