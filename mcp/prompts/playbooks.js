'use strict';

/**
 * Craftera MCP Prompts — Game-Dev-Profi Playbooks for LLMs (MCP-06).
 *
 * Provides 4 actionable, step-by-step MCP prompt playbooks that guide any
 * connected LLM client through Craftera's Plan B Hybrid workflow:
 *   - new_game_blueprint
 *   - add_feature_slice
 *   - debug_scene_visual
 *   - balance_simulation
 */

const { COMMAND_TYPES } = require('../../simulation/kernel/commands.js');
const { SCHEMA_VERSION, RNG_ALGORITHM } = require('../../simulation/kernel/index.js');
const { GUIDE_RESOURCE_URIS } = require('../resources/guides.js');

const PLAYBOOK_PROMPT_NAMES = Object.freeze({
  NEW_GAME_BLUEPRINT: 'new_game_blueprint',
  ADD_FEATURE_SLICE: 'add_feature_slice',
  DEBUG_SCENE_VISUAL: 'debug_scene_visual',
  BALANCE_SIMULATION: 'balance_simulation',
});

const DEFAULT_BALANCE_SEEDS = Object.freeze([1, 7, 42, 101, 2026]);

function requireStringArg(args, name, promptName) {
  const raw = args && Object.hasOwn(args, name) ? args[name] : undefined;
  const value = typeof raw === 'string' ? raw.trim() : raw !== undefined && raw !== null ? String(raw).trim() : '';
  if (!value) {
    const err = new Error(`${promptName}: required argument "${name}" must be a non-empty string`);
    err.code = 'INVALID_PROMPT_ARGUMENTS';
    throw err;
  }
  return value;
}

function optionalStringArg(args, name) {
  const raw = args && Object.hasOwn(args, name) ? args[name] : undefined;
  if (raw === undefined || raw === null) return '';
  return String(raw).trim();
}

