#!/usr/bin/env python3
"""Check the typed Vulkan declarations in an APK using Android SDK aapt2."""

import argparse
from pathlib import Path
import re
import subprocess
import sys


ANDROID_NS = "http://schemas.android.com/apk/res/android:"
VULKAN = {"android.hardware.vulkan.level", "android.hardware.vulkan.version"}
FEATURE_ATTRIBUTE_IDS = {
    "name": "0x01010003",
    "required": "0x0101028e",
    "version": "0x01010519",
}


def vulkan_features(tree: str) -> dict[str, bool]:
    """Read the typed values from aapt2 dump xmltree output."""
    found = {}
    root_seen = False
    attributes = {}

    def record_feature(values):
        _, name_value = values.get("name", ("", ""))
        name = name_value.split('"')[1:2]
        if not name or name[0] not in VULKAN:
            return
        feature = name[0]
        if feature in found:
            raise ValueError(f"{feature}: duplicate uses-feature declaration")
        for attribute, resource_id in FEATURE_ATTRIBUTE_IDS.items():
            if attribute in values and values[attribute][0] != resource_id:
                raise ValueError(f"{feature}: android:{attribute} must use Android resource ID {resource_id}")
        _, required = values.get("required", ("", ""))
        if required not in {"true", "false"}:
            raise ValueError(f"{feature}: android:required is not an explicit binary boolean")
        _, version = values.get("version", ("", ""))
        if not re.fullmatch(r"[0-9]+|0x[0-9a-fA-F]+", version):
            raise ValueError(f"{feature}: android:version is not a binary integer")
        found[feature] = required == "true"

    in_feature = False
    for line in tree.splitlines():
        content = line.lstrip()
        if content.startswith("E: "):
            if in_feature:
                record_feature(attributes)
            element = content.split()[1]
            root_seen |= element == "manifest"
            in_feature = element == "uses-feature"
            attributes = {}
        elif in_feature and content.startswith(f"A: {ANDROID_NS}"):
            key, _, value = content[len("A: ") + len(ANDROID_NS):].partition("=")
            attribute, _, resource_id = key.partition("(")
            attributes[attribute] = (resource_id.removesuffix(")").lower(), value)
    if in_feature:
        record_feature(attributes)
    if not root_seen:
        raise ValueError("aapt2 output does not contain an Android manifest")
    return found


def manifest_identity(tree: str) -> tuple[str, int]:
    """Read only the root manifest's package and typed versionCode."""
    root_started = False
    package = None
    code = None
    for line in tree.splitlines():
        content = line.lstrip()
        if content.startswith("E: "):
            if root_started:
                break
            root_started = content.split()[1] == "manifest"
        elif root_started and content.startswith("A: package="):
            match = re.fullmatch(r'A: package="([^"]+)"(?: \(Raw: "[^"]+"\))?', content)
            if package is not None or not match:
                raise ValueError("Invalid or duplicate manifest package")
            package = match.group(1)
        elif root_started and content.startswith(f"A: {ANDROID_NS}versionCode"):
            match = re.fullmatch(rf"A: {re.escape(ANDROID_NS)}versionCode\(0x0101021[bB]\)=(0x[0-9a-fA-F]+|[0-9]+)", content)
            if code is not None or not match:
                raise ValueError("Invalid or duplicate typed manifest versionCode")
            value = match.group(1)
            code = int(value, 16 if value.startswith("0x") else 10)
    if package is None or code is None or not 1 <= code <= 2147483647:
        raise ValueError("Missing or invalid package or versionCode in Android manifest")
    return package, code


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aapt2", default="aapt2", help="Path to the Android SDK aapt2 executable")
    parser.add_argument("--expect-vulkan", choices=("optional", "absent"),
                        help="Check the intended renderer policy on this APK")
    parser.add_argument("--expect-package")
    parser.add_argument("--expect-version-code", type=int)
    parser.add_argument("apk", type=Path)
    args = parser.parse_args()
    try:
        inspection = subprocess.run(
            [args.aapt2, "dump", "xmltree", str(args.apk), "--file", "AndroidManifest.xml"],
            capture_output=True, text=True, check=True,
        )
        features = vulkan_features(inspection.stdout)
        identity = None
        if args.expect_package is not None or args.expect_version_code is not None:
            identity = manifest_identity(inspection.stdout)
            package, code = identity
            if args.expect_package is not None and package != args.expect_package:
                raise ValueError(f"Expected package {args.expect_package}, found {package}")
            if args.expect_version_code is not None and code != args.expect_version_code:
                raise ValueError(f"Expected versionCode {args.expect_version_code}, found {code}")
        if args.expect_vulkan == "absent" and features:
            raise ValueError("Expected no Vulkan declarations")
        if args.expect_vulkan == "optional" and features != dict.fromkeys(VULKAN, False):
            raise ValueError("Expected both Vulkan declarations with typed required=false")
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Android manifest check failed: {error}", file=sys.stderr)
        return 1
    for feature, required in sorted(features.items()):
        print(f"{feature}: {'required' if required else 'optional'}")
    if not features:
        print("No Vulkan features declared")
    if identity is not None:
        print(f"Manifest identity: {identity[0]} versionCode={identity[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

