#!/usr/bin/env python3
"""Repair the Godot direct-export Vulkan declarations in a separate unsigned APK."""

import argparse
import copy
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import zipfile


MANIFEST = "AndroidManifest.xml"
ALIGNMENT_EXTRA_ID = 0xD935
ANDROID_NS = "http://schemas.android.com/apk/res/android"
FEATURE_IDS = {"name": 0x01010003, "required": 0x0101028E, "version": 0x01010519}
VERSIONS = {
    "android.hardware.vulkan.level": ("1", 0x10, 1),
    "android.hardware.vulkan.version": ("0x401000", 0x11, 0x401000),
}
NO_STRING = 0xFFFFFFFF
ATTRIBUTE = struct.Struct("<IIIHBBI")


def read_strings(chunk):
    count, style_count, flags, data_start, styles_start = struct.unpack_from("<5I", chunk, 8)
    if style_count or styles_start or flags & ~0x101 or not 28 + 4 * count <= data_start <= len(chunk):
        raise ValueError("Unsupported AXML string pool")
    strings = []
    for (offset,) in struct.iter_unpack("<I", chunk[28:28 + count * 4]):
        index = data_start + offset
        if flags & 0x100:
            length = chunk[index]
            index += 2 if length & 0x80 else 1  # UTF-16 code unit count.
            length = chunk[index]
            index += 1
            if length & 0x80:
                length = ((length & 0x7F) << 8) | chunk[index]
                index += 1
            end, terminator, encoding = index + length, b"\0", "utf-8"
        else:
            (length,) = struct.unpack_from("<H", chunk, index)
            index += 2
            if length & 0x8000:
                length = ((length & 0x7FFF) << 16) | struct.unpack_from("<H", chunk, index)[0]
                index += 2
            end, terminator, encoding = index + 2 * length, b"\0\0", "utf-16le"
        if chunk[end:end + len(terminator)] != terminator:
            raise ValueError("Unterminated AXML string")
        strings.append(chunk[index:end].decode(encoding))
    return strings


def repair_manifest(manifest):
    """Return original bytes for typed declarations or repair the known direct-export shape."""
    try:
        return _repair_manifest(manifest)
    except (IndexError, struct.error, UnicodeError) as error:
        raise ValueError("Malformed AXML data") from error


