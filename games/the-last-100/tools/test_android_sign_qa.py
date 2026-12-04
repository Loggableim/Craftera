import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

from test_android_repair_vulkan_manifest import fixture


TOOLS = Path(__file__).resolve().parent
SDK = os.environ.get("TEST_ANDROID_BUILD_TOOLS")
JDK = os.environ.get("TEST_ANDROID_JDK_BIN")


def executable(directory, name):
    return Path(directory) / (name + (".exe" if os.name == "nt" else ""))


@unittest.skipUnless(SDK and JDK, "set TEST_ANDROID_BUILD_TOOLS and TEST_ANDROID_JDK_BIN")
class AndroidQaSignerTest(unittest.TestCase):
    def test_signed_fixture_and_wrong_certificate(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, target, key = (root / name for name in ("input.apk", "signed.apk", "debug.jks"))
            keytool = executable(JDK, "keytool")
            key_args = ["-keystore", key, "-storepass", "android", "-alias", "androiddebugkey"]
            subprocess.run([keytool, "-genkeypair", *key_args, "-keypass", "android", "-storetype", "JKS",
                            "-dname", "CN=Ephemeral QA Fixture", "-keyalg", "RSA", "-keysize", "2048",
                            "-validity", "2"], check=True, capture_output=True)
            certificate = subprocess.run([keytool, "-exportcert", *key_args], check=True, capture_output=True).stdout
            fingerprint = hashlib.sha256(certificate).hexdigest()

            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr("AndroidManifest.xml", fixture())
                archive.writestr("lib/arm64-v8a/libfixture.so", b"stored native fixture")
            signer = [sys.executable, "-B", TOOLS / "sign-android-qa.py", "--build-tools", SDK,
                      "--jdk-bin", JDK, "--debug-keystore", key]
            command = [*signer, "--expect-vulkan", "optional", source, target, "--expected-cert-sha256"]
            rejected = subprocess.run([*command, "0" * 64], capture_output=True, text=True)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn("certificate digest does not match", rejected.stderr)
            self.assertFalse(target.exists())
            self.assertEqual(list(root.glob("*.apk")), [source])

            accepted = subprocess.run([*command, fingerprint], capture_output=True, text=True)
            self.assertEqual(accepted.returncode, 0, accepted.stderr)
            proof = json.loads(accepted.stdout)
            self.assertEqual(proof["signerCertificateSha256"], fingerprint)
            self.assertEqual(proof["sourceApkSha256"], hashlib.sha256(source.read_bytes()).hexdigest())
            self.assertEqual(proof["apkSha256"], hashlib.sha256(target.read_bytes()).hexdigest())
            self.assertEqual(proof["androidManifestSha256"], hashlib.sha256(fixture(correct=True)).hexdigest())
            self.assertEqual(proof["apkBytes"], target.stat().st_size)
            self.assertEqual(proof["signatureSchemes"], [2, 3])
            subprocess.run([executable(SDK, "zipalign"), "-c", "-P", "16", "4", target], check=True)
            subprocess.run([sys.executable, "-B", TOOLS / "audit-android-features.py", "--aapt2",
                            executable(SDK, "aapt2"), "--expect-vulkan", "optional", target],
                           check=True, capture_output=True)
            with zipfile.ZipFile(target) as signed:
                self.assertEqual(signed.read("lib/arm64-v8a/libfixture.so"), b"stored native fixture")
            self.check_signed_split_set(root, target, source, fingerprint)

            zip_inputs = []
            for year in (2023, 2026):
                raw = root / f"dated-{year}.apk"
                with zipfile.ZipFile(raw, "w") as archive:
                    archive.writestr(zipfile.ZipInfo("AndroidManifest.xml", (year, 6, 2, 1, 0, 0)), fixture())
                    archive.writestr(zipfile.ZipInfo("lib/arm64-v8a/libfixture.so", (year, 6, 2, 1, 0, 0)),
                                     b"stored native fixture")
                dated_target = root / f"normalized-{year}.apk"
                normalized = subprocess.run(
                    [*signer, "--expect-vulkan", "optional", "--normalize-zip-timestamps",
                     "--expected-cert-sha256", fingerprint, raw, dated_target],
                    capture_output=True, text=True,
                )
                self.assertEqual(normalized.returncode, 0, normalized.stderr)
                receipt = json.loads(normalized.stdout)
                self.assertEqual(receipt["normalizedZipEntryDate"], "1980-01-01T00:00:00")
                self.assertEqual(receipt["sourceApkSha256"], hashlib.sha256(raw.read_bytes()).hexdigest())
                with zipfile.ZipFile(dated_target) as archive:
                    self.assertEqual({entry.date_time for entry in archive.infolist()}, {(1980, 1, 1, 0, 0, 0)})
                    self.assertEqual(archive.read("lib/arm64-v8a/libfixture.so"), b"stored native fixture")
                zip_inputs.append((receipt, dated_target.read_bytes()))
            self.assertNotEqual(zip_inputs[0][0]["sourceApkSha256"], zip_inputs[1][0]["sourceApkSha256"])
            self.assertEqual(zip_inputs[0][0]["signingInputApkSha256"], zip_inputs[1][0]["signingInputApkSha256"])
            self.assertEqual(zip_inputs[0][1], zip_inputs[1][1])

            compat_source, compat_target = root / "compat.apk", root / "compat-signed.apk"
            compat_manifest = fixture(include_vulkan=False)
            with zipfile.ZipFile(compat_source, "w") as archive:
                archive.writestr("AndroidManifest.xml", compat_manifest, compress_type=zipfile.ZIP_DEFLATED)
            compatibility = subprocess.run(
                [*signer, "--expect-vulkan", "absent", compat_source, compat_target,
                 "--expected-cert-sha256", fingerprint], capture_output=True, text=True,
            )
            self.assertEqual(compatibility.returncode, 0, compatibility.stderr)
            proof = json.loads(compatibility.stdout)
            self.assertEqual(proof["sourceApkSha256"], proof["signingInputApkSha256"])
            self.assertEqual(proof["vulkan"], ["No Vulkan features declared"])
            with zipfile.ZipFile(compat_target) as signed:
                self.assertEqual(signed.read("AndroidManifest.xml"), compat_manifest)

    def check_signed_split_set(self, root, signed, unsigned, fingerprint):
        sdk_jar = Path(SDK) / "lib" / "apksigner.jar"
        command = [executable(JDK, "java"), "--class-path", sdk_jar, TOOLS / "VerifyAndroidApkSet.java"]
        status = root / "split-fixture.apks"

        def verify(asset_slice, pin):
            with zipfile.ZipFile(status, "w") as archive:
                archive.writestr("toc.pb", b"fixture")
                archive.write(signed, "splits/base-master.apk")
                archive.write(asset_slice, "asset-slices/assetPackInstallTime-master.apk")
            return subprocess.run([*command, status, pin], capture_output=True, text=True, timeout=30)

        matching = verify(signed, fingerprint)
        self.assertEqual(matching.returncode, 0, matching.stdout + matching.stderr)
        self.assertIn("Verified 2 APK members", matching.stdout)
        self.assertIn(fingerprint, matching.stdout)
        wrong = verify(signed, "0" * 64)
        self.assertEqual(wrong.returncode, 1)
        self.assertIn("App-signing certificate does not match", wrong.stderr)
        unsafe_slice = verify(unsigned, fingerprint)
        self.assertEqual(unsafe_slice.returncode, 1)
        self.assertIn("asset-slices/assetPackInstallTime-master.apk", unsafe_slice.stderr)
