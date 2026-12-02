# The Last 100 — design grill

Status: open questions for the owner. Nothing in this file is an approved change to `GOAL.md`. No answers have been collected. There is no interview tool in this session (`cursor_dialog` only edits user rules). Reply with the question number and `accept` or a replacement.

These notes do not make a content pack, a Godot scene, or the game playable.

## What the pictures are

No approved mockup bitmaps were in the repo. The only prior marks were `games/the-last-100/godot/icon.svg` (flat icon) and unlabeled CSG placeholders listed in `games/the-last-100/godot/assets/PLACEHOLDERS.md`. The Godot project is a presentation shell with unbound HUD chips. It is not a screenshot of play.

Temporary concepts, saved here and not imported as Godot textures:

| File | What it shows |
| --- | --- |
| `design/mockups/concept-bunker-cutaway.jpg` | Landscape side cutaway. Warm rooms in dark rock: dormitory, canteen, hydroponics, generator, water tank, ventilation. Orange power, blue water, pale air lines. One orange lead hangs free. Plate reads TEMPORARY CONCEPT. |
| `design/mockups/concept-room-closeup.jpg` | One hydroponics bay, two stylized residents, racks, and three incoming lines. Plate reads TEMPORARY CONCEPT. |
| `design/mockups/concept-hud-resource-bar.jpg` | Landscape charcoal HUD. Food, Water, Air, Power, and Gold show dashes. Build, Crew, and Alerts are unwired. Caption: not a playable UI. |

A first photographic pass was discarded because `DESIGN_SYSTEM.md` rejects photorealism. The saved cutaway and close-up are the stylized pass. They are still concepts: pipe colors on the close-up are not yet locked to `godot/themes/tokens.gd` (power amber `#f2b738`, water `#59b8e0`, air `#8cd1f2`).

## Already decided — do not re-open

From `GOAL.md`: creation points are not Gold; Gold is the only trade currency and also an electronics input, one stock; no recurring salaries; no real-money residents; starting capacity is 100 and the founding crew is not required to be 100 people; hidden refugee intent is rolled before the decision; both a cheap generalist crew and an expensive expert crew must be legal; Godot presents, it does not own rules; speed purchases must not change outcomes; no fake leaderboard.

## Questions

### 1. Founding crew — who is ahead on day 30?

`GOAL.md` says both crew shapes are valid and that prices are unfixed. That still leaves the power curve.

On simulated day 30, which must be true?

- A. A 4-expert crew and a ~12-generalist crew are both alive, and neither is scripted to have more people or more Gold.
- B. Experts pull ahead whenever they live long enough to teach.
- C. Generalists pull ahead because coverage stops the first collapse, and experts are a luxury.

**Default: A.** Failure modes differ and must be visible. Experts lose if the only medic or farmer dies before teaching. Generalists lose when a task needs proficiency 3 or higher and nobody has it. Relationship to lock now, integers later: generalist 2 points, expert 8, budget 40, minimum crew 4, cap 100. Then 4 experts (32) and 12 generalists (24) both fit, and 100 generalists (200) do not. Do not treat 40 as tuned.

### 2. Gold — trace spice, or a real fork?

One electronics craft should cost which of these, against one modest clan purchase, both leaving the same Gold pile?

- Trace, under a tenth of a purchase.
- About half a purchase.
- The whole starting purse, so the player buys the part or trades, not both.

**Default: the whole starting purse.** No wages, no second currency. First recipe is one item, not a tree. Prefer a turret controller if question 6 stays an attack climax; prefer a pump controller if the first clock is water. Exact counts wait for playtests. Spending and crafting debit Gold once.

### 3. Hands — pin every person, or set a quota?

For the first playable build, the labor order is:

- Pin: the player staples each resident to a room.
- Quota: the player sets how many workers a room wants, and residents fill it.
- Quota, plus one pin override per resident.

**Default: quota plus one pin.** No task-by-task clicks. Hauling, eating, and sleep are autonomous. Below the minimum proficiency the resident works slowly or refuses, and the log says why in one sentence. The player still draws power, water, and air by hand.

