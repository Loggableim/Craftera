#!/usr/bin/env python3
"""Sign and verify a local Android QA APK without a repaired archive on disk."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile
import zipfile


TOOLS = Path(__file__).resolve().parent
MANIFEST = "AndroidManifest.xml"
NORMALIZED_ZIP_TIMESTAMP = (1980, 1, 1, 0, 0, 0)


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def member_sha256(archive, name):
    with archive.open(name) as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def executable(directory, name):
    return directory / (name + (".exe" if os.name == "nt" else ""))


def sign_qa(source, target, sdk, jdk, key, expected_cert, vulkan, package=None, version_code=None,
            *, normalize_zip_timestamps=False):
    if target.exists():
        raise FileExistsError(target)
    if (package is None) != (version_code is None):
        raise ValueError("Supply both the expected package and versionCode")
    if normalize_zip_timestamps and vulkan != "optional":
        raise ValueError("ZIP timestamp normalization requires the optional Vulkan repair path")
    zip_timestamp = NORMALIZED_ZIP_TIMESTAMP if normalize_zip_timestamps else None
    if not re.fullmatch(r"[a-fA-F0-9]{64}", expected_cert):
        raise ValueError("Expected a SHA-256 certificate fingerprint in hex")
    java = executable(jdk, "java")
    aapt2 = executable(sdk, "aapt2")
    zipalign = executable(sdk, "zipalign")
    apksig = sdk / "lib" / "apksigner.jar"
    repair = runpy.run_path(str(TOOLS / "repair-android-vulkan-manifest.py"))

    def audit_features(apk):
        command = [sys.executable, "-B", TOOLS / "audit-android-features.py", "--aapt2", aapt2,
                   "--expect-vulkan", vulkan, apk]
        if package is not None:
            command.extend(["--expect-package", package, "--expect-version-code", str(version_code)])
        lines = subprocess.check_output(command, text=True).splitlines()
        return [line for line in lines if not line.startswith("Manifest identity: ")]

    source_hash = sha256(source)
    with tempfile.TemporaryDirectory(prefix="android-qa-", dir=target.parent) as temp:
        candidate = Path(temp) / "signed.apk"
        # JDK source-file mode compiles the small bridge in memory.
        signer = [java, "--class-path", apksig, TOOLS / "SignAndroidQa.java", key, candidate]
        if vulkan == "optional":
            with io.BytesIO() as data:
                repair["write_repaired_apk"](source, data, zip_timestamp=zip_timestamp)
                with zipfile.ZipFile(data) as archive:
                    manifest_hash = member_sha256(archive, MANIFEST)
                with data.getbuffer() as payload:
                    signing_input_hash = hashlib.sha256(payload).hexdigest()
                    subprocess.run(signer, input=payload, check=True)
        else:
            with source.open("rb") as physical, zipfile.ZipFile(physical) as archive:
                repair["validate_unsigned_apk"](physical, archive)
                manifest_hash = member_sha256(archive, MANIFEST)
            audit_features(source)
            signing_input_hash = source_hash
            with source.open("rb") as data:
                subprocess.run(signer, stdin=data, check=True)
        if sha256(source) != source_hash:
            raise ValueError("Source APK changed during signing")

        verification = subprocess.check_output(
            [java, "-jar", apksig, "verify", "--verbose", "--print-certs", candidate], text=True,
        )
        certs = re.findall(r"^Signer #[0-9]+ certificate SHA-256 digest: ([0-9a-f]{64})$",
                           verification, re.M | re.I)
        if [cert.lower() for cert in certs] != [expected_cert.lower()]:
            raise ValueError("Signer certificate digest does not match the expected debug certificate")
        if not all(re.search(rf"^Verified using v{scheme} scheme .*: true$", verification, re.M)
                   for scheme in (2, 3)):
            raise ValueError("Expected both APK Signature Scheme v2 and v3")
        subprocess.run([zipalign, "-c", "-P", "16", "4", candidate], check=True)
        features = audit_features(candidate)
        with zipfile.ZipFile(candidate) as archive:
            if member_sha256(archive, MANIFEST) != manifest_hash:
                raise ValueError("Signing changed AndroidManifest.xml")
        proof = {
            "sourceApkSha256": source_hash,
            "signingInputApkSha256": signing_input_hash,
            "androidManifestSha256": manifest_hash,
            "apkSha256": sha256(candidate),
            "apkBytes": candidate.stat().st_size,
            "signerCertificateSha256": certs[0].lower(),
            "signatureSchemes": [2, 3],
            "zipalign16KiB": True,
            "vulkanPolicy": vulkan,
            "vulkan": features,
            "sdkSha256": {tool.name: sha256(tool) for tool in (apksig, aapt2, zipalign)},
        }
        if normalize_zip_timestamps:
            proof["normalizedZipEntryDate"] = "1980-01-01T00:00:00"
        if package is not None:
            proof.update(androidPackage=package, androidVersionCode=version_code)
        os.link(candidate, target)
        return proof


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-tools", type=Path, required=True)
    parser.add_argument("--jdk-bin", type=Path, required=True)
    parser.add_argument("--debug-keystore", type=Path, required=True)
    parser.add_argument("--expected-cert-sha256", required=True)
    parser.add_argument("--expect-vulkan", choices=("optional", "absent"), required=True)
    parser.add_argument("--normalize-zip-timestamps", action="store_true",
                        help="Fix ZIP entry dates for reproducible optional-Vulkan QA signing")
    parser.add_argument("--expect-package")
    parser.add_argument("--expect-version-code", type=int)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    try:
        proof = sign_qa(args.source, args.target, args.build_tools, args.jdk_bin,
                        args.debug_keystore, args.expected_cert_sha256, args.expect_vulkan,
                        args.expect_package, args.expect_version_code,
                        normalize_zip_timestamps=args.normalize_zip_timestamps)
    except (ValueError, OSError, subprocess.CalledProcessError, zipfile.BadZipFile, zipfile.LargeZipFile) as error:
        parser.exit(1, f"Android QA signing failed: {error}\n")
    print(json.dumps(proof, indent=2))


if __name__ == "__main__":
    main()
