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
| Menu → crew → bunker → council | Real desktop viewport captures: `godot/device-captures/desktop-flow/` (menu, crew, bunker, council, trade offer/result, defense/speed/records) | Pass (desktop visual flow) |
| Visual consistency vs mockups | Desktop flow captures + Slice A room panels/lighting from 2026-12-02; phone capture still blocked | Partial |
| 3D environments / characters | Modular rooms, Kenney CC0 portraits/props, lighting rigs; no final DCC pass | Partial |
| Animation / juice | HUD chip deltas, raid scars, fire/wear beats, reward stings; no final animation pass | Partial |
| Audio | CC0 cue map, ambience beds, mute persistence; no music score | Partial |
| Phone layout (960×540 viewport) | `godot/device-captures/phone-flow/` — 2-column action grid with Council, council panel scrolls; Goals/Gear and crew-strip overlaps remain | Partial |
| Mobile layout / performance on real hardware | 2026-12-05 APK built/installed; device keyguard blocked visual verification; locked launch crashed Vulkan | Blocked |
| Stability | 713 Node tests + Godot headless smoke; Android locked-launch SIGSEGV open | Partial |
| Tutorial / accessibility | Intro, rotating goals, action hints; no accessibility settings/options audit | Partial |
| Store readiness | Debug keystore only; no signing/store/privacy/IAP | Blocked |

## Next review actions

1. Unlock the Redmi and capture the real main menu → crew → bunker → council
   flow at phone size; recheck the Vulkan locked/sleep resume crash.
2. Record one uninterrupted desktop playthrough video (crew → job → teach →
   build → trade → refugee → defense → save/load). The still flow is in
   `godot/device-captures/desktop-flow/`; phone-layout stills are in
   `godot/device-captures/phone-flow/`.
3. Replace or explicitly ship-exclude remaining temporary AI/unclear art
   (`assets/SHIP_EXCLUDE.md`).
4. Add a music/ambience pass and a simple accessibility checklist (font scale,
   contrast, touch targets, reduced motion).
5. Refine the bunker status strip over the 3D cutaway (the current bridge text
   is readable but would benefit from a dedicated translucent panel).
6. Fix the remaining cramped phone overlaps: Goals/Gear now sit over the 3D
   cutaway, and the crew strip still overlaps the bottom scene-flow buttons.

Until these have evidence, do not market the build as commercially finished.
