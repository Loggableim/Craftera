# Godot Asset Store `#audio` notes (2026-12-02)

Search: https://store.godotengine.org/search/?query=%23audio  
Policy: **CC0 samples for commercial ship**; MIT/code plugins OK with a clear NOTE. Prefer downloads without login. Engine layer only — not game stingers.

## Adopted (engine)

| Item | License | Decision |
| --- | --- | --- |
| **Craftera Audio** (`runtime/audio/`) | Project original (MIT-style reuse OK) | **Implemented** — bus layout + `CrafteraAudio` facade. API shape informed by Asset Store managers below; no third-party addon vendored. |

## Skipped / NOTE only

| Candidate | License | Reason |
| --- | --- | --- |
| **Any AudioManager** (astreda) | CC0 | Strong API fit (`play_sfx` / `play_music`); Godot 4.6+. **NOTE:** not vendored — we ship a thinner in-tree facade with fixed Master/Music/SFX/UI/Ambience buses and no AudioLibrary editor dependency. Revisit if folder-index cache is needed. |
| **Sound Manager** (nathanhoad) | MIT | Crossfade + pool patterns; **NOTE:** adopt-dev-only reference; not vendored (we cover pool/crossfade). |
| **Acoustic** (sempitern0) | MIT | Good bus preset inspiration; **NOTE:** skipped — our `default_bus_layout.tres` covers the required five buses. |
| **Audio Service** (Saku) | MIT | C# / .NET only — **skip** (presentation is GDScript). |
| **Gator Audio Studio** | MIT | Editor procedural SFX tool — **adopt-dev-only**, not a runtime facade. |
| **SpatialAudio3D / Nexus Resonance** | MIT | Spatial/Steam Audio — specialized; not engine-wide bus API. |
| **Chirp / Dirge / Live Mixer** | MIT | Adaptive/mixer tooling — optional later; overkill for Slice A. |
| **Opus GDExtension / MIDI / VoIP / Lipsync / TTS** | MIT / Apache | Format or niche features — out of scope for shared facade. |
| **Ovani Sound FX / Music Loops Mini / ENTROPY / Villain / SHADOWS** | Proprietary / RF / CC BY / custom | **Sample packs — skip for engine ship** (not CC0). Game audio sibling may evaluate separately under ship policy. |
| **Game Sound Pack (Soundza)** | Custom free commercial | Not CC0 — **skip** for shared engine tree. |
| **Kenney UI Audio** | CC0 | Ideal engine UI click pack; **download blocked this pass** (curl/GitHub failed). Scaffold only under `samples/`; sibling owns game SFX packs. Fetch later from https://kenney.nl/assets/ui-audio or Asset Library asset/796. |

## Sibling ownership

- **Engine (this tree):** buses, `CrafteraAudio` API, docs, optional future CC0 UI clicks under `runtime/audio/samples/` or `runtime/assets/audio/`.
- **THE LAST 100 game audio:** cue maps, music, stingers, HUD/fire/character SFX — call `CrafteraAudio.*`, do not thrash this facade.
