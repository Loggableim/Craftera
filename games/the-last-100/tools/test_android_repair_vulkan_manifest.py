import io
import os
import runpy
import shutil
import struct
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch


repair = runpy.run_path(str(Path(__file__).with_name("repair-android-vulkan-manifest.py")))
repair_manifest = repair["repair_manifest"]
ZIPALIGN = os.environ.get("TEST_ANDROID_ZIPALIGN") or shutil.which("zipalign")


def chunk(kind, header, body):
    return struct.pack("<HHI", kind, 8 + len(header), 8 + len(header) + len(body)) + header + body


def fixture(correct=False, required="false", version_id=None, extra_chunk=b"",
            other_version="0x401000", other_element="uses-feature", include_vulkan=True,
            package=None, version_code=None):
    strings = [
        "name", "required", "manifest", "uses-feature",
        "http://schemas.android.com/apk/res/android", "android",
        "android.hardware.vulkan.level", "android.hardware.vulkan.version",
        required, "version", "1", other_version, "unrelated",
    ]
    if package is not None:
        strings.extend(["package", package, "versionCode"])
    offsets, pool = [], bytearray()
    for value in strings:
        offsets.append(len(pool))
        pool += struct.pack("<H", len(value)) + value.encode("utf-16le") + b"\0\0"
    pool += bytes(-len(pool) % 4)
    packed_offsets = struct.pack(f"<{len(offsets)}I", *offsets)
    table = chunk(1, struct.pack("<5I", len(strings), 0, 0, 28 + len(packed_offsets), 0),
                  packed_offsets + pool)
    ids = [0x01010003, 0x0101028E]
    if correct or version_id is not None:
        ids += [0] * 7 + [version_id if version_id is not None else 0x01010519]
    if package is not None:
        ids += [0] * (15 - len(ids)) + [0x0101021B]
    resource_map = chunk(0x180, b"", struct.pack(f"<{len(ids)}I", *ids))
    line = struct.pack("<II", 0, 0xFFFFFFFF)

    def attribute(index, raw, kind, value):
        return struct.pack("<IIIHBBI", 4, index, raw, 8, 0, kind, value)

    def start(index, attributes=()):
        return chunk(0x102, line, struct.pack("<II6H", 0xFFFFFFFF, index, 20, 20,
                                             len(attributes), 0, 0, 0) + b"".join(attributes))

    def end(index):
        return chunk(0x103, line, struct.pack("<II", 0xFFFFFFFF, index))

    entries = b""
    for feature, raw_version, number, int_type in ((6, 10, 1, 0x10), (7, 11, 0x401000, 0x11)):
        element = strings.index(other_element) if feature == 7 else 3
        attributes = (
            attribute(0, feature, 3, feature),
            attribute(1, 0xFFFFFFFF, 0x12, 0) if correct else attribute(1, 8, 3, 8),
            attribute(9, 0xFFFFFFFF, int_type, number) if correct else attribute(9, raw_version, 3, raw_version),
        )
        entries += start(element, attributes) + end(element)
    namespace = struct.pack("<II", 5, 4)
    identity = ()
    if package is not None:
        identity = (
            struct.pack("<IIIHBBI", 0xFFFFFFFF, 13, 14, 8, 0, 3, 14),
            attribute(15, 0xFFFFFFFF, 0x10, version_code),
        )
    return chunk(3, b"", table + resource_map + chunk(0x100, line, namespace) + start(2, identity)
                 + (entries if include_vulkan else b"") + extra_chunk + end(2) + chunk(0x101, line, namespace))


