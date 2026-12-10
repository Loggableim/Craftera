# The Last 100 — Extraction & Dependency Audit Plan (`MCP-14`)

> **Audit Date:** 2026-12-10  
> **Work Item:** `MCP-14` (Phase D — Repo Separation Prep; precedes `MCP-15` & `MCP-16`)  
> **Related:** [`docs/PERSISTENT_GOAL_MCP.md`](PERSISTENT_GOAL_MCP.md), [`docs/adr/ADR-MCP-001-universal-mcp-engine.md`](adr/ADR-MCP-001-universal-mcp-engine.md), [`docs/MCP_SETUP.md`](MCP_SETUP.md), [`mcp/externalGame.js`](../mcp/externalGame.js)  
> **Scope Guard:** `MCP-14` is **strictly a read-only audit and migration plan**. No files under `games/the-last-100/`, `tests/`, `scripts/`, or `docs/` are moved or deleted in this work item.

---

## 1. Executive Summary

Programmatic audit of the Craftera repository confirms that **Craftera's core engine, simulation kernel, MCP server, runtime, platform, studio, client, server, AI, and content-tools layers have ZERO runtime `require()` imports into `games/the-last-100/`**.

| Audit Dimension | Measured Result | Phase D Action |
| --- | --- | --- |
| **Runtime `require()` into `games/the-last-100/`** (across all 10 core/platform/tool directories) | **0** | Verified clean; enforced by `tests/mcpExtractionAudit.test.js` |
| **Runtime default file path into `games/the-last-100/`** | **1** (`simulation/harness/liveReport.js:15`) | Decouple `DEFAULT_OUT` (require `outDir` or default to temp dir) in `MCP-16` |
| **Reverse dependencies (`games/the-last-100/` -> Craftera)** | **6** Craftera modules (+ 2 test-only helpers) | Bind via `craftera.json` + `mcp/externalGame.js` (`loadCrafteraSdk`) / `@craftera/simulation` in `MCP-15` |
| **`platform/entitlements/` & `platform/records/`** | Generic (`node:fs` + `node:path` only; 0 game imports) | **STAY in Craftera**; expose via SDK, split tests, generalize docs |
| **Test suite (`tests/` — 204 `.test.js` baseline + `.gitkeep`)** | **93** Migrate · **2** Split · **3** Decouple · **106** Stay (+1 `mcpExtractionAudit.test.js` = **107** Stay) | Migrate 95 game tests (2 split); decouple 3 multi-pack/registry tests in `MCP-16` |
| **CLI scripts (`scripts/` — 27 files)** | **11** Migrate · **1** Decouple (`sim-accept.js`) · **15** Stay | Migrate 11 (incl. `sim-difficulty-report.js`); decouple `sim-accept.js` help/default |
| **`package.json` scripts (9 entries)** | **6** Migrate · **3** Stay | Move 6 scripts (incl. `sim:difficulty`) to `Loggableim/the-last-100` |
| **Docs (`docs/` — 31 existing files)** | **13** Migrate (`13.31 MB`, incl. 7 GUI PNGs) · **4** Decouple · **14** Stay (+ this plan = **15**) | Move game docs + GUI concepts to `Loggableim/the-last-100`; trim links in Craftera |
| **Clean worktree footprint (`games/the-last-100/`)** | **610.71 MB** / **3,907 files** (**69.07%** of `884.18 MB` total) | Total extraction payload (incl. `docs/design/the-last-100/`, tests, scripts, docs) = **624.74 MB** (**70.66%** of clean worktree; **~75%+** with Godot `.godot/imported/` cache) |

---

## 2. Repository Size & File-Count Audit

Measured programmatically across the clean git worktree (excluding `.git` metadata and `node_modules`).

### 2.1 Top-Level Working-Tree Breakdown

| Path | Files | Size (MB) | Exact Bytes | Share of Worktree | Phase D Disposition |
| --- | ---: | ---: | ---: | ---: | --- |
| `games/the-last-100/` | 3,907 | **610.71** | 640,378,735 | **69.07%** | **MIGRATE** -> `Loggableim/the-last-100` |
| `games/demo-outpost/` | 9 | 0.02 | 20,861 | <0.01% | **STAY** (tiny reference smoke pack) |
| `runtime/` | 7,262 | 244.47 | 256,347,696 | 27.65% | **STAY** (shared Godot compiler, host, CC0 asset library) |
| `docs/` *(incl. `docs/design/the-last-100/`: 13.05 MB)* | 31 | 13.46 | 14,110,828 | 1.52% | **SPLIT** (13.31 MB Migrate, 0.15 MB Stay) |
| `_tmp_gas_scout/` | 136 | 9.70 | 10,174,766 | 1.10% | **HOUSEKEEPING** (temp Asset Store scout zips, not part of Last 100) |
| `_tmp_gas_scout2/` | 2 | 3.63 | 3,808,518 | 0.41% | **HOUSEKEEPING** (temp Asset Store scout zips) |
| `tests/` *(pre-`mcpExtractionAudit.test.js`)* | 205 | 1.22 | 1,284,501 | 0.14% | **SPLIT** (95 files / 0.68 MB Migrate/Split; 109+1 Stay/Decouple) |
| `simulation/` | 49 | 0.32 | 332,944 | 0.04% | **STAY** (1 default path decoupled in `harness/liveReport.js`) |
| `mcp/` | 9 | 0.21 | 215,440 | 0.02% | **STAY** (universal MCP server + external-game SDK) |
| `studio/` | 43 | 0.10 | 103,824 | 0.01% | **STAY** |
| `platform/` | 32 | 0.08 | 80,301 | 0.01% | **STAY** (incl. `entitlements/` & `records/`) |
| `scripts/` | 27 | 0.07 | 68,569 | 0.01% | **SPLIT** (11 files / 42.7 KB Migrate; 1 Decouple; 15 Stay) |
| `engine/` | 34 | 0.04 | 45,549 | <0.01% | **STAY** |
| `tools/` | 10 | 0.04 | 37,697 | <0.01% | **STAY** (trim Last 100 notes optionally) |
| `client/` | 19 | 0.03 | 31,213 | <0.01% | **STAY** |
| `ai/` | 15 | 0.03 | 27,578 | <0.01% | **STAY** |
| `server/` | 3 | 0.02 | 17,341 | <0.01% | **STAY** |
| `bin/` | 1 | 0.01 | 12,044 | <0.01% | **STAY** (`bin/craftera-mcp.js`) |
| `content-tools/` | 3 | 0.01 | 8,440 | <0.01% | **STAY** |
| `.github/` | 1 | 0.01 | 7,559 | <0.01% | **STAY** (`godot-quickjs.yml`) |
| Root files (`README.md`, `LICENSE`, `package.json`, `.gitignore`) | 4 | 0.01 | 13,208 | <0.01% | **STAY** (update `README.md`, `package.json`, `.gitignore` in `MCP-16`) |
| `examples/` & `templates/` | 2 | 0.00 | 0 | 0.00% | **STAY** |
| **Total Working Tree** | **11,804** | **884.18** | **927,127,612** | **100.00%** | — |

### 2.2 `games/the-last-100/` Internal Breakdown

| Subpath inside `games/the-last-100/` | Files | Size (MB) | Notes |
| --- | ---: | ---: | --- |
| `godot/` | 3,677 | **581.40** | Godot 4.7 project (`assets/`: **299.46 MB** / 1,899 files; `device-captures/`: **278.96 MB** / 1,038 files; `tools/`: 1.33 MB / 507 files; `scripts/`: 1.23 MB / 130 files; `scenes/`: 0.24 MB / 44 files; `ui/`, `materials/`, `themes/`, `addons/`, `data/`, `docs/`, `environments/`, `android/`) |
| `design/` | 41 | **28.06** | Game design docs, quality gate, visual concepts |
| `rules/` | 52 | 0.35 | 16 pure-JS rule modules (`founding-crew`, `gold`, `construction`, `labor`, `teaching`, `infrastructure`, `refugees`, `trade`, `defense`, `dynamic-difficulty`, `speed`, `disease`, `weather`, `events`, `government`, `morale`, `families`, `logistics`, `maintenance`, `progression`, `recruitment`, `sabotage`, `score`, `tower-defense`, `room-devices`, `loot-items`) |
| `host/` | 49 | 0.31 | Authoritative Node host, desktop HTTP sidecar (`host/sidecar/`), smoke runners, snapshot exporters |
| `tools/` | 28 | 0.20 | Android deploy scripts, growth/visible replay helpers |
| `content/` | 20 | 0.13 | Versioned JSON content pack (`manifest.json`, `rooms.json`, `resources.json`, `loot-items.json`, `validatePack.js`, etc.) |
| `minigames/` | 15 | 0.08 | Deterministic minigame evaluators (`scavenge-v2`, `convoy-run`, `power-dispatch`, etc.) |
| `benchmark/` | 7 | 0.04 | Survival benchmark queue, ledger, calendar, signed receipts |
| `presentation/` | 6 | 0.03 | HUD/overlay snapshot projectors |
| `slice-a/` | 3 | 0.02 | Slice A descriptor & contract glue |
| `harness/` & `soak/` | 4 | 0.02 | Slice A harness & multi-seed soak runner |
| Top-level MDs (`GOAL.md`, `RELEASE.md`, `STORE_DRAFT.md`, `SLICE_A.md`, `CONTENT_STATUS.md`) | 5 | 0.07 | Product docs & release notes |
| **Subtotal `games/the-last-100/`** | **3,907** | **610.71** | — |