function parseSeedList(rawSeeds) {
  if (Array.isArray(rawSeeds)) {
    const cleaned = rawSeeds.map((s) => String(s).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : DEFAULT_BALANCE_SEEDS.map(String);
  }
  if (typeof rawSeeds === 'string' && rawSeeds.trim()) {
    const cleaned = rawSeeds
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : DEFAULT_BALANCE_SEEDS.map(String);
  }
  return DEFAULT_BALANCE_SEEDS.map(String);
}

function buildNewGameBlueprintPrompt(args = {}) {
  const gameName = requireStringArg(args, 'gameName', PLAYBOOK_PROMPT_NAMES.NEW_GAME_BLUEPRINT);
  const genre = requireStringArg(args, 'genre', PLAYBOOK_PROMPT_NAMES.NEW_GAME_BLUEPRINT);
  const projectDir = optionalStringArg(args, 'projectDir');
  const targetDirText = projectDir || '<target external game repository directory>';

  const text = `# Playbook: Scaffold New Craftera + Godot 4.7 Game — "${gameName}" (${genre})

You are acting as a senior game systems engineer and Godot 4.7 specialist using the **Craftera MCP Engine (Plan B Hybrid)**.
Scaffold **${gameName}** (genre: **${genre}**) cleanly in \`${targetDirText}\` as a standalone external game repository with **zero copied engine code**.

## Step 0 — Load Live Craftera References First
Before creating files, read these Craftera MCP resources so every command and scene adheres to live engine contracts:
1. \`${GUIDE_RESOURCE_URIS.ARCHITECTURE}\` (Plan B Hybrid split & ADR-SIM-001/002 authority rules)
2. \`${GUIDE_RESOURCE_URIS.GODOT4_RULES}\` (Godot 4.7 \`.tscn\` format=3, typed GDScript 4, UI stretch rules)
3. \`${GUIDE_RESOURCE_URIS.SIMULATION_KERNEL}\` (Live \`COMMAND_TYPES\` [${COMMAND_TYPES.length} commands], schema v${SCHEMA_VERSION}, QuickJS bundling)
4. \`${GUIDE_RESOURCE_URIS.CATALOG_TEMPLATES}\` (Pick the closest starter blueprint for \`${genre}\`)
5. \`${GUIDE_RESOURCE_URIS.CATALOG_COMPONENTS}\` (Registered engine commands, components, and asset importers)

## Step 1 — Define the First Playable Vertical Slice & Authority Split
Write a concise \`docs/GDD.md\` defining ONE concrete, playable vertical slice for **${gameName}**:
- **Authoritative JS Simulation (\`rules/\` + \`content/\`):** Pure ES2020 CommonJS (zero Node built-ins so \`bundleKernel.js\` can bundle for QuickJS-NG). Owns all game math, state transitions, resources, entities, progression, and seeded RNG (\`${RNG_ALGORITHM}\`).
- **Godot 4.7 Presentation (\`godot/\`):** Owns scenes (\`.tscn\` format=3), typed GDScript 4 views, camera, input capture, UI layout, audio, and export. **Never duplicate gameplay rules or authoritative state in GDScript.**

## Step 2 — Initialize the External Project via Craftera MCP
1. Call \`project_init\` targeting \`${targetDirText}\` with project name \`"${gameName}"\` (choose or adapt the \`${genre}\` blueprint).
2. Inspect the initialized structure with \`project_inspect\` and \`scene_list\`.
3. Create the initial scene/entity skeleton with structured Craftera commands (\`command_apply\` / \`command_batch\`), persist with \`project_save\`, and compile the starter Godot project with \`project_build_godot\` (or maintain clean Godot 4.7 scenes under \`godot/scenes/\` with \`config_version=5\` and \`config/features=PackedStringArray("4.7")\`).
4. Ensure \`godot/project.godot\` configures a crisp 1280x720 responsive UI baseline (\`window/stretch/mode="canvas_items"\`, \`window/stretch/aspect="expand"\`).

## Step 3 — Bring Up the Deterministic Simulation Kernel
1. Call \`sim_session_create\` with an explicit deterministic seed (e.g., \`seed: 7\`).
2. Bootstrap the starter domain state for **${gameName}** using valid kernel commands via \`sim_dispatch\` and advance ticks explicitly via \`sim_step\`.
3. Inspect the resulting snapshot and canonical \`stateHash\` with \`sim_snapshot\`.
4. Verify determinism immediately:
   - Save/load roundtrip via \`sim_save\` -> \`sim_load\` -> assert identical \`stateHash\`.
   - Replay check via \`sim_verify_replay\` confirming identical \`tick\` and \`stateHash\`.
5. If shipping embedded QuickJS inside Godot, test bundling via \`sim_bundle_quickjs\` (zero Node built-ins).

## Step 4 — Validate in Real Godot 4.7 (Headless)
1. Call \`godot_detect\` to confirm the local Godot 4.7 binary.
2. Call \`godot_inspect_scene\` on the main/entry scene to verify node hierarchy, parent paths, and resource references.
3. Call \`godot_validate\` (\`--headless --quit\`) against the Godot project directory and fix every parse error, missing \`res://\` path, or GDScript warning until exit code is \`0\`.

## Step 5 — Visual & Smoke Verification
1. Call \`godot_render_screenshot\` on the main menu and primary gameplay scene to capture real PNG renders.
2. Inspect every rendered PNG critically:
   - Non-blank frame with legible typography and strong contrast
   - Zero clipped, overlapping, or off-screen UI elements at 1280x720
   - Textures/placeholders visibly rendered and properly aligned
3. Run \`godot_run_smoke\` (if boot/runtime interactions exist) and add a deterministic Node test under \`tests/\`.

## Definition of Done for "${gameName}"
Report exact evidence before finishing:
- External directory layout & created files under \`${targetDirText}\`
- Deterministic kernel seed, tick, and \`stateHash\` verified via \`sim_verify_replay\`
- \`godot_validate\` passing with 0 errors
- Visual inspection summary from real \`godot_render_screenshot\` PNG output(s)`;

  return {
    description: `Step-by-step expert playbook to scaffold "${gameName}" (${genre}) with Craftera MCP + Godot 4.7.`,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text,
        },
      },
    ],
  };
}

