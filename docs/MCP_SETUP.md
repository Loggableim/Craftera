# Craftera MCP Setup & External-Game Integration Guide

Craftera exposes a **zero-dependency stdio MCP server** (`bin/craftera-mcp.js`) so any MCP-compatible LLM client (**OpenCode**, **Claude Desktop**, **Cursor**, Codex, or custom stdio agents) can build, validate, visually inspect (Godot 4), and deterministically simulate games living in external repositories.

---

## 1. Prerequisites

- **Node.js `>= 18`** (pure CommonJS, zero external npm dependencies for the MCP server)
- **Godot 4.7+** *(optional, required for `godot_validate`, `godot_render_screenshot`, and `godot_run_smoke`)*
  - Auto-detected in priority order:
    1. `GODOT_BIN` environment variable
    2. `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe` (or other Godot binary in that folder)
    3. `godot4` / `godot` on `PATH`

---

## 2. Quick Self-Check & CLI Flags

Run the built-in self-diagnostic from the Craftera repository root:

```bash
node bin/craftera-mcp.js --check
```

This verifies server initialization, reports live tool/resource/prompt counts, checks local Godot 4 detection, and prints structured JSON before exiting `0`.

### CLI Reference

| Flag | Description |
| --- | --- |
| *(no flags)* | Starts the Craftera stdio MCP server (JSON-RPC 2.0 over `stdin`/`stdout`, supporting both NDJSON and `Content-Length` framing). |
| `-h`, `--help` | Prints concise CLI usage and exits `0`. |
| `-v`, `--version` | Prints Craftera MCP version metadata as JSON and exits `0`. |
| `--check` | Runs a fast self-diagnostic (server creation, initialize check, capability counts, Godot detection) and exits `0`. |
| `--print-config [opencode\|claude\|cursor\|generic]` | Prints a ready-to-paste JSON config snippet pointing to your exact local `bin/craftera-mcp.js` absolute path. |
| `-w`, `--workspace <dir>` | Sets the allowed/preferred workspace root passed to `createMcpServer` (`allowedRoots` + simulation `baseDir`). Can be combined with `--print-config` or server mode. |

---

## 3. Connecting MCP Clients

Use `--print-config` to generate a snippet with your machine's exact absolute path (no hand-editing paths needed).

### OpenCode (`opencode.json`)

Generate the exact snippet:

```bash
node bin/craftera-mcp.js --print-config opencode
```

Or add to your project or global `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "craftera": {
      "type": "local",
      "command": [
        "node",
        "/ABSOLUTE/PATH/TO/Craftera/bin/craftera-mcp.js"
      ],
      "enabled": true
    }
  }
}
```

> Tip: Add `"--workspace", "/ABSOLUTE/PATH/TO/my-game"` to `command` if you want Craftera to restrict project file tools to a single game repository.

### Claude Desktop (`claude_desktop_config.json`)

- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`

Generate the exact snippet:

```bash
node bin/craftera-mcp.js --print-config claude
```

```json
{
  "mcpServers": {
    "craftera": {
      "command": "node",
      "args": [
        "/ABSOLUTE/PATH/TO/Craftera/bin/craftera-mcp.js"
      ]
    }
  }
}
```

### Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`)

Generate the exact snippet:

```bash
node bin/craftera-mcp.js --print-config cursor
```

```json
{
  "mcpServers": {
    "craftera": {
      "command": "node",
      "args": [
        "/ABSOLUTE/PATH/TO/Craftera/bin/craftera-mcp.js"
      ]
    }
  }
}
```

### Generic Stdio MCP Client

Any client speaking MCP JSON-RPC 2.0 over stdio (NDJSON or LSP-style `Content-Length` headers) can spawn:

- **Command:** `node`
- **Args:** `["/ABSOLUTE/PATH/TO/Craftera/bin/craftera-mcp.js"]`
- **Optional Env:**
  - `GODOT_BIN` — explicit path to your Godot 4 console binary
  - `CRAFTERA_WORKSPACE` — default workspace root when `--workspace` is not passed

---

## 4. Quickstart Workflow (Plan B Hybrid Loop)

Once connected, an LLM client has immediate access to Craftera's **tools**, **live resources**, and **playbook prompts**:

1. **Read Live Guides / Pick a Playbook**
   - Resources:
     - `craftera://guides/architecture` (Plan B Hybrid split & ADR-SIM-001/002 rules)
     - `craftera://guides/godot4-rules` (Godot 4.7 `.tscn` format=3, typed GDScript 4, responsive UI)
     - `craftera://guides/simulation-kernel` (live kernel `COMMAND_TYPES`, schema version, QuickJS bundling)
     - `craftera://catalog/components` & `craftera://catalog/templates`
   - Playbook Prompts:
     - `new_game_blueprint`, `add_feature_slice`, `debug_scene_visual`, `balance_simulation`
