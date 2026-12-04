# ADR-SIM-002 — Godot and mobile kernel authority

**Status:** Decision accepted; implementation blocked on toolchain.
**Date:** 2026-12-05.
**Related:** [`ADR-SIM-001`](ADR-SIM-001-simulation-kernel.md), [`PERSISTENT_GOAL.md`](../PERSISTENT_GOAL.md) PG-09, [`DECISIONS.md`](../DECISIONS.md) D-007.

## Context

The authoritative simulation is the host-agnostic CommonJS kernel under
`simulation/kernel/` (ADR-SIM-001). Godot 4 is presentation and export only.

Today:

- Desktop Godot talks to `node scripts/last100-sidecar.js` over localhost.
- The sidecar owns the live kernel and exposes trade, refugees, defense,
  advance, save/load, and the rest of the host commands.
- Android cannot run Node. Phone APKs are an explicit offline presentation
  demo (`androidSidecar: false`).
- Godot never spawns Node, and the kernel is not embedded in the APK.
- The 2026-12-05 Redmi attempt confirmed the APK builds and installs, but a
  launch while the device is locked/sleeping can fail Vulkan surface creation
  and crash; the secure keyguard also blocked visual verification.

The product goal is offline-first. A remote-only host would violate that.
A GDScript port of the rules would create a second authoritative simulation,
which ADR-SIM-001 forbids.

## Options

| Option | Description | Verdict |
| --- | --- | --- |
| A. Bundled JS host in the APK | Bundle the same CommonJS kernel with a small embedded JS engine (for example a QuickJS/WASM GDExtension) and a thin host adapter for `apply`, `save`, and `load`. | **Chosen long-term path.** |
| B. Remote/LAN host | Phone calls a hosted or desktop sidecar. | Rejected for offline-first; useful only for internal QA. |
| C. Offline presentation demo | Keep the APK as a presentation-only demo with frozen/file snapshots. | **Current shipping stance.** |
| D. GDScript port of the rules | Reimplement trade/defense/etc. in Godot. | Rejected: second simulation, drift, double maintenance. |
| E. Desktop-only authority | Treat mobile as a non-authoritative demo forever. | Not acceptable as the final product, acceptable for the current slice. |

## Decision

1. `simulation/kernel/` remains the only authoritative simulation.
2. Desktop keeps the localhost sidecar. No in-process JS host is required for
   the desktop vertical slice.
3. Android keeps the honest offline presentation demo until Option A passes
   the parity spike. Do not claim live kernel authority on the APK.
4. Do not port game rules to GDScript.
5. The next mobile-authority implementation is a **bundled JS host spike**:
   one GDExtension embedding a JS engine, the kernel bundled as a single
   CommonJS-compatible script, and a Godot adapter that calls the same
   `apply` / `save` / `load` surface as the Node sidecar.

## Spike acceptance

The mobile authority gate is met only when all of these hold on a real
Android device, offline:

1. The same seed and command sequence produce the same canonical
   `stateHash` in the embedded host and the Node kernel.
2. Save/load restores tick, RNG, journal, council state, and continues
   deterministically.
3. The APK starts, advances, trades, handles a refugee, defends, saves, and
   reloads without a network connection.
4. APK size and cold-start time are measured and documented.
5. No duplicate rule implementation exists outside `simulation/kernel/` and
   `games/the-last-100/`.

## Consequences

- SIM-10 mobile authority, SIM-11 iOS, and store release remain open.
- The desktop sidecar stays the reference host for parity tests.
- A GDExtension/NDK toolchain and a JS engine choice are required before the
  spike can start. Until then PG-09 stays blocked, not done.
- The 2026-12-05 locked-launch Vulkan crash is a separate device robustness
  defect; retest unlocked and consider a renderer fallback before release.
