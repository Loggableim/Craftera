# The Last 100 — commercial quality gate

Status: **active, not passed.** This gate sits on top of automated tests. A
green suite does not prove commercial quality.

Sources: [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) (persistent quality gate),
[`PERSISTENT_GOAL.md`](../../../docs/PERSISTENT_GOAL.md) PG-13,
[`RELEASE.md`](../RELEASE.md), [`DEVICE_TEST.md`](../godot/DEVICE_TEST.md).

## Rule

Every visual or gameplay change must leave evidence:

1. A real run (desktop Godot, device, or both).
2. A screenshot or short capture under `godot/device-captures/` or a clearly
   named review folder.
3. A comparison note against the approved mockups in `design/mockups/` and
   the mood plates.
4. A list of temporary assets and the replacement plan. Temporary assets must
   not become permanent by neglect.

Automated tests, a successful export, or a passing smoke alone are **not**
commercial acceptance.

## Current evidence and gaps

| Gate | Evidence | Status |
| --- | --- | --- |
| Slice A desktop loop | Sidecar gameflow smoke + Godot council smoke (`jobs`, `teach`, `trade`, `refugee`, `defense`, `speed`, `record`, `save`) | Pass (headless) |
| Menu → crew → bunker → council | Scene files + headless panel load; no uninterrupted interactive capture yet | Partial |
| Visual consistency vs mockups | Slice A room panels/lighting captures from 2026-12-02; council panel has no visual capture yet | Partial |
| 3D environments / characters | Modular rooms, Kenney CC0 portraits/props, lighting rigs; no final DCC pass | Partial |
| Animation / juice | HUD chip deltas, raid scars, fire/wear beats, reward stings; no final animation pass | Partial |
| Audio | CC0 cue map, ambience beds, mute persistence; no music score | Partial |
| Mobile layout / performance | 2026-12-05 APK built/installed; device keyguard blocked visual verification; locked launch crashed Vulkan | Blocked |
| Stability | 713 Node tests + Godot headless smoke; Android locked-launch SIGSEGV open | Partial |
| Tutorial / accessibility | Intro, rotating goals, action hints; no accessibility settings/options audit | Partial |
| Store readiness | Debug keystore only; no signing/store/privacy/IAP | Blocked |

## Next review actions

1. Unlock the Redmi and capture the real main menu → crew → bunker → council
   flow; recheck the Vulkan locked/sleep resume crash.
2. Capture the council panel at desktop and phone sizes; compare typography,
   spacing, and state legibility to `DESIGN_SYSTEM.md`.
3. Record one uninterrupted desktop playthrough video (crew → job → teach →
   build → trade → refugee → defense → save/load).
4. Replace or explicitly ship-exclude remaining temporary AI/unclear art
   (`assets/SHIP_EXCLUDE.md`).
5. Add a music/ambience pass and a simple accessibility checklist (font scale,
   contrast, touch targets, reduced motion).

Until these have evidence, do not market the build as commercially finished.
