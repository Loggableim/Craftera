# Patient Bus — evaluation note (do not vendor)

**Verdict:** skip · **License:** MIT · **Vendored:** no

## What it is

[Patient Bus](https://store.godotengine.org/asset/flotsam/patient-bus/) (Flotsam / ImFlotsam) is a Godot **4.x event-bus Node** addon: producers can `await event_bus.raise_global(ev)` so all subscribed handlers finish (and may mutate the event object) before the producer continues. Store sample use case is combat modifier pipelines (buffs / armor / weapons changing `ModifyAttackDamageEvent.damage`).

| Field | Store / upstream |
| --- | --- |
| Type | Addon (`addons/patient-bus/`) |
| Version | v1.0.0 · ~13.20 KB · updated 2026-12-01 |
| Godot | **4.0 – 4.x** (upstream `project.godot` on 4.7.2) |
| License | **MIT** (`addons/patient-bus/LICENSE`) |
| Source | https://codeberg.org/ImFlotsam/patient-bus |
| Download | Store CDN without login: `/asset/flotsam/patient-bus/download/9062/` |
| Dependencies | None declared (standalone GDScript). GUT used only for upstream tests. |

## License / ship rule

Not CC0. **Do not** copy into `runtime/assets/`, `games/*/godot/assets/`, or enable on Android release exports. Commercial ship default for The Last 100: **CC0-only** art/runtime; MIT addons are at best **adopt-dev-only** under a local `addons/` install that is export-excluded.

Upstream also states a **No AI Policy for contributions** to their repo. That does not change the MIT grant for using the published addon; it only means we must not send AI-authored patches upstream.

## Fit for The Last 100

Presentation already decouples via:

- Godot **node signals** (HUD / buttons / sidecar callbacks)
- **`Last100RunState`** for bunker bag, crew looks, bay progress, room devices / fire (presentation-only, `appliedToKernel` false)
- **Desktop sidecar / file bridge** for kernel authority (`host_report_stub.gd`)

Patient Bus would add a global pub/sub + await-all-handlers layer that **overlaps** those patterns without fixing the presentation↔kernel split. The awaitable mutable-event style targets combat/modifier stacks, not bunker device maintenance, crew select, or HUD refresh. Introducing it into hot paths (fire/maintenance, run state, host bridge) would thrash other agents’ work for little gain.

## Decision

**skip** for now — no vendoring, no Project Settings plugin, no wiring.

Revisit only as **adopt-dev-only** if a clear Slice need appears for awaitable cross-system modifiers that outgrow local signals + `Last100RunState` (unlikely while kernel stays in Node/JS). Prefer keeping presentation coupling explicit and small.
