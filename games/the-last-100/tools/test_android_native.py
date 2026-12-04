"""Exercise separate ELF and APK ZIP alignment failure modes."""

from io import BytesIO
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo


AUDIT = Path(__file__).with_name("audit-android-native.py")


def library(alignment=16384):
    ident = b"\x7fELF\x02\x01\x01".ljust(16, b"\0")
    header = struct.pack("<16sHHIQQQIHHHHHH", ident, 3, 183, 1, 0, 64, 0, 0, 64, 56, 1, 0, 0, 0)
    segment = struct.pack("<IIQQQQQQ", 1, 5, 0, 0, 0, 120, 120, alignment)
    return header + segment


class AndroidNativeAlignmentTest(unittest.TestCase):
    def check_package(self, *, compression=ZIP_DEFLATED, zip_aligned=False, elf_alignment=16384):
        with tempfile.TemporaryDirectory() as temp:
            apk = Path(temp) / "probe.apk"
            info = ZipInfo("lib/arm64-v8a/libprobe.so")
            info.compress_type = compression
            if zip_aligned:
                padding = 16384 - 30 - len(info.filename) - 4
                info.extra = struct.pack("<HH", 0xFEFE, padding) + bytes(padding)
            with ZipFile(apk, "w") as archive:
                archive.writestr(info, library(elf_alignment))
            return subprocess.run([sys.executable, str(AUDIT), str(apk)], capture_output=True, text=True)

    def test_compressed_or_aligned_storage_passes(self):
        for result in (self.check_package(),
                       self.check_package(compression=ZIP_STORED, zip_aligned=True)):
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("minimum alignment 16384", result.stdout)

    def test_unaligned_elf_and_unaligned_zip_fail_separately(self):
        elf = self.check_package(elf_alignment=4096)
        self.assertEqual(elf.returncode, 1)
        self.assertIn("ELF LOAD", elf.stderr)
        zip_result = self.check_package(compression=ZIP_STORED)
        self.assertEqual(zip_result.returncode, 1)
        self.assertIn("ZIP data offset", zip_result.stderr)

    def check_apk_set(self, libraries, *arguments):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "probe.apks"
            with ZipFile(path, "w") as archive:
                archive.writestr("toc.pb", b"fixture metadata")
                for name, alignment in libraries:
                    payload = BytesIO()
                    with ZipFile(payload, "w", compression=ZIP_DEFLATED) as apk:
                        apk.writestr("AndroidManifest.xml", b"fixture manifest")
                        if alignment is not None:
                            apk.writestr("lib/arm64-v8a/libprobe.so", library(alignment))
                    archive.writestr(name, payload.getvalue())
            return subprocess.run([sys.executable, str(AUDIT), str(path), *arguments], capture_output=True, text=True)

    def test_scans_native_abi_split_and_allows_code_free_splits(self):
        result = self.check_apk_set([
            ("splits/base-master.apk", None),
            ("splits/base-arm64_v8a.apk", 16384),
        ])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("splits/base-arm64_v8a.apk:lib/arm64-v8a/libprobe.so", result.stdout)

    def test_requires_named_libraries_in_the_selected_apk_set(self):
        libraries = [
            ("splits/base-master.apk", None),
            ("splits/base-arm64_v8a.apk", 16384),
        ]
        probe = "lib/arm64-v8a/libprobe.so"
        missing = "lib/arm64-v8a/libgodot_android.so"
        found = self.check_apk_set(libraries, "--require-library", probe)
        self.assertEqual(found.returncode, 0, found.stderr)
        incomplete = self.check_apk_set(
            libraries, "--require-library", probe, "--require-library", missing
        )
        self.assertEqual(incomplete.returncode, 1, incomplete.stderr)
        self.assertIn(f"required native libraries missing: {missing}", incomplete.stderr)

    def test_bad_library_in_second_split_fails_the_whole_set(self):
        result = self.check_apk_set([
            ("splits/base-arm64_v8a.apk", 16384),
            ("standalones/standalone-arm64_v8a.apk", 4096),
        ])
        self.assertEqual(result.returncode, 1)
        self.assertIn("standalones/standalone-arm64_v8a.apk:lib/arm64-v8a/libprobe.so", result.stderr)
        self.assertIn("ELF LOAD", result.stderr)

    def test_requires_at_least_one_native_library_across_the_set(self):
        result = self.check_apk_set([("splits/base-master.apk", None)])
        self.assertEqual(result.returncode, 1)
        self.assertIn("no arm64-v8a or x86_64 shared libraries found", result.stderr)


if __name__ == "__main__":
    unittest.main()

