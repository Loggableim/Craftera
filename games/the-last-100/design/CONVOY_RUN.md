# Convoy Run — Minigame Design Specification

## 1. Overview
**Convoy Run** (`convoy-run` / host reward table `minigame.convoy-run`) is an optional electric-vehicle expedition minigame launched from the Bunker Action Rail (`Convoy Run`).
Players drive an electric convoy vehicle across **6 wasteland route segments** under a **short real-time decision timer** per segment, balancing **Power** (existing bunker `power` chip — no new `fuel` resource), **Hull**, and **Cargo**.

- **Platforms & Authority:** Deterministic rules live in BOTH:
  - JavaScript kernel/host layer: `games/the-last-100/minigames/convoyRun.js` + `games/the-last-100/host/minigames/convoy-run.json` + desktop sidecar `minigame-reward` (`minigame.convoy-run`).
  - GDScript offline layer: `games/the-last-100/godot/scripts/convoy_run_rules.gd` + durable receipts & vehicle progression in `games/the-last-100/godot/scripts/run_state.gd`.
- **Determinism & Leaderboard Policy:** Pure function of `(seed, vehicleId, inputLog)`. Real-time timer lives in the 3D presenter (`convoy_run_play.gd`); timer expiration submits deterministic input `{ type: 'timeout', step }`. Optional & leaderboard-safe (`offline-bonus-only`).

## 2. Resources & Electric Entry Cost
- **Entry Cost:** Launching a run consumes bunker electric **Power** (from the existing `power` HUD chip / kernel stock; default `6` Power, scaled by vehicle `powerCost`). No `fuel` material is created or required.
- **Run Stats (tracked across the 6 segments):**
  - **Battery (`power`):** Starts at `vehicle.batteryMax` (e.g. `100`), drains on each segment (`-10` to `-22` depending on chosen route/maneuver). Reaching `0` forces emergency limp mode (extra hull wear, reduced cargo yield).
  - **Hull (`hull`):** Starts at `vehicle.hullMax` (`100` to `150`). Absorbs hazard/raider hits and timeout penalties. Reaching `0` ends the run early as a **Wrecked Convoy** (salvage yield reduced).
  - **Cargo (`cargo`):** Starts at `0`, capped at `vehicle.cargoCap` (`6` to `12` crates). Earned from salvage detours, supply caches, and successful raider evasions.

## 3. Core Loop (6 Segments + Short Decision Timer)
Each seeded run generates **6 route segments** (`step = 0..5`) from 6 wasteland encounter types:
1. `ash-flats` — Open ash flats (Safe Cruise / Boost / Salvage Detour)
2. `wreck-pile` — Collapsed highway wreck (Thread Gap / Ram Debris / Strip Parts)
3. `raider-ambush` — Scavenger roadblock (Outrun / Shield Push / Decoy Drop)
4. `solar-relay` — Abandoned charge pylon (Quick Top-Up / Overcharge / Strip Coils)
5. `dust-squall` — Toxic ash storm (Low Beam Crawl / Full Throttle / Shelter Cache)
6. `bridge-chasm` — Cracked overpass (Reinforce Line / Jump Gap / Loot Tollbooth)

Each segment presents **3 choices**:
- `safe` — Low battery drain, minimal hull risk, `+1` cargo (or `+18` battery at `solar-relay`).
- `push` — High speed / armored maneuver: moderate battery drain, `+2` cargo, lower hull risk on armored vehicles.
- `greed` — High-risk salvage detour: higher battery/hull risk, `+3` cargo (bonus on high-cargo vehicles).
- `timeout` — Triggered automatically by the presenter when the segment decision timer hits `0.0s` (`vehicle.timerSeconds`, e.g. `6.5s`–`8.0s`): costs `-18` hull, `-14` battery, `+0` cargo.

## 4. Vehicle Roster & Progression
All 4 vehicles initially share the lightweight low-poly `assets/vehicles/scout_buggy.glb` mesh (MIT, Kenney Starter Kit Racing) with distinct dystopian PBR material/color/wear profiles in Godot (`convoy_run_play.gd`), ready for drop-in custom GLBs later:

| Vehicle ID | Display Name | Unlock Method | Power Entry Cost | Hull Max | Cargo Cap | Decision Timer | Visual Material Variant |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `buggy-mk1` | **Buggy Mk-I** | Starter (free) | `6` Power | `100` | `6` | `6.5s` | Oxidized Gunmetal / Rust |
| `ash-runner` | **Ash Runner** | Buy (`35` Gold) | `5` Power | `105` | `8` | `8.0s` | Desert Amber / Scorched Steel |
| `volt-hauler` | **Volt Hauler** | Buy (`60` Gold) | `7` Power | `125` | `12` | `6.5s` | Olive Brass / Heavy Matte |
| `iron-vanguard` | **Iron Vanguard** | Achievement (`3` Convoy Runs finished with `>= 75%` Hull) | `6` Power | `150` | `10` | `7.5s` | Dark Slate Steel / Brass Trim |

## 5. Scoring & Reward Tiers (0–100)
Final score (`0..100`) is computed deterministically from surviving hull ratio, cargo collected ratio, and remaining battery bonus:
- `score = clamp(round(cargoRatio * 55 + hullRatio * 35 + batteryRatio * 10), 0, 100)` (if wrecked with `hull == 0`, score is capped at `35`).

| Score Tier | Rewards Granted |
| --- | --- |
| `0–19` | None |
| `20–49` | `spare-parts: 1`, `metal: 1` |
| `50–79` | `spare-parts: 2`, `metal: 1`, `electronics: 1` |
| `80–100` | `spare-parts: 2`, `metal: 2`, `electronics: 2`, `construction-material: 1` |