### 4. Cables — how bad may a bad drag be?

On a phone, the worst legal result of a mis-drawn cable on the next tick is:

- A. A silent bunker-wide blackout.
- B. Only rooms downstream of the break lose that one network, and a critical miss pauses for a yes/no before time moves.
- C. The game auto-connects. The drawing is cosmetic.

**Default: B.** One connector per required network per room. The drag snaps to the grid and shows a ghost path. No auto-route button in this slice. A second route is allowed and is not required to survive the scripted attack. Ventilation or the clinic being dark pauses once. That pause is the fairness valve.

### 5. Refugees — what may the player see before Admit?

- Nothing. The journal explains only after sabotage.
- Up to two interview sentences, which may be lies, plus a medical check that reports health only. No suspicion number.
- A visible suspicion meter.

**Default: two sentences and a medical check, no meter.** A saboteur can pass both. After sabotage, the journal quotes the sentence that was false. It does not add a retroactive flag. This is not in the first internal build (question 7).

### 6. Attack — paused tower defense, or a day that keeps running?

- A paused set piece: place turrets, then resolve a wave.
- Time keeps running. The player raises alert and staffs a turret while food and air still tick.

**Default: time keeps running.** Warn one day ahead. Green and yellow only. Yellow takes one worker off production and puts them on the turret bay. The turret draws power and ammunition from stocks. Failure damages one named room and can wound or kill. No separate wave minigame, no orange or red alert, no threat director yet.

### 7. First playable cut — may trade and refugees wait?

`GOAL.md` lists crew, capacity 100, work, resources, teaching, one build, one repair, one clan trade, one refugee, and one attack as the proof loop. May an internal slice be played before trade and refugees exist, if nobody calls the game finished?

**Default: yes.** Call that Slice A and do not check SIM-08 done.

Slice A has to be real simulation, not a mock button: both crew shapes legal, cap 100, quota assignment, food / water / oxygen / power actually move, build one hydroponics room with labor, materials, and time, one expert teaches one novice up one proficiency step, one scripted attack breaks one power segment, and the player repairs it or people start dying.

Slice B, still before any "content complete" claim: one clan, one honest offer, one dishonest offer, one refugee whose intent was rolled before the choice.

Out of both slices: government, decrees, families, prisoners, weather, disease models, leaderboard, and the 2x/5x purchase.

### 8. Landscape phone — what is allowed to stay on screen?

1280×720 landscape. The cutaway cannot share the screen with every menu.

**Default:** Always on screen: the bunker, plus a top bar of Food, Water, Air, Power, Gold (dashes until a kernel snapshot fills them), Pause, and 1x. Do not draw 2x or 5x until the purchase work exists. Build, Crew, and Alerts open a sheet over the lower half only. Crew builder, resident, infrastructure, and trade are full-screen modes. No portrait layout. Touch targets at least 48px, as in `tokens.gd`.

The Godot shell currently orders chips Power, Water, Air, Food, Gold and leaves navigation disabled. Follow this order when those chips are bound. The shell is not this mockup.

### 9. Tick 0 — what is already built, and what runs out first?

**Default:** Degraded generator, ventilation that works only while powered, a dormitory with beds for the founding crew rather than 100 beds, and a few days of food and water in storage. No hydroponics, no clinic, no turret. Doing nothing: food fails first, then water. Oxygen fails only if power or the ventilation line fails. The player does not start in a finished 100-person bunker.

### 10. What is one step?

**Default:** 1 tick = 1 hour, 24 ticks = 1 day. Needs resolve once per day. Production moves a little every tick. Pause and 1x are free and do not change results. Blackout, attack warning, and death pause once. Do not use 15-minute ticks in Slice A.

## Not claimed

No content pack was finished in this pass. No room costs, skill tables, or crew budgets in these images are rules. The HUD buttons do nothing. Global rankings, store buttons, and a playable loop are absent.