### 2.3 Footprint Reduction Summary (Clean Worktree vs. Godot-Imported Checkout)

- **Clean worktree delta (tracked files only):**
  - `games/the-last-100/`: **610.71 MB** (3,907 files)
  - `docs/design/the-last-100/` (7 GUI concept PNGs + README): **13.05 MB** (8 files)
  - Migrated `tests/theLast100*.test.js` (95 files): **0.68 MB** (696.9 KB)
  - Migrated `docs/*.md` (5 files): **0.26 MB** (267.0 KB)
  - Migrated `scripts/*` (11 files): **0.04 MB** (42.7 KB)
  - **Total Extraction Payload:** **624.74 MB** (**4,026 files**) -> shrinks clean Craftera working tree from **884.18 MB** to **259.44 MB** (**-70.66%** size, **-34.11%** file count).
  - If separate housekeeping also removes `_tmp_gas_scout/` + `_tmp_gas_scout2/` (13.33 MB / 138 files), clean Craftera drops to **246.11 MB** (**-72.17%**).
- **Developer checkout delta (explaining the 2026-12-10 baseline of `826.8 MB vs. 273.3 MB` in `PERSISTENT_GOAL_MCP.md`):**
  - When Godot 4.7 opens `games/the-last-100/godot/`, Godot generates ~**216 MB** of gitignored `.godot/imported/` cache inside `games/the-last-100/godot/.godot/`. That directory does not exist in a fresh git worktree (`craftera-mcp`), which is why the tracked working tree measures **610.71 MB** vs. **273.46 MB** rest (and **826.8 MB** vs. **273.3 MB**, i.e., **~75.2%**, in an active Godot checkout).

---

## 3. Engine & Platform Boundary Scan (Every Coupling Point)

Every text and JavaScript file under the 10 core/platform/tool directories (`engine/`, `runtime/`, `platform/`, `ai/`, `server/`, `studio/`, `client/`, `simulation/`, `mcp/`, `content-tools/`) — plus `bin/`, `tools/`, `.github/`, `examples/`, `templates/`, and root files — was scanned programmatically for `games/the-last-100`, `the-last-100`, `last100`, `last-100`, and `games/`.

### 3.1 Directory-Level Summary

| Directory | Total Files | JS Files | Runtime `require()` -> `games/the-last-100` | Runtime Path -> `games/the-last-100` | Other `games/` Refs | Doc / Comment Mentions of Last 100 | Boundary Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `engine/` | 34 | 24 | **0** | **0** | 0 | 2 (`engine/ads/README.md`) | **CLEAN** |
| `runtime/` | 7,262 | 14 | **0** | **0** | 2 (docs) | 44 (asset catalogs/docs + 2 CC0 folder names) | **CLEAN (code)** |
| `platform/` | 32 | 23 | **0** | **0** | 0 | 6 (`entitlements/` & `records/` comments/STATUS) | **CLEAN (code)** |
| `ai/` | 15 | 9 | **0** | **0** | 0 | 0 | **CLEAN** |
| `server/` | 3 | 2 | **0** | **0** | 0 | 0 | **CLEAN** |
| `studio/` | 43 | 3 | **0** | **0** | 0 | 0 | **CLEAN** |
| `client/` | 19 | 9 | **0** | **0** | 0 | 0 | **CLEAN** |
| `simulation/` | 49 | 40 | **0** | **1** (`harness/liveReport.js:15`) | 4 (`contract.js`, `harness/accept.js`, `harness/STATUS.md`) | 3 (`harness/STATUS.md`) | **1 NON-CORE PATH TO DECOUPLE** |
| `mcp/` | 9 | 9 | **0** | **0** | 0 | 1 (`mcp/externalGame.js:8` JSDoc example) | **CLEAN** |
| `content-tools/` | 3 | 2 | **0** | **0** | 3 (`packRegistry.js` dynamic scan, `STATUS.md`) | 3 (`validatePack.js:6` comment, `STATUS.md`) | **CLEAN** |
| `bin/` | 1 | 1 | **0** | **0** | 0 | 0 | **CLEAN** |
| `.github/` | 1 | 0 | **0** | **0** | 0 | 0 | **CLEAN** |
| `tools/` | 10 | 0 | **0** | **0** | 3 (docs) | 34 (scout/addon evaluation `*-NOTE.md`) | **DOCS ONLY** |
| `examples/` & `templates/` | 2 | 0 | **0** | **0** | 0 | 0 | **CLEAN** |

### 3.2 Category A — Runtime Code Coupling (Action Required in `MCP-16`)

1. **`simulation/harness/liveReport.js:15` (Default Output Directory — ONLY runtime path coupling in the entire Craftera codebase):**
   - Exact line: `const DEFAULT_OUT = path.join(__dirname, '..', '..', 'games', 'the-last-100', 'godot', 'data', 'live');`
   - Behavior: When `writeSeededHostReport({ seed })` is called without `options.outDir`, it creates and writes `games/the-last-100/godot/data/live/sim_accept_report.json`.
   - Prior art already exists in Craftera: `simulation/package/api/liveReport.js:5-8` already rejects missing `outDir` with `throw new TypeError('writeSeededHostReport requires outDir')`.
   - **`MCP-16` Fix:** Change `DEFAULT_OUT` to a neutral generic path (e.g. `path.join(os.tmpdir(), 'craftera-sim-live')` or `path.join(__dirname, '..', '..', '.data', 'sim-live')`) or require `outDir` explicitly when invoked via `scripts/sim-accept.js --write`, and update `scripts/sim-accept.js:43` help text + `simulation/harness/STATUS.md:22`.
2. **`simulation/harness/demoReport.js:12-45` (Soft Fixture Naming — STAYS):**
   - Zero `the-last-100` imports or strings, but defines fixture HUD chip IDs `hud.chip.{food,water,air,power,gold}`. Exported as `@craftera/simulation/harness/liveReport` for bridge smoke tests and asserted by `tests/simulationHarness.test.js:136-140`.
   - **Action:** Keep unchanged as a generic seeded HUD fixture (preserves `@craftera/simulation` compatibility for `Loggableim/the-last-100`).
3. **`simulation/harness/accept.js:6` (`games/demo-outpost` — STAYS):**
   - Exact line: `const { runDemoOutpostScenario } = require('../../games/demo-outpost/host');`
   - **Action:** Keep intact. `games/demo-outpost/` (9 files, 0.02 MB) remains in Craftera as the minimal synthetic reference pack proving multi-game kernel reuse.
4. **`content-tools/packRegistry.js:12` (Dynamic `GAMES_DIR` — STAYS):**
   - Exact line: `const GAMES_DIR = path.resolve(__dirname, '..', 'games');`
   - Dynamically discovers every `games/<id>/content/manifest.json`. Removing `games/the-last-100/` does not break `packRegistry.js` (it will cleanly return `['demo-outpost']`). Optional improvement in `MCP-16`: accept optional `{ gamesDir }` parameter on `listPacks/getPack/loadManifest` so `tests/packRegistry.test.js` can test multi-pack discovery against temporary fixture folders.

### 3.3 Category B — Exact File + Line Catalog of Non-Runtime Mentions

Every non-runtime mention (Markdown docs, JSDoc comments, `.gitignore`, asset catalogs) recorded for completeness:

- **`engine/` (2 lines):**
  - `engine/ads/README.md:7,9` — notes that Last 100 Slice A is ad-free. *(Optional trim in `MCP-16`.)*
- **`platform/` (6 lines):**
  - `platform/entitlements/localEntitlements.js:4` — JSDoc header (`Local speed-entitlement persistence for The Last 100.`). *(Generalize in `MCP-16`.)*
  - `platform/entitlements/STATUS.md:3,22` — references The Last 100 & `tests/theLast100LocalEntitlements.test.js`. *(Update to `tests/localEntitlements.test.js` in `MCP-16`.)*
  - `platform/records/localSurvivalRecords.js:4` — JSDoc header (`Local survival records for The Last 100.`). *(Generalize in `MCP-16`.)*
  - `platform/records/STATUS.md:3,31` — references The Last 100 & `tests/theLast100Records.test.js`. *(Update to `tests/localSurvivalRecords.test.js` in `MCP-16`.)*
- **`simulation/` (5 lines):**
  - `simulation/contract.js:44-45` — generic template strings `'games/<game-id>/content/'`, `'games/<game-id>/presentation/'` *(stays)*.
  - `simulation/harness/STATUS.md:13,18,22` — references `the-last-100`, `games/the-last-100/host/dayCycle.js`, and `games/the-last-100/godot/data/live/sim_accept_report.json`. *(Update in `MCP-16`.)*