function buildAddFeatureSlicePrompt(args = {}) {
  const feature = requireStringArg(args, 'feature', PLAYBOOK_PROMPT_NAMES.ADD_FEATURE_SLICE);
  const projectDir = optionalStringArg(args, 'projectDir');
  const targetDirText = projectDir || '<target external game repository directory>';

  const text = `# Playbook: Design & Implement Vertical Feature Slice — "${feature}"

Implement the vertical feature slice **"${feature}"** in \`${targetDirText}\` using Craftera's Plan B Hybrid architecture.
Deliver an end-to-end working slice (data pack -> deterministic simulation rules -> Godot 4.7 presentation -> automated & visual verification) without mixing simulation authority into GDScript.

## Step 1 — Inspect Baseline & Contracts First
1. Read Craftera live guides if not already in context:
   - \`${GUIDE_RESOURCE_URIS.ARCHITECTURE}\`
   - \`${GUIDE_RESOURCE_URIS.SIMULATION_KERNEL}\` (schema v${SCHEMA_VERSION}, ${COMMAND_TYPES.length} live kernel commands)
   - \`${GUIDE_RESOURCE_URIS.GODOT4_RULES}\`
   - \`${GUIDE_RESOURCE_URIS.CATALOG_COMPONENTS}\`
2. Inspect existing project and scene state before editing:
   - \`project_inspect\` & \`scene_list\` (for structured \`game.project.json\` projects)
   - \`godot_inspect_scene\` on the affected Godot scene(s)
   - \`sim_snapshot\` (if an active simulation session exists)

## Step 2 — Split the Slice Cleanly (Kernel Authority vs. Presentation)
Before writing code, define the explicit boundary for **"${feature}"**:
- **Content / Data Pack (\`content/*.json\`):** Tunable numbers, definitions, costs, thresholds, or tables — never buried as magic constants inside UI scripts.
- **Authoritative Simulation (\`rules/*.js\` + Craftera Kernel):**
  - Pure ES2020 CommonJS only (zero \`fs\`, \`path\`, \`crypto\`, \`process\`, \`Date.now()\`, \`Math.random()\`).
  - All randomness drawn deterministically through kernel \`draw-random\` (\`${RNG_ALGORITHM}\`).
  - All mutations expressed as explicit commands so every state change appears in the journal and hashes deterministically.
- **Godot 4.7 Presentation (\`godot/scenes/*.tscn\`, \`godot/scripts/*.gd\`):**
  - Renders state from kernel snapshots/events.
  - Translates user interactions into command payloads sent to the authoritative host.
  - Typed GDScript 4 only; zero gameplay rule duplication.

## Step 3 — Implement & Verify the Deterministic Simulation Layer First
1. Add/update data pack entries and pure-JS rule helpers for **"${feature}"**.
2. Exercise the feature end-to-end via MCP simulation tools:
   - \`sim_session_create\` -> \`sim_dispatch\` -> \`sim_step\` -> \`sim_snapshot\`
3. Verify hard simulation invariants:
   - Same seed + same command sequence produces bit-identical \`stateHash\` (\`sim_verify_replay\`).
   - \`sim_save\` -> \`sim_load\` -> continue stepping produces identical \`stateHash\`.
   - Invalid inputs reject atomically without mutating committed world state.
   - If using QuickJS bundling, run \`sim_bundle_quickjs\` to confirm zero Node built-ins leaked into \`rules/\`.

## Step 4 — Implement the Godot 4.7 Presentation Layer
1. Update the structured project via \`command_apply\` / \`command_batch\` + \`project_save\` + \`project_build_godot\`, OR patch \`.tscn\` (strict \`format=3\`, exact \`load_steps = ext + sub + 1\`, valid \`parent\` paths, exact-case \`res://\` paths) and presentation-only GDScript 4 scripts.
2. Ensure responsive UI layout (containers, anchors, contrast, \`mouse_filter\` hygiene) so **"${feature}"** reads clearly at 1280x720.

## Step 5 — Automated & Visual End-to-End Verification
1. Run \`godot_validate\` against the Godot project and confirm exit code \`0\` with zero script/parse errors.
2. Run \`godot_inspect_scene\` to verify the updated node tree matches intent.
3. Capture real rendered evidence with \`godot_render_screenshot\` (and \`godot_run_smoke\` if interactive state transitions are involved). Inspect the PNG carefully for clipping, overlap, missing textures, or contrast issues.
4. Add or update automated tests under \`tests/\` covering the new rule invariants and replay determinism, and run the full test suite.

## Output Checklist
Summarize:
- Exact files added/modified (grouped into Data Pack / Simulation Rules / Godot Presentation / Tests)
- Proof that zero gameplay authority leaked into GDScript
- Test results, \`sim_verify_replay\` status, \`godot_validate\` result, and visual verification notes from \`godot_render_screenshot\``;

  return {
    description: `Vertical feature slice playbook for "${feature}" separating deterministic JS rules from Godot 4.7 presentation.`,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text,
        },
      },
    ],
  };
}

