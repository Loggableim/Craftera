'use strict';

/**
 * Craftera MCP Resources — Game-Dev-Profi Guides & Live Engine Catalogs (MCP-06).
 *
 * Exposes curated architecture guides, Godot 4.7 rules, deterministic simulation
 * kernel documentation, and live engine component/template catalogs as MCP
 * resources. Engine metadata (COMMAND_TYPES, SCHEMA_VERSION, registered engine
 * commands, templates/ directory contents, etc.) is read dynamically from the
 * codebase so documentation never drifts from implementation.
 */

const fs = require('node:fs');
const path = require('node:path');

const pkg = require('../../package.json');
const { createProject, FORMAT_VERSION } = require('../../engine/project.js');
const { createScene } = require('../../engine/scene.js');
const { createEntity } = require('../../engine/entity.js');
const { PROJECT_FILENAME } = require('../../engine/serialization.js');
const { VALID_TYPES } = require('../../engine/ids.js');
const { VERSION_STATUS } = require('../../engine/version.js');
const { importClassFor } = require('../../runtime/godot/resourceCompiler.js');
const { keycodeFor } = require('../../runtime/godot/inputBridge.js');
const {
  DECISION_ID,
  HOST_ROLES,
  NON_AUTHORITATIVE_ROLES,
  GENERIC_LAYERS,
  CANONICAL_STATE_RULES,
  KERNEL_FORBIDDEN_BUILTINS,
} = require('../../simulation/contract.js');
const { COMMAND_TYPES, MAX_DRAW } = require('../../simulation/kernel/commands.js');
const {
  SCHEMA_VERSION,
  MIN_MIGRATABLE_SCHEMA,
  ID_STRATEGY,
  RNG_ALGORITHM,
  STATE_FIELDS,
  SAVE_FORMAT,
  JOURNAL_CHECKPOINT_TYPE,
  BUILTIN_MIGRATIONS,
} = require('../../simulation/kernel/index.js');
const {
  BUNDLE_FORMAT,
  BUNDLE_FORMAT_VERSION,
  KERNEL_ENTRY_ID,
  HOST_CONTRACT_ID,
  FORBIDDEN_NODE_BUILTINS,
} = require('../../simulation/hosts/godot/bundleKernel.js');
const {
  CONTRACT_VERSION,
  HOST_ROLE: GODOT_HOST_ROLE,
  KERNEL_METHODS,
} = require('../../simulation/hosts/godot/hostContract.js');

const DEFAULT_ENGINE_ROOT = path.resolve(__dirname, '..', '..');

const GUIDE_RESOURCE_URIS = Object.freeze({
  ARCHITECTURE: 'craftera://guides/architecture',
  GODOT4_RULES: 'craftera://guides/godot4-rules',
  SIMULATION_KERNEL: 'craftera://guides/simulation-kernel',
  CATALOG_COMPONENTS: 'craftera://catalog/components',
  CATALOG_TEMPLATES: 'craftera://catalog/templates',
});

const KERNEL_COMMAND_GROUPS = Object.freeze([
  {
    title: 'Core Clock, RNG & Entity Lifecycle',
    commands: [
      'advance',
      'draw-random',
      'create-entity',
      'remove-entity',
      'set-component',
      'remove-component',
    ],
  },
  {
    title: 'Resources & Inventories',
    commands: [
      'define-resource',
      'open-inventory',
      'close-inventory',
      'produce',
      'consume',
      'transfer',
    ],
  },
  {
    title: 'Needs & Health',
    commands: [
      'open-need',
      'change-need',
      'close-need',
      'open-health',
      'change-health',
      'close-health',
    ],
  },
  {
    title: 'Knowledge, Skills & Records',
    commands: [
      'define-skill',
      'grant-proficiency',
      'forget-proficiency',
      'teach',
      'create-record',
      'grant-access',
      'revoke-access',
      'destroy-record',
      'study-record',
      'perform',
    ],
  },
  {
    title: 'Relations & Decisions',
    commands: [
      'define-relation',
      'open-relation',
      'change-relation',
      'close-relation',
      'define-option',
      'decide',
    ],
  },
  {
    title: 'Lifecycle & Roles',
    commands: [
      'begin-life',
      'give-birth',
      'age',
      'end-life',
      'define-role',
      'appoint',
      'succeed',
    ],
  },
  {
    title: 'Structures, Posts & Utility Networks (Plant)',
    commands: [
      'open-structure',
      'start-structure',
      'work-structure',
      'finish-structure',
      'open-post',
      'seat',
      'lock-post',
      'unlock-post',
      'unseat',
      'set-output',
      'run-structure',
      'maintain-structure',
      'define-network',
      'supply',
      'need-utility',
      'connect',
      'break-link',
      'repair-link',
    ],
  },
  {
    title: 'Exchange, Factions, Trust, Deals & Arrivals',
    commands: [
      'found-faction',
      'enlist',
      'dismiss',
      'collect',
      'disburse',
      'define-trust',
      'open-trust',
      'change-trust',
      'close-trust',
      'propose-deal',
      'settle-deal',
      'withdraw-deal',
      'reveal-deal',
      'record-arrival',
      'admit',
      'deny',
      'reveal-arrival',
    ],
  },
  {
    title: 'Defense, Alerts, Waves & Integrity',
    commands: [
      'define-alert',
      'raise-alert',
      'arm-director',
      'escalate',
      'open-integrity',
      'inflict',
      'arm-wave',
      'strike-wave',
      'repair',
      'sabotage',
    ],
  },
]);

