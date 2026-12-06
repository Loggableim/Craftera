"""Exercise the platform attribute IDs reported by Android SDK aapt2."""

from pathlib import Path
import runpy
import unittest


vulkan_features = runpy.run_path(
    str(Path(__file__).with_name("audit-android-features.py"))
)["vulkan_features"]

TYPED_FEATURE = """
E: manifest (line=1)
  E: uses-feature (line=2)
    A: http://schemas.android.com/apk/res/android:name(0x01010003)="android.hardware.vulkan.level"
    A: http://schemas.android.com/apk/res/android:required(0x0101028e)=false
    A: http://schemas.android.com/apk/res/android:version(0x01010519)=1
"""


class AndroidFeatureAuditTest(unittest.TestCase):
    def test_reads_platform_feature_attributes(self):
        self.assertEqual(vulkan_features(TYPED_FEATURE), {"android.hardware.vulkan.level": False})

    def test_rejects_missing_or_wrong_platform_attribute_ids(self):
        for attribute, resource_id in (
            ("name", "(0x01010003)"),
            ("required", "(0x0101028e)"),
            ("version", "(0x01010519)"),
        ):
            for replacement in ("", "(0x7f010001)"):
                with self.subTest(attribute=attribute, replacement=replacement):
                    with self.assertRaisesRegex(ValueError, f"android:{attribute}.*resource ID"):
                        vulkan_features(TYPED_FEATURE.replace(resource_id, replacement))
