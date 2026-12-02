# The Last 100 — design grill

Status: **owner answers recorded 2026-12-02**. These answers guide the first vertical slice. They do not silently rewrite `GOAL.md`; promote lasting rules into `GOAL.md` in a dedicated docs pass when implementing the related systems.

Interactive format used: one question, 3–4 options, owner chooses (with free-text when needed).

## What the pictures are

Temporary concepts (not Godot textures, not a playable UI):

| File | What it shows |
| --- | --- |
| `design/mockups/concept-bunker-cutaway.jpg` | Landscape side cutaway. Warm rooms in dark rock. Orange power, blue water, pale air lines. Plate: TEMPORARY CONCEPT. |
| `design/mockups/concept-room-closeup.jpg` | Hydroponics bay, two stylized residents, racks, incoming lines. |
| `design/mockups/concept-hud-resource-bar.jpg` | Charcoal HUD with Food/Water/Air/Power/Gold dashes; Build/Crew/Alerts unwired. |

Owner feedback: mockups look good as direction.

## Already decided — do not re-open

From `GOAL.md`: creation points are not Gold; Gold is the only trade currency and also an electronics input, one stock; no recurring salaries; no real-money residents; starting capacity is 100 and the founding crew is not required to be 100 people; hidden refugee intent is rolled before the decision; both a cheap generalist crew and an expensive expert crew must be legal; Godot presents, it does not own rules; speed purchases must not change outcomes; no fake leaderboard.

## Owner answers

### 1. Day-30 crew fairness — **D**

Both crew shapes must be legal under cap 100. No day-30 fairness/balance target yet; tune later.

### 2. Gold fork — **B**

One electronics craft costs about **half** a typical clan purchase (same Gold pile).

### 3. Labor — **Hybrid (owner free-text)**

Residents **auto-fill** jobs. They **can be manually assigned**. A job can be **locked** so the resident may not leave that post on their own.

### 4. Bad cable — **B**

Only **downstream** rooms lose that network. Critical failures pause once for confirmation.

### 5. Before Admit — **B**

Up to **two interview sentences** (may be lies) + **medical check** (health only). No suspicion meter.

### 6. Attack / defense — **Own tower-defense levels**

Dedicated **tower-defense levels**, not only an in-bunker tick that keeps running. Separate TD gameplay.

### 7. First playable prototype — **A**

**Bunker sim only** first (crew, resources, build, infra, teaching). Trade, refugees, and TD come later.

### 8. HUD / resolution — **C + adaptive UI**

Always on: bunker + Food/Water/Air/Power/Gold + Pause/1x + **permanent mini alert strip**.  
**Resolution is adaptive**, not fixed 720p. Graphics are modular/composable so layouts fit multiple resolutions and aspect ratios.

### 9. Tick 0 / onboarding — **D + difficulty**

**Tutorial-gated** unlock of rooms/systems. After that, starting pressure and content follow the **player-chosen difficulty**.

### 10. Time step — **A**

**1 tick = 1 hour**, 24 ticks = 1 day. Needs resolve daily; production advances every tick. Pause/1x do not change outcomes.

## Vertical slice implication (from answers)

**Slice A (first playable):** deterministic bunker sim — founding crew, adaptive HUD, auto-fill + assign + job-lock, resource flow, modular construction/infra with downstream failures, tutorial-gated unlock scaled by difficulty, teaching.  
**Later:** clan trade, refugees (interview + medical), dedicated TD levels, 2x/5x purchase UI, leaderboard.

## Not claimed

Content pack, full room economy, and playable loop are not finished by this grill alone.