class RepairVulkanManifestTest(unittest.TestCase):
    def test_exact_repair_and_repeat(self):
        corrected = fixture(correct=True)
        self.assertEqual(repair_manifest(fixture()), corrected)
        self.assertEqual(repair_manifest(corrected), corrected)

    def test_fails_closed_for_unexpected_manifest(self):
        for manifest in (
            fixture(required="true"),
            fixture(other_version="0x402000"),
            fixture(version_id=0x7F010001),
            fixture(extra_chunk=chunk(0x888, b"", b"")),
            fixture(other_element="unrelated"),
            fixture()[:-1],
        ):
            with self.subTest(manifest=manifest[-24:]):
                with self.assertRaises(ValueError):
                    repair_manifest(manifest)

    def test_incompatible_apk_creates_no_output(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "input.apk"
            target = Path(directory) / "new.apk"
            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr("AndroidManifest.xml", fixture(required="true"))
            before = source.read_bytes()
            with self.assertRaises(ValueError):
                repair["repair_apk"](source, target, Path("unused-zipalign"))
            self.assertFalse(target.exists())
            output = io.BytesIO()
            with self.assertRaises(ValueError):
                repair["write_repaired_apk"](source, output)
            self.assertEqual(output.getvalue(), b"")
            self.assertEqual(source.read_bytes(), before)

    def test_writes_unsigned_apk_to_open_memory_stream(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "input.apk"
            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr("AndroidManifest.xml", fixture())
                archive.writestr("assets/fixture", b"stored")
            output = io.BytesIO()
            with patch.object(subprocess, "run") as external:
                repair["write_repaired_apk"](source, output)
                external.assert_not_called()
            self.assertEqual(output.tell(), len(output.getbuffer()))
            output.seek(0)
            with zipfile.ZipFile(output) as archive:
                self.assertEqual(archive.read("AndroidManifest.xml"), fixture(correct=True))
                self.assertEqual(archive.read("assets/fixture"), b"stored")
            self.assertEqual(list(root.iterdir()), [source])

    @unittest.skipUnless(ZIPALIGN, "set TEST_ANDROID_ZIPALIGN to SDK Build Tools zipalign")
    def test_streams_one_aligned_apk_and_retains_payloads(self):
        run = subprocess.run
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, target = root / "input.apk", root / "new.apk"
            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr("AndroidManifest.xml", fixture())  # Also stored and aligned.
                archive.writestr("assets/deflated", b"compressed", compress_type=zipfile.ZIP_DEFLATED)
                entry = zipfile.ZipInfo("assets/prøve.bin")
                retained_extra = struct.pack("<HH3s", 0xBEEF, 3, b"tag")
                entry.extra = retained_extra + struct.pack("<HHH", 0xD935, 2, 4)
                archive.writestr(entry, b"stored")
                archive.writestr("lib/arm64-v8a/libfixture.so", b"native")

            def verify(args, **kwargs):
                self.assertEqual(args[1:5], ["-c", "-P", "16", "4"])
                self.assertCountEqual(root.rglob("*.apk"), [source, Path(args[-1])])
                self.assertFalse(target.exists())
                return run(args, **kwargs)

            with patch.object(subprocess, "run", side_effect=verify) as check:
                repair["repair_apk"](source, target, Path(ZIPALIGN))
                check.assert_called_once()

            with zipfile.ZipFile(source) as before, zipfile.ZipFile(target) as after, target.open("rb") as raw:
                self.assertEqual(before.namelist(), after.namelist())
                for entry in after.infolist():
                    self.assertEqual(entry.compress_type, before.getinfo(entry.filename).compress_type)
                    if entry.filename == "AndroidManifest.xml":
                        self.assertEqual(after.read(entry), fixture(correct=True))
                    else:
                        self.assertEqual(after.read(entry), before.read(entry.filename))
                    if entry.compress_type == zipfile.ZIP_STORED:
                        raw.seek(entry.header_offset + 26)
                        name_size, extra_size = struct.unpack("<HH", raw.read(4))
                        data_start = entry.header_offset + 30 + name_size + extra_size
                        alignment = 16384 if entry.filename.endswith(".so") else 4
                        self.assertEqual(data_start % alignment, 0, entry.filename)
                self.assertTrue(after.getinfo("assets/prøve.bin").extra.startswith(retained_extra))

    def test_failed_external_alignment_check_leaves_no_output(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, target = root / "input.apk", root / "new.apk"
            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr("AndroidManifest.xml", fixture())
            error = subprocess.CalledProcessError(1, ["zipalign"])
            with patch.object(subprocess, "run", side_effect=error) as check:
                with self.assertRaises(subprocess.CalledProcessError):
                    repair["repair_apk"](source, target, Path("zipalign"))
                self.assertEqual(check.call_args.args[0][1:5], ["-c", "-P", "16", "4"])
            self.assertEqual(list(root.iterdir()), [source])
