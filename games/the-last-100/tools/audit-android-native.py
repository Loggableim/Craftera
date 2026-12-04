#!/usr/bin/env python3
"""Check 16 KiB ELF and ZIP alignment in an APK or bundletool APK set."""

import argparse
from pathlib import Path
from shutil import copyfileobj
import struct
import sys
from tempfile import TemporaryFile
from zipfile import BadZipFile, ZIP_STORED, ZipFile


PAGE_SIZE = 16384
ELF64_HEADER = struct.Struct("<16sHHIQQQIHHHHHH")
ELF64_PROGRAM_HEADER = struct.Struct("<IIQQQQQQ")
ZIP_LOCAL_HEADER = struct.Struct("<4s5H3I2H")
MACHINES = {"arm64-v8a": 183, "x86_64": 62}


def check_elf(entry, abi: str, file_size: int) -> list[int]:
    header = ELF64_HEADER.unpack(entry.read(ELF64_HEADER.size))
    ident, kind, machine = header[:3]
    if ident[:6] != b"\x7fELF\x02\x01" or kind != 3 or machine != MACHINES[abi]:
        raise ValueError(f"expected a little-endian 64-bit shared object for {abi}")
    ph_offset = header[5]
    ph_size, ph_count = header[9:11]
    if (ph_offset < ELF64_HEADER.size or ph_size != ELF64_PROGRAM_HEADER.size
            or ph_offset + ph_count * ph_size > file_size):
        raise ValueError("invalid ELF program header table")
    entry.seek(ph_offset)
    alignments = []
    for _ in range(ph_count):
        kind, _, offset, address, _, size, memory_size, align = ELF64_PROGRAM_HEADER.unpack(entry.read(ph_size))
        if kind != 1:  # PT_LOAD
            continue
        if offset + size > file_size or size > memory_size:
            raise ValueError("ELF LOAD segment extends beyond the file or memory size")
        if align < PAGE_SIZE or align & (align - 1) or offset % align != address % align:
            raise ValueError(f"ELF LOAD offset={offset:#x}, address={address:#x}, alignment={align:#x}")
        alignments.append(align)
    if not alignments:
        raise ValueError("no ELF LOAD segments found")
    return alignments


def scan_apk(file, apk_name: str = "") -> list[tuple[str, str]]:
    with ZipFile(file) as package:
        report = []
        for info in package.infolist():
            parts = info.filename.split("/")
            if len(parts) != 3 or parts[0] != "lib" or parts[1] not in MACHINES or not parts[2].endswith(".so"):
                continue
            name = f"{apk_name}:{info.filename}" if apk_name else info.filename
            try:
                with package.open(info) as entry:
                    elf = check_elf(entry, parts[1], info.file_size)
                location = "compressed ZIP entry"
                if info.compress_type == ZIP_STORED:
                    file.seek(info.header_offset)
                    header = ZIP_LOCAL_HEADER.unpack(file.read(ZIP_LOCAL_HEADER.size))
                    if header[0] != b"PK\x03\x04":
                        raise ValueError("invalid ZIP local file header")
                    data_offset = info.header_offset + ZIP_LOCAL_HEADER.size + sum(header[-2:])
                    if data_offset % PAGE_SIZE:
                        raise ValueError(f"ZIP data offset {data_offset:#x} is not 16 KiB aligned")
                    location = f"ZIP data offset {data_offset:#x}"
                message = f"{name}: {len(elf)} LOAD segments, minimum alignment {min(elf)}, {location}"
                report.append((info.filename, message))
            except (ValueError, struct.error) as error:
                raise ValueError(f"{name}: {error}") from error
    return report


def scan_apk_set(archive: Path) -> list[tuple[str, str]]:
    report = []
    with ZipFile(archive) as package:
        for info in package.infolist():
            if info.is_dir() or not info.filename.endswith(".apk"):
                continue
            with package.open(info) as member, TemporaryFile() as apk:
                copyfileobj(member, apk)
                apk.seek(0)
                try:
                    report.extend(scan_apk(apk, info.filename))
                except BadZipFile as error:
                    raise ValueError(f"{info.filename}: {error}") from error
    return report


def scan(artifact: Path, required: tuple[str, ...] = ()) -> list[str]:
    if artifact.suffix.lower() == ".apks":
        report = scan_apk_set(artifact)
    else:
        with artifact.open("rb") as file:
            report = scan_apk(file)
    if not report:
        raise ValueError("no arm64-v8a or x86_64 shared libraries found")
    found = {path for path, _ in report}
    missing = sorted(set(required) - found)
    if missing:
        raise ValueError(f"required native libraries missing: {', '.join(missing)}")
    return [message for _, message in report]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifact", type=Path, help="APK or bundletool .apks archive")
    parser.add_argument("--require-library", action="append", default=[], metavar="LIB/ABI/NAME.SO",
                        help="require this exact native entry in the APK or selected APK set (repeatable)")
    args = parser.parse_args()
    try:
        for line in scan(args.artifact, tuple(args.require_library)):
            print(line)
    except (OSError, ValueError, BadZipFile) as error:
        print(f"Android native alignment check failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