function buildDebugSceneVisualPrompt(args = {}) {
  const scenePath = requireStringArg(args, 'scenePath', PLAYBOOK_PROMPT_NAMES.DEBUG_SCENE_VISUAL);
  const godotDir = optionalStringArg(args, 'godotDir');
  const issue = optionalStringArg(args, 'issue');

  const godotDirText = godotDir || '<path to Godot project directory containing project.godot>';
  const issueBlock = issue
    ? `**Reported Visual / Runtime Issue:** ${issue}`
    : '**Reported Visual / Runtime Issue:** General visual & structural scene audit (layout, contrast, alignment, missing resources, runtime errors).';

  const text = `# Playbook: Visual Debug Loop — \`${scenePath}\`

${issueBlock}  
**Godot Project Directory:** \`${godotDirText}\`

Follow Craftera's closed-loop visual debugging workflow. **Never guess blindly at \`.tscn\` coordinates or styles without inspecting real rendered output.**
Keep \`${GUIDE_RESOURCE_URIS.GODOT4_RULES}\` handy as your Godot 4.7 reference.

## Step 1 — Verify Godot Toolchain
- Call \`godot_detect\` to confirm the Godot 4.7 binary path and version before running scene tools.

## Step 2 — Inspect Scene Structure (\`godot_inspect_scene\`)
- Call \`godot_inspect_scene\` on \`${scenePath}\` (in \`${godotDirText}\`).
- Audit the returned scene tree and resources:
  - Header \`format=3\` and exact \`load_steps = ext_resources + sub_resources + 1\`
  - Valid \`parent\` hierarchy (root omits \`parent\`, direct children use \`"."\`, descendants use relative paths)
  - All \`ExtResource("...")\` and \`SubResource("...")\` IDs declared and unique
  - All \`res://\` paths exist on disk with exact case
  - Camera2D / Camera3D enabled (if world scene) or full-rect \`Control\` / \`CanvasLayer\` root (if UI scene)

## Step 3 — Headless Parse & Script Validation (\`godot_validate\`)
- Call \`godot_validate\` on \`${godotDirText}\`.
- If any parser errors, broken \`res://\` paths, missing types, or GDScript 4 compile errors appear, fix them first before trusting screenshots.

## Step 4 — Capture Baseline Screenshot (\`godot_render_screenshot\`)
- Call \`godot_render_screenshot\` for \`${scenePath}\` (in \`${godotDirText}\`) to render a real PNG frame.
- If the scene involves dynamic startup scripts or signal wiring, also run \`godot_run_smoke\` to capture runtime stderr/errors.

## Step 5 — Critically Inspect the Rendered Image
Examine the captured PNG against every item below (and specifically against the reported issue):
1. **Blank / Solid Color Frame:** Missing/disabled camera, wrong camera zoom/position, zero-size root \`Control\` (missing \`anchors_preset = 15\`), or failed texture load.
2. **Clipping & Overflow:** Text cut off by small containers, missing \`autowrap_mode = 3\`, insufficient \`custom_minimum_size\`, or hardcoded pixel offsets overflowing 1280x720.
3. **Overlap & Z-Order:** Labels/panels colliding, missing \`VBoxContainer\`/\`HBoxContainer\` spacing, or HUD drawn behind world nodes (move HUD into a \`CanvasLayer\`).
4. **Readability & Contrast:** Low text-to-background contrast, tiny fonts (< 16px body), or blown-out colors caused by \`Color(255, ...)\` instead of \`0.0..1.0\` floats.
5. **Input Blocking:** Decorative overlays missing \`mouse_filter = 2\` (\`MOUSE_FILTER_IGNORE\`).

## Step 6 — Apply Minimal Targeted Fix
- Patch only the root cause in \`${scenePath}\` or its presentation-only GDScript.
- Keep \`.tscn\` \`format=3\` invariants intact (recount \`load_steps\` whenever adding/removing \`ext_resource\` or \`sub_resource\`).
- Preserve \`ADR-SIM-001\`: do not add gameplay logic to GDScript while fixing presentation bugs.

## Step 7 — Re-Validate & Re-Capture (Close the Loop)
1. Re-run \`godot_validate\` -> confirm exit code \`0\`, zero errors.
2. Re-run \`godot_render_screenshot\` on \`${scenePath}\`.
3. Inspect the new PNG and compare against the Step 4 baseline to verify the issue is genuinely resolved with zero new regressions. Repeat Steps 5–7 if any visual flaw remains.

## Report Format
Provide:
- Root cause found via \`godot_inspect_scene\` / \`godot_validate\` / baseline screenshot
- Exact edits made to \`${scenePath}\` and related scripts/resources
- Post-fix \`godot_validate\` result and visual confirmation from the re-captured PNG`;

  return {
    description: `Closed-loop visual debugging playbook for Godot 4.7 scene "${scenePath}".`,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text,
        },
      },
    ],
  };
}