- **`content-tools/` (3 lines):**
  - `content-tools/validatePack.js:6` — JSDoc note (`...or encode The Last 100 rules.`). *(Optional generalize.)*
  - `content-tools/STATUS.md:7,10` — states registry discovers The Last 100 and Ridge Watch. *(Update in `MCP-16` to Ridge Watch + external packs.)*
- **`mcp/` (1 line):**
  - `mcp/externalGame.js:8` — JSDoc example listing `Loggableim/the-last-100` as an external game repo. *(Stays — accurate post-extraction!)*
- **`runtime/assets/` & `runtime/audio/` (44 lines + 2 CC0 folder names):**
  - Two CC0 asset folders inside Craftera's shared library carry `last100` in their folder name:
    - `runtime/assets/sprites/effects/kenney-particles-last100/` (37 files, 2.58 MB — CC0 Kenney sparks/smoke/flash)
    - `runtime/assets/sprites/ui/last100-hud-png/` (6 files, 0.01 MB — CC0 64×64 food/water/power/scrap PNGs)
    - Plus `runtime/assets/sprites/loot-items/` (410 files, 0.71 MB — mirrored icons whose `SOURCE.md:4,6,10` cites `games/the-last-100/content/loot-items.json` and `SHIP_EXCLUDE.md`).
  - Note: `games/the-last-100/godot/assets/` already holds its own self-contained copies of these assets, so extraction does **not** depend on `runtime/assets/`.
  - Catalog/doc lines referencing `The Last 100` / `games/the-last-100`:
    - `runtime/assets/LICENSE_INDEX.md:23,42,47,50,51,52,53,54,56,93,102,124,129,137,139,145`
    - `runtime/assets/sprites/CATALOG.md:49,99,103,104,105,106`
    - `runtime/assets/sprites/characters/CATALOG.md:26`
    - `runtime/assets/sprites/README.md:27,36,38`
    - `runtime/assets/sprites/GODOT_ASSET_STORE_NOTES.md:35`
    - `runtime/assets/sprites/effects/cs5475-free-pixel-loops/SOURCE.md:11`
    - `runtime/assets/sprites/effects/kenney-particles-last100/SOURCE.md:5`
    - `runtime/assets/sprites/loot-items/SOURCE.md:4,6,10`
    - `runtime/assets/sprites/tiles/coldcoffee-factory/SOURCE.md:8`
    - `runtime/assets/sprites/tiles/fuzzywuzzie-bunker-office/SOURCE.md:8`
    - `runtime/assets/sprites/tiles/industrial/SOURCE.md:13`
    - `runtime/assets/sprites/ui/last100-hud-png/SOURCE.md:1,4`
    - `runtime/assets/models/arishdev/fire-extinguisher/SOURCE.md:10`
    - `runtime/assets/models/devsbutpersian1/modern-interior/SOURCE.md:11`
    - `runtime/assets/models/GODOT_ASSET_STORE_PROPS_NOTES.md:36`
    - `runtime/assets/models/kenney-factory/SOURCE.md:5`
    - `runtime/assets/shaders/cashew-universal-transition/SOURCE.md:11`
    - `runtime/audio/GODOT_ASSET_STORE_NOTES.md:31`
    - `runtime/audio/README.md:3,25`
  - **Action:** Keep the CC0 assets in Craftera's shared library (`tests/spriteLibraryCatalog.test.js` validates `runtime/assets/sprites/`); in `MCP-16`, remove broken `games/the-last-100/` mirror path references from `LICENSE_INDEX.md`, `CATALOG.md`, and `SOURCE.md` files (and optionally rename `kenney-particles-last100` / `last100-hud-png` in a later catalog polish).
- **`tools/` (34 lines across 9 evaluation notes):**
  - `tools/apollo-collection-01-NOTE.md:5,23,50,54`
  - `tools/ASSET_STORE_SCOUT_UPDATED.md:24,25,27,28,33`
  - `tools/character-creator-NOTE.md:7,14,15,35,39`
  - `tools/crabbyconsole-NOTE.md:25`
  - `tools/crossindie-ads-NOTE.md:5,32,47,54,58,62`
  - `tools/framegauge-NOTE.md:11,15`
  - `tools/patient-bus-NOTE.md:21,25,30,39`
  - `tools/phantomconsole-NOTE.md:7`
  - `tools/SPACE_SPINOFF.md:3,4,20,47,54,55`
  - **Action:** Non-runtime research notes; stay in Craftera (optional cleanup later).
- **Root files:**
  - `.gitignore:34-36` — ignores `games/the-last-100/godot/data/live/*.json` and `replays/`. *(Move into `Loggableim/the-last-100/.gitignore` in `MCP-15`, remove from Craftera `.gitignore` in `MCP-16`.)*
  - `README.md:67,69,72,74,75,98,129,143,145,146` — smoke commands and doc links pointing to `games/the-last-100/` & `scripts/last100-*`. *(Update in `MCP-16`.)*

---

## 4. Reverse-Dependency Audit: What `games/the-last-100/` Imports from Craftera

To ensure `Loggableim/the-last-100` runs with **zero copied Craftera engine code** in `MCP-15`, every `require(...)` leaving `games/the-last-100/` (and its 95 tests / 11 scripts) was audited.

### 4.1 Complete Cross-Repo Import Surface

| # | Craftera Module Imported | Callers in `games/the-last-100/` | Callers in `tests/` & `scripts/` | Available in `mcp/externalGame.js` (`loadCrafteraSdk`)? | Available in `@craftera/simulation` (`simulation/package/`)? | `MCP-15` Resolution Strategy |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `simulation/kernel` | **9 files:** `benchmark/index.js:3`, `benchmark/queue.js:7`, `benchmark/receipt.js:5`, `host/index.js:13`, `host/refugeeArrival.js:3`, `host/sidecar/defense.js:3`, `host/sidecar/session.js:20`, `soak/index.js:14`, `tools/test-benchmark-retry-http.js:12` | 24 `theLast100*.test.js` files | **Yes** (`sdk.kernel`) | **Yes** (`@craftera/simulation` / `/kernel`) | Bind via `lib/crafteraSdk.js` (`sdk.kernel`) |
| 2 | `simulation/kernel/ids` (`formatEntityId`) | **1 file:** `host/refugeeArrival.js:4` | 2 tests (`theLast100RecruitmentPlanner.test.js`, `theLast100RefugeeArrival.test.js`) | Via `sdk.engineRoot` (`simulation/kernel/ids`) | **Yes** (`@craftera/simulation/kernel/ids`) | Resolve `path.join(sdk.engineRoot, 'simulation/kernel/ids')` in `lib/crafteraSdk.js` |
| 3 | `simulation/kernel/persistence` (`createSaveDocument`) | 0 game files | 1 test (`theLast100SidecarLesson.test.js`) | Via `sdk.engineRoot` (`simulation/kernel/persistence`) | **Yes** (`@craftera/simulation/kernel/persistence`) | Resolve `path.join(sdk.engineRoot, 'simulation/kernel/persistence')` in `lib/crafteraSdk.js` |
| 4 | `simulation/contract.js` | **1 file:** `slice-a/descriptor.js:11` | 1 test (`theLast100SliceA.test.js`) | Via `sdk.engineRoot` (`simulation/contract.js`) | **Yes** (`@craftera/simulation/contract`) | Resolve `path.join(sdk.engineRoot, 'simulation/contract.js')` in `lib/crafteraSdk.js` |
| 5 | `simulation/harness` (`writeSeededHostReport`) | **1 file:** `host/smoke/bridgeSmoke.js:17` | 1 script (`scripts/export-last100-host.js:5`) | Via `sdk.engineRoot` (`simulation/harness/liveReport`) | **Yes** (`@craftera/simulation/harness/liveReport`) | Resolve `path.join(sdk.engineRoot, 'simulation/harness/liveReport')` (always passing explicit `outDir`) |
| 6 | `platform/entitlements/localEntitlements` | **1 file:** `host/sidecar/session.js:45` | 1 test (`theLast100LocalEntitlements.test.js:16`) | **Gap** — resolve via `sdk.engineRoot` (or add `sdk.platform` export) | **No** | Resolve `path.join(sdk.engineRoot, 'platform/entitlements/localEntitlements')` via `lib/crafteraSdk.js` |
| 7 | `platform/records/localSurvivalRecords` | **1 file:** `host/sidecar/session.js:44` | 1 test (`theLast100Records.test.js:17`) | **Gap** — resolve via `sdk.engineRoot` (or add `sdk.platform` export) | **No** | Resolve `path.join(sdk.engineRoot, 'platform/records/localSurvivalRecords')` via `lib/crafteraSdk.js` |
| 8 | `runtime/godot/runtimeSession` (`godotBinary`) | 0 game files | 1 test (`theLast100CouncilUi.test.js:16`) | **Yes** (`sdk.godotTools.detectGodotBinary()`) | **No** | Replace with `sdk.godotTools.detectGodotBinary().binaryPath` (or resolve `runtime/godot/runtimeSession`) |

