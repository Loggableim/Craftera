# The Last 100 — progression arc

Status date: 2026-12-02. Player-confirmed direction. This is the run fantasy; balance numbers stay provisional.

## Fantasy in one line

You seal a **small** bunker with a **small** founding crew, survive by **exploring and looting**, then **expand rooms and headcount toward 100** — and the louder you get, the harder the world hits back.

## What you do **not** start with

- Not all rooms. The cutaway may show empty expandable bays; only the starter core is operational.
- Not 100 people. Capacity 100 is a late ceiling, not day-one occupancy.
- Not a finished industrial complex. Early play is scarce, mobile, and scavenger-led.

## Phases

| Phase | Focus | Rooms | People | Threat |
| --- | --- | --- | --- | --- |
| **Seal** | Stabilize power / water / air on the starter core | Starter rooms only | Founding crew (minimum viable, creation-point budget) | Low; time pressure only if utilities fail |
| **Scavenge** | Surface runs, loot missions, mini-games, stockpile materials | Still sparse; storage / workshop / food rooms still locked or unbuilt | Crew stays small; looted supplies matter more than headcount | Quiet; occasional probes |
| **Expand** | Spend loot + labor to open bays, recruit after capacity exists | Build outward from starter core | Grow toward tens, then toward 100 | Attraction rises with built rooms + population + wealth |
| **Hold** | Defend, specialize, diplomacy | Near-full bunker | Approaching capacity 100 | Strong opponents; size is a beacon |

## Starter core (content)

Operational at run start (`startingPresent: true`):

- `room.generator`
- `room.water-treatment`
- `room.ventilation`
- `room.dormitory` (early bed capacity is intentionally tight vs 100)

Everything else is an **expandable bay**: present as rock/empty shell in presentation until construction completes. Loot missions fund materials; construction rules spend them.

## Population

- Founding templates stay under capacity (generalists / experts / mixed / scavenger-lean).
- Recruitment and refugee admission scale **after** shelter, food, and storage exist — not before the scavenge phase has stocked the run.
- Hitting ~100 is a mid/late achievement, not the opening beat.

## Attraction (hostility)

Hostile attention is not only elapsed time. A transparent **attraction** score rises with:

1. Living population (0 → capacity)
2. Built / completed room count
3. Visible wealth (Gold stock)

Dynamic-difficulty pressure uses time curve **plus** attraction (`rules/dynamic-difficulty/STATUS.md`). Bigger bunkers invite stronger raids and more complex challenges. Staying small keeps heat down but caps production and defense staffing.

## Slice A honesty

Slice A still proves stabilize → labor → one construct → teach. It does **not** claim the full scavenge→100 loop is playable. Presentation shows sparse bays and menu copy that match this arc; authority stays in the JS host/kernel.
