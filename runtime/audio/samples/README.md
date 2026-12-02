# Engine audio samples (scaffolding)

No WAV/OGG files are vendored in this pass.

| Intent | Status |
| --- | --- |
| Kenney UI Audio (CC0 click / switch / rollover) | **Deferred** — network download failed; sibling game audio owns SFX packs for now |
| Future CC0 UI confirm/cancel subset | Place under `samples/ui/` and register in `runtime/assets/LICENSE_INDEX.md` |

When a pack is added: include `SOURCE.md` + `License.txt` (CC0), keep the set small (click + confirm + cancel is enough for engine defaults), and point games at `res://vendor/audio/...` mirrors.
