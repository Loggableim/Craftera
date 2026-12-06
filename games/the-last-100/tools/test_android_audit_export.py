"""Exercise the audit export wrapper with a small stand-in exporter."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from zipfile import ZipFile

from test_android_repair_vulkan_manifest import fixture
from test_android_sign_qa import JDK, SDK, executable


EXPORT = Path(__file__).with_name("export-asset-audit.ps1")
POWERSHELL = shutil.which("powershell.exe")


@unittest.skipUnless(POWERSHELL, "requires Windows PowerShell")
class AuditExportTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.stage = self.root / "stage"
        self.imported = self.stage / ".godot/imported"
        self.imported.mkdir(parents=True)
        (self.stage / "assets").mkdir()
        self.fixture = self.imported / "texture.ctex"
        self.fixture.write_bytes(b"texture")
        self.profile = self.root / "profile"
        self.template = self.profile / "Godot/export_templates/4.7.1.stable/android_debug.apk"
        self.template.parent.mkdir(parents=True)
        self.template.write_bytes(b"template")
        self.preset = self.stage / "export_presets.cfg"
        self.original = (
            b'exclude_filter=""\r\npackage/unique_name="original"\r\n'
            b'package/name="Original"\r\npackage/signed=true\r\n'
            b'custom_template/debug=""\r\ngradle_build/use_gradle_build=false\r\nversion/code=2\r\n'
        )
        self.preset.write_bytes(self.original)
        self.archive = self.root / "fixture.zip"
        with ZipFile(self.archive, "w") as archive:
            for name in ("AndroidManifest.xml", "assets/project.binary", "assets/assets/audio/voice/cues.json"):
                archive.writestr(name, b"fixture")
        self.output = self.root / "audit.apk"
        self.manifest = self.root / "audit.apk.build-inputs.json"

    def run_export(self, mutation="", signing_args=()):
        stub = self.root / "fixture.ps1"
        stub.write_text(
            "if ($args[0] -eq '--version') { '4.7.1.stable.official.fixture'; return }\n"
            "Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'fixture.zip') "
            "-Destination $args[-1]\n"
            "[IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'effective.cfg'), "
            "[IO.File]::ReadAllBytes((Join-Path $args[2] 'export_presets.cfg')))\n"
            + mutation + "\n$global:LASTEXITCODE = 0\n",
            encoding="utf-8",
        )
        return subprocess.run(
            [POWERSHELL, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(EXPORT),
             "-StageProject", str(self.stage), "-EditorProfile", str(self.profile),
             "-GodotBin", str(stub), "-OutputApk", str(self.output), *map(str, signing_args)],
            capture_output=True, text=True, check=False,
        )

    def test_receipt_hashes_effective_preset_and_inputs(self):
        result = self.run_export()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(self.manifest.read_text(encoding="utf-8-sig"))
        digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
        self.assertEqual(receipt["apkSha256"].lower(), digest(self.output))
        self.assertEqual(receipt["presetVersionCode"], 2)
        self.assertEqual(receipt["androidTemplateSha256"].lower(), digest(self.template))
        inputs = receipt["stagedFilesSha256"]
        self.assertEqual(inputs["export_presets.cfg"].lower(), digest(self.root / "effective.cfg"))
        self.assertIn(b"scenes/rooms/props/workstation_visual_study.*", (self.root / "effective.cfg").read_bytes())
        self.assertEqual(inputs[".godot/imported/texture.ctex"].lower(), digest(self.fixture))
        self.assertEqual(self.preset.read_bytes(), self.original)

    def test_explicit_version_is_written_only_to_effective_preset_and_receipt(self):
        result = self.run_export(signing_args=("-VersionCode", "5"))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(b"version/code=5", (self.root / "effective.cfg").read_bytes())
        self.assertEqual(self.preset.read_bytes(), self.original)
        receipt = json.loads(self.manifest.read_text(encoding="utf-8-sig"))
        self.assertEqual(receipt["presetVersionCode"], 5)

    def test_changed_import_does_not_publish(self):
        result = self.run_export(
            "[IO.File]::WriteAllText((Join-Path $args[2] '.godot/imported/texture.ctex'), 'changed')"
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("texture.ctex", result.stdout + result.stderr)
        self.assertFalse(self.output.exists())
        self.assertFalse(self.manifest.exists())
        self.assertEqual(self.preset.read_bytes(), self.original)

    def test_held_import_from_checkout_does_not_publish_from_compact_stage(self):
        source = "assets/cinematics/ASSET_CINEMATIC_MAIN_MENU_HERO.jpg"
        self.assertTrue((EXPORT.parent.parent / "godot" / source).is_file())
        self.assertFalse((self.stage / source).exists())
        digest = hashlib.md5(f"res://{source}".encode(), usedforsecurity=False).hexdigest()
        payload = f"assets/.godot/imported/ASSET_CINEMATIC_MAIN_MENU_HERO.jpg-{digest}.ctex"
        with ZipFile(self.archive, "a") as archive:
            archive.writestr(payload, b"held derivative")

        result = self.run_export()

        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(f"{payload} <- {source}", result.stdout + result.stderr)
        self.assertFalse(self.output.exists())
        self.assertFalse(self.manifest.exists())
        self.assertEqual(self.preset.read_bytes(), self.original)

    def test_signing_failure_preserves_raw_pair(self):
        signed = self.root / "audit-signed.apk"
        result = self.run_export(signing_args=("-SignedOutputApk", signed, "-BuildTools", self.root,
                                               "-JdkBin", self.root, "-DebugKeystore", self.fixture,
                                               "-ExpectedCertSha256", "0" * 64))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Signing failed", result.stdout + result.stderr)
        self.assertEqual(self.output.read_bytes(), self.archive.read_bytes())
        self.assertTrue(self.manifest.exists())
        self.assertFalse(signed.exists())
        self.assertFalse(signed.with_suffix(".apk.signing.json").exists())
        self.assertEqual(self.preset.read_bytes(), self.original)
        self.assertFalse(list(self.root.glob(".audit-*")))

    @unittest.skipUnless(SDK and JDK, "requires Android SDK Build Tools and JDK")
    def test_signing_keeps_raw_receipt_and_publishes_separate_signed_receipt(self):
        signed = self.root / "audit-signed.apk"
        key = self.root / "debug.jks"
        keytool = executable(JDK, "keytool")
        key_args = ["-keystore", key, "-storepass", "android", "-alias", "androiddebugkey"]
        subprocess.run([keytool, "-genkeypair", *key_args, "-keypass", "android", "-storetype", "JKS",
                        "-dname", "CN=Ephemeral Export Fixture", "-keyalg", "RSA", "-keysize", "2048",
                        "-validity", "2"], check=True, capture_output=True)
        cert = subprocess.run([keytool, "-exportcert", *key_args], check=True, capture_output=True).stdout
        cert_sha = hashlib.sha256(cert).hexdigest()
        with ZipFile(self.archive, "w") as archive:
            archive.writestr("AndroidManifest.xml", fixture(correct=True, package="com.craftera.thelast100.assetaudit", version_code=5))
            for name in ("assets/project.binary", "assets/assets/audio/voice/cues.json"):
                archive.writestr(name, b"fixture")

        result = self.run_export(signing_args=("-VersionCode", "5", "-SignedOutputApk", signed, "-BuildTools", SDK,
                                               "-JdkBin", JDK, "-DebugKeystore", key,
                                               "-ExpectedCertSha256", cert_sha, "-NormalizeZipTimestamps"))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        raw_receipt = json.loads(self.manifest.read_text(encoding="utf-8-sig"))
        signed_receipt = json.loads(signed.with_suffix(".apk.signing.json").read_text(encoding="utf-8-sig"))
        self.assertEqual(signed_receipt["androidPackage"], "com.craftera.thelast100.assetaudit")
        self.assertEqual(signed_receipt["androidVersionCode"], 5)
        digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
        self.assertEqual(self.output.read_bytes(), self.archive.read_bytes())
        self.assertEqual(raw_receipt["apkSha256"], digest(self.output))
        self.assertNotIn("signerCertificateSha256", raw_receipt)
        self.assertEqual(signed_receipt["sourceApkSha256"], raw_receipt["apkSha256"])
        self.assertEqual(signed_receipt["sourceBuildInputsSha256"], digest(self.manifest))
        self.assertEqual(signed_receipt["apkSha256"], digest(signed))
        self.assertNotEqual(signed_receipt["apkSha256"], raw_receipt["apkSha256"])
        self.assertEqual(signed_receipt["signerCertificateSha256"], cert_sha)
        self.assertEqual(signed_receipt["vulkanPolicy"], "optional")
        self.assertEqual(signed_receipt["normalizedZipEntryDate"], "1980-01-01T00:00:00")
        self.assertEqual(self.preset.read_bytes(), self.original)
        self.assertFalse(list(self.root.glob(".audit-*")))


if __name__ == "__main__":
    unittest.main()

