#!/usr/bin/env python3
"""Check a Godot Android archive or standalone PCK against the game's asset holds."""

import argparse
from collections.abc import Iterable
from fnmatch import fnmatchcase
from hashlib import file_digest, md5
from pathlib import Path
from struct import unpack
from zipfile import BadZipFile, ZipFile


WORKSTATION_STUDY = "scenes/rooms/props/workstation_visual_study"
LOOT_REVIEW_PREVIEW = "assets/loot/items/_atlases/loot-categories-preview.jpg"
STUDY_SCENE_PATH_HASH = md5(f"res://{WORKSTATION_STUDY}.tscn".encode(), usedforsecurity=False).hexdigest()
STUDY_EXPORTED_SCENE = f"export-{STUDY_SCENE_PATH_HASH}-workstation_visual_study.scn"

# Keep the root cue catalog available even when none of the recordings ship.
EXCLUSIONS = (
    "assets/cinematics/*",
    "assets/bunker/rooms/room_*_panel.jpg",
    "assets/bunker/rooms/tex_*.jpg",
    "assets/bunker/generated/*",
    "assets/characters/generated/*",
    "assets/ui/generated/*",
    "assets/minigames/workbenches/*",
    f"{WORKSTATION_STUDY}.*",
    LOOT_REVIEW_PREVIEW,
    "assets/audio/voice/*/*",
    "assets/audio/voice/*.mp3",
    "assets/audio/voice/*.ogg",
    "assets/audio/voice/*.wav",
)
APK_ASSET_PREFIX = "assets/"
VOICE_CATALOG = "assets/assets/audio/voice/cues.json"
PROJECT_FILES = {"assets/project.binary", VOICE_CATALOG}
INSTALL_TIME_PACK = "assetPackInstallTime"
PROJECT_ROOT = Path(__file__).resolve().parents[1] / "godot"


def is_held(path: str) -> bool:
    return any(fnmatchcase(path.lower(), pattern) for pattern in EXCLUSIONS)


def asset_entries(names: Iterable[str], bundle: bool) -> list[tuple[str, str]]:
    """Return each archive name and its path relative to the installed APK."""
    entries = []
    for entry in names:
        resource = entry
        if bundle:
            _, separator, resource = entry.partition("/")
            if not separator:
                continue
            resource = resource.removeprefix("root/")
        if resource.startswith(APK_ASSET_PREFIX):
            entries.append((entry, resource))
    return entries


def held_import_keys(project: Path) -> dict[str, str]:
    # The source path is recoverable from a Godot import sidecar even after
    # the original asset has been removed from the export copy.
    # The named review preview remains held when a compact stage omits its source and sidecar.
    held_sources = {LOOT_REVIEW_PREVIEW}
    for path in (project / "assets").rglob("*"):
        if not path.is_file() or path.suffix == ".uid":
            continue
        relative = path.relative_to(project).as_posix().removesuffix(".import")
        if is_held(relative):
            held_sources.add(relative)
    sources_by_import_key = {}
    for relative in held_sources:
        digest = md5(f"res://{relative}".encode(), usedforsecurity=False).hexdigest()
        sources_by_import_key[f"{Path(relative).name}-{digest}"] = relative
    return sources_by_import_key


def find_held_entries(names: set[str], sources_by_import_key: dict[str, str], bundle: bool) -> list[str]:
    held = []
    resources = asset_entries(names, bundle)
    for entry, resource in resources:
        relative = resource.removeprefix(APK_ASSET_PREFIX)
        for suffix in (".import", ".remap"):
            relative = relative.removesuffix(suffix)
        compiled_study = (relative.startswith(".godot/exported/")
                          and relative.rsplit("/", 1)[-1] == STUDY_EXPORTED_SCENE)
        if is_held(relative) or compiled_study:
            held.append(entry)
    imported_prefix = "assets/.godot/imported/"
    for entry, resource in resources:
        if not resource.startswith(imported_prefix):
            continue
        payload = resource.removeprefix(imported_prefix).split(".")
        while len(payload) > 1:
            payload.pop()
            source = sources_by_import_key.get(".".join(payload))
            if source:
                held.append(f"{entry} <- {source}")
                break
    return sorted(held)


def has_bundle_project(names: set[str]) -> bool:
    if not {"BundleConfig.pb", "base/manifest/AndroidManifest.xml"}.issubset(names):
        return False
    # Godot's Gradle template places the project and catalog together in its install-time pack.
    return any(
        f"{module}/manifest/AndroidManifest.xml" in names
        and all(f"{module}/{entry}" in names for entry in PROJECT_FILES)
        for module in ("base", INSTALL_TIME_PACK)
    )


def collect_asset_digests(archive: ZipFile, bundle: bool, digests: dict[str, str]) -> None:
    names = (info.filename for info in archive.infolist() if not info.is_dir())
    seen = set()
    for entry, resource in asset_entries(names, bundle):
        if entry in seen:
            raise ValueError(f"Duplicate archive asset: {entry}")
        seen.add(entry)
        with archive.open(entry) as stream:
            digest = file_digest(stream, "sha256").hexdigest()
        if digests.setdefault(resource, digest) != digest:
            raise ValueError(f"Conflicting copies of asset: {resource}")