def _repair_manifest(manifest):
    if struct.unpack_from("<HHI", manifest) != (3, 8, len(manifest)):
        raise ValueError("Unexpected AXML file header")
    chunks = []
    position = 8
    layouts = {1: 28, 0x180: 8, 0x100: 16, 0x101: 16, 0x102: 16, 0x103: 16}
    while position < len(manifest):
        kind, header, size = struct.unpack_from("<HHI", manifest, position)
        if layouts.get(kind) != header or size < header or size % 4 or position + size > len(manifest):
            raise ValueError(f"Unexpected AXML chunk 0x{kind:04x}")
        chunks.append((kind, bytearray(manifest[position:position + size])))
        position += size
    if [kind for kind, _ in chunks[:2]] != [1, 0x180] or any(kind < 0x100 or kind == 0x180 for kind, _ in chunks[2:]):
        raise ValueError("Expected one string pool and one resource map before XML nodes")

    strings = read_strings(chunks[0][1])
    ids = [value for (value,) in struct.iter_unpack("<I", chunks[1][1][8:])]
    if len(ids) > len(strings):
        raise ValueError("AXML resource map exceeds string pool")
    elements, version_uses, features = [], [], {}
    for kind, chunk in chunks[2:]:
        if kind != 0x102:
            if len(chunk) != 24:
                raise ValueError(f"Unexpected AXML node size for 0x{kind:04x}")
            if kind == 0x103:
                if not elements or elements.pop() != struct.unpack_from("<II", chunk, 16):
                    raise ValueError("Unbalanced AXML elements")
            continue
        namespace, element, start, width, count = struct.unpack_from("<IIHHH", chunk, 16)
        if start != 20 or width != ATTRIBUTE.size or len(chunk) != 36 + count * width:
            raise ValueError("Unexpected AXML attribute layout")
        direct_feature = (len(elements) == 1 and strings[elements[0][1]] == "manifest"
                          and namespace == NO_STRING and strings[element] == "uses-feature")
        elements.append((namespace, element))
        attributes = {}
        for offset in range(36, len(chunk), width):
            attr = ATTRIBUTE.unpack_from(chunk, offset)
            ns, name, *_ = attr
            label = strings[name]
            if label == "version":
                version_uses.append((chunk, offset, name))
            if direct_feature and ns != NO_STRING and strings[ns] == ANDROID_NS:
                if label in attributes:
                    raise ValueError(f"Duplicate android:{label} on uses-feature")
                attributes[label] = (offset, attr)
        name_attr = attributes.get("name")
        if not name_attr or name_attr[1][5] != 3:
            continue
        feature = strings[name_attr[1][6]]
        if feature in VERSIONS:
            if feature in features or set(attributes) != FEATURE_IDS.keys():
                raise ValueError(f"Unexpected attributes for {feature}")
            features[feature] = (chunk, attributes)
    if elements or features.keys() != VERSIONS.keys():
        raise ValueError("Expected both Vulkan features on the manifest root")

    plans, version_index = [], None
    for feature, (chunk, attributes) in features.items():
        raw_version, int_type, number = VERSIONS[feature]
        for label, (offset, (ns, name, raw, size, padding, kind, value)) in attributes.items():
            resource_id = ids[name] if name < len(ids) else 0
            if (size, padding) != (8, 0):
                raise ValueError(f"{feature}: invalid android:{label} value header")
            if label == "name":
                if resource_id != FEATURE_IDS[label] or (raw != NO_STRING and raw != value):
                    raise ValueError(f"{feature}: unexpected android:name")
                continue
            if label == "version":
                if version_index is not None and version_index != name:
                    raise ValueError("Vulkan declarations use different version map indices")
                version_index = name
            typed = (0x12, 0) if label == "required" else (int_type, number)
            is_typed = ((kind, value) == typed or (label == "version" and kind in (0x10, 0x11)
                                                   and value == number))
            literal = "false" if label == "required" else raw_version
            if resource_id == FEATURE_IDS[label] and is_typed and (raw == NO_STRING or strings[raw] == literal):
                continue
            expected_id = FEATURE_IDS[label] if label == "required" else 0
            if resource_id != expected_id or kind != 3 or raw != value or strings[value] != literal:
                raise ValueError(f"{feature}: unexpected android:{label} resource ID or value")
            plans.append((chunk, offset, (ns, name, NO_STRING, 8, 0, *typed)))

    if not plans:
        return manifest
    if (len(plans) != 4 or version_index < len(ids)
            or sum(name == version_index for _, _, name in version_uses) != 2):
        raise ValueError("Unexpected mixed Vulkan types or a shared version map index")
    ids.extend([0] * (version_index - len(ids)))
    ids.append(FEATURE_IDS["version"])
    size = 8 + 4 * len(ids)
    chunks[1] = (0x180, struct.pack(f"<HHI{len(ids)}I", 0x180, 8, size, *ids))
    for chunk, offset, fields in plans:
        ATTRIBUTE.pack_into(chunk, offset, *fields)
    body = b"".join(chunk for _, chunk in chunks)
    return struct.pack("<HHI", 3, 8, 8 + len(body)) + body