function buildBalanceSimulationPrompt(args = {}) {
  const goal = requireStringArg(args, 'goal', PLAYBOOK_PROMPT_NAMES.BALANCE_SIMULATION);
  const seeds = parseSeedList(args.seeds);
  const seedListFormatted = seeds.join(', ');

  const text = `# Playbook: Deterministic Multi-Seed Simulation Balancing

**Balancing Goal:** ${goal}  
**Target Seed Suite (${seeds.length} seeds):** \`[${seedListFormatted}]\`  
**Kernel Reference:** \`${GUIDE_RESOURCE_URIS.SIMULATION_KERNEL}\` (schema v${SCHEMA_VERSION}, \`${RNG_ALGORITHM}\`, ${COMMAND_TYPES.length} live \`COMMAND_TYPES\`)

Run a disciplined, reproducible balancing pass using Craftera's deterministic simulation kernel. **Never tune parameters against a non-deterministic run or a single lucky seed.**

## Step 1 — Translate Goal into Concrete KPIs & Hard Invariants
Define exact metrics to extract from \`sim_snapshot\` at checkpoints (e.g., ticks 10, 25, 50, 100, or end-of-run):
- **Target KPIs for "${goal}":** Primary success metric, acceptable min/median/max band across seeds, pacing milestones, and failure/collapse thresholds.
- **Hard Invariants (must hold on 100% of seeds):**
  - Zero unhandled \`KernelError\` exceptions on valid policy batches
  - Zero \`NaN\`, \`Infinity\`, or illegal negative balances
  - Bit-identical \`stateHash\` on replay and save/load roundtrips

## Step 2 — Run Baseline Multi-Seed Sweep
For each seed in \`[${seedListFormatted}]\`:
1. Call \`sim_session_create\` with the seed.
2. Apply the scenario setup and scripted player/policy command batches via \`sim_dispatch\` and advance deterministically via \`sim_step\`.
3. Capture \`sim_snapshot\` at target tick checkpoints and record:
   - \`seed\`, \`tick\`, \`stateHash\`
   - Resource/need/health/structure/defense KPIs relevant to **${goal}**
   - Key journal event counts (failures, deaths, shortages, deals, waves, etc.)
4. Summarize baseline distribution across all ${seeds.length} seeds (min, median, max, variance, worst-case seed).

## Step 3 — Determinism & Replay Verification Gate
Before changing any numbers, prove the simulation harness itself is 100% deterministic:
1. Run \`sim_verify_replay\` on at least two representative seeds (including the worst-case seed) and assert exact \`stateHash\` match.
2. Verify mid-run checkpoint parity: \`sim_save\` at midpoint -> \`sim_load\` into a fresh session -> finish remaining steps -> assert identical final \`stateHash\`.
3. If any divergence occurs, stop balancing and fix the nondeterminism bug first (check for \`Math.random()\`, \`Date.now()\`, unsorted object iteration, or wall-clock dependencies).

## Step 4 — Diagnose Bottlenecks & Choose Data-Pack Levers
Inspect outlier seeds (both earliest failure and runaway snowball):
- Distinguish **data-pack balance issues** (rates, costs, capacities, wave scaling, thresholds in \`content/*.json\`) from **structural rule bugs** in \`rules/*.js\`.
- Prefer tuning versioned data-pack numbers over adding ad-hoc special cases in rule code.
- Plan **small, isolated parameter hypotheses** (1–3 coupled levers per iteration) so cause and effect stay legible.

## Step 5 — Controlled Tuning Iterations
For each candidate parameter adjustment:
1. Apply the parameter change to the content pack (or rule constants).
2. Re-run the **exact same seed suite** \`[${seedListFormatted}]\` and policy batches.
3. Compare **Baseline vs. Candidate** side-by-side in a Markdown table (per-seed KPIs + aggregate min/median/max).
4. Re-verify \`sim_verify_replay\` on the tuned run.
5. Keep changes only when they measurably improve **${goal}** without breaking invariants or creating new extreme outliers.

## Step 6 — Lock In Regression Evidence
- Record the final tuned parameters, before/after seed metrics table, and final golden \`stateHash\` values.
- Add or update a deterministic test (using \`createReplayLog\` / \`replay\` or a multi-seed harness test under \`tests/\`) so future changes cannot silently regress the tuned balance curve.`;

  return {
    description: `Deterministic multi-seed simulation sweep, replay verification, and balance tuning playbook for: ${goal}`,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text,
        },
      },
    ],
  };
}