def check_apk_set(archive: ZipFile, sources: dict[str, str], digests: dict[str, str] | None = None) -> list[str]:
    project_found = False
    held = []
    for info in archive.infolist():
        if info.is_dir() or not info.filename.endswith(".apk"):
            continue
        try:
            with archive.open(info) as member, ZipFile(member) as apk:
                names = set(apk.namelist())
                if digests is not None:
                    collect_asset_digests(apk, bundle=False, digests=digests)
        except BadZipFile as error:
            raise ValueError(f"{info.filename}: {error}") from error
        if "AndroidManifest.xml" not in names:
            raise ValueError(f"{info.filename}: no Android manifest")
        project_found |= PROJECT_FILES.issubset(names)
        for entry in find_held_entries(names, sources, bundle=False):
            held.append(f"{info.filename}:{entry}")
    if not project_found:
        raise ValueError("Expected the Godot project and story/tutorial cue catalog together in an APK set member.")
    return sorted(held)


def pck_asset_names(path: Path) -> set[str]:
    # Godot 4.7 standalone PCK v4. Reject encrypted and embedded pack variants.
    with path.open("rb") as stream:
        length = stream.seek(0, 2)
        stream.seek(0)

        def exact(size: int) -> bytes:
            if size > length - stream.tell():
                raise ValueError("Truncated PCK directory or header.")
            return stream.read(size)

        magic, version, _, _, _, flags, base, index = unpack("<6I2Q", exact(40))
        if (magic, version, flags) != (0x43504447, 4, 2) or not 112 <= base <= index <= length - 4:
            raise ValueError("Expected an unencrypted standalone Godot PCK v4.")
        stream.seek(index)
        count, = unpack("<I", exact(4))
        names = set()
        for _ in range(count):
            field_size, = unpack("<I", exact(4))
            if not field_size or field_size % 4:
                raise ValueError("Invalid PCK path length.")
            name = exact(field_size).rstrip(b"\0").decode("utf-8")
            offset, size, _, entry_flags = unpack("<QQ16sI", exact(36))
            if (not name or "\0" in name or "\\" in name or ":" in name
                    or any(part in ("", ".", "..") for part in name.split("/"))):
                raise ValueError("Invalid PCK resource path.")
            resource = APK_ASSET_PREFIX + name
            if resource in names or entry_flags or base + offset + size > index:
                raise ValueError(f"Unsupported or invalid PCK entry: {name}")
            names.add(resource)
        if stream.tell() != length or not PROJECT_FILES.issubset(names):
            raise ValueError("Expected a complete Godot project PCK with the text cue catalog.")
        return names


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, nargs="?", help="Godot .apk, .aab, .apks or .pck to check")
    parser.add_argument("--project", type=Path, default=PROJECT_ROOT)
    parser.add_argument("--reference-project", type=Path,
                        help="full Godot source tree used to match imports omitted from a compact stage")
    parser.add_argument("--compare-apk-set", type=Path, help="compare every asset path and SHA-256 with this .apks set")
    parser.add_argument("--print-exclusions", action="store_true")
    args = parser.parse_args()
    if args.print_exclusions and not args.archive and not args.compare_apk_set:
        print(",".join(EXCLUSIONS))
        return 0
    if not args.archive or args.print_exclusions:
        parser.error("Supply an APK, an App Bundle, an APK set, a PCK or --print-exclusions.")
    suffix = args.archive.suffix.lower()
    if suffix not in (".apk", ".aab", ".apks", ".pck"):
        parser.error("The input must have an .apk, .aab, .apks or .pck extension.")
    if args.compare_apk_set and (suffix != ".aab" or args.compare_apk_set.suffix.lower() != ".apks"):
        parser.error("--compare-apk-set requires an .aab archive and an .apks comparison file.")
    if not (args.project / "assets").is_dir():
        parser.error("The matching Godot project's source assets are required.")
    container = suffix[1:].upper()
    bundle_digests: dict[str, str] = {}
    apk_digests: dict[str, str] = {}
    bundle = suffix == ".aab"
    sources = held_import_keys(args.project)
    if args.reference_project is not None:
        if not (args.reference_project / "assets").is_dir():
            parser.error("The reference Godot project's source assets are required.")
        sources.update(held_import_keys(args.reference_project))
    try:
        if suffix == ".pck":
            held = find_held_entries(pck_asset_names(args.archive), sources, bundle=False)
        else:
            with ZipFile(args.archive) as archive:
                if suffix == ".apks":
                    held = check_apk_set(archive, sources)
                else:
                    names = set(archive.namelist())
                    if bundle and not has_bundle_project(names):
                        raise ValueError("Expected the Godot project and story/tutorial cue catalog together in the AAB base or Godot install-time asset pack.")
                    if not bundle and not ({"AndroidManifest.xml"} | PROJECT_FILES).issubset(names):
                        raise ValueError("Expected a Godot Android APK with the story and tutorial cue catalog.")
                    held = find_held_entries(names, sources, bundle)
                    if args.compare_apk_set:
                        collect_asset_digests(archive, bundle=True, digests=bundle_digests)
                        with ZipFile(args.compare_apk_set) as apk_set:
                            held += check_apk_set(apk_set, sources, apk_digests)
                        container = "AAB/APKS"
    except (OSError, BadZipFile, ValueError) as error:
        parser.error(str(error))
    if held:
        print(f"Asset hold failed: {len(held)} {container} entries match restricted sources or their imported payloads.")
        for entry in held:
            print(entry)
        return 1
    if args.compare_apk_set and bundle_digests != apk_digests:
        for path in sorted(bundle_digests.keys() | apk_digests.keys()):
            if path not in apk_digests:
                print(f"Missing in APK set: {path}")
            elif path not in bundle_digests:
                print(f"Unexpected in APK set: {path}")
            elif bundle_digests[path] != apk_digests[path]:
                print(f"Different payload: {path}")
        return 1
    print("Asset hold passed: no listed restricted assets found. The text cue catalog is included.")
    if args.compare_apk_set:
        print(f"Bundle/APK set comparison passed: {len(bundle_digests)} matching asset payloads.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