const ENGINE_COMMAND_METADATA = Object.freeze({
  CreateScene: {
    category: 'scene',
    invertible: true,
    source: 'engine/commands/sceneCommands.js',
    description: 'Creates a new Scene in project.scenes with a stable sceneId.',
    inputSchema: {
      type: 'object',
      required: ['command'],
      properties: {
        command: { const: 'CreateScene' },
        name: { type: 'string', description: 'Human-readable scene name.' },
      },
    },
    returns: ['scene', 'undo'],
    example: { command: 'CreateScene', name: 'Main' },
  },
  DeleteScene: {
    category: 'scene',
    invertible: true,
    source: 'engine/commands/sceneCommands.js',
    description: 'Removes a Scene by sceneId from project.scenes.',
    inputSchema: {
      type: 'object',
      required: ['command', 'sceneId'],
      properties: {
        command: { const: 'DeleteScene' },
        sceneId: { type: 'string', description: 'Target sceneId to remove.' },
      },
    },
    returns: ['scene', 'undo'],
    example: { command: 'DeleteScene', sceneId: 'scene_example' },
  },
  CreateEntity: {
    category: 'entity',
    invertible: true,
    source: 'engine/commands/createEntityCommand.js',
    description: 'Creates an Entity with a stable entityId, default Transform, and empty components array.',
    inputSchema: {
      type: 'object',
      required: ['command'],
      properties: {
        command: { const: 'CreateEntity' },
        sceneId: { type: 'string', description: 'Owning sceneId.' },
        parentId: { type: 'string', description: 'Optional parent entityId.' },
        name: { type: 'string', description: 'Entity display/node name.' },
        transform: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            scale: { type: 'number' },
            rotation: { type: 'number' },
          },
        },
      },
    },
    returns: ['entity', 'undo'],
    example: { command: 'CreateEntity', sceneId: 'scene_example', name: 'Player', parentId: '' },
  },
  DeleteEntity: {
    category: 'entity',
    invertible: true,
    source: 'engine/commands/deleteEntityCommand.js',
    description: 'Removes an Entity by entityId from project.entities.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId'],
      properties: {
        command: { const: 'DeleteEntity' },
        entityId: { type: 'string', description: 'Target entityId to remove.' },
      },
    },
    returns: ['entity', 'undo'],
    example: { command: 'DeleteEntity', entityId: 'ent_example' },
  },
  MoveEntity: {
    category: 'transform',
    invertible: true,
    source: 'engine/commands/transformCommands.js',
    description: 'Updates x and/or y coordinates on an Entity transform.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId'],
      properties: {
        command: { const: 'MoveEntity' },
        entityId: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
    },
    returns: ['transform', 'undo'],
    example: { command: 'MoveEntity', entityId: 'ent_example', x: 320, y: 180 },
  },
  ScaleEntity: {
    category: 'transform',
    invertible: true,
    source: 'engine/commands/transformCommands.js',
    description: 'Updates uniform scale on an Entity transform.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId', 'scale'],
      properties: {
        command: { const: 'ScaleEntity' },
        entityId: { type: 'string' },
        scale: { type: 'number' },
      },
    },
    returns: ['transform', 'undo'],
    example: { command: 'ScaleEntity', entityId: 'ent_example', scale: 2 },
  },
  AddComponent: {
    category: 'component',
    invertible: true,
    source: 'engine/commands/componentCommands.js',
    description: 'Attaches a typed Component ({ componentId, type, props }) to an Entity.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId', 'type'],
      properties: {
        command: { const: 'AddComponent' },
        entityId: { type: 'string' },
        type: { type: 'string', description: 'Non-empty component type name (e.g., "Sprite").' },
        props: { type: 'object', description: 'Optional JSON-serializable key/value properties.' },
      },
    },
    returns: ['component', 'undo'],
    example: { command: 'AddComponent', entityId: 'ent_example', type: 'Sprite', props: { assetId: 'asset_hero' } },
  },
  RemoveComponent: {
    category: 'component',
    invertible: true,
    source: 'engine/commands/componentCommands.js',
    description: 'Removes a Component by componentId from an Entity.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId', 'componentId'],
      properties: {
        command: { const: 'RemoveComponent' },
        entityId: { type: 'string' },
        componentId: { type: 'string' },
      },
    },
    returns: ['component', 'undo'],
    example: { command: 'RemoveComponent', entityId: 'ent_example', componentId: 'comp_example' },
  },
  SetProperty: {
    category: 'component',
    invertible: true,
    source: 'engine/commands/setPropertyCommand.js',
    description: 'Sets a single property value on a Component of an Entity.',
    inputSchema: {
      type: 'object',
      required: ['command', 'entityId', 'componentId', 'property'],
      properties: {
        command: { const: 'SetProperty' },
        entityId: { type: 'string' },
        componentId: { type: 'string' },
        property: { type: 'string' },
        value: { description: 'Any JSON-serializable property value.' },
      },
    },
    returns: ['previous', 'value', 'undo'],
    example: {
      command: 'SetProperty',
      entityId: 'ent_example',
      componentId: 'comp_example',
      property: 'speed',
      value: 300,
    },
  },
});

const SUPPORTED_INPUT_KEYS = Object.freeze([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'Space', 'Enter', 'Escape', 'Tab',
  'Left', 'Right', 'Up', 'Down',
  'Shift', 'Control', 'Alt',
]);

const BUILTIN_STARTER_BLUEPRINTS = Object.freeze([
  {
    id: 'blank-hybrid',
    name: 'Blank Hybrid Game (Plan B)',
    source: 'builtin-blueprint',
    genre: 'general',
    description:
      'Minimal external Craftera + Godot 4.7 game layout separating deterministic JS rules from Godot presentation.',
    recommendedKernelDomains: ['core', 'entities', 'clock', 'rng'],
    recommendedGodotNodes: ['Node2D', 'CanvasLayer', 'Control', 'Camera2D'],
    suggestedLayout: [
      'craftera.json',
      'game.project.json',
      'docs/GDD.md',
      'rules/index.js',
      'content/config.json',
      'godot/project.godot',
      'godot/scenes/main.tscn',
      'godot/scripts/main.gd',
      'tests/determinism.test.js',
    ],
    starterEngineCommands: [
      { command: 'CreateScene', name: 'Main' },
      { command: 'CreateEntity', name: 'WorldRoot' },
    ],
    recommendedTools: [
      'project_init',
      'sim_session_create',
      'godot_validate',
      'godot_render_screenshot',
    ],
  },
  {
    id: '2d-topdown',
    name: '2D Top-Down Adventure / Action',
    source: 'builtin-blueprint',
    genre: '2d-topdown',
    description:
      'Top-down 2D game starter with deterministic world/inventory/health state in JS and responsive Godot 4.7 2D presentation + HUD.',
    recommendedKernelDomains: ['entities', 'resources', 'health', 'needs', 'rng'],
    recommendedGodotNodes: [
      'Node2D',
      'CharacterBody2D',
      'Sprite2D',
      'CollisionShape2D',
      'TileMapLayer',
      'Camera2D',
      'CanvasLayer',
    ],
    suggestedLayout: [
      'craftera.json',
      'game.project.json',
      'docs/GDD.md',
      'rules/worldRules.js',
      'content/items.json',
      'content/encounters.json',
      'godot/project.godot',
      'godot/scenes/main_menu.tscn',
      'godot/scenes/world.tscn',
      'godot/scripts/world_view.gd',
      'tests/worldLoop.test.js',
    ],
    starterEngineCommands: [
      { command: 'CreateScene', name: 'World' },
      { command: 'CreateEntity', name: 'Player', transform: { x: 640, y: 360, scale: 1, rotation: 0 } },
      { command: 'AddComponent', type: 'Sprite', props: { assetId: '' } },
    ],
    recommendedTools: [
      'project_init',
      'command_batch',
      'project_build_godot',
      'sim_session_create',
      'godot_validate',
      'godot_render_screenshot',
    ],
  },
  {
    id: 'management-sim',
    name: 'Colony / Base Management Simulation',
    source: 'builtin-blueprint',
    genre: 'management-sim',
    description:
      'Deep systemic management game built directly on Craftera kernel domains (resources, needs, structures, utility networks, factions, deals, alerts/waves) with Godot 4.7 tactical HUD.',
    recommendedKernelDomains: [
      'resources',
      'needs',
      'health',
      'knowledge',
      'relations',
      'decisions',
      'lifecycle',
      'plant',
      'exchange',
      'defense',
    ],
    recommendedGodotNodes: [
      'Control',
      'CanvasLayer',
      'MarginContainer',
      'VBoxContainer',
      'HBoxContainer',
      'PanelContainer',
      'Camera2D',
      'Node2D',
    ],
    suggestedLayout: [
      'craftera.json',
      'docs/GDD.md',
      'rules/simStep.js',
      'rules/godotEntry.js',
      'content/resources.json',
      'content/structures.json',
      'content/events.json',
      'godot/project.godot',
      'godot/scenes/main_menu.tscn',
      'godot/scenes/sim_hud.tscn',
      'godot/scripts/sim_bridge.gd',
      'tests/balanceSweep.test.js',
    ],
    starterEngineCommands: [
      { command: 'CreateScene', name: 'Overview' },
      { command: 'CreateEntity', name: 'CommandCenter', transform: { x: 640, y: 360, scale: 1, rotation: 0 } },
    ],
    recommendedTools: [
      'project_init',
      'sim_session_create',
      'sim_dispatch',
      'sim_step',
      'sim_verify_replay',
      'sim_bundle_quickjs',
      'godot_validate',
      'godot_render_screenshot',
    ],
  },
  {
    id: 'card-tactics',
    name: 'Turn-Based Card & Grid Tactics',
    source: 'builtin-blueprint',
    genre: 'card-tactics',
    description:
      'Deterministic turn-based deckbuilder / tactics blueprint using seeded RNG draws, decision scoring, replayable combat logs, and clean Godot 4.7 Control-based card UI.',
    recommendedKernelDomains: ['entities', 'health', 'resources', 'decisions', 'rng'],
    recommendedGodotNodes: [
      'Control',
      'CanvasLayer',
      'HBoxContainer',
      'VBoxContainer',
      'GridContainer',
      'PanelContainer',
      'Button',
      'Label',
    ],
    suggestedLayout: [
      'craftera.json',
      'docs/GDD.md',
      'rules/combatRules.js',
      'rules/deckRng.js',
      'content/cards.json',
      'content/enemies.json',
      'godot/project.godot',
      'godot/scenes/main_menu.tscn',
      'godot/scenes/battle.tscn',
      'godot/scripts/battle_view.gd',
      'tests/combatDeterminism.test.js',
    ],
    starterEngineCommands: [
      { command: 'CreateScene', name: 'Battle' },
      { command: 'CreateEntity', name: 'BoardRoot', transform: { x: 640, y: 360, scale: 1, rotation: 0 } },
    ],
    recommendedTools: [
      'project_init',
      'sim_session_create',
      'sim_dispatch',
      'sim_verify_replay',
      'godot_validate',
      'godot_render_screenshot',
    ],
  },
]);