/**
 * Registers the 4 Craftera Game-Dev-Profi MCP playbook prompts on the given McpRegistry.
 *
 * @param {object} registry - McpRegistry instance.
 * @param {object} [options] - Optional configuration placeholder for extensibility.
 * @returns {object} registry
 */
function registerPlaybookPrompts(registry, options = {}) {
  if (!registry || typeof registry.registerPrompt !== 'function') {
    throw new Error('registerPlaybookPrompts: registry with registerPrompt() is required');
  }
  void options;

  registry.registerPrompt({
    name: PLAYBOOK_PROMPT_NAMES.NEW_GAME_BLUEPRINT,
    description:
      'Step-by-step expert game-dev playbook to scaffold a new Craftera + Godot 4.7 game cleanly using Craftera MCP tools.',
    arguments: [
      {
        name: 'gameName',
        description: 'Name or title of the new game to scaffold.',
        required: true,
      },
      {
        name: 'genre',
        description: 'Target genre (e.g., 2d-topdown, management-sim, card-tactics).',
        required: true,
      },
      {
        name: 'projectDir',
        description: 'Optional path to the external game repository directory.',
        required: false,
      },
    ],
    handler: (args) => buildNewGameBlueprintPrompt(args),
  });

  registry.registerPrompt({
    name: PLAYBOOK_PROMPT_NAMES.ADD_FEATURE_SLICE,
    description:
      'Guides an LLM to design and implement a vertical feature slice cleanly separating deterministic kernel rules vs. Godot 4.7 presentation, with automated and visual verification.',
    arguments: [
      {
        name: 'feature',
        description: 'Description of the vertical feature slice to implement.',
        required: true,
      },
      {
        name: 'projectDir',
        description: 'Optional path to the external game repository directory.',
        required: false,
      },
    ],
    handler: (args) => buildAddFeatureSlicePrompt(args),
  });

  registry.registerPrompt({
    name: PLAYBOOK_PROMPT_NAMES.DEBUG_SCENE_VISUAL,
    description:
      'Guides an LLM through Craftera visual scene debugging: godot_inspect_scene -> godot_validate -> godot_render_screenshot -> inspect PNG -> fix -> re-capture.',
    arguments: [
      {
        name: 'scenePath',
        description: 'Target Godot scene path (e.g., res://scenes/main_menu.tscn).',
        required: true,
      },
      {
        name: 'godotDir',
        description: 'Optional path to the Godot project directory containing project.godot.',
        required: false,
      },
      {
        name: 'issue',
        description: 'Optional description of the visual or runtime issue to diagnose.',
        required: false,
      },
    ],
    handler: (args) => buildDebugSceneVisualPrompt(args),
  });

  registry.registerPrompt({
    name: PLAYBOOK_PROMPT_NAMES.BALANCE_SIMULATION,
    description:
      'Guides an LLM through deterministic multi-seed simulation sweeps, replay verification, and controlled parameter balance tuning.',
    arguments: [
      {
        name: 'goal',
        description: 'Target balancing objective or gameplay curve to achieve.',
        required: true,
      },
      {
        name: 'seeds',
        description: 'Optional comma-separated list of deterministic seeds to sweep (defaults to 1, 7, 42, 101, 2026).',
        required: false,
      },
    ],
    handler: (args) => buildBalanceSimulationPrompt(args),
  });

  return registry;
}

module.exports = {
  PLAYBOOK_PROMPT_NAMES,
  DEFAULT_BALANCE_SEEDS,
  registerPlaybookPrompts,
  buildNewGameBlueprintPrompt,
  buildAddFeatureSlicePrompt,
  buildDebugSceneVisualPrompt,
  buildBalanceSimulationPrompt,
};
