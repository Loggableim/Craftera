# The Last 100 — consequential random events

Status: player-confirmed direction. Events are not flavor spam. They force **decisions** whose tags, flags, and delayed payloads can change loot pressure, recruitment, infra risk, morale, and **enemy attraction**.

## Design rules

1. **No fake choices.** If two buttons do the same thing, delete one. Each option must change at least one tag, flag, resource hint, or delayed beat.
2. **Imperfect telegraph.** Hints suggest risk; they do not hard-promise outcomes. Some delayed results surprise without feeling random-punish.
3. **Everything has consequences.** Short-term scrap can raise attraction. Mercy can add labor *and* sabotage risk. Cruelty can save capacity *and* crush morale.
4. **Time matters.** `delayed[].afterDays` queues consequences the host fires via `advanceDay`. Flags from earlier choices gate later draws (`requiresFlags` / `blocksIfFlags`).
5. **Size is a beacon.** Choices that grow population, wealth, or noise should often nudge `attractionDelta` so the threat director can notice.
6. **Not Slice A kernel.** Tags stay `appliedToKernel: false` until a host composes them. No narrative AI generator.

## Player-facing loop

Draw / schedule → pending incident → **choose** → immediate tags/flags → later `advanceDay` resolves delayed payloads → journal remembers the fork.

## Authored catalog themes

Coverage in `content/events.json` (plus legacy ids kept as choice events):

| Theme | Example id | Tradeoff shape |
| --- | --- | --- |
| Refugee at the door | `event.refugee-at-door` | Labor vs loyalty / capacity / hatch reputation |
| Clan trade (ambush risk) | `event.clan-trade-offer` | Parts now vs heat / feud |
| Scrap cache vs contested ruin | `event.contested-ruin` | Safe thin loot vs rich contested site |
| Pipe burst | `event.pipe-burst` | Patch labor vs keep looting |
| Filter clog | `event.filter-clog` | Emergency power vs air ration vs expand parts |
| Sick crew | `event.sick-crew` | Isolate vs keep working vs exile |
| Deserting scout | `event.deserting-scout` | Hunt / buy loyalty / lockdown |
| Military cache | `event.military-cache` | Open / leave / booby |
| Feast vs save rations | `event.feast-day` | Morale beacon vs stockpile vs clan trade |
| Informant intel | `event.informant-intel` | Gold for a map that may be bait |
| Rival bunker radio | `event.rival-radio` | Contact vs pact vs silence |
| Foundling | `event.foundling-arrival` | Care costs vs capacity cruelty |

Legacy table ids remain (`event.raid-warning`, `event.morale-dip`, `event.scrap-find`, `event.holiday-cheer`, …) so existing tests and hosts migrate without renames. Follow-ups such as `event.probation-loyalty` and `event.extortion-return` only enter the draw pool when prior flags are set.

## Flag / attraction contract

- `flagSet` / `flagClear` on immediate and delayed payloads mutate journal flags.
- `requiresFlags` / `blocksIfFlags` filter the weighted pool (empty pool falls back so draws never soft-lock).
- `attractionDelta` and `moraleDelta` are journal counters for the host/threat director — not kernel writes.

See `content/events.json` and `rules/events`.