function toPosixRelative(fromDir, targetPath) {
  return path.relative(fromDir, targetPath).replace(/\\/g, '/');
}

function discoverRegisteredEngineCommands(engineRoot) {
  const apiPath = path.join(engineRoot, 'engine', 'commands', 'commandApi.js');
  const discovered = [];
  const seen = new Set();

  if (fs.existsSync(apiPath)) {
    const src = fs.readFileSync(apiPath, 'utf8');
    const re = /registerCommand\(\s*['"]([^'"]+)['"]/g;
    let match;
    while ((match = re.exec(src)) !== null) {
      const name = match[1];
      if (!seen.has(name)) {
        seen.add(name);
        discovered.push(name);
      }
    }
  }

  if (discovered.length === 0) {
    return Object.keys(ENGINE_COMMAND_METADATA);
  }
  return discovered;
}

function discoverBehaviorTypes(engineRoot) {
  const behaviorsPath = path.join(engineRoot, 'engine', 'behaviors.js');
  if (fs.existsSync(behaviorsPath)) {
    const src = fs.readFileSync(behaviorsPath, 'utf8');
    const match = /\[\s*((?:['"][^'"]+['"]\s*,?\s*)+)\]\.includes\(\s*type\s*\)/.exec(src);
    if (match) {
      const types = [];
      const itemRe = /['"]([^'"]+)['"]/g;
      let item;
      while ((item = itemRe.exec(match[1])) !== null) {
        types.push(item[1]);
      }
      if (types.length > 0) {
        return types;
      }
    }
  }
  return ['follow', 'patrol', 'collect'];
}

function readStudioAssetPacks(engineRoot) {
  const catalogPath = path.join(engineRoot, 'studio', 'assets', 'catalog.json');
  if (!fs.existsSync(catalogPath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    if (!parsed || !Array.isArray(parsed.packs)) {
      return [];
    }
    return parsed.packs.map((pack) => ({
      name: String(pack.name || ''),
      version: String(pack.version || ''),
      author: String(pack.author || ''),
      license: String(pack.license || ''),
      spriteCount: Array.isArray(pack.sprites) ? pack.sprites.length : 0,
    }));
  } catch {
    return [];
  }
}

function buildArchitectureGuide(options = {}) {
  const engineRoot = options.engineRoot ? path.resolve(options.engineRoot) : DEFAULT_ENGINE_ROOT;
  const registeredCommands = discoverRegisteredEngineCommands(engineRoot);
  const liveTools =
    options.registry && typeof options.registry.listTools === 'function'
      ? options.registry.listTools().map((t) => t.name)
      : [];

  const liveToolsSection =
    liveTools.length > 0
      ? `\n### Currently Registered MCP Tools on This Server (${liveTools.length})\n\n${liveTools
          .map((name) => `- \`${name}\``)
          .join('\n')}\n`
      : '';

  return `# Craftera Architecture Guide — Plan B Hybrid MCP Engine

> **Engine:** \`${pkg.name}\` v\`${pkg.version}\`  
> **ADRs:** \`ADR-MCP-001\` (Universal MCP Engine — Plan B Hybrid), \`${DECISION_ID}\` (Host-Agnostic JS Simulation Kernel), \`ADR-SIM-002\` (Godot & Mobile Kernel Authority)  
> **Live Metadata:** GameProject \`formatVersion=${FORMAT_VERSION}\` (\`${PROJECT_FILENAME}\`), ${registeredCommands.length} registered Engine Commands, Simulation Kernel \`schemaVersion=${SCHEMA_VERSION}\` (${COMMAND_TYPES.length} live kernel commands).

---

## 1. Plan B Hybrid Architecture (\`ADR-MCP-001\`)

Craftera exposes a **zero-dependency stdio MCP server** so any external LLM agent (OpenCode, Claude, Cursor, Codex, or local agents) can build, validate, visually inspect, and simulate Godot 4.7 games without editing blind.

Plan B combines two complementary layers:

1. **Structured Layer (\`engine/\` + \`simulation/kernel/\`)**
   - **\`GameProject\` (\`${PROJECT_FILENAME}\`, \`formatVersion=${FORMAT_VERSION}\`):** Structured scenes, entities, transforms, components, and assets edited via invertible JSON commands (\`engine/commands/commandApi.js\`) with \`CommandHistory\` undo/redo and Studio GUI sync.
   - **Deterministic Simulation Kernel (\`simulation/kernel/\`):** Host-agnostic CommonJS world state (\`schemaVersion=${SCHEMA_VERSION}\`) with deterministic tick progression, seeded PRNG (\`${RNG_ALGORITHM}\`), canonical SHA-256 \`stateHash\`, versioned saves with schema migrations, and deterministic replay logs.
2. **Direct Godot 4.7 Layer (\`runtime/godot/\` + Godot MCP Tools)**
   - Headless project validation (\`godot_validate\`), scene tree inspection (\`godot_inspect_scene\`), real PNG screenshot rendering (\`godot_render_screenshot\`), smoke execution (\`godot_run_smoke\`), and safe \`.tscn\` / \`project.godot\` patching.
   - Games can immediately leverage the full Godot 4.7 node, UI, shader, physics, and audio feature set without waiting for \`runtime/godot/sceneCompiler.js\` to wrap every node class.

---

## 2. Authority Split: Simulation Kernel vs. Godot Presentation (\`ADR-SIM-001\` / \`ADR-SIM-002\`)

There is **one authoritative simulation**. Never create a second rules engine in GDScript or C++.

| Host Role | Authority | Responsibility |
| --- | --- | --- |
| \`${HOST_ROLES.NODE_IN_PROCESS}\` | **Authoritative** | Headless Node.js tests, CLI tools, balancing sweeps, CI verification, desktop dev sidecar. |
| \`${HOST_ROLES.GODOT_IN_PROCESS}\` | **Authoritative** | In-process QuickJS-NG GDExtension (\`CrafteraJsRuntime\`) running the exact same kernel + pure-JS game rule bundle inside Godot (desktop, Android, iOS zero-JIT, consoles). |
| \`${NON_AUTHORITATIVE_ROLES[0]}\` | **Non-authoritative** | Renders snapshots, captures player input, dispatches command envelopes, plays animations/VFX/audio, exports builds. |
| \`${NON_AUTHORITATIVE_ROLES[1]}\` | **Non-authoritative** | Transports command/snapshot envelopes during desktop development; never invents or mutates rules. |

### Hard Architectural Boundaries
- **Kernel & game rules must be pure ES2020 CommonJS:** Forbidden Node built-ins include \`${KERNEL_FORBIDDEN_BUILTINS.join('`, `')}\` (and all \`node:*\` modules — enforced at bundle time by \`simulation/hosts/godot/bundleKernel.js\`).
- **Generic Craftera layers stay 100% game-agnostic:** \`${GENERIC_LAYERS.join('`, `')}\` must never import game-specific code or content.
- **No LLM or network calls on the gameplay tick path:** Gameplay runs offline and deterministically.
- **Fixed logical ticks:** Wall-clock speed multipliers (1x / 2x / 5x) or frame rate (\`_process(delta)\`) never change rules, RNG sequence, or \`stateHash\`.

---

## 3. External Game Repository Layout

Every real game lives in its **own dedicated repository** outside Craftera (zero copied engine code):

\`\`\`text
<my-game-repo>/
├── craftera.json              # External game manifest linking Craftera SDK & entry points
├── ${PROJECT_FILENAME}        # Structured Craftera GameProject (optional/hybrid with Studio)
├── docs/
│   └── GDD.md                 # Game design doc, core loop & vertical slice targets
├── rules/                     # Pure ES2020 CommonJS game rule packs (QuickJS-safe)
│   ├── index.js
│   └── godotEntry.js          # Registers app handlers on globalThis.CrafteraHost
├── content/                   # Versioned JSON data packs (balance tables, items, scenarios)
├── godot/                     # Godot 4.7 presentation & export project
│   ├── project.godot          # config_version=5, features=["4.7"]
│   ├── scenes/                # .tscn format=3 scenes
│   ├── scripts/               # Typed GDScript 4 presentation-only scripts
│   └── assets/                # Sprites, audio, themes, fonts
└── tests/                     # Deterministic Node.js tests (replay parity, invariants, smoke)
\`\`\`

---

## 4. Recommended LLM Workflow Loop (Game-Dev-Profi Loop)

Follow this closed-loop workflow for every feature slice, bug fix, or balancing pass:

1. **Inspect First**
   - Read live engine resources (\`craftera://guides/*\`, \`craftera://catalog/*\`).
   - Inspect current project/scene/sim state (\`project_inspect\`, \`scene_list\`, \`godot_inspect_scene\`, \`sim_snapshot\`). Never guess node paths or IDs.
2. **Edit / Command Cleanly**
   - Structured project changes: \`project_init\`, \`command_apply\`, \`command_batch\`, \`command_undo\`/\`command_redo\`, \`project_save\`, \`project_build_godot\`.
   - Deterministic simulation work: \`sim_session_create\`, \`sim_dispatch\`, \`sim_step\`, \`sim_save\`, \`sim_load\`, \`sim_bundle_quickjs\`.
   - Presentation updates: clean Godot 4.7 \`.tscn\` scenes and typed presentation-only GDScript.
3. **Validate Headlessly**
   - Run \`godot_validate\` (\`godot --headless --quit\`) to catch scene parse errors, broken \`res://\` paths, or GDScript compile errors immediately.
   - Run \`sim_verify_replay\` and \`node --test\` to verify deterministic \`stateHash\` parity.
4. **Render Real Screenshots**
   - Call \`godot_render_screenshot\` on the affected scene(s) and run \`godot_run_smoke\` when verifying interactive boot/runtime paths.
5. **Visual & Functional Verify**
   - Actually inspect the rendered PNG: check framing, UI contrast, clipping, overlaps, font legibility, aspect-ratio stretch, and texture presence.
   - Only declare work complete once validation exits \`0\`, deterministic tests pass, and rendered screenshots are visually verified.
${liveToolsSection}`;
}