> **Key Audit Finding (SDK Gap):** Existing `simulation/package/manifest.json` (`@craftera/simulation`) already exports items 1–5 (verified offline in `games/the-last-100/host/smoke/INSTALLED_CORE.md`), while `mcp/externalGame.js` (`loadCrafteraSdk()`) exposes `engineRoot`, `kernel`, `hostContract`, `bundleKernel`, `projectApi`, and `godotTools`. Items **6 & 7** (`platform/entitlements/localEntitlements` and `platform/records/localSurvivalRecords`) are used by `host/sidecar/session.js` and are **not** in `@craftera/simulation` yet. In `MCP-15`, resolving all 8 surfaces through a single game-side adapter `lib/crafteraSdk.js` backed by `resolveCrafteraEngine(__dirname)` from `mcp/externalGame.js` guarantees **zero copied Craftera code** and clean fallback to `CRAFTERA_ENGINE_DIR` or sibling `../Craftera`.

### 4.2 Non-JS External Path References Inside `games/the-last-100/`

- `games/the-last-100/godot/addons/craftera_audio/{audio_manager.gd,plugin.gd}` — already self-contained copy inside `godot/addons/craftera_audio/` (comments only mention `runtime/audio/README.md`).
- `games/the-last-100/content/loot-items.json:6` & `games/the-last-100/godot/assets/loot/items/GENERATED.json:12-13` — metadata notes mentioning `runtime/assets/sprites/loot-items` and local Windows path `C:/Users/proki/Documents/godotengine/...`. Non-runtime; update in `MCP-15`.
- `games/the-last-100/godot/device-captures/playtest/{_expbtn.py,_findbtn.py,_rail.py,_resize.py,_segs.py}` — ad-hoc screenshot inspection scripts containing hardcoded `C:\Users\proki\Documents\godotengine\games\the-last-100\...` paths; migrate with `device-captures/` (or prune ad-hoc scratch scripts during `MCP-15`).

---

## 5. Audit of `platform/entitlements/` & `platform/records/`

Both modules were inspected line-by-line to determine whether they belong in **Craftera (`STAY`)** or in **The Last 100 (`MIGRATE`)**.

### 5.1 `platform/entitlements/localEntitlements.js` (127 lines)

- **Imports:** `node:fs`, `node:path` **only** (zero imports from `games/`, `simulation/`, or `engine/`).
- **Functionality:** Atomic JSON file persistence (`entitlements.json` via `.tmp` + rename) for offline simulation speed unlock flags (`1x`, `2x`, `5x`), enforcing invariants (`5x` implies `2x`, locked speeds rejected with `EntitlementError`).
- **Current Consumers:** `games/the-last-100/host/sidecar/session.js:45` and `tests/theLast100LocalEntitlements.test.js:16`.
- **Verdict:** **STAY in Craftera (`platform/entitlements/`)**. It is a generic, reusable offline speed-entitlement store for any Craftera simulation game.
- **Required Decoupling (`MCP-16`):**
  1. Update JSDoc line 4 (`localEntitlements.js`) and `platform/entitlements/STATUS.md` lines 3, 22 to remove "for The Last 100" wording and reference `tests/localEntitlements.test.js`.
  2. Split `tests/theLast100LocalEntitlements.test.js` (see Section 6.2).

### 5.2 `platform/records/localSurvivalRecords.js` (254 lines)

