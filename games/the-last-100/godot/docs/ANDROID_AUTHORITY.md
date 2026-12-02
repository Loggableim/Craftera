# Android authority — decision (Slice A)

Status date: 2026-12-02.  
**Decision: ship phone Slice A as an honest scoped offline demo.** Do **not** claim live kernel on APK until a later phase lands a real on-device or remote host path.

Related: `../DESKTOP_SIDECAR.md`, `../PRESENTATION_STATUS.md`, `../../host/sidecar/STATUS.md`, `../../tools/android-deploy.ps1`, `../../RELEASE.md`.

## Current facts

| Surface | Authority today |
| --- | --- |
| Desktop + `node scripts/last100-sidecar.js` | Kernel-authoritative for Accept crew, Advance, Scavenge / Pipe / Power / Ruin / Cache / Raid `minigame-reward`, Expand `expand-spend`, Incident `event-choose`, and Inventory bag sync from snapshot `materials` (`appliedToKernel: true`). Conditioned inventory cards stay presentation-only. |
| Android debug APK (`android-deploy.ps1`) | Embedded / file Slice A HUD + presentation clock + `Last100RunState` bag. No Node process. All mini-game / expand / incident rewards stay presentation-only. |
| Godot | Never embeds `simulation/kernel`. Never spawns Node. Sidecar client is desktop-only (`127.0.0.1`). |

Phone presentation loop (menu → crew → bunker → loot → expand → threat) is already device-tested **PASS**. Commercial / store ship is still **FAIL** (signing, IAP, etc.).

## Options considered

### A — Bundled host / WASM (on-device kernel)

Ship a JS/WASM (or Godot-native) host inside the APK so Advance / Accept / rewards hit the same rules as desktop without Node.

| Pros | Cons |
| --- | --- |
| True offline kernel parity | Large packaging + CI cost; Node APIs (fs/http) need a port layer |
| Matches long-term “one authority” story | Risk of dual-runtime drift until harnessed hard |
| No network dependency | Not ready for Slice A marketing builds |

### B — Remote / LAN host

Phone HTTP-calls a hosted sidecar (cloud) or a desktop machine on the same LAN.

| Pros | Cons |
| --- | --- |
| Reuses today’s sidecar API with little Godot change | Not offline; marketing demos fail without Wi‑Fi / VPN |
| Good for **internal** device QA against live kernel | Auth, TLS, session reset, privacy, latency |
| Faster spike than WASM | Store builds must not imply “always online kernel” unless product wants that |

### C — Scoped offline demo (recommended for Slice A marketing)

Keep the APK as a **presentation demo**: embedded snapshot chips, presentation clock, local bag / bay / incident juice. Market and label it as offline Slice A feel — **not** kernel-authoritative survival.

| Pros | Cons |
| --- | --- |
| Matches what ships today; zero new runtime risk | Phone numbers can diverge from desktop kernel runs |
| Unblocks marketing / playtest APKs while desktop finishes expand+incident | Accept crew stays disabled on phone |
| Honest messaging (`appliedToKernel` false on device) | Real Android authority deferred |

## Recommendation

**For Slice A marketing and debug phone builds: Option C (scoped offline demo).**

Desktop remains the only kernel-authoritative path until Option A or a deliberate online product (Option B) is funded. Expand/incident kernel work continues on the desktop sidecar first; phone stays presentation-honest.

**Do not** put “live simulation,” “kernel tick,” or “survival authority” language on APK store copy, pitch decks, or device capture captions until Phase 3+ below actually lands.

### Product stance (one sentence)

> Phone APK = Slice A offline presentation demo; desktop sidecar = incomplete but real kernel tick.

## Marketing / QA honesty checklist

- [ ] HUD / bridge copy on device never says “sidecar” or “kernel connected”
- [ ] Scavenge finish on Android stays bag/text (`appliedToKernel` false)
- [ ] Accept crew remains disabled without inventing a fake accept
- [ ] Pitch / RELEASE notes call the APK an **offline demo**, desktop the **kernel demo**
- [ ] Device captures labeled presentation, not “live economy”

## Phased plan

### Phase 0 — Now (this decision)

- Document stance (this file); link from `PRESENTATION_STATUS.md` / `RELEASE.md` / `DESKTOP_SIDECAR.md`.
- Keep deploying debug APKs via `tools/android-deploy.ps1`.
- Desktop expand + incident kernel wiring is in progress / landed on the sidecar track; phone claims stay offline-demo.

### Phase 1 — Desktop kernel parity (blocker for any Android authority)

- Scavenge / Expand / Incident already target `appliedToKernel: true` on desktop sidecar; finish raid + remaining minigames the same way.
- Bridge smoke covers the new commands.
- No APK claim changes yet.

### Phase 2 — Optional internal remote spike (dev only)

- Allow Godot Android builds to target a configurable host URL (LAN desktop or staging), TLS optional for LAN.
- Gate behind a debug flag / non-store flavor; never default on marketing APKs.
- Prove Accept / Advance / Scavenge against live kernel on device over Wi‑Fi.
- Exit criteria: smoke script + one device capture with honest “remote host” banner.

### Phase 3 — Bundled on-device host (product Android authority)

- Extract sidecar session + Slice A host into a browser/WASM-friendly (or Godot JSBridge) package with no Node-only deps.
- Pack into APK; Godot talks localhost-in-process or an in-engine API with the same command shapes as `DESKTOP_SIDECAR.md`.
- Replay / stateHash parity tests vs Node sidecar.
- Only then: marketing may say phone has live kernel tick for wired commands.

### Phase 4 — Store packaging (orthogonal)

- Release signing, privacy policy, IAP (SIM-13+), CC0 hygiene — independent of authority path but required before store language beyond “demo.”

## Explicit non-goals (Slice A)

- No Node binary inside the APK.
- No silent fallback that pretends presentation bag writes are kernel.
- No requirement that marketing demos wait on WASM.
- No push of incomplete authority stubs as “done.”

## Pointers for implementers

| Need | Where |
| --- | --- |
| Desktop API contract | `godot/DESKTOP_SIDECAR.md` |
| Sidecar honesty | `host/sidecar/STATUS.md` |
| Deploy APK | `tools/android-deploy.ps1` |
| Release scope table | `RELEASE.md` |
| Presentation gates | `godot/PRESENTATION_STATUS.md` |
