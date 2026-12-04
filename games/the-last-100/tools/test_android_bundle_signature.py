"""Exercise the upload verifier using real JDK signatures and a temporary test key."""

import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from zipfile import ZipFile


JDK = os.environ.get("TEST_ANDROID_JDK_BIN")
VERIFY = Path(__file__).with_name("VerifyAndroidBundle.java")


@unittest.skipUnless(JDK, "set TEST_ANDROID_JDK_BIN")
class AndroidBundleSignatureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = tempfile.TemporaryDirectory()
        cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name)
        cls.unsigned = cls.root / "unsigned.aab"
        with ZipFile(cls.unsigned, "w") as archive:
            archive.writestr("BundleConfig.pb", b"config")
            archive.writestr("base/manifest/AndroidManifest.xml", b"manifest")
            archive.writestr("base/assets/project.binary", b"godot fixture")

        def jdk(tool, *args):
            binary = Path(JDK) / (tool + (".exe" if os.name == "nt" else ""))
            return subprocess.run([binary, *args], check=True, capture_output=True, timeout=30).stdout

        credentials = ("-keystore", str(cls.root / "test.p12"), "-storepass", "test-fixture", "-alias", "fixture")
        jdk("keytool", "-genkeypair", "-keyalg", "EC", "-dname", "CN=Bundle signature fixture", "-validity", "7", *credentials)
        cls.pin = hashlib.sha256(jdk("keytool", "-exportcert", *credentials)).hexdigest()
        cls.signed = cls.root / "signed.aab"
        jdk("jarsigner", *credentials[:-2], "-signedjar", cls.signed, cls.unsigned, "fixture")

    def verify(self, path, pin=None):
        java = Path(JDK) / ("java.exe" if os.name == "nt" else "java")
        return subprocess.run([java, VERIFY, path, self.pin if pin is None else pin],
                              capture_output=True, text=True, timeout=30)

    def test_requires_matching_signer(self):
        accepted = self.verify(self.signed)
        self.assertEqual(accepted.returncode, 0, accepted.stdout + accepted.stderr)
        self.assertIn(self.pin, accepted.stdout)
        self.assertIn(hashlib.sha256(self.signed.read_bytes()).hexdigest(), accepted.stdout)
        self.assertEqual(self.verify(self.signed, "0" * 64).returncode, 1)
        self.assertEqual(self.verify(self.unsigned).returncode, 1)

    def test_rejects_unsigned_and_changed_payloads(self):
        appended = self.root / "appended.aab"
        appended.write_bytes(self.signed.read_bytes())
        with ZipFile(appended, "a") as archive:
            archive.writestr("META-INF/unsigned-info.json", b"{}")
        unexpected = self.verify(appended)
        self.assertEqual(unexpected.returncode, 1)
        self.assertIn("Unsigned entry: META-INF/unsigned-info.json", unexpected.stderr)

        altered = self.root / "altered.aab"
        with ZipFile(self.signed) as source, ZipFile(altered, "w") as target:
            for entry in source.infolist():
                data = source.read(entry)
                if entry.filename == "base/assets/project.binary":
                    data = b"changed"
                target.writestr(entry, data)
        self.assertEqual(self.verify(altered).returncode, 1)


if __name__ == "__main__":
    unittest.main()