function buildGodot4RulesGuide() {
  return `# Craftera Godot 4.7 Practical Rules for LLMs

> **Target Engine:** Godot 4.7 (\`config_version=5\`, \`config/features=PackedStringArray("4.7")\`)  
> **Default Viewport Baseline:** \`1280x720\` (\`runtime/godot/inputBridge.js\`)  
> **Local Binary Discovery:** \`GODOT_BIN\` env var, \`%USERPROFILE%/craftera-tools/godot/Godot_v4.7.1-stable_win64_console.exe\`, or \`godot\` in \`PATH\`.

---

## 1. \`.tscn\` Format=3 Structure Rules

Godot 4 text scenes (\`.tscn\`) are strict. Follow these rules every time you generate or patch a scene:

### Exact Section Order
1. **Header:** \`[gd_scene load_steps=N format=3]\`
2. **External Resources:** \`[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]\`
3. **Sub-Resources:** \`[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_panel"]\`
4. **Nodes:** Root node first (NO \`parent\`), then children strictly in parent-before-child order
5. **Connections:** \`[connection signal="pressed" from="HUD/StartButton" to="." method="_on_start_pressed"]\`

### Mandatory Invariants
- **\`load_steps\` formula:** \`load_steps = count(ext_resource) + count(sub_resource) + 1\`. Every mismatch produces load warnings or broken scenes.
- **String IDs in format=3:** Always reference resources with quoted string IDs — \`ExtResource("1_main")\` and \`SubResource("StyleBoxFlat_panel")\`, NEVER Godot 3 integer IDs like \`ExtResource( 1 )\`.
- **\`parent\` path rules:**
  - Root node omits \`parent\`.
  - Direct child of root uses \`parent="."\`.
  - Nested descendant uses path relative to root WITHOUT root name and WITHOUT leading slash: \`parent="HUD/Margin/VBox"\`.
- **Every \`res://\` path must exist with exact case:** Windows is case-insensitive, but Linux/Android/iOS exports fail immediately on case mismatches.
- **Do not invent fake \`uid://\` strings:** Omit \`uid\` on generated \`.tscn\` files (or let Godot resolve via \`path="res://..."\`) unless preserving an existing verified UID.
- **Keep resource IDs unique per file** and ensure every \`SubResource(...)\` / \`ExtResource(...)\` is declared above the node that references it.

### Minimal Valid Example
\`\`\`ini
[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://scripts/main_menu.gd" id="1_menu"]

[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_card"]
bg_color = Color(0.11, 0.13, 0.18, 0.95)
corner_radius_top_left = 10
corner_radius_top_right = 10
corner_radius_bottom_right = 10
corner_radius_bottom_left = 10

[node name="MainMenu" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_menu")

[node name="Card" type="PanelContainer" parent="."]
layout_mode = 1
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -220.0
offset_top = -140.0
offset_right = 220.0
offset_bottom = 140.0
grow_horizontal = 2
grow_vertical = 2
theme_override_styles/panel = SubResource("StyleBoxFlat_card")
\`\`\`

---

## 2. GDScript 4 Typing & Idioms

Write clean, statically typed GDScript 4 so \`godot_validate\` catches mistakes before runtime:

- **Explicit types everywhere:** Annotate member variables, parameters, and return types (\`-> void\`, \`-> Dictionary\`, \`-> bool\`).
- **Godot 4 annotations:** Use \`@export\`, \`@onready\`, \`@warning_ignore\` (NEVER Godot 3 \`export var\` / \`onready var\`).
- **Callable signal connections:** \`start_button.pressed.connect(_on_start_pressed)\` (NEVER Godot 3 string-based \`connect("pressed", self, ...)\`).
- **Typed collections:** \`var labels: Array[Label] = []\` and safe dictionary reads via \`dict.get("key", default_value)\`.
- **Tweens:** Use \`var tween := create_tween()\` instead of a Godot 3 \`Tween\` node.
- **Input actions:** Use \`StringName\` literals (\`&"move_left"\`, \`&"confirm"\`) and verify every action exists in \`project.godot\` \`[input]\`.
- **Null-safe node lookups:** Prefer \`@onready var title_label: Label = %TitleLabel\` (unique names) or \`get_node_or_null(...)\` with explicit \`push_error(...)\` diagnostics.

---

## 3. Safe Presentation-Only Scripting Rules (\`ADR-SIM-001\` / \`ADR-SIM-002\`)

Godot is **presentation, input, audio, and export only**:

- **DO** read snapshots/events from the authoritative JS kernel (\`CrafteraJsRuntime.call_host(...)\` or desktop sidecar) and update Labels, ProgressBars, Sprites, TileMaps, Cameras, Particles, and AudioStreamPlayers.
- **DO** translate UI clicks / keyboard / gamepad input into plain JSON command envelopes and dispatch them to the kernel.
- **DO NOT** compute authoritative resources, combat damage, economy production, RNG outcomes, win/loss rules, or save files in GDScript.
- **DO NOT** tie simulation logic to \`_process(delta)\` or \`_physics_process(delta)\`; accumulate display time to request fixed logical kernel ticks if running real-time.
- **Cosmetic RNG only:** \`randf()\` / \`randi()\` in GDScript is allowed strictly for non-gameplay juice (screen shake, particle spread, audio pitch variation).

---

## 4. Viewport, Layout & UI Stretch Best Practices

- **\`project.godot\` display defaults:**
  \`\`\`ini
  [display]
  window/size/viewport_width=1280
  window/size/viewport_height=720
  window/stretch/mode="canvas_items"
  window/stretch/aspect="expand"
  \`\`\`
  (Use \`window/stretch/aspect="keep"\` only when fixed-aspect letterboxing is explicitly required.)
- **Root HUD cleanly:** Use a \`CanvasLayer\` for screen-space HUD over 2D/3D worlds, with a full-rect \`Control\` child (\`anchors_preset = 15\`, \`anchor_right = 1.0\`, \`anchor_bottom = 1.0\`).
- **Containers over hardcoded pixels:** Compose layouts with \`MarginContainer\`, \`VBoxContainer\`, \`HBoxContainer\`, \`GridContainer\`, \`PanelContainer\`, and \`CenterContainer\`.
- **Prevent clipping and overflow:** Set \`custom_minimum_size\`, \`size_flags_horizontal = 3\` (\`SIZE_EXPAND_FILL\`), and \`autowrap_mode = 3\` (\`AUTOWRAP_WORD_SMART\`) on multi-word labels.
- **Input layering:** Set \`mouse_filter = 2\` (\`MOUSE_FILTER_IGNORE\`) on non-interactive overlays, vignettes, and status labels so clicks pass cleanly to buttons underneath.
- **Visual clarity:** Maintain strong foreground/background contrast, clear hierarchy (headings >= 28px, body >= 16px at 1280x720), and comfortable padding (12–24px).

---

## 5. Common LLM Pitfalls to Avoid in Godot 4

| Pitfall (Godot 3 / Broken) | Correct Godot 4.7 Pattern |
| --- | --- |
| \`KinematicBody2D\`, \`Spatial\`, \`Position2D\` | \`CharacterBody2D\`, \`Node3D\`, \`Marker2D\` |
| \`yield(get_tree().create_timer(1.0), "timeout")\` | \`await get_tree().create_timer(1.0).timeout\` |
| \`scene.instance()\` / \`change_scene(...)\` | \`scene.instantiate()\` / \`get_tree().change_scene_to_file(...)\` |
| \`Color(255, 128, 0, 255)\` (renders blown-out white) | \`Color(1.0, 0.5, 0.0, 1.0)\` or \`Color8(255, 128, 0, 255)\` |
| \`OS.window_size\` / \`OS.get_screen_size()\` | \`get_viewport().get_visible_rect().size\` / \`DisplayServer.screen_get_size()\` |
| Wrong \`load_steps\` or Godot 3 \`ExtResource( 1 )\` | Exact \`load_steps = ext + sub + 1\` and \`ExtResource("1_id")\` |
| Unverified \`.tscn\` edits | Always run \`godot_inspect_scene\` -> \`godot_validate\` -> \`godot_render_screenshot\` |
| Embedded PNGs without import cache in headless builds | Verify texture rendering via \`godot_render_screenshot\` (or \`Image.load_png_from_buffer\` for runtime assets) |
`;
}