2. **Create or Edit a Structured Project**
   - `project_init` -> `project_inspect` / `scene_list` -> `command_apply` or atomic `command_batch` -> `command_undo` / `command_redo` -> `project_save` -> `project_build_godot`
3. **Run & Verify Deterministic Simulation**
   - `sim_session_create` -> `sim_dispatch` -> `sim_step` -> `sim_snapshot` -> `sim_save` / `sim_load` -> `sim_verify_replay` -> `sim_bundle_quickjs`
4. **Validate & Visually Inspect in Godot 4**
   - `godot_detect` -> `godot_inspect_scene` -> `godot_validate` -> `godot_render_screenshot` (returns real PNG image content) -> `godot_run_smoke`

---

## 5. External Game Repositories (`craftera.json` Contract)

Per `ADR-MCP-001`, real games live in their **own dedicated repositories** (such as `Loggableim/codename-black` or `Loggableim/the-last-100`) with **zero copied Craftera engine code**.

Place a `craftera.json` manifest in the root of your external game repository:

```json
{
  "schemaVersion": 1,
  "id": "codename-black",
  "name": "Project Black",
  "enginePath": "../Craftera",
  "projectDir": ".",
  "godotDir": "godot",
  "rulesDir": "rules",
  "contentDir": "content",
  "entry": "rules/godotEntry.js"
}
```

### Engine Resolution Order (`mcp/externalGame.js`)

`resolveCrafteraEngine(gameDir)` locates and verifies (`simulation/kernel/index.js` + `mcp/server.js`) the Craftera engine root in strict priority order:

1. `process.env.CRAFTERA_ENGINE_DIR` (explicit local or CI override)
2. `manifest.enginePath` from `craftera.json` (relative to `gameDir` or absolute)
3. Sibling `../Craftera` directory next to the game repository
4. The installed Craftera module root (`path.resolve(__dirname, '..')`)

### Consuming Craftera SDK from an External Game Repo

Your external game's Node tests and build scripts load the Craftera SDK directly without copying any engine files:

```js
'use strict';

const path = require('node:path');
const { loadCrafteraSdk } = require(
  path.resolve(process.env.CRAFTERA_ENGINE_DIR || '../Craftera', 'mcp/externalGame.js')
);

const sdk = loadCrafteraSdk(__dirname);

// 1. Deterministic simulation kernel session (zero copied kernel code)
const kernel = sdk.kernel.createKernel({ seed: 42 });
kernel.apply([
  { type: 'create-entity', payload: { components: { kind: 'unit' } } },
  { type: 'advance', payload: { ticks: 1 } },
]);
console.log({ tick: kernel.tick, stateHash: kernel.stateHash() });

// 2. QuickJS single-file bundle builder for Godot in-process runtime
// sdk.bundleKernel.writeBundle(...)

// 3. Structured GameProject API & Godot 4 inspection/validation helpers
// sdk.projectApi.createProject(...), sdk.godotTools.detectGodotBinary()
```

### Returned SDK Surface (`loadCrafteraSdk(gameDir)`)

- `engineRoot` — verified absolute path to the resolved Craftera repository
- `manifest` — parsed `craftera.json` manifest (or `null` if absent)
- `kernel` — `simulation/kernel/index.js` (`createKernel`, `loadKernel`, `replay`, `COMMAND_TYPES`, etc.)
- `hostContract` — `simulation/hosts/godot/hostContract.js` (`createKernelHost`, `CONTRACT_VERSION`, etc.)
- `bundleKernel` — `simulation/hosts/godot/bundleKernel.js` (`bundleKernel`, `writeBundle`, etc.)
- `projectApi` — Craftera `GameProject` model, serialization, Command-API, `ProjectBuilder`, and MCP project tools
- `godotTools` — `mcp/tools/godotTools.js` (`detectGodotBinary`, `resolveGodotDir`, `parseTscn`, `parseGodotDiagnostics`, etc.)

---

## 6. Troubleshooting

- **`godot.found` is `false` in `--check`:** Set `GODOT_BIN` to your Godot 4 console binary (e.g. `Godot_v4.7.1-stable_win64_console.exe`) or install Godot under `%USERPROFILE%\craftera-tools\godot\`.
- **`PATH_NOT_ALLOWED` errors from project tools:** You started the server with `--workspace <dir>` (or `CRAFTERA_WORKSPACE`); pass `--workspace` for every game root you want the client to access, or omit it for unrestricted local dev.
- **Invalid `CRAFTERA_ENGINE_DIR`:** Verify that the target directory contains both `simulation/kernel/index.js` and `mcp/server.js`.
