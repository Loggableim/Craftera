# THE LAST 100 — Release readiness (Slice A demo)

Status date: 2026-12-05. **Not** a store-final 1.0. This is a **Slice A demo release candidate**: shippable for internal/device playtests, honest about kernel authority. Binding open-point list: [`../../docs/PERSISTENT_GOAL.md`](../../docs/PERSISTENT_GOAL.md).

## What this build is

| In | Out |
| --- | --- |
| Main menu → Intro (The Sealing) → Crew → Bunker cutaway | Full economy / trade / refugees |
| HUD chips from embedded/file host snapshot (phone) or desktop sidecar | Live kernel on Android |
| Pause / 1x / Advance (sidecar or presentation clock) | Paid 2x/5x (SIM-13) |
| Scavenge / Pipe Patch / Power Balance / Ruin Crawl / Cache Crack / Raid Hold demos | Full trade / refugee / defense UI loop |
| Desktop kernel-applied mini-game rewards, Expand, Incident, Raid | Store-final polish |
| Attack interstitial + Victory / Game over stubs | Playable tower defense |
| Modular textured rooms + lighting | Final art pass / DCC meshes |

Version string: Godot `config/version` = `0.1.0-slice-a`.

## How to run

### Desktop (authoritative tick)

```powershell
# Terminal 1 — repo root
node scripts/last100-sidecar.js

# Terminal 2
& "$env:USERPROFILE\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe" --path games/the-last-100/godot
```

Flow: **Intro** (optional) → **Next — Crew** → **Accept crew (sidecar)** → **Next — Bunker** → **Advance** / mini-games.

Smoke: `npm run last100:smoke-bridge`

### Android (Nothing Phone verified)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File games/the-last-100/tools/android-deploy.ps1 -DeviceSerial 00166157Q000249
```

Package: `com.craftera.thelast100`. Phone uses embedded host JSON + presentation clock (no Node sidecar). Product stance for Slice A marketing: **scoped offline demo** — see `godot/docs/ANDROID_AUTHORITY.md` (do not claim live kernel on APK).

## Controls

| Input | Action |
| --- | --- |
| Touch drag / WASD / arrows | Pan cutaway |
| Pinch / mouse wheel / `=` `-` | Zoom |
| Pause / 1x | Sidecar or presentation clock |
| Advance / Accept crew | Desktop sidecar only when connected |
| Scavenge / Pipe / Power / Ruin / Cache / Raid | Presentation mini-loops; desktop rewards hit the kernel |
| Attack / Victory / Game over | Presentation stubs |
| Power / Water / Air toggles | Ghost overlay lines |

## Verification snapshot (this machine)

| Check | Result |
| --- | --- |
| Full Node suite | **714 pass / 0 fail** (`duration_ms` 49248.3376, 2026-12-05) |
| End-to-end sidecar loop | `node scripts/smoke-last100-loop.js` → ok, 8 asserted steps |
| Council UI (Godot → sidecar → kernel) | `tests/theLast100CouncilUi.test.js` → jobs + teach + trade + refugee + defense + speed + record + save, `COUNCIL_SMOKE_OK` |
| Editor playthrough (server → Godot) | `node scripts/smoke-editor-playthrough.js` → ok, Godot exit 0 |
| Speed equivalence | `tests/theLast100SpeedSidecar.test.js` → 1x vs. 5x same `stateHash` |
| Local records | `tests/theLast100Records.test.js` → persisted best + replay verification, no global ranking |
| 365-day difficulty | `node scripts/sim-difficulty-report.js` → `ok: true` (20 seeds, 3 profiles) |
| Focused Node suite (presentation + harness + day cycle + sidecar + export + bridge smoke) | **39 pass / 0 fail** (`duration_ms` ~7.3s, 2026-12-02) |
| 365-day harness gate | Passes with host-side consume/age/strike (`9cd0892`) |
| Device RC playtest | All 6 screens PASS — `godot/device-captures/release/PLAYTEST.md` (`a05c9b2`) |
| Device HUD | Food 16 / Water 16 / Air 1 / Power 72 / Gold 60 |
| Intro | Still plates + Tween by default; AI video gated (`USE_REVIEW_VIDEO`, see `design/cinematics/INTRO_REVIEW.md`) |

## Known limitations (do not market as finished)

1. Godot never spawns Node; Android never runs the sidecar.
2. SIM-10 full playable vertical slice (jobs/trade/refugee/defense loop, complete Godot UI) unfinished — checkbox open. The council panel now covers trade, refugee admission, defense, and save/load on desktop.
3. SIM-11 iOS/Xcode not verified (Windows + Android device only here).
4. SIM-13 offline speed entitlements and SIM-15's 365-day report are in; store purchase/restore and the global leaderboard backend are still not built. Local records exist and are deliberately not a global ranking.
5. Seeded `sim_accept_report.json` still reports `meets365DaySurvivalGate: false` (not a survival run file).

## Release checklist

- [x] Debug APK export + install path documented
- [x] Device serial playtest path documented
- [x] Desktop sidecar path documented
- [x] Honest scope table (this file)
- [ ] Store listing / IAP / privacy policy (blocked on SIM-13+)
- [ ] iOS export on macOS (SIM-11)
- [x] Full editor playthrough as headless smoke (`scripts/smoke-editor-playthrough.js`)
- [ ] Full editor playthrough recorded as video evidence
- [ ] One uninterrupted desktop playthrough video (crew → job → teach → build → trade → refugee → defense → save/load)
- [ ] Commercial quality gate evidence (`design/QUALITY_GATE.md`)

## Architecture pointers

- Kernel: `simulation/kernel/` (ADR-SIM-001)
- Host: `games/the-last-100/host/`
- Godot presentation: `games/the-last-100/godot/`
- Quality gate: `games/the-last-100/design/QUALITY_GATE.md`
- iOS prerequisites: `games/the-last-100/godot/docs/IOS_EXPORT.md`
- Goal checkboxes: `docs/SIMULATION_GOAL.md`