function buildGroupedKernelCommandsMarkdown() {
  const liveSet = new Set(COMMAND_TYPES);
  const assigned = new Set();
  const sections = [];

  for (const group of KERNEL_COMMAND_GROUPS) {
    const present = group.commands.filter((cmd) => liveSet.has(cmd));
    if (present.length === 0) continue;
    for (const cmd of present) {
      assigned.add(cmd);
    }
    sections.push(
      `### ${group.title} (${present.length})\n` +
        present.map((cmd) => `- \`${cmd}\``).join('\n')
    );
  }

  const uncategorized = COMMAND_TYPES.filter((cmd) => !assigned.has(cmd));
  if (uncategorized.length > 0) {
    sections.push(
      `### Additional Registered Commands (${uncategorized.length})\n` +
        uncategorized.map((cmd) => `- \`${cmd}\``).join('\n')
    );
  }

  return sections.join('\n\n');
}

function buildSimulationKernelGuide() {
  const migrationLines = BUILTIN_MIGRATIONS.map(
    (step) => `- \`v${step.from} -> v${step.to}\`: \`${step.name}\``
  ).join('\n');

  const groupedCommands = buildGroupedKernelCommandsMarkdown();

  return `# Craftera Deterministic Simulation Kernel Guide

> **Live Kernel Metadata (read dynamically from \`simulation/kernel/\`):**
> - **Schema Version:** \`${SCHEMA_VERSION}\` (migratable from \`v${MIN_MIGRATABLE_SCHEMA}\`)
> - **Save Format:** \`${SAVE_FORMAT}\`
> - **ID Strategy:** \`${ID_STRATEGY}\` (\`e1\`, \`e2\`, ..., monotonic per seed, never reused, independent of RNG)
> - **PRNG Algorithm:** \`${RNG_ALGORITHM}\` (SHA-256 seeded 4x \`uint32\` state; max \`${MAX_DRAW}\` draws per \`draw-random\`)
> - **Registered \`COMMAND_TYPES\`:** **${COMMAND_TYPES.length}** live generic commands
> - **Journal Checkpoint Event:** \`${JOURNAL_CHECKPOINT_TYPE}\`
> - **QuickJS Bundle Format:** \`${BUNDLE_FORMAT}\` v\`${BUNDLE_FORMAT_VERSION}\` (Host Contract v\`${CONTRACT_VERSION}\`, role \`${GODOT_HOST_ROLE}\`)

---

## 1. Determinism Model & Explicit Ticks

The Craftera simulation kernel (\`simulation/kernel/index.js\`) is a **pure, host-agnostic ES2020 CommonJS state machine** with zero Node.js built-ins and zero hardcoded game-specific numbers.

- **Explicit Ticks Only:** \`advance\` increments \`state.tick\` and appends a \`tick-advanced\` journal event. Advancing a tick NEVER secretly consumes resources, decays needs, fires waves, or rolls RNG. Game rule packs inspect state and issue explicit kernel commands so every state transition is visible in the journal and reproducible.
- **Seeded PRNG (\`${RNG_ALGORITHM}\`):** Seeds accept a safe integer or non-empty string (<= 1024 chars). Initial 128-bit state is derived via pure-JS SHA-256 over the canonical seed label and stored directly inside \`state.rng\`. Never call \`Math.random()\` or \`Date.now()\` in simulation code.
- **Atomic Command Batches:** \`kernel.apply(commands)\` and \`kernel.applyEnvelope(envelope)\` validate and execute every command against immutable snapshots; if any command throws a \`KernelError\`, the previous frozen state stays untouched.
- **Canonical State Fields (${STATE_FIELDS.length} top-level keys):**
  \`${STATE_FIELDS.join('`, `')}\`

---

## 2. Canonical JSON & \`stateHash\`

Canonical hashing enforces these rules (\`simulation/contract.js\`):
${CANONICAL_STATE_RULES.map((rule) => `- \`${rule}\``).join('\n')}

