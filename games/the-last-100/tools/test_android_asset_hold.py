"""Regression cases for APK and Android App Bundle asset checks."""

from hashlib import md5
from io import BytesIO
from pathlib import Path
from struct import pack
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile


AUDIT = Path(__file__).with_name("audit-android-assets.py")
CATALOG = "assets/assets/audio/voice/cues.json"
BUNDLE_HEADER = {"BundleConfig.pb", "base/manifest/AndroidManifest.xml"}
INSTALL_PACK = "assetPackInstallTime"
INSTALL_PACK_MANIFEST = f"{INSTALL_PACK}/manifest/AndroidManifest.xml"


class AndroidAssetHoldTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.project = self.root / "project"
        self.held_source = "assets/audio/voice/de/tutorial_crew.mp3"
        source = self.project / self.held_source
        source.parent.mkdir(parents=True)
        source.write_bytes(b"fixture")
        digest = md5(f"res://{self.held_source}".encode(), usedforsecurity=False).hexdigest()
        self.held_payload = f"assets/.godot/imported/tutorial_crew.mp3-{digest}.mp3str"

    def run_audit(self, filename, entries):
        archive = self.root / filename
        with ZipFile(archive, "w") as package:
            for name in entries:
                package.writestr(name, b"fixture")
        return subprocess.run(
            [sys.executable, str(AUDIT), str(archive), "--project", str(self.project)],
            check=False, capture_output=True, text=True,
        )

    def run_pck_audit(self, names, truncate=False):
        candidate = self.root / "game.pck"
        directory = bytearray(pack("<I", len(names)))
        payload = b"fixture"
        for name in names:
            raw = name.encode()
            field = raw + b"\x00" * ((-len(raw)) % 4)
            directory.extend(pack("<I", len(field)) + field)
            directory.extend(pack("<QQ16sI", 0, len(payload), md5(payload, usedforsecurity=False).digest(), 0))
        header = pack("<6I2Q", 0x43504447, 4, 4, 7, 1, 2, 112, 112 + len(payload))
        contents = header + bytes(112 - len(header)) + payload + directory
        candidate.write_bytes(contents[:-1] if truncate else contents)
        return subprocess.run(
            [sys.executable, str(AUDIT), str(candidate), "--project", str(self.project)],
            check=False, capture_output=True, text=True,
        )

    def test_pck_shares_asset_holds_including_imports(self):
        game_files = ["project.binary", CATALOG.removeprefix("assets/")]
        clean = self.run_pck_audit(game_files)
        self.assertEqual(clean.returncode, 0, clean.stdout + clean.stderr)
        leaked = self.run_pck_audit(game_files + [self.held_payload.removeprefix("assets/")])
        self.assertEqual(leaked.returncode, 1, leaked.stdout + leaked.stderr)
        self.assertIn(self.held_source, leaked.stdout)

    def test_pck_requires_project_and_rejects_truncated_directory(self):
        self.assertEqual(self.run_pck_audit(["project.binary"]).returncode, 2)
        self.assertEqual(self.run_pck_audit(["project.binary", CATALOG.removeprefix("assets/")], truncate=True).returncode, 2)

    def test_clean_apk_and_bundle_with_base_catalog_pass(self):
        apk = self.run_audit("game.apk", {"AndroidManifest.xml", "assets/project.binary", CATALOG})
        bundle = self.run_audit(
            "game.aab",
            {"BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/assets/project.binary", f"base/{CATALOG}"},
        )
        self.assertEqual(apk.returncode, 0, apk.stderr)
        self.assertEqual(bundle.returncode, 0, bundle.stderr)

    def test_rejects_unlinked_workstation_study_and_compiled_scene(self):
        study = "scenes/rooms/props/workstation_visual_study"
        exported_name = md5(f"res://{study}.tscn".encode(), usedforsecurity=False).hexdigest()
        compiled = f"assets/.godot/exported/133200997/export-{exported_name}-workstation_visual_study.scn"
        remap = f"assets/{study}.tscn.remap"
        script = f"assets/{study}.gdc"
        normal = {"AndroidManifest.xml", "assets/project.binary", CATALOG}
        for entry in (compiled, remap, script):
            with self.subTest(entry=entry):
                apk = self.run_audit("game.apk", normal | {entry})
                self.assertEqual(apk.returncode, 1, apk.stdout + apk.stderr)
                self.assertIn(entry, apk.stdout)
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {"base/assets/project.binary", f"base/{CATALOG}",
                             f"other_module/root/{compiled}"},
        )
        self.assertEqual(bundle.returncode, 1, bundle.stdout + bundle.stderr)

    def test_loot_review_preview_rejected_even_without_project_source(self):
        preview = "assets/loot/items/_atlases/loot-categories-preview.jpg"
        digest = md5(f"res://{preview}".encode(), usedforsecurity=False).hexdigest()
        compiled = f"assets/.godot/imported/loot-categories-preview.jpg-{digest}.ctex"
        normal = {"AndroidManifest.xml", "assets/project.binary", CATALOG}
        for entry in (f"assets/{preview}", f"assets/{preview}.import", compiled):
            with self.subTest(entry=entry):
                apk = self.run_audit("game.apk", normal | {entry})
                self.assertEqual(apk.returncode, 1, apk.stdout + apk.stderr)
                self.assertIn(entry, apk.stdout)
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {"base/assets/project.binary", f"base/{CATALOG}",
                             f"other_module/root/{compiled}"},
        )
        self.assertEqual(bundle.returncode, 1, bundle.stdout + bundle.stderr)
        self.assertIn(compiled, bundle.stdout)
        runtime_atlas = "assets/assets/loot/items/_atlases/tools.png.import"
        allowed = self.run_audit("normal-loot.apk", normal | {runtime_atlas})
        self.assertEqual(allowed.returncode, 0, allowed.stdout + allowed.stderr)

    def test_bundle_rejects_restricted_assets_outside_base(self):
        source_entry = f"voice_feature/assets/{self.held_source}"
        imported_entry = f"audio_pack/{self.held_payload}"
        bundle = self.run_audit(
            "game.aab",
            {"BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/assets/project.binary",
             f"base/{CATALOG}", source_entry, imported_entry},
        )
        self.assertEqual(bundle.returncode, 1, bundle.stderr)
        self.assertIn(source_entry, bundle.stdout)
        self.assertIn(imported_entry, bundle.stdout)

    def test_held_import_can_be_identified_without_the_original_source(self):
        source = self.project / self.held_source
        source.unlink()
        source.with_name(source.name + ".import").write_text("[remap]\n", encoding="utf-8")
        allowed_source = "assets/audio/tutorial_crew.mp3"
        digest = md5(f"res://{allowed_source}".encode(), usedforsecurity=False).hexdigest()
        allowed_payload = f"assets/.godot/imported/tutorial_crew.mp3-{digest}.mp3str"
        apk_files = {"AndroidManifest.xml", "assets/project.binary", CATALOG}
        allowed = self.run_audit("clean.apk", apk_files | {allowed_payload})
        self.assertEqual(allowed.returncode, 0, allowed.stderr)
        apk = self.run_audit("game.apk", apk_files | {self.held_payload})
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {"base/assets/project.binary", f"base/{CATALOG}",
                             f"voice_feature/root/{self.held_payload}"},
        )
        for result in (apk, bundle):
            self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
            self.assertIn(self.held_source, result.stdout)

    def test_bundle_requires_catalog_in_base_not_only_optional_assets(self):
        bundle = self.run_audit(
            "game.aab",
            {"BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/assets/project.binary",
             f"voice_feature/{CATALOG}"},
        )
        self.assertEqual(bundle.returncode, 2)

    def test_godot_install_time_pack_contains_the_project_and_catalog(self):
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {INSTALL_PACK_MANIFEST, f"{INSTALL_PACK}/assets/project.binary", f"{INSTALL_PACK}/{CATALOG}"},
        )
        self.assertEqual(bundle.returncode, 0, bundle.stderr)

    def test_godot_install_time_pack_rejects_restricted_assets(self):
        entries = BUNDLE_HEADER | {
            INSTALL_PACK_MANIFEST, f"{INSTALL_PACK}/assets/project.binary", f"{INSTALL_PACK}/{CATALOG}",
        }
        held = {f"{INSTALL_PACK}/{self.held_payload}", f"voice_feature/root/assets/{self.held_source}"}
        bundle = self.run_audit("game.aab", entries | held)
        self.assertEqual(bundle.returncode, 1, bundle.stderr)
        for entry in held:
            self.assertIn(entry, bundle.stdout)

    def test_bundle_requirements_cannot_be_split_across_modules(self):
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {INSTALL_PACK_MANIFEST, "base/assets/project.binary", f"{INSTALL_PACK}/{CATALOG}"},
        )
        self.assertEqual(bundle.returncode, 2)

    def test_install_time_pack_requires_a_module_manifest(self):
        bundle = self.run_audit(
            "game.aab",
            BUNDLE_HEADER | {f"{INSTALL_PACK}/assets/project.binary", f"{INSTALL_PACK}/{CATALOG}"},
        )
        self.assertEqual(bundle.returncode, 2)

    def run_apk_set_audit(self, splits, bundle=None):
        path = self.root / "game.apks"
        with ZipFile(path, "w") as package:
            package.writestr("toc.pb", b"fixture")
            for name, entries in splits.items():
                payload = BytesIO()
                with ZipFile(payload, "w") as apk:
                    apk.writestr("AndroidManifest.xml", b"fixture")
                    for entry in entries:
                        apk.writestr(entry, entries[entry] if isinstance(entries, dict) else b"fixture")
                package.writestr(name, payload.getvalue())
        target = [str(bundle), "--compare-apk-set", str(path)] if bundle else [str(path)]
        return subprocess.run(
            [sys.executable, str(AUDIT), *target, "--project", str(self.project)],
            check=False, capture_output=True, text=True,
        )

    def test_bundle_and_apk_set_compare_payload_bytes(self):
        bundle_entries = BUNDLE_HEADER | {INSTALL_PACK_MANIFEST, f"{INSTALL_PACK}/assets/project.binary",
                                          f"{INSTALL_PACK}/{CATALOG}"}
        self.assertEqual(self.run_audit("game.aab", bundle_entries).returncode, 0)
        splits = {"asset-slices/assetPackInstallTime-master.apk": {"assets/project.binary": b"fixture", CATALOG: b"fixture"}}
        matching = self.run_apk_set_audit(splits, self.root / "game.aab")
        self.assertEqual(matching.returncode, 0, matching.stdout + matching.stderr)
        self.assertIn("2 matching asset payloads", matching.stdout)

        splits["asset-slices/assetPackInstallTime-master.apk"][CATALOG] = b"different permitted catalog"
        self.assertEqual(self.run_apk_set_audit(splits).returncode, 0)
        different = self.run_apk_set_audit(splits, self.root / "game.aab")
        self.assertEqual(different.returncode, 1, different.stdout + different.stderr)
        self.assertIn(f"Different payload: {CATALOG}", different.stdout)

    def test_apk_set_accepts_godot_project_in_install_time_asset_slice(self):
        result = self.run_apk_set_audit({
            "splits/base-master.apk": set(),
            "asset-slices/assetPackInstallTime-master.apk": {"assets/project.binary", CATALOG},
        })
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_apk_set_checks_held_imports_and_sources_in_other_splits(self):
        result = self.run_apk_set_audit({
            "splits/base-master.apk": {"assets/project.binary", CATALOG},
            "asset-slices/audio-master.apk": {self.held_payload, f"assets/{self.held_source}"},
        })
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(f"asset-slices/audio-master.apk:{self.held_payload}", result.stdout)
        self.assertIn(f"asset-slices/audio-master.apk:assets/{self.held_source}", result.stdout)

    def test_apk_set_rejects_project_and_catalog_in_unrelated_members(self):
        result = self.run_apk_set_audit({
            "splits/base-master.apk": {"assets/project.binary"},
            "splits/optional-master.apk": {CATALOG},
        })
        self.assertEqual(result.returncode, 2)
        self.assertIn("together", result.stderr)


if __name__ == "__main__":
    unittest.main()
