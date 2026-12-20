"""Offline tests for read-only WSL workspace and TEMU image selection."""
import os
import struct
import sys
import tempfile
import unittest
from pathlib import Path

GUI = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GUI / "src/main/temu"))
import launch


def elf(text, data=b""):
    names = b"\0.text\0.data\0.shstrtab\0"
    out = bytearray(52 + 4 * 40)
    struct.pack_into("<16sHHIIIIIHHHHHH", out, 0, b"\x7fELF\x01\x01\x01", 2, 258, 1,
                     0x80000000, 0, 52, 1, 52, 32, 0, 40, 4, 3)
    for i, (name, typ, flags, addr, buf) in enumerate([
        (1, 1, 6, 0x80000000, text), (7, 1, 3, 0x80010000, data), (13, 3, 0, 0, names)
    ], 1):
        struct.pack_into("<10I", out, 52 + i * 40, name, typ, flags, addr, len(out), len(buf), 0, 0, 1, 0)
        out.extend(buf)
    return out


class WorkspaceTest(unittest.TestCase):
    def setUp(self):
        artifacts = GUI / "artifacts"
        artifacts.mkdir(exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=artifacts)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.out = self.root / "session"
        self.out.mkdir()
        self.temu = self.root / "TEMU"
        self.build = self.temu / "loongarch_sc/build"
        self.build.mkdir(parents=True)
        self.src = self.build.parent / "src"
        self.src.mkdir()
        self.target = self.build / "my test"
        self.code = bytes.fromhex("00000080")
        self.target.write_bytes(elf(self.code, b"abcd"))
        (self.src / "my test.S").write_text("trap")
        (self.src / "other.S").write_text("not built")
        (self.build / "my test.asm").write_text("listing\n80000000: 80000000 trap\n")
        (self.temu / "inst.bin").write_bytes(bytes(4))
        (self.temu / "data.bin").write_bytes(b"")
        self.ws = launch.Workspace(self.temu)

    def test_gui_is_outside_workspace(self):
        for name in ("gui/node_modules", "gui/artifacts", "gui/dist", "gui/out"):
            folder = self.temu / name
            folder.mkdir(parents=True)
            (folder / "demo").write_bytes(elf(self.code))
            with self.assertRaises(ValueError):
                self.ws.read(name + "/demo")
            with self.assertRaises(ValueError):
                self.ws.prepare(name + "/demo", self.out)
        self.assertFalse(any(e["path"].split("/")[0] == "gui"
                             for e in self.ws.tree()["entries"]))

    def test_discover_and_refresh(self):
        entries = {e["path"]: e for e in self.ws.tree()["entries"]}
        target = "loongarch_sc/build/my test"
        for path in (target, target+".asm", "loongarch_sc/src/my test.S"):
            self.assertEqual(entries[path]["target"], target)
        self.assertNotIn("target", entries["loongarch_sc/src/other.S"])
        self.assertEqual(self.ws.read("loongarch_sc/src/other.S")["text"], "not built")
        self.target.unlink()
        self.assertFalse(any(e.get("target") == target for e in self.ws.tree()["entries"]))

    def test_selected_elf(self):
        image = self.ws.prepare("loongarch_sc/build/my test", self.out)
        self.assertEqual((self.out / "inst.bin").read_bytes(), self.code)
        self.assertEqual((self.out / "data.bin").read_bytes(), b"abcd")
        self.assertEqual((self.temu / "inst.bin").read_bytes(), bytes(4))
        self.assertEqual(image["instructions"][0]["listingLine"], 2)
        self.assertEqual(image["source"], "trap")
        self.assertNotIn("line", image["instructions"][0])

    def test_original_pair(self):
        self.ws.prepare("inst.bin", self.out)
        for name in ("inst.bin", "data.bin"):
            self.assertTrue((self.out / name).samefile(self.temu / name))

    def test_bin_directory_with_asm_only(self):
        folder = self.temu / "custom"
        folder.mkdir()
        (folder / "inst.bin").write_bytes(self.code)
        (folder / "data.bin").write_bytes(b"xyz")
        (folder / "sample.asm").write_text("80000000: 80000000 trap\n")
        (folder / "stale.asm").write_text("80000000: 00000000 stale\n")
        entries = {e["path"]: e for e in self.ws.tree()["entries"]}
        self.assertEqual(entries["custom/sample.asm"].get("target"), "custom/inst.bin")
        self.assertNotIn("target", entries["custom/stale.asm"])
        image = self.ws.prepare("custom/inst.bin", self.out)
        self.assertEqual(image["listingPath"], "custom/sample.asm")
        self.assertEqual(image["instructions"][0]["listingLine"], 1)

    def test_named_pair(self):
        (self.temu / "hello_inst.bin").write_bytes(self.code)
        (self.temu / "hello_data.bin").write_bytes(b"xyz")
        (self.temu / "hello.asm").write_text("80000000: 80000000 trap\n")
        image = self.ws.prepare("hello_inst.bin", self.out)
        self.assertEqual(image["dataSize"], 3)
        self.assertEqual(image["listingPath"], "hello.asm")

    def test_stale_listing(self):
        self.target.write_bytes(elf(bytes(4)))
        image = self.ws.prepare("loongarch_sc/build/my test", self.out)
        self.assertFalse(image.get("listing"))
        self.assertTrue(image["warning"])

    def test_invalid_segments(self):
        for data in (b"oops", elf(b"123"), elf(bytes(65540))):
            self.target.write_bytes(data)
            with self.assertRaises(ValueError):
                self.ws.prepare("loongarch_sc/build/my test", self.out)
        (self.temu / "data.bin").unlink()
        with self.assertRaises(ValueError):
            self.ws.prepare("inst.bin", self.out)

    def test_boundary(self):
        (self.temu / "escape").symlink_to(self.root, target_is_directory=True)
        for path in ("../test", "/etc/passwd", "escape/TEMU/inst.bin", "loongarch_sc/../inst.bin"):
            with self.assertRaises(ValueError):
                self.ws.read(path)
        with self.assertRaises(ValueError):
            self.ws.prepare("loongarch_sc/src/other.S", self.out)


if __name__ == "__main__":
    unittest.main()