- **\`kernel.stateHash()\`**: Pure-JS SHA-256 hex digest (64 lowercase hex chars) of \`canonicalJson(state)\`. Identical bit-for-bit in Node.js and inside Godot's QuickJS-NG runtime.
- **\`kernel.worldHash()\`**: SHA-256 of canonical state with \`journal: []\` — useful when comparing world state across journal compactions.
- **\`kernel.compactJournal(options)\`**: Deterministically replaces older journal history with a single \`${JOURNAL_CHECKPOINT_TYPE}\` summary event while preserving live allocation counters and \`worldHash\`.

### Command & Envelope Shapes
\`\`\`json
{
  "contract": ${CONTRACT_VERSION},
  "type": "command",
  "tick": 0,
  "commands": [
    { "type": "create-entity", "payload": { "components": { "kind": "colonist" } } },
    { "type": "advance", "payload": { "ticks": 1 } }
  ]
}
\`\`\`

---

## 3. Save / Load, Schema Migrations & Replay Verification

### Versioned Saves (\`simulation/kernel/persistence.js\`)
- \`kernel.save()\` / \`kernel.saveJson()\` emit a canonical document \`{ format: ${SAVE_FORMAT}, schemaVersion: ${SCHEMA_VERSION}, stateHash, state }\`.
- \`loadKernel(saveDocOrJson, options)\` and \`migrateSaveDocument(saveDoc, options)\` **verify the original \`stateHash\` before migrating**, run deterministic \`N -> N+1\` migration steps, verify allocation counters against the journal, and reject tampered hashes (\`hash-mismatch\`), unknown formats, or future schemas.
- **Built-in Migration Chain (${BUILTIN_MIGRATIONS.length} steps):**
${migrationLines}

### Replay Verification
- \`createReplayLog(seed, batches)\` records a canonical replay document (\`{ format, schemaVersion, seed, batches }\`).
- \`replay(seed, batches)\`, \`replayFromCheckpoint(saveDoc, batches)\`, and \`replayLog(doc)\` re-execute recorded batches from scratch or a checkpoint.
- **Golden Parity Check:** Replaying the same \`seed\` + \`batches\` (or saving, reloading with \`loadKernel\`, and continuing) MUST produce the exact same \`tick\` and \`stateHash\`. Use the MCP \`sim_verify_replay\` tool to gate every simulation change.

---

## 4. Live \`COMMAND_TYPES\` Reference (${COMMAND_TYPES.length} Commands)

Dynamically read from \`simulation/kernel/commands.js\`:

${groupedCommands}

---

## 5. Bundling for External QuickJS Games (\`bundleKernel.js\`)

To run the authoritative JS kernel + your external game's pure-JS rule pack **in-process inside Godot 4.7** (zero Node subprocess, zero JIT, Android/iOS/Desktop/Console compatible), bundle via \`simulation/hosts/godot/bundleKernel.js\` (or MCP tool \`sim_bundle_quickjs\`):

\`\`\`bash
node simulation/hosts/godot/bundleKernel.js \\
  --out ./godot/bin/game-kernel.bundle.js \\
  --extra-dir rules=./rules \\
  --extra-dir content=./content \\
  --alias "craftera-kernel=${KERNEL_ENTRY_ID}" \\
  --entry rules/godotEntry.js \\
  --json
\`\`\`

### Bundler Guarantees & Host Contract
- **Entry Modules:** Embeds \`${KERNEL_ENTRY_ID}\`, \`${HOST_CONTRACT_ID}\`, and all sorted \`--extra-dir\` \`.js\`/\`.json\` files.
- **Strict Sandbox Enforcement:** Refuses all \`node:*\` specifiers and ${FORBIDDEN_NODE_BUILTINS.length} Node built-ins (including \`fs\`, \`path\`, \`crypto\`, \`child_process\`, \`http\`, \`net\`, \`os\`, \`process\`, \`timers\`, \`vm\`, etc.) at build time.
- **Byte-for-Byte Deterministic Output:** LF newlines, sorted module IDs, zero timestamps, zero absolute host paths.
- **Mounted Globals:** \`globalThis.CrafteraKernel\`, \`globalThis.CrafteraHost\`, \`globalThis.CrafteraRequire\`, \`globalThis.CrafteraBundleMeta\`.
- **Host JSON Methods (\`hostContract.js\`):** \`${KERNEL_METHODS.join('`, `')}\`, plus \`call(method, argJson)\` returning \`{"ok":true,"result":...}\` or \`{"ok":false,"error":{"code":"...","message":"..."}}\`.
- **App Handlers Without Recompiling C++:** In \`rules/godotEntry.js\`, call \`globalThis.CrafteraHost.registerApp({ stepDay: (argJson, ctx) => ... })\`, then invoke from GDScript via \`runtime.call_host("app:stepDay", payload_json)\`.
`;
}