def align_stored_entry(entry, header_offset):
    if entry.compress_type != zipfile.ZIP_STORED:
        return

    original_extra = entry.extra
    fields = bytearray()
    offset = 0
    while offset < len(original_extra):
        if offset + 4 > len(original_extra):
            raise ValueError(f"Malformed ZIP extra field for {entry.filename}")
        field_id, length = struct.unpack_from("<HH", original_extra, offset)
        end = offset + 4 + length
        if end > len(original_extra):
            raise ValueError(f"Malformed ZIP extra field for {entry.filename}")
        if field_id != ALIGNMENT_EXTRA_ID:
            fields += original_extra[offset:end]
        offset = end
    entry.extra = bytes(fields)

    alignment = 16 * 1024 if entry.filename.lower().endswith(".so") else 4
    data_offset = header_offset + len(entry.FileHeader(zip64=False))
    if data_offset % alignment:
        # Android's alignment extra is a four-byte field header and a uint16 alignment.
        padding = -(data_offset + 6) % alignment
        if len(entry.extra) + 6 + padding > 0xFFFF:
            raise ValueError(f"ZIP alignment extra field would exceed its limit for {entry.filename}")
        entry.extra += struct.pack("<HHH", ALIGNMENT_EXTRA_ID, 2 + padding, alignment) + bytes(padding)


def validate_unsigned_apk(physical, archive):
    physical.seek(max(0, archive.start_dir - 16))
    signing_block = physical.read(16) == b"APK Sig Block 42"
    names = archive.namelist()
    if signing_block or any(re.fullmatch(r"META-INF/(?:[^/]+\.(?:SF|RSA|DSA|EC)|SIG-[^/]+)", name, re.I)
                            for name in names):
        raise ValueError("Use the unsigned APK produced by the direct export")
    if len(set(names)) != len(names) or MANIFEST not in names:
        raise ValueError("Expected an APK with unique entries and a manifest")


def write_repaired_apk(source, output_stream, *, zip_timestamp=None):
    """Write from an unsigned APK path to an empty, seekable binary stream.

    The caller owns the stream, which remains open at EOF on success.
    The caller must discard any partial output on error and arrange external verification.
    """
    if not output_stream.writable() or not output_stream.seekable() or output_stream.seek(0, os.SEEK_END):
        raise ValueError("APK output must be an empty, seekable, writable binary stream")
    with Path(source).open("rb") as physical, zipfile.ZipFile(physical) as original:
        validate_unsigned_apk(physical, original)
        manifest = repair_manifest(original.read(MANIFEST))
        # Classic ZIP prevents zipfile from adding another local extra field for ZIP64.
        with zipfile.ZipFile(output_stream, "w", allowZip64=False) as archive:
            archive.comment = original.comment
            for entry in original.infolist():
                output_entry = copy.copy(entry)
                if zip_timestamp is not None:
                    output_entry.date_time = zip_timestamp
                align_stored_entry(output_entry, output_stream.tell())
                if entry.filename == MANIFEST:
                    archive.writestr(output_entry, manifest)
                else:
                    with original.open(entry) as reader, archive.open(output_entry, "w") as writer:
                        shutil.copyfileobj(reader, writer)


def repair_apk(source, target, zipalign):
    if target.exists():
        raise FileExistsError(target)
    with tempfile.TemporaryDirectory(prefix="vulkan-axml-", dir=target.parent) as temp:
        aligned = Path(temp) / "aligned.apk"
        with aligned.open("w+b") as output:
            write_repaired_apk(source, output)
        subprocess.run([str(zipalign), "-c", "-P", "16", "4", str(aligned)], check=True)
        os.link(aligned, target)  # Atomic publication that also refuses to overwrite a race winner.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zipalign", default="zipalign", type=Path)
    parser.add_argument("source", type=Path, help="existing unsigned APK")
    parser.add_argument("target", type=Path, help="new APK path on a filesystem that supports hard links")
    args = parser.parse_args()
    try:
        repair_apk(args.source, args.target, args.zipalign)
    except (ValueError, OSError, subprocess.CalledProcessError, zipfile.BadZipFile, zipfile.LargeZipFile) as error:
        parser.exit(1, f"Vulkan manifest repair failed: {error}\n")
    print(args.target)


if __name__ == "__main__":
    main()
