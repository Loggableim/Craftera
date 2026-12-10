# ADR-MCP-001 — Craftera as Universal MCP Game-Dev Engine (Plan B Hybrid)

**Status:** Accepted  
**Date:** 2026-12-10  
**Related:** [`ADR-SIM-001`](ADR-SIM-001-simulation-kernel.md), [`ADR-SIM-002`](ADR-SIM-002-godot-kernel-authority.md), [`PERSISTENT_GOAL_MCP.md`](../PERSISTENT_GOAL_MCP.md)

## Context

Craftera already provides a tested deterministic JavaScript simulation kernel (`simulation/kernel/`), a structured `GameProject` + Command-API (`engine/commands/`), a Godot 4.7 project builder/scene compiler (`runtime/godot/`), a QuickJS GDExtension host spike (`simulation/hosts/godot/`), and a local Studio UI (`client/`, `studio/`, `server/`).

Two structural constraints became clear when starting the second game (`Loggableim/codename-black`):

1. **Inverted AI direction:** Craftera's `ai/` layer assumes the Studio calls an LLM via an API key from inside the app. In practice, developers and creators already use strong external LLM agents (OpenCode, Claude, Cursor, Codex, local agents). What those LLMs lack is a **game-dev-grade MCP tool layer** that gives them structured scene/project manipulation, deterministic simulation execution, real Godot validation, visual screenshot feedback, and curated game-dev playbooks.
2. **Engine vs. Game coupling:** `games/the-last-100/` currently accounts for **826.8 MB** (vs. **273.3 MB** for the entire rest of Craftera — ~75% of repository size) and **95 of 197 test files**. Storing multiple full games inside the engine repository slows every checkout, test run, and MCP workflow.

## Decision

1. **Expose Craftera as a universal stdio MCP server (`mcp/`):**
   - Any MCP-compatible LLM client can connect to Craftera and build, validate, visually inspect (via real Godot screenshots), simulate, balance, and export games.
   - Zero external runtime dependencies for the core MCP server (pure Node.js >= 18 CommonJS, matching the rest of Craftera).
2. **Adopt Plan B (Hybrid Engine Interface):**
   - **Structured layer:** `GameProject` + Command-API + deterministic JS simulation kernel (`simulation/kernel/`) for safe editing, undo/redo, deterministic replay, and live Studio GUI synchronization.
   - **Direct Godot layer:** Safe Godot 4.7 tools (`godot_validate`, `godot_inspect_scene`, `godot_render_screenshot`, `godot_run_smoke`, safe `.tscn`/config patching, GDScript lint) so real games can use full Godot features immediately without waiting for the scene compiler to wrap every Godot node type.
3. **Separate Games into Dedicated Repositories:**
   - Every game lives in its own repository (`Loggableim/codename-black`, and later `Loggableim/the-last-100`).
   - Craftera remains a lean, 100% game-agnostic engine + MCP server + Studio + small reference templates.
   - **Sequencing:** Prove the external-game contract on `codename-black` first (Phase C), then cleanly extract `games/the-last-100/` + its 95 tests into `Loggableim/the-last-100` (Phase D).
4. **Game-Driven Engine Growth (PR Flywheel):**
   - Every reusable capability discovered while building a game is contributed back to `Loggableim/Craftera` via traceable GitHub Pull Requests with automated tests.
5. **Preserve Simulation Authority (ADR-SIM-001 / ADR-SIM-002):**
   - Authoritative simulation rules remain host-agnostic JavaScript in `simulation/kernel/` (and game rule packs bundled via `bundleKernel.js`). Godot remains presentation, input, audio, and export.

## Consequences

- External LLMs gain a real visual & deterministic feedback loop instead of editing `.tscn` files blindly.
- The Studio GUI (`client/`, `studio/`) remains a first-class interactive companion because humans and LLMs share the same Command-API (Phase E live sync).
- Craftera's test suite and repository footprint will drop by ~75% once Phase D extracts `the-last-100`.
- All 20 work items across Phases A–F are tracked as the active persistent goal in [`docs/PERSISTENT_GOAL_MCP.md`](../PERSISTENT_GOAL_MCP.md).