- **Imports:** `node:fs`, `node:path` **only** (zero imports from `games/`, `simulation/`, or `engine/`).
- **Functionality:** Atomic local run-record & deterministic replay log storage (`survival-records.json` + `replays/run-<seq>.json`), parameterized by `{ dir, file, rulesVersion }`, validating safe-integer/string `seed`, `survivalTicks`, `population`, 64-hex SHA-256 `stateHash`, `difficultyId`, and optional `replay: { seed, batches }`.
- **Current Consumers:** `games/the-last-100/host/sidecar/session.js:44` and `tests/theLast100Records.test.js:17`.
- **Verdict:** **STAY in Craftera (`platform/records/`)**. It is a generic, replay-verifiable local record store for any deterministic Craftera game.
- **Required Decoupling (`MCP-16`):**
  1. Update JSDoc line 4 (`localSurvivalRecords.js`) and `platform/records/STATUS.md` lines 3, 31 to remove "for The Last 100" wording and reference `tests/localSurvivalRecords.test.js`.
  2. Split `tests/theLast100Records.test.js` (see Section 6.2).
  3. *(Optional polish)* Line 187 computes `survivalDays: Math.floor(survivalTicks / 24)` — expose `ticksPerDay` as an optional constructor option (default `24`) for games with different tick cadences (e.g. `demo-outpost`'s 48 ticks/day).

---

## 6. Complete Classification of `tests/`

At audit time, `tests/` contains **205 entries**: **204** `*.test.js` files + `tests/.gitkeep` *(note: the 2026-12-10 baseline of 197 test files in `PERSISTENT_GOAL_MCP.md` grew by 7 `mcp*.test.js` files during `MCP-01..06` and `MCP-10/11`; adding `tests/mcpExtractionAudit.test.js` in `MCP-14` brings the total to **205** `*.test.js` files)*.

### 6.1 Summary Counts

| Category | Count | Action |
| --- | ---: | --- |
| **MIGRATE** (pure *The Last 100* game tests) | **93** | Move to `Loggableim/the-last-100/tests/` (`MCP-15`), delete from Craftera (`MCP-16`) |
| **SPLIT** (generic `platform/` unit tests + Last 100 sidecar tests) | **2** | Keep generic unit tests in Craftera (`tests/localEntitlements.test.js`, `tests/localSurvivalRecords.test.js`); move sidecar integration tests to `Loggableim/the-last-100` |
| **DECOUPLE** (multi-pack / registry tests coupled to `games/the-last-100/`) | **3** | Refactor in `MCP-16` to test against `games/demo-outpost/` + synthetic fixture pack; **STAY in Craftera** |
| **STAY** (engine, runtime, platform, AI, studio, client, server, simulation, MCP) | **106** (+1 `mcpExtractionAudit.test.js` = **107**) | Remain in Craftera untouched (includes 6 tests with non-breaking string assertions/guards) |
| **Total `*.test.js`** | **204** (**205** w/ `MCP-14`) | Post-`MCP-16` Craftera suite: **112** `*.test.js` files (`107 Stay + 3 Decoupled + 2 Split generic`) |

### 6.2 Detailed Analysis of the 2 `SPLIT` Tests

| File | Generic Craftera Portion (**STAY**) | Game Sidecar Portion (**MIGRATE**) |
| --- | --- | --- |
| `tests/theLast100LocalEntitlements.test.js` | Lines 19–50 (`local entitlements persist unlocks and the selected speed`) -> rename to `tests/localEntitlements.test.js` (imports only `../platform/entitlements/localEntitlements`) | Lines 52–106 (`sidecar restores persisted speed across sessions`, `non-persistent sessions do not write the entitlement file`) -> migrate to `Loggableim/the-last-100/tests/` |
| `tests/theLast100Records.test.js` | Lines 23–83 (`local records persist, sort, and report a best run`, `local records reject invalid hashes, ticks, and seeds`) -> rename to `tests/localSurvivalRecords.test.js` (imports only `../platform/records/localSurvivalRecords`) | Lines 85–184 (`replay verification survives a sidecar save/load roundtrip`, `sidecar record-run stores a local record without changing the kernel hash`) -> migrate to `Loggableim/the-last-100/tests/` |

### 6.3 Detailed Analysis of the 3 `DECOUPLE` Borderline Tests

All three currently **fail** if `games/the-last-100/` is deleted without decoupling:

| Test File | Exact Coupling (File + Lines) | Concrete `MCP-16` Decoupling Strategy |
| --- | --- | --- |
| `tests/dualPackIsolation.test.js` | Line 15: `require('../games/the-last-100/host')`; line 96: reads `games/the-last-100/host/index.js`; lines 30–116 compare `the-last-100.slice-a` (`gold`, `room.hydroponics`) vs `demo-outpost` (`scrap`, `rations`, `room.lookout`). | Replace the `the-last-100` scenario with a small inline synthetic second host fixture (e.g., `fixture-glasshouse` defining `cuttings`/`compost` and `room.conservatory`, mirroring `simulation/package/README.md`) executed alongside `games/demo-outpost/host`. Preserves 100% of sequential state-isolation, hash-determinism, and resource-vocabulary separation coverage with zero dependency on `games/the-last-100/`. |
| `tests/demoOutpostPack.test.js` | Line 15: `require('../games/the-last-100/content/validatePack.js')`; line 19: `LAST100 = path.join(ROOT, 'games', 'the-last-100', 'content')`; lines 63–85 (`both packs validate independently with their own validators`). | Replace `LAST100` + `validateLast100` in that test with a synthetic in-memory second content pack fixture (24 ticks/day, 1-hour ticks, distinct room/resource IDs, custom schema validator) validated alongside `games/demo-outpost/content`. Keep all `validateGenericPack` and `demo-outpost` checks unchanged. |
| `tests/packRegistry.test.js` | Lines 34–44: `assert.deepStrictEqual(ids, ['demo-outpost', 'the-last-100'])` and `packs.length === 2`; lines 48–75 call `getPack('the-last-100')` & `loadManifest('the-last-100')`. | (1) Assert default `listPacks()` discovers `['demo-outpost']` cleanly. (2) Add optional `{ gamesDir }` parameter to `content-tools/packRegistry.js` (defaulting to `GAMES_DIR`) so `tests/packRegistry.test.js` creates a temp directory with two synthetic packs (one `product: true`, one `purpose: 'smoke-scenario'`) and proves multi-pack discovery, sorting, flag separation, and duplicate-ID rejection generically. |

### 6.4 Note on 6 `STAY` Tests Containing String Mentions / Boundary Guards

These 6 tests remain **green** even after `games/the-last-100/` is removed and require **no** extraction changes:

- `tests/godotJsHostContract.test.js:480` — negative guard asserting `'the-last-100'` never appears in C++ GDExtension source (**STAY as guard**).
- `tests/simulationContract.test.js:150` — negative guard asserting generic layers never `require` `games/the-last-100` or `simulation/` (**STAY as guard**).
- `tests/simulationKernel.test.js:653` — negative guard asserting `'the-last-100'` never appears in `simulation/kernel/*.js` (**STAY as guard**).
- `tests/demoOutpostScenario.test.js:6,42,45,54,78,131` — negative string assertions (`!== 'the-last-100'`, `doesNotMatch(/games\/the-last-100/)`); zero file/import dependency (**STAY**).
- `tests/demoOutpostSoak.test.js:36` — negative string assertion (`assert.notStrictEqual(result.packId, 'the-last-100')`); zero file/import dependency (**STAY**).
- `tests/simulationHarness.test.js:149-180,205` — calls `writeSeededHostReport({ seed: 1, outDir })` and `scripts/sim-accept.js --write --out <tmpdir>` with explicit temp `outDir`, and tests `report.secondPack.packId === 'demo-outpost'`; already passes without `games/the-last-100/` (**STAY**).

### 6.5 Complete Inventory of All 93 Pure `MIGRATE` Tests

Every file below directly imports from `games/the-last-100/` (or `scripts/sim-difficulty-report.js`, which imports `games/the-last-100/rules/dynamic-difficulty`) and migrates to `Loggableim/the-last-100/tests/`:

| # | Test File | # | Test File | # | Test File |
| ---: | --- | ---: | --- | ---: | --- |
| 1 | `tests/theLast100ArrivalIdentity.test.js` | 32 | `tests/theLast100Gold.test.js` | 63 | `tests/theLast100SidecarBenchmark.test.js` |
| 2 | `tests/theLast100ArrivalWorkProjection.test.js` | 33 | `tests/theLast100Government.test.js` | 64 | `tests/theLast100SidecarCalendar.test.js` |
| 3 | `tests/theLast100AttackInterstitial.test.js` | 34 | `tests/theLast100HostExport.test.js` | 65 | `tests/theLast100SidecarCheckpoint.test.js` |
| 4 | `tests/theLast100Benchmark.test.js` | 35 | `tests/theLast100HostPresentation.test.js` | 66 | `tests/theLast100SidecarDefense.test.js` |
| 5 | `tests/theLast100BenchmarkCalendar.test.js` | 36 | `tests/theLast100HudSnapshot.test.js` | 67 | `tests/theLast100SidecarEventDraw.test.js` |
| 6 | `tests/theLast100BenchmarkLedger.test.js` | 37 | `tests/theLast100InfraOverlaySnapshot.test.js` | 68 | `tests/theLast100SidecarExpandIdentity.test.js` |
| 7 | `tests/theLast100BenchmarkQueue.test.js` | 38 | `tests/theLast100Infrastructure.test.js` | 69 | `tests/theLast100SidecarGenerator.test.js` |
| 8 | `tests/theLast100BenchmarkReceipt.test.js` | 39 | `tests/theLast100IntroFlow.test.js` | 70 | `tests/theLast100SidecarGeneratorIdentity.test.js` |
| 9 | `tests/theLast100BridgeSmoke.test.js` | 40 | `tests/theLast100Labor.test.js` | 71 | `tests/theLast100SidecarLesson.test.js` |
| 10 | `tests/theLast100BunkerIdentity.test.js` | 41 | `tests/theLast100Logistics.test.js` | 72 | `tests/theLast100SidecarMaintenance.test.js` |
| 11 | `tests/theLast100Construction.test.js` | 42 | `tests/theLast100LootItems.test.js` | 73 | `tests/theLast100SidecarRecruitment.test.js` |
| 12 | `tests/theLast100ContentPack.test.js` | 43 | `tests/theLast100Maintenance.test.js` | 74 | `tests/theLast100SidecarRoomUpgrades.test.js` |
| 13 | `tests/theLast100ConvoyRun.test.js` | 44 | `tests/theLast100Minigames.test.js` | 75 | `tests/theLast100SidecarSessionEpoch.test.js` |
| 14 | `tests/theLast100CouncilSidecar.test.js` | 45 | `tests/theLast100Morale.test.js` | 76 | `tests/theLast100SidecarSlotListing.test.js` |
| 15 | `tests/theLast100CouncilUi.test.js` | 46 | `tests/theLast100PipeParity.test.js` | 77 | `tests/theLast100SidecarTrade.test.js` |
| 16 | `tests/theLast100CrewIdentity.test.js` | 47 | `tests/theLast100PowerDispatch.test.js` | 78 | `tests/theLast100SidecarTradeReceipt.test.js` |
| 17 | `tests/theLast100CrewSidecar.test.js` | 48 | `tests/theLast100Presentation.test.js` | 79 | `tests/theLast100SliceA.test.js` |
| 18 | `tests/theLast100CrewSnapshot.test.js` | 49 | `tests/theLast100Progression.test.js` | 80 | `tests/theLast100SliceAHarness.test.js` |
| 19 | `tests/theLast100DayCycle.test.js` | 50 | `tests/theLast100Recruitment.test.js` | 81 | `tests/theLast100SliceBSmoke.test.js` |
| 20 | `tests/theLast100DefenseReceipt.test.js` | 51 | `tests/theLast100RecruitmentPlanner.test.js` | 82 | `tests/theLast100Soak.test.js` |
| 21 | `tests/theLast100DefenseReceiptHttp.test.js` | 52 | `tests/theLast100RefugeeArrival.test.js` | 83 | `tests/theLast100Speed.test.js` |
| 22 | `tests/theLast100DefenseSidecarIntegration.test.js` | 53 | `tests/theLast100Refugees.test.js` | 84 | `tests/theLast100SpeedSidecar.test.js` |
| 23 | `tests/theLast100DesktopCrewClockHttp.test.js` | 54 | `tests/theLast100RoomDevices.test.js` | 85 | `tests/theLast100SupplyDayReceipt.test.js` |
| 24 | `tests/theLast100DifficultyReport.test.js` | 55 | `tests/theLast100RulesIndex.test.js` | 86 | `tests/theLast100SupplyShifts.test.js` |
| 25 | `tests/theLast100Disease.test.js` | 56 | `tests/theLast100Sabotage.test.js` | 87 | `tests/theLast100Teaching.test.js` |
| 26 | `tests/theLast100DynamicDifficulty.test.js` | 57 | `tests/theLast100ScavengeV2.test.js` | 88 | `tests/theLast100TowerDefense.test.js` |
| 27 | `tests/theLast100EventSidecar.test.js` | 58 | `tests/theLast100Scenario.test.js` | 89 | `tests/theLast100TowerDefenseSmoke.test.js` |
| 28 | `tests/theLast100Events.test.js` | 59 | `tests/theLast100Score.test.js` | 90 | `tests/theLast100Trade.test.js` |
| 29 | `tests/theLast100Families.test.js` | 60 | `tests/theLast100Sidecar.test.js` | 91 | `tests/theLast100VerticalNarrative.test.js` |
| 30 | `tests/theLast100FoundingCrew.test.js` | 61 | `tests/theLast100SidecarArrival.test.js` | 92 | `tests/theLast100VisibleReplay.test.js` |
| 31 | `tests/theLast100GameflowSmoke.test.js` | 62 | `tests/theLast100SidecarAssignIdentity.test.js` | 93 | `tests/theLast100Weather.test.js` |

*(Plus the sidecar portions of #94 `tests/theLast100LocalEntitlements.test.js` and #95 `tests/theLast100Records.test.js` -> all **95** `theLast100*.test.js` files accounted for.)*

### 6.6 Complete Inventory of All 106 (+1) `STAY` Tests

All generic engine, platform, runtime, AI, studio, client, server, simulation, and MCP tests remaining in `Loggableim/Craftera`:

| # | Test File | # | Test File | # | Test File |
| ---: | --- | ---: | --- | ---: | --- |
| 1 | `tests/aiContext.test.js` | 37 | `tests/mcpCliAndExternalGame.test.js` | 73 | `tests/runtimeHost.test.js` |
| 2 | `tests/aiProvider.test.js` | 38 | `tests/mcpExtractionAudit.test.js` *(new in `MCP-14`)* | 74 | `tests/runtimeSession.test.js` |
| 3 | `tests/architect.test.js` | 39 | `tests/mcpGodotTools.test.js` | 75 | `tests/saveIsolation.test.js` |
| 4 | `tests/architecture.test.js` | 40 | `tests/mcpGuidesAndPrompts.test.js` | 76 | `tests/scene.test.js` |
| 5 | `tests/authService.test.js` | 41 | `tests/mcpPersistentGoal.test.js` | 77 | `tests/sceneCommands.test.js` |
| 6 | `tests/behaviors.test.js` | 42 | `tests/mcpProjectTools.test.js` | 78 | `tests/sceneCompiler.test.js` |
| 7 | `tests/capabilities.test.js` | 43 | `tests/mcpServerCore.test.js` | 79 | `tests/scriptBridge.test.js` |
| 8 | `tests/commandApi.test.js` | 44 | `tests/mcpSimulationTools.test.js` | 80 | `tests/search.test.js` |
| 9 | `tests/commandDispatcher.test.js` | 45 | `tests/modelProfiles.test.js` | 81 | `tests/serialization.test.js` |
| 10 | `tests/commandHistory.test.js` | 46 | `tests/modificationPreview.test.js` | 82 | `tests/setPropertyCommand.test.js` |
| 11 | `tests/commandTools.test.js` | 47 | `tests/openaiCompatibleProvider.test.js` | 83 | `tests/simulationAccounting.test.js` |
| 12 | `tests/component.test.js` | 48 | `tests/packageBuilder.test.js` | 84 | `tests/simulationCompactionAndMigrations.test.js` |
| 13 | `tests/componentCommands.test.js` | 49 | `tests/packageDownload.test.js` | 85 | `tests/simulationContract.test.js` |
| 14 | `tests/contentHash.test.js` | 50 | `tests/packageExclusion.test.js` | 86 | `tests/simulationDecisions.test.js` |
| 15 | `tests/createEntityCommand.test.js` | 51 | `tests/packageStorage.test.js` | 87 | `tests/simulationDefense.test.js` |
| 16 | `tests/creatorProfile.test.js` | 52 | `tests/packageStructure.test.js` | 88 | `tests/simulationExchange.test.js` |
| 17 | `tests/credentialStore.test.js` | 53 | `tests/packageUpload.test.js` | 89 | `tests/simulationHarness.test.js` |
| 18 | `tests/deleteEntityCommand.test.js` | 54 | `tests/packageValidator.test.js` | 90 | `tests/simulationKernel.test.js` |
| 19 | `tests/demoOutpostScenario.test.js` | 55 | `tests/planner.test.js` | 91 | `tests/simulationKnowledge.test.js` |
| 20 | `tests/demoOutpostSoak.test.js` | 56 | `tests/platformApi.test.js` | 92 | `tests/simulationLifecycle.test.js` |
| 21 | `tests/editorPlaythroughSmoke.test.js` | 57 | `tests/playFlow.test.js` | 93 | `tests/simulationPersistence.test.js` |
| 22 | `tests/entity.test.js` | 58 | `tests/playService.test.js` | 94 | `tests/simulationPlant.test.js` |
| 23 | `tests/events.test.js` | 59 | `tests/project.test.js` | 95 | `tests/spriteLibraryCatalog.test.js` |
| 24 | `tests/experience.test.js` | 60 | `tests/projectBuilder.test.js` | 96 | `tests/studioAssetLibrary.test.js` |
| 25 | `tests/experienceRepository.test.js` | 61 | `tests/projectVersionApi.test.js` | 97 | `tests/studioProjectPackage.test.js` |
| 26 | `tests/gameDirector.test.js` | 62 | `tests/publish.test.js` | 98 | `tests/task.test.js` |
| 27 | `tests/gdd.test.js` | 63 | `tests/remoteList.test.js` | 99 | `tests/taskRepository.test.js` |
| 28 | `tests/godotAdapter.test.js` | 64 | `tests/remoteRegistry.test.js` | 100 | `tests/taskStatus.test.js` |
| 29 | `tests/godotJsHostContract.test.js` | 65 | `tests/remoteSearch.test.js` | 101 | `tests/testAsPublished.test.js` |
| 30 | `tests/ids.test.js` | 66 | `tests/remoteVisibility.test.js` | 102 | `tests/transform.test.js` |
| 31 | `tests/inputBridge.test.js` | 67 | `tests/remove.test.js` | 103 | `tests/transformCommands.test.js` |
| 32 | `tests/install.test.js` | 68 | `tests/resourceCompiler.test.js` | 104 | `tests/update.test.js` |
| 33 | `tests/launch.test.js` | 69 | `tests/resourceLock.test.js` | 105 | `tests/version.test.js` |
| 34 | `tests/list.test.js` | 70 | `tests/runtimeAdapter.test.js` | 106 | `tests/versionRepository.test.js` |
| 35 | `tests/localExperienceRegistry.test.js` | 71 | `tests/runtimeCompatibility.test.js` | 107 | `tests/versioning.test.js` |
| 36 | `tests/manifestGenerator.test.js` | 72 | `tests/visibility.test.js` | — | *(+ `tests/.gitkeep`)* |

---

## 7. Complete Classification of `scripts/`, `package.json` Scripts, and `docs/`

### 7.1 `scripts/` (27 Files)

| File | Classification | Coupling / Reason |
| --- | --- | --- |
| `scripts/deploy-last100-android.cmd` | **MIGRATE** | Wrapper for `deploy-last100-android.ps1` |
| `scripts/deploy-last100-android.ps1` | **MIGRATE** | Invokes `games/the-last-100/tools/android-deploy.ps1` |
| `scripts/export-last100-host.js` | **MIGRATE** | Requires `../games/the-last-100/host/exportSnapshot` + `../simulation/harness` |
| `scripts/last100-sidecar.js` | **MIGRATE** | Requires `../games/the-last-100/host/sidecar` |
| `scripts/mock-last100-supplies.js` | **MIGRATE** | Last 100 bunker supply dialog HTTP mock (`room.water-treatment`, `room.hydroponics`) |
| `scripts/score-last100-minigame.js` | **MIGRATE** | Requires `../games/the-last-100/host/scoreMinigameLog` |
| `scripts/sim-difficulty-report.js` | **MIGRATE** | **Non-obvious coupling!** Line 13 requires `../games/the-last-100/rules/dynamic-difficulty` and emits `report: 'last100-difficulty-365'` |
| `scripts/smoke-last100-bridge.js` | **MIGRATE** | Requires `../games/the-last-100/host/smoke` |
| `scripts/smoke-last100-gameflow.js` | **MIGRATE** | Spawns `export-last100-host.js`, `last100-sidecar.js`, and Godot against `games/the-last-100/godot` |
| `scripts/smoke-last100-loop.js` | **MIGRATE** | Requires `../games/the-last-100/host/smoke/gameflowSmoke` |
| `scripts/soak-last100.js` | **MIGRATE** | Requires `../games/the-last-100/soak` |
| `scripts/sim-accept.js` | **DECOUPLE** | Generic `simulation/harness` CLI; line 43 help text references `games/the-last-100/godot/data/live/` (inherits `liveReport.js` `DEFAULT_OUT`). Update help & require `--out` or generic default in `MCP-16`. |
| `scripts/smoke-editor-playthrough.js` | **STAY** | Generic UGC editor playthrough smoke (`platform/smoke/editorPlaythrough`) |
| `scripts/startRemoteRegistry.js` | **STAY** | Generic local remote-registry server runner |
| `scripts/verify_architect.js` | **STAY** | Generic AI architect check (`ai/agents/architect.js`, `engine/gdd.js`) |
| `scripts/verify_assets.js` | **STAY** | Generic Godot resource compiler check |
| `scripts/verify_build.js` | **STAY** | Generic Godot project builder check |
| `scripts/verify_game_director.js` | **STAY** | Generic AI Game Director check |
| `scripts/verify_godot.js` | **STAY** | Generic Godot adapter check |
| `scripts/verify_input.js` | **STAY** | Generic Godot input bridge check |
| `scripts/verify_openai_compatible.js` | **STAY** | Generic OpenAI-compatible provider check |
| `scripts/verify_planner.js` | **STAY** | Generic AI planner check |
| `scripts/verify_play_endpoint.js` | **STAY** | Generic platform play endpoint check |
| `scripts/verify_play_modes.js` | **STAY** | Generic platform play modes check |
| `scripts/verify_scene.js` | **STAY** | Generic Godot scene compiler check |
| `scripts/verify_script.js` | **STAY** | Generic Godot script bridge check |
| `scripts/verify_test_published.js` | **STAY** | Generic test-as-published check |

### 7.2 `package.json` Scripts (9 Entries)

| Script Name | Command | Classification | Notes |
| --- | --- | --- | --- |
| `start` | `node server/src/index.js` | **STAY** | Craftera Studio + Registry HTTP server |
| `test` | `node --test "tests/**/*.test.js"` | **STAY** | Craftera engine/platform/simulation/MCP test suite |
| `smoke:editor` | `node scripts/smoke-editor-playthrough.js` | **STAY** | Generic UGC editor playthrough smoke |
| `last100:sidecar` | `node scripts/last100-sidecar.js` | **MIGRATE** | Move to `Loggableim/the-last-100` (`npm run sidecar`) |
| `last100:export-host` | `node scripts/export-last100-host.js` | **MIGRATE** | Move to `Loggableim/the-last-100` (`npm run export-host`) |
| `last100:smoke-bridge` | `node scripts/smoke-last100-bridge.js` | **MIGRATE** | Move to `Loggableim/the-last-100` (`npm run smoke:bridge`) |
| `last100:smoke-gameflow` | `node scripts/smoke-last100-gameflow.js` | **MIGRATE** | Move to `Loggableim/the-last-100` (`npm run smoke:gameflow`) |
| `last100:smoke-loop` | `node scripts/smoke-last100-loop.js` | **MIGRATE** | Move to `Loggableim/the-last-100` (`npm run smoke:loop`) |
| `sim:difficulty` | `node scripts/sim-difficulty-report.js` | **MIGRATE** | **Coupled!** Script imports `games/the-last-100/rules/dynamic-difficulty` -> move to `Loggableim/the-last-100` |

### 7.3 `docs/` (31 Existing Files + `THE_LAST_100_EXTRACTION_PLAN.md`)

| Path | Size / Lines | Classification | Notes |
| --- | --- | --- | --- |
| `docs/THE_LAST_100_EXECUTION_GOAL.md` | 423 lines | **MIGRATE** | 100% *The Last 100* execution goal |
| `docs/THE_LAST_100_ROUND2_QA_MATRIX.md` | 50 lines | **MIGRATE** | 100% *The Last 100* mobile QA matrix |
| `docs/PERSISTENT_GOAL.md` | 154 lines | **MIGRATE** | *The Last 100* PG-01..PG-18 product gates (explicitly slated for Phase D in `PERSISTENT_GOAL_MCP.md:6`) |
| `docs/SIMULATION_GOAL.md` | 58 lines | **MIGRATE** | Title: `Craftera Simulation Engine — The Last 100` (SIM-01..SIM-15 product gates) |
| `docs/SIMULATION_STATUS.md` | 297 lines | **MIGRATE** | *The Last 100* simulation & sidecar status log |
| `docs/design/the-last-100/gui-concepts/*` (8 files: `README.md` + `01-main-menu.png` .. `07-incident.png`) | **13.05 MB** | **MIGRATE** | 100% *The Last 100* GUI concept mockups -> `Loggableim/the-last-100/docs/design/gui-concepts/` |
| `docs/CONSISTENT_GOAL.md` | 65 lines | **DECOUPLE** | Update "Vorheriger Zyklus" paragraph to link to `Loggableim/the-last-100` instead of removed local files |
| `docs/DEVELOPMENT_STATUS.md` | 11 lines | **DECOUPLE** | Replace Last 100 sidecar/bridge/slice summary with Craftera engine/MCP status + pointer to `Loggableim/the-last-100` |
| `docs/SPRITE_LIBRARY.md` | 32 lines | **DECOUPLE** | Remove `games/the-last-100/godot/assets/loot/items/` path (line 8) and Last 100 cutaway remark (line 16) |
| `docs/PERSISTENT_GOAL_MCP.md` | 115 lines | **DECOUPLE** | Update line 6 note once `PERSISTENT_GOAL.md` migrates; mark `MCP-14`/`15`/`16` DONE |
| `docs/ARCHITECTURE.md` | 80 lines | **STAY** | Craftera system architecture |
| `docs/COMPLETION.md` | 32 lines | **STAY** | Craftera UGC MVP record |
| `docs/DECISIONS.md` | 120 lines | **STAY** | Historical Craftera ADR summary (D-001..D-007) |
| `docs/DEVELOPMENT_PLAN.md` | 452 lines | **STAY** | Craftera platform AP plan |
| `docs/MASTER_PROMPT.md` | 3,349 lines | **STAY** | Craftera platform vision |
| `docs/MCP_SETUP.md` | 225 lines | **STAY** | MCP client setup & external-game `craftera.json` guide |
| `docs/PACKAGE_STORAGE.md` | 60 lines | **STAY** | Craftera package storage contract |
| `docs/PLATFORM_ARCHITECTURE.md` | 107 lines | **STAY** | Craftera platform architecture |
| `docs/ROADMAP.md` | 48 lines | **STAY** | Craftera roadmap |
| `docs/SECURITY_MODEL.md` | 77 lines | **STAY** | Craftera sandbox security model |
| `docs/SKIPPED_POINTS.md` | 24 lines | **STAY** | Historical skipped AP log |
| `docs/THE_LAST_100_EXTRACTION_PLAN.md` | *(this doc)* | **STAY** | Phase D audit & migration record |
| `docs/adr/ADR-MCP-001-universal-mcp-engine.md` | 39 lines | **STAY** | Immutable ADR (Plan B MCP Engine) |
| `docs/adr/ADR-SIM-001-simulation-kernel.md` | 159 lines | **STAY** | Immutable ADR (JS Simulation Kernel) |
| `docs/adr/ADR-SIM-002-godot-kernel-authority.md` | 74 lines | **STAY** | Immutable ADR (Godot/Mobile Kernel Authority) |

---

## 8. Actionable Execution Plan for `MCP-15` (Create & Hydrate `Loggableim/the-last-100`)

**Goal:** Stand up `Loggableim/the-last-100` as a completely independent, green repository that consumes Craftera's simulation kernel, host contracts, and platform utilities via `craftera.json` with **ZERO copied engine source code**.

### Step 1 — Create Target Repository & Layout

Create GitHub repository `Loggableim/the-last-100` (cloned as sibling `../the-last-100` next to `../Craftera`) with this clean top-level structure:

```text
the-last-100/
├── craftera.json                  # External-Game Manifest (schemaVersion: 1)
├── package.json                   # Node >= 18 CommonJS, game scripts & test runner
├── .gitignore                     # Includes godot/data/live/*.json, replays/, godot/.godot/
├── lib/
│   └── crafteraSdk.js             # Thin engine resolver backed by Craftera mcp/externalGame.js
├── benchmark/                     # Moved from games/the-last-100/benchmark/
├── content/                       # Moved from games/the-last-100/content/
├── design/                        # Moved from games/the-last-100/design/
├── godot/                         # Moved from games/the-last-100/godot/
├── harness/                       # Moved from games/the-last-100/harness/
├── host/                          # Moved from games/the-last-100/host/
├── minigames/                     # Moved from games/the-last-100/minigames/
├── presentation/                  # Moved from games/the-last-100/presentation/
├── rules/                         # Moved from games/the-last-100/rules/
├── slice-a/                       # Moved from games/the-last-100/slice-a/
├── soak/                          # Moved from games/the-last-100/soak/
├── tools/                         # Moved from games/the-last-100/tools/
├── scripts/                       # 11 migrated scripts from Craftera scripts/
├── tests/                         # 93 pure tests + 2 sidecar-only splits from Craftera tests/
├── docs/                          # 5 migrated MDs + design/gui-concepts/ (7 PNGs + README)
├── GOAL.md / RELEASE.md / STORE_DRAFT.md / SLICE_A.md / CONTENT_STATUS.md
```

### Step 2 — Add `craftera.json` External-Engine Manifest

Match the exact schema validated by `mcp/externalGame.js`:

```json
{
  "schemaVersion": 1,
  "id": "the-last-100",
  "name": "The Last 100",
  "enginePath": "../Craftera",
  "projectDir": ".",
  "godotDir": "godot",
  "rulesDir": "rules",
  "contentDir": "content",
  "entry": null
}
```

### Step 3 — Create `lib/crafteraSdk.js` (Zero Copied Engine Code)

Create a tiny (~35-line) resolver inside `Loggableim/the-last-100` that resolves the Craftera engine root via `CRAFTERA_ENGINE_DIR` -> `craftera.json` `enginePath` -> sibling `../Craftera` using `mcp/externalGame.js`, and exposes all 8 Craftera surfaces audited in Section 4.1:

```js
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const GAME_ROOT = path.resolve(__dirname, '..');

function resolveExternalGameModule() {
  const manifestPath = path.join(GAME_ROOT, 'craftera.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : null;
  const candidates = [
    process.env.CRAFTERA_ENGINE_DIR,
    manifest && manifest.enginePath ? path.resolve(GAME_ROOT, manifest.enginePath) : null,
    path.resolve(GAME_ROOT, '..', 'Craftera'),
  ].filter(Boolean);
  for (const dir of candidates) {
    const modPath = path.join(dir, 'mcp', 'externalGame.js');
    if (fs.existsSync(modPath)) return require(modPath);
  }
  throw new Error('Craftera engine not found. Set CRAFTERA_ENGINE_DIR or check craftera.json enginePath.');
}

const externalGame = resolveExternalGameModule();
const sdk = externalGame.loadCrafteraSdk(GAME_ROOT);
const enginePath = (...parts) => path.join(sdk.engineRoot, ...parts);

module.exports = {
  engineRoot: sdk.engineRoot,
  manifest: sdk.manifest,
  kernel: sdk.kernel,
  kernelIds: require(enginePath('simulation', 'kernel', 'ids.js')),
  kernelPersistence: require(enginePath('simulation', 'kernel', 'persistence.js')),
  contract: require(enginePath('simulation', 'contract.js')),
  liveReport: require(enginePath('simulation', 'harness', 'liveReport.js')),
  localEntitlements: require(enginePath('platform', 'entitlements', 'localEntitlements.js')),
  localSurvivalRecords: require(enginePath('platform', 'records', 'localSurvivalRecords.js')),
  godotTools: sdk.godotTools,
  bundleKernel: sdk.bundleKernel,
  hostContract: sdk.hostContract,
};
```

*(Note: Alternatively, if a consumer pins an offline `@craftera/simulation` tarball, `lib/crafteraSdk.js` can detect `require.resolve('@craftera/simulation')` as a fallback for the 5 simulation subpaths.)*

### Step 4 — Mechanical Import & Path Rewrites in `Loggableim/the-last-100`

1. **14 game-source `require()` sites (Section 4.1):**
   - `benchmark/{index,queue,receipt}.js`, `host/index.js`, `host/refugeeArrival.js`, `host/sidecar/{defense,session}.js`, `soak/index.js`, `tools/test-benchmark-retry-http.js` -> import `kernel` / `kernelIds` / `localEntitlements` / `localSurvivalRecords` from `lib/crafteraSdk`.
   - `slice-a/descriptor.js` -> import `contract` from `lib/crafteraSdk`.
   - `host/smoke/bridgeSmoke.js` -> import `liveReport.writeSeededHostReport` from `lib/crafteraSdk` (already passes explicit `outDir`).
2. **11 migrated scripts (`scripts/`):**
   - Rewrite `../games/the-last-100/<subpath>` -> `../<subpath>`.
   - Rewrite `scripts/export-last100-host.js` line 5 `../simulation/harness` -> `../lib/crafteraSdk` (`.liveReport`).
   - Rewrite `scripts/smoke-last100-gameflow.js` line 113 `path.join(ROOT, 'games', 'the-last-100', 'godot')` -> `path.join(ROOT, 'godot')`.
   - Rewrite `scripts/deploy-last100-android.ps1` line 14 `..\games\the-last-100\tools\android-deploy.ps1` -> `..\tools\android-deploy.ps1`.
3. **95 migrated tests (`tests/`):**
   - Rewrite `../games/the-last-100/<subpath>` -> `../<subpath>` and `path.join(ROOT, 'games', 'the-last-100', ...)` -> `path.join(ROOT, ...)`.
   - Rewrite `../simulation/kernel*`, `../simulation/contract.js`, `../platform/entitlements/localEntitlements`, `../platform/records/localSurvivalRecords` -> `../lib/crafteraSdk`.
   - Rewrite `tests/theLast100CouncilUi.test.js:16` (`../runtime/godot/runtimeSession`) -> `const { godotTools } = require('../lib/crafteraSdk')` (`godotTools.detectGodotBinary().binaryPath`).
   - Keep only the sidecar integration tests in `tests/theLast100LocalEntitlements.test.js` and `tests/theLast100Records.test.js` (generic unit tests remain in Craftera).
4. **Create `Loggableim/the-last-100/package.json`:**
   - Scripts: `test`, `sidecar`, `export-host`, `smoke:bridge`, `smoke:gameflow`, `smoke:loop`, `sim:difficulty`, `soak`.

### Step 5 — `MCP-15` Acceptance Verification Gate

Run inside `Loggableim/the-last-100` (with `CRAFTERA_ENGINE_DIR` pointing to `Craftera`):

1. `npm test` — **100% pass** across all 95 migrated test files.
2. `node scripts/smoke-last100-loop.js` — full headless sidecar loop green.
3. `node scripts/sim-difficulty-report.js` — 365-day difficulty report `ok: true`.
4. `node scripts/smoke-last100-bridge.js` — sidecar + file bridge export green (with explicit `outDir`).
5. Craftera MCP `godot_validate` against `the-last-100/godot` — 0 parse/load errors.
6. Confirm **0** copied files from Craftera's `simulation/`, `engine/`, `mcp/`, or `platform/`.

---

## 9. Actionable Execution Plan for `MCP-16` (Clean Up `Loggableim/Craftera` & Verify Game-Agnosticity)

**Hard Precondition:** `MCP-15` is merged and verified 100% green in `Loggableim/the-last-100`.

### Step 1 — Decouple Engine / Harness / Platform Boundaries

1. **`simulation/harness/liveReport.js` & `scripts/sim-accept.js`:**
   - Remove `games/the-last-100/godot/data/live` from `DEFAULT_OUT` in `simulation/harness/liveReport.js:15` (switch to `path.join(os.tmpdir(), 'craftera-sim-live')` or require `outDir` when writing).
   - Update `scripts/sim-accept.js:43` usage help and `simulation/harness/STATUS.md:13,18,22`.
2. **`platform/entitlements/` & `platform/records/`:**
   - Generalize line 4 JSDoc headers in `localEntitlements.js` & `localSurvivalRecords.js`, plus `STATUS.md` files.
   - Extract generic unit tests into `tests/localEntitlements.test.js` and `tests/localSurvivalRecords.test.js`.
3. **Decouple the 3 borderline tests (Section 6.3):**
   - Refactor `tests/dualPackIsolation.test.js` to run `games/demo-outpost/host` against an inline synthetic second host fixture.
   - Refactor `tests/demoOutpostPack.test.js` to validate `games/demo-outpost/content` against an inline synthetic second pack fixture.
   - Parameterize `content-tools/packRegistry.js` with optional `{ gamesDir }` and update `tests/packRegistry.test.js` to verify `['demo-outpost']` by default plus multi-pack discovery in a temp fixture dir.
   - Update `content-tools/STATUS.md` and `content-tools/validatePack.js:6`.

### Step 2 — Remove Migrated *The Last 100* Files from Craftera

1. Delete `games/the-last-100/` (**3,907 files, 610.71 MB**). Keep `games/demo-outpost/` (9 files, 0.02 MB).
2. Delete all **95** `tests/theLast100*.test.js` files (**0.68 MB**).
3. Delete all **11** migrated scripts in `scripts/` (Section 7.1 — **42.7 KB**), including `scripts/sim-difficulty-report.js`.
4. Remove the **6** migrated scripts from `package.json` (`last100:*` + `sim:difficulty`).
5. Delete migrated docs: `docs/THE_LAST_100_EXECUTION_GOAL.md`, `docs/THE_LAST_100_ROUND2_QA_MATRIX.md`, `docs/PERSISTENT_GOAL.md`, `docs/SIMULATION_GOAL.md`, `docs/SIMULATION_STATUS.md`, and `docs/design/the-last-100/` (**13.31 MB**).
6. Clean up cross-references in `README.md`, `.gitignore` (lines 34–36), `docs/CONSISTENT_GOAL.md`, `docs/DEVELOPMENT_STATUS.md`, `docs/SPRITE_LIBRARY.md`, `runtime/assets/LICENSE_INDEX.md`, `runtime/assets/sprites/CATALOG.md`, `runtime/assets/sprites/loot-items/SOURCE.md`, and `docs/PERSISTENT_GOAL_MCP.md`.
7. *(Optional repo hygiene in same or follow-up PR)*: Remove `_tmp_gas_scout/` & `_tmp_gas_scout2/` (13.33 MB temp downloads).

### Step 3 — `MCP-16` Acceptance Verification Gate

1. `npm test` — **100% pass** across all ~112 Craftera engine/platform/simulation/MCP tests (0 failures, 0 skipped due to missing `the-last-100`).
2. `node --test tests/mcpExtractionAudit.test.js` — confirms **0** imports or path references to `games/the-last-100/` across all Craftera code directories (including `simulation/harness/`).
3. `node bin/craftera-mcp.js --check` — exits `0` with all MCP tools, resources, and prompts healthy.
4. `node scripts/smoke-editor-playthrough.js` — UGC editor playthrough smoke green.
5. Re-measure working-tree size and record before/after MB in `docs/PERSISTENT_GOAL_MCP.md` evidence log (expected clean worktree drop: **884.18 MB -> ~259.4 MB**, **-70.7%**; checkout with Godot cache: **~1,100 MB -> ~260 MB**, **~76%** smaller).