function buildComponentsCatalog(options = {}) {
  const engineRoot = options.engineRoot ? path.resolve(options.engineRoot) : DEFAULT_ENGINE_ROOT;
  const registeredCommandNames = discoverRegisteredEngineCommands(engineRoot);
  const behaviorTypes = discoverBehaviorTypes(engineRoot);

  const sampleProject = createProject({ name: 'Sample' });
  const sampleScene = createScene({ name: 'Main' });
  const sampleEntity = createEntity({ sceneId: sampleScene.sceneId, name: 'Entity' });

  const commands = registeredCommandNames.map((name) => {
    const meta = ENGINE_COMMAND_METADATA[name];
    if (meta) {
      return {
        command: name,
        ...meta,
      };
    }
    return {
      command: name,
      category: 'extension',
      invertible: true,
      source: 'engine/commands/commandApi.js',
      description: `Registered engine command "${name}" discovered dynamically from engine/commands/commandApi.js.`,
      inputSchema: {
        type: 'object',
        required: ['command'],
        properties: {
          command: { const: name },
        },
        additionalProperties: true,
      },
      returns: ['undo'],
      example: { command: name },
    };
  });

  const behaviorDescriptions = {
    follow: 'Moves an entity toward ctx.target.transform at config.speed per step.',
    patrol: 'Moves an entity cyclically across ctx.waypoints at config.speed per step.',
    collect: 'Moves an entity toward ctx.items matching config.itemId and removes it upon arrival.',
  };

  const behaviorSchemas = {
    follow: {
      type: 'object',
      properties: {
        speed: { type: 'number', default: 5 },
      },
    },
    patrol: {
      type: 'object',
      properties: {
        speed: { type: 'number', default: 5 },
        index: { type: 'integer', default: 0 },
      },
    },
    collect: {
      type: 'object',
      required: ['itemId'],
      properties: {
        speed: { type: 'number', default: 5 },
        itemId: { type: 'string' },
      },
    },
  };

  const assetCategories = ['image', 'audio', 'font', 'text'].map((type) => ({
    type,
    godotImporter: importClassFor(type),
  }));

  return {
    catalogVersion: 1,
    engineName: pkg.name,
    engineVersion: pkg.version,
    projectFormatVersion: FORMAT_VERSION,
    projectFilename: PROJECT_FILENAME,
    idPrefixes: Array.from(VALID_TYPES),
    versionStatuses: VERSION_STATUS.slice(),
    commands,
    components: [
      {
        type: 'Sprite',
        caseInsensitiveMatch: true,
        godotTargetNode: 'Sprite2D',
        source: 'runtime/godot/sceneCompiler.js',
        description:
          'Renders a 2D PNG sprite asset referenced via props.assetId. Compiled by SceneCompiler into a Sprite2D with an embedded PNG texture loader and rendered directly in Craftera Studio.',
        propsSchema: {
          type: 'object',
          properties: {
            assetId: {
              type: 'string',
              description: 'Reference to a PNG asset entry in project.assets.',
            },
            color: {
              type: 'string',
              description: 'Optional placeholder fill color used by Studio preview.',
            },
            width: { type: 'number' },
            height: { type: 'number' },
          },
          additionalProperties: true,
        },
        example: {
          type: 'Sprite',
          props: { assetId: 'asset_player_png' },
        },
      },
      {
        type: 'CustomComponent',
        caseInsensitiveMatch: false,
        godotTargetNode: 'Node2D (generated GDScript class)',
        source: 'runtime/godot/scriptBridge.js',
        description:
          'Any non-empty component type string accepted by engine/component.js. ScriptBridge compiles its props object into GDScript member variables under res://scripts/<sanitized_type>.gd.',
        propsSchema: {
          type: 'object',
          description: 'Arbitrary JSON-serializable key/value properties.',
          additionalProperties: true,
        },
        example: {
          type: 'PlayerController',
          props: { speed: 240, canJump: true },
        },
      },
    ],
    extensibleComponentModel: {
      source: 'engine/component.js',
      compiler: 'runtime/godot/scriptBridge.js',
      allowsArbitraryTypes: true,
      requiredFields: ['type'],
      shape: {
        componentId: 'comp_<base36>',
        type: 'non-empty string',
        props: 'plain JSON-serializable object',
      },
    },
    behaviors: behaviorTypes.map((type) => ({
      type,
      source: 'engine/behaviors.js',
      description: behaviorDescriptions[type] || `Built-in Craftera behavior "${type}".`,
      configSchema: behaviorSchemas[type] || { type: 'object', additionalProperties: true },
    })),
    events: {
      source: 'engine/events.js',
      model: 'WHEN -> THEN',
      schema: {
        type: 'object',
        required: ['name', 'when'],
        properties: {
          name: { type: 'string' },
          when: {
            type: 'object',
            required: ['type'],
            properties: {
              type: { type: 'string', description: 'Trigger signal type (e.g., "touches").' },
              subject: { type: 'string', description: 'Optional subject filter (e.g., "Coin").' },
            },
          },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string' },
                target: { type: 'string' },
                value: {},
              },
              additionalProperties: true,
            },
          },
        },
      },
    },
    models: {
      GameProject: {
        source: 'engine/project.js',
        fields: Object.keys(sampleProject),
        formatVersion: FORMAT_VERSION,
      },
      Scene: {
        source: 'engine/scene.js',
        fields: Object.keys(sampleScene),
      },
      Entity: {
        source: 'engine/entity.js',
        fields: Object.keys(sampleEntity),
      },
      Transform: {
        source: 'engine/transform.js',
        fields: Object.keys(sampleEntity.transform),
        defaults: { ...sampleEntity.transform },
      },
      Component: {
        source: 'engine/component.js',
        fields: ['componentId', 'type', 'props'],
      },
    },
    assets: {
      source: 'runtime/godot/resourceCompiler.js',
      categories: assetCategories,
      studioAssetPacks: readStudioAssetPacks(engineRoot),
    },
    inputBridge: {
      source: 'runtime/godot/inputBridge.js',
      supportedKeys: SUPPORTED_INPUT_KEYS.map((key) => ({
        key,
        physicalKeycode: keycodeFor(key),
      })),
    },
  };
}

function tryReadJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function scanRepositoryTemplates(templatesDir, engineRoot) {
  if (!templatesDir || !fs.existsSync(templatesDir)) {
    return [];
  }

  let entries;
  try {
    entries = fs.readdirSync(templatesDir, { withFileTypes: true });
  } catch {
    return [];
  }

  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const discovered = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue;
    }

    const fullPath = path.join(templatesDir, entry.name);
    const relPath = toPosixRelative(engineRoot, fullPath);

    if (entry.isDirectory()) {
      const childEntries = fs
        .readdirSync(fullPath, { withFileTypes: true })
        .filter((item) => !item.name.startsWith('.'))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

      const templateMeta =
        tryReadJsonFile(path.join(fullPath, 'template.json')) ||
        tryReadJsonFile(path.join(fullPath, 'craftera.json')) ||
        tryReadJsonFile(path.join(fullPath, PROJECT_FILENAME)) ||
        {};

      const hasGodotProject =
        fs.existsSync(path.join(fullPath, 'project.godot')) ||
        fs.existsSync(path.join(fullPath, 'godot', 'project.godot'));
      const hasGameProject = fs.existsSync(path.join(fullPath, PROJECT_FILENAME));
      const hasReadme = fs.existsSync(path.join(fullPath, 'README.md'));

      discovered.push({
        id: String(templateMeta.id || entry.name),
        name: String(templateMeta.name || entry.name),
        source: 'repository',
        kind: 'directory',
        path: relPath,
        genre: String(templateMeta.genre || 'general'),
        description: String(
          templateMeta.description || `Repository starter template discovered in ${relPath}.`
        ),
        hasGodotProject,
        hasGameProject,
        hasReadme,
        files: childEntries.map((item) => (item.isDirectory() ? `${item.name}/` : item.name)),
        metadata: templateMeta,
      });
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
      const parsed = tryReadJsonFile(fullPath) || {};
      const baseId = entry.name.replace(/\.json$/i, '');
      discovered.push({
        id: String(parsed.id || baseId),
        name: String(parsed.name || baseId),
        source: 'repository',
        kind: 'json',
        path: relPath,
        genre: String(parsed.genre || 'general'),
        description: String(parsed.description || `JSON template descriptor at ${relPath}.`),
        hasGodotProject: false,
        hasGameProject: parsed.formatVersion !== undefined,
        hasReadme: false,
        files: [entry.name],
        metadata: parsed,
      });
    }
  }

  return discovered;
}

function buildTemplatesCatalog(options = {}) {
  const engineRoot = options.engineRoot ? path.resolve(options.engineRoot) : DEFAULT_ENGINE_ROOT;
  const templatesDir = options.templatesDir
    ? path.resolve(options.templatesDir)
    : path.join(engineRoot, 'templates');

  const repositoryTemplates = scanRepositoryTemplates(templatesDir, engineRoot);
  const repoIds = new Set(repositoryTemplates.map((tpl) => tpl.id));
  const builtinBlueprints = BUILTIN_STARTER_BLUEPRINTS.map((bp) => ({ ...bp }));

  const mergedTemplates = [
    ...repositoryTemplates,
    ...builtinBlueprints.filter((bp) => !repoIds.has(bp.id)),
  ];

  return {
    catalogVersion: 1,
    engineName: pkg.name,
    engineVersion: pkg.version,
    templatesDir: toPosixRelative(engineRoot, templatesDir) || 'templates',
    repositoryTemplates,
    builtinBlueprints,
    templates: mergedTemplates,
    counts: {
      repository: repositoryTemplates.length,
      builtin: builtinBlueprints.length,
      total: mergedTemplates.length,
    },
  };
}

/**
 * Registers all Craftera MCP guide and catalog resources on the given McpRegistry.
 *
 * @param {object} registry - McpRegistry instance.
 * @param {object} [options] - { engineRoot?, templatesDir? }
 * @returns {object} registry
 */
function registerGuideResources(registry, options = {}) {
  if (!registry || typeof registry.registerResource !== 'function') {
    throw new Error('registerGuideResources: registry with registerResource() is required');
  }

  const resolvedOptions = {
    engineRoot: options.engineRoot ? path.resolve(options.engineRoot) : DEFAULT_ENGINE_ROOT,
    templatesDir: options.templatesDir ? path.resolve(options.templatesDir) : undefined,
    registry,
  };

  registry.registerResource({
    uri: GUIDE_RESOURCE_URIS.ARCHITECTURE,
    name: 'Craftera Architecture Guide (Plan B Hybrid)',
    description:
      'Explains Craftera Plan B Hybrid architecture, Kernel vs. Godot Presentation authority (ADR-SIM-001/002, ADR-MCP-001), external game repo layout, and the LLM game-dev workflow loop.',
    mimeType: 'text/markdown',
    reader: () => buildArchitectureGuide(resolvedOptions),
  });

  registry.registerResource({
    uri: GUIDE_RESOURCE_URIS.GODOT4_RULES,
    name: 'Godot 4.7 Practical Rules for LLMs',
    description:
      'Practical Godot 4.7 authoring rules: .tscn format=3 anatomy, GDScript 4 typing, presentation-only scripting boundaries, UI stretch/layout best practices, and common pitfalls.',
    mimeType: 'text/markdown',
    reader: () => buildGodot4RulesGuide(),
  });

  registry.registerResource({
    uri: GUIDE_RESOURCE_URIS.SIMULATION_KERNEL,
    name: 'Craftera Deterministic Simulation Kernel Guide',
    description:
      'Live simulation kernel reference embedding current COMMAND_TYPES, deterministic ticks, seeded xoshiro128** RNG, canonical stateHash, versioned save/load, replay verification, and QuickJS bundling.',
    mimeType: 'text/markdown',
    reader: () => buildSimulationKernelGuide(),
  });

  registry.registerResource({
    uri: GUIDE_RESOURCE_URIS.CATALOG_COMPONENTS,
    name: 'Craftera Engine Commands & Components Catalog',
    description:
      'Dynamic JSON catalog of registered engine commands, supported component types, behaviors, events, models, asset importers, and input key mappings from engine/ and runtime/godot/.',
    mimeType: 'application/json',
    reader: () => JSON.stringify(buildComponentsCatalog(resolvedOptions), null, 2),
  });

  registry.registerResource({
    uri: GUIDE_RESOURCE_URIS.CATALOG_TEMPLATES,
    name: 'Craftera Starter Templates & Blueprints Catalog',
    description:
      'Dynamic JSON catalog scanning templates/ in the Craftera repository alongside built-in Plan B genre starter blueprints.',
    mimeType: 'application/json',
    reader: () => JSON.stringify(buildTemplatesCatalog(resolvedOptions), null, 2),
  });

  return registry;
}

module.exports = {
  GUIDE_RESOURCE_URIS,
  BUILTIN_STARTER_BLUEPRINTS,
  registerGuideResources,
  buildArchitectureGuide,
  buildGodot4RulesGuide,
  buildSimulationKernelGuide,
  buildComponentsCatalog,
  buildTemplatesCatalog,
  discoverRegisteredEngineCommands,
  scanRepositoryTemplates,
};
