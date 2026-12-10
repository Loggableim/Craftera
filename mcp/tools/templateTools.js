'use strict';

/**
 * Craftera MCP Genre Starterpacks & Project Scaffolder Tools (MCP-20).
 *
 * Exposes tested, ready-to-run external Craftera + Godot 4.7 starterpacks:
 *   1. template_list     - Lists available genre starterpacks from templates/starters/*.json.
 *   2. template_scaffold - Scaffolds a complete external Craftera + Godot 4.7 game
 *                          (craftera.json, package.json, game.project.json, pure-JS
 *                          rules/starterRules.js, tests/starterRules.test.js,
 *                          content/meta.json, Godot 4.7 project.godot, Theme .tres,
 *                          AudioBusLayout .tres, RGBA emblem PNG, main.tscn, and typed
 *                          presentation-only main.gd).
 *
 * Pure Node.js >= 18 CommonJS, zero external npm dependencies.
 */

const fs = require('node:fs');
const path = require('node:path');

const {
  createExternalGameManifest,
  writeExternalGameManifest,
} = require('../externalGame.js');
const {
  generatePlaceholderPngBuffer,
  generatePlaceholderThemeTres,
  generateAudioBusLayoutTres,
  wireBusLayoutInProjectGodot,
} = require('./assetTools.js');
const { serializeInputAction } = require('./godotEditTools.js');
const { createProject } = require('../../engine/project.js');
const { createScene } = require('../../engine/scene.js');
const { createEntity } = require('../../engine/entity.js');
const { addComponent } = require('../../engine/component.js');
const { serializeProject, PROJECT_FILENAME } = require('../../engine/serialization.js');

const DEFAULT_ENGINE_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_STARTERS_DIR = path.join(DEFAULT_ENGINE_ROOT, 'templates', 'starters');

const TEMPLATE_TOOL_NAMES = Object.freeze([
  'template_list',
  'template_scaffold',
]);

const GAME_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function createCodedError(message, code, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function toPosixPath(filePath) {
  return String(filePath || '').replace(/\\/g, '/');
}

function isWithinRoot(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  const cmpTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const cmpRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  if (cmpTarget === cmpRoot) {
    return true;
  }
  const prefix = cmpRoot.endsWith(path.sep) ? cmpRoot : cmpRoot + path.sep;
  return cmpTarget.startsWith(prefix);
}

function assertAllowedRoots(resolvedPath, allowedRoots, label = 'targetDir') {
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) {
    return;
  }
  const validRoots = allowedRoots
    .filter((root) => typeof root === 'string' && root.trim().length > 0)
    .map((root) => path.resolve(root.trim()));
  if (validRoots.length === 0) {
    return;
  }
  if (!validRoots.some((root) => isWithinRoot(resolvedPath, root))) {
    throw createCodedError(
      `${label} "${resolvedPath}" is outside allowedRoots.`,
      'PATH_NOT_ALLOWED'
    );
  }
}

function escapeGdString(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function resolveStartersDir(options = {}) {
  if (typeof options.startersDir === 'string' && options.startersDir.trim()) {
    return path.resolve(options.startersDir.trim());
  }
  const engineRoot =
    typeof options.engineRoot === 'string' && options.engineRoot.trim()
      ? path.resolve(options.engineRoot.trim())
      : DEFAULT_ENGINE_ROOT;
  return path.join(engineRoot, 'templates', 'starters');
}

function resolveEngineRoot(options = {}) {
  if (typeof options.engineRoot === 'string' && options.engineRoot.trim()) {
    return path.resolve(options.engineRoot.trim());
  }
  return DEFAULT_ENGINE_ROOT;
}

/**
 * Derives a valid lowercase external-game slug matching `/^[a-z0-9][a-z0-9._-]{0,63}$/`.
 */
function deriveGameId(gameName, fallbackId = 'craftera-game') {
  const raw = String(gameName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/[-._]+$/, '')
    .slice(0, 64);

  if (raw && GAME_ID_RE.test(raw)) {
    return raw;
  }
  const fallback = String(fallbackId || 'craftera-game')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 64);
  return GAME_ID_RE.test(fallback) ? fallback : 'craftera-game';
}

function validateStarterDescriptor(parsed, filePath) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createCodedError(`Starter descriptor must be a JSON object: ${filePath}`, 'INVALID_TEMPLATE');
  }
  const requiredStrings = ['id', 'title', 'genre', 'description'];
  for (const field of requiredStrings) {
    if (typeof parsed[field] !== 'string' || !parsed[field].trim()) {
      throw createCodedError(
        `Starter descriptor "${filePath}" is missing required non-empty string field "${field}".`,
        'INVALID_TEMPLATE'
      );
    }
  }
  if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
    throw createCodedError(
      `Starter descriptor "${filePath}" must include a non-empty "features" array.`,
      'INVALID_TEMPLATE'
    );
  }
  return parsed;
}

/**
 * Reads all starterpack descriptors from `templates/starters/*.json`.
 *
 * @param {object} [options]
 * @param {string} [options.engineRoot]
 * @param {string} [options.startersDir]
 * @returns {Array<object>}
 */
function listStarterTemplates(options = {}) {
  const startersDir = resolveStartersDir(options);
  if (!fs.existsSync(startersDir)) {
    return [];
  }

  const entries = fs
    .readdirSync(startersDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const descriptors = [];
  for (const entry of entries) {
    const absPath = path.join(startersDir, entry.name);
    let parsed;
    try {
      const raw = fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, '');
      parsed = JSON.parse(raw);
    } catch (err) {
      throw createCodedError(
        `Failed to parse starter descriptor "${absPath}": ${err && err.message ? err.message : String(err)}`,
        'INVALID_TEMPLATE'
      );
    }
    descriptors.push(validateStarterDescriptor(parsed, absPath));
  }

  return descriptors;
}

/**
 * Loads a single starterpack descriptor by ID.
 *
 * @param {string} templateId
 * @param {object} [options]
 * @returns {object}
 */
function loadStarterTemplate(templateId, options = {}) {
  if (typeof templateId !== 'string' || !templateId.trim()) {
    throw createCodedError('templateId must be a non-empty string.', 'INVALID_PARAMS');
  }
  const normalizedId = templateId.trim();
  const templates = listStarterTemplates(options);
  const found = templates.find((tpl) => tpl.id === normalizedId);
  if (!found) {
    const available = templates.map((tpl) => tpl.id).join(', ');
    throw createCodedError(
      `Unknown templateId "${normalizedId}". Available starter templates: ${available || 'none'}.`,
      'TEMPLATE_NOT_FOUND'
    );
  }
  return found;
}

function summarizeStarterForList(descriptor) {
  return {
    id: descriptor.id,
    title: descriptor.title,
    genre: descriptor.genre,
    description: descriptor.description,
    features: descriptor.features.slice(),
    viewport: descriptor.viewport ? { ...descriptor.viewport } : { width: 1280, height: 720 },
    palette: descriptor.palette ? { ...descriptor.palette } : null,
    content: descriptor.content
      ? {
          packName: descriptor.content.packName,
          entries: Array.isArray(descriptor.content.entries) ? descriptor.content.entries.slice() : [],
        }
      : null,
    godot: descriptor.godot
      ? {
          mainScene: descriptor.godot.mainScene,
          mainScript: descriptor.godot.mainScript,
          themePath: descriptor.godot.themePath,
          busLayoutPath: descriptor.godot.busLayoutPath,
          emblemPath: descriptor.godot.emblemPath,
          nodes: Array.isArray(descriptor.godot.nodes) ? descriptor.godot.nodes.slice() : [],
        }
      : null,
    simulation: descriptor.simulation
      ? {
          entry: descriptor.simulation.entry,
          kernelDomains: Array.isArray(descriptor.simulation.kernelDomains)
            ? descriptor.simulation.kernelDomains.slice()
            : [],
          defaultSeed: descriptor.simulation.defaultSeed,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// File Builders: package.json, game.project.json, project.godot
// ---------------------------------------------------------------------------

function buildPackageJson({ gameId, gameName, template }) {
  return `${JSON.stringify(
    {
      name: gameId,
      version: '0.1.0',
      private: true,
      description: `${gameName} — scaffolded with Craftera starterpack "${template.id}" (${template.genre}).`,
      scripts: {
        test: 'node --test',
      },
      craftera: {
        templateId: template.id,
        genre: template.genre,
      },
    },
    null,
    2
  )}\n`;
}

function buildGameProject({ gameId, gameName, template }) {
  const project = createProject({
    name: gameName,
    experienceId: gameId,
  });

  const gpSpec = template.gameProject || {};
  const scene = createScene({
    name: gpSpec.sceneName || 'Main',
  });
  project.scenes.push(scene);

  const entitySpecs = Array.isArray(gpSpec.entities) ? gpSpec.entities : [];
  for (let i = 0; i < entitySpecs.length; i += 1) {
    const spec = entitySpecs[i];
    const entity = createEntity({
      sceneId: scene.sceneId,
      name: spec.name || `Entity_${i + 1}`,
      transform: spec.transform || { x: 640, y: 360, scale: 1, rotation: 0 },
    });
    if (i === 0 && !scene.rootEntityId) {
      scene.rootEntityId = entity.entityId;
    }
    const comps = Array.isArray(spec.components) ? spec.components : [];
    for (const comp of comps) {
      if (comp && typeof comp.type === 'string' && comp.type.trim()) {
        addComponent(entity, {
          type: comp.type.trim(),
          props: comp.props || {},
        });
      }
    }
    project.entities.push(entity);
  }

  project.assets.push({
    assetId: 'asset_emblem',
    name: 'Emblem',
    type: 'image',
    path: 'godot/assets/emblem.png',
  });

  if (Array.isArray(template.inputActions) && template.inputActions.length > 0) {
    project.inputActions = template.inputActions.map((act, idx) => ({
      actionId: `act_${idx + 1}`,
      name: act.name,
      keys: Array.isArray(act.keys) ? act.keys.slice() : [],
    }));
  }

  return project;
}

function buildProjectGodot({ gameName, template }) {
  const viewport = template.viewport || {
    width: 1280,
    height: 720,
    stretchMode: 'canvas_items',
    stretchAspect: 'expand',
  };
  const godotSpec = template.godot || {};
  const mainScene = godotSpec.mainScene || 'res://scenes/main.tscn';
  const themePath = godotSpec.themePath || 'res://themes/ui_theme.tres';
  const busLayoutPath = godotSpec.busLayoutPath || 'res://audio/default_bus_layout.tres';

  const inputLines = [];
  const actions = Array.isArray(template.inputActions) ? template.inputActions : [];
  for (const action of actions) {
    const serialized = serializeInputAction(action);
    inputLines.push(`${serialized.name}=${serialized.rawValue}`);
  }

  const baseLines = [
    '; Engine configuration file.',
    '; Generated by Craftera MCP Template Scaffolder (MCP-20).',
    '',
    'config_version=5',
    '',
    '[application]',
    '',
    `config/name="${escapeGdString(gameName)}"`,
    `run/main_scene="${escapeGdString(mainScene)}"`,
    'config/features=PackedStringArray("4.7")',
    '',
    '[display]',
    '',
    `window/size/viewport_width=${Number(viewport.width) || 1280}`,
    `window/size/viewport_height=${Number(viewport.height) || 720}`,
    `window/stretch/mode="${escapeGdString(viewport.stretchMode || 'canvas_items')}"`,
    `window/stretch/aspect="${escapeGdString(viewport.stretchAspect || 'expand')}"`,
    '',
    '[gui]',
    '',
    `theme/custom="${escapeGdString(themePath)}"`,
    '',
  ];

  if (inputLines.length > 0) {
    baseLines.push('[input]', '', ...inputLines, '');
  }

  return wireBusLayoutInProjectGodot(baseLines.join('\n'), busLayoutPath);
}

// ---------------------------------------------------------------------------
// content/meta.json (versioned JSON content pack bundled alongside the rules)
// ---------------------------------------------------------------------------

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Builds the scaffolded game's versioned content pack descriptor from the
 * starterpack's structured `content` block.
 */
function buildContentMeta({ gameId, gameName, template }) {
  const contentSpec =
    template.content && typeof template.content === 'object' && !Array.isArray(template.content)
      ? template.content
      : {};
  const entries = Array.isArray(contentSpec.entries)
    ? cloneJson(contentSpec.entries.filter((entry) => entry && typeof entry === 'object'))
    : [];

  return {
    schemaVersion: 1,
    packId: gameId,
    name: `${gameName} — ${contentSpec.packName || 'Starter'} Content Pack`,
    templateId: template.id,
    genre: template.genre,
    version: '0.1.0',
    entries,
  };
}

// ---------------------------------------------------------------------------
// Pure ES2020 Starter Simulation Rules (QuickJS-safe, zero Node builtins)
// ---------------------------------------------------------------------------

const DEFAULT_CARD_POOL = Object.freeze([
  { id: 'strike', title: 'Strike', apCost: 1, damage: 6, shield: 0 },
  { id: 'aegis', title: 'Aegis Pulse', apCost: 1, damage: 0, shield: 5 },
  { id: 'flank', title: 'Flank Step', apCost: 1, damage: 3, shield: 2 },
  { id: 'overcharge', title: 'Overcharge', apCost: 2, damage: 10, shield: 0 },
]);

function toCardInt(value, fallback) {
  const n = Math.trunc(Number(value));
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

/**
 * Renders the card pool literal for the card-tactics rules from the starterpack
 * descriptor's `content.entries` (kind: "card"), so `content/meta.json` and the
 * authoritative rules share a single source of truth.
 */
function renderCardPoolLiteral(template) {
  const entries =
    template.content && Array.isArray(template.content.entries)
      ? template.content.entries.filter((entry) => entry && entry.kind === 'card')
      : [];
  const source = entries.length > 0
    ? entries.map((entry) => ({
        id: String(entry.id),
        title: String(entry.title || entry.id),
        apCost: toCardInt(entry.apCost, 1),
        damage: toCardInt(entry.damage, 0),
        shield: toCardInt(entry.shield, 0),
      }))
    : DEFAULT_CARD_POOL;

  if (source.some((card) => !/^[a-z0-9_]+$/.test(card.id) || card.apCost < 1)) {
    throw createCodedError(
      'Starter descriptor card entries need lowercase ids and an apCost of at least 1.',
      'INVALID_TEMPLATE'
    );
  }

  return `const CARD_POOL = Object.freeze([\n${source
    .map((card) => `  Object.freeze(${JSON.stringify(card)})`)
    .join(',\n')},\n]);`;
}

function buildTopDownStarterRules(template) {
  const cfg = (template.simulation && template.simulation.config) || {};
  const defaultSeed = (template.simulation && template.simulation.defaultSeed) || 42;
  const arenaWidth = Number(cfg.arenaWidth) || 1040;
  const arenaHeight = Number(cfg.arenaHeight) || 520;
  const startX = Number(cfg.playerStartX) || 640;
  const startY = Number(cfg.playerStartY) || 360;
  const maxHp = Number(cfg.playerMaxHp) || 100;
  const stepDistance = Number(cfg.stepDistance) || 16;
  const pickupPoints = Number(cfg.pickupPoints) || 25;

  return `'use strict';

/**
 * Deterministic 2D Top-Down Arena Starter Rules (QuickJS & Node compatible).
 * Pure ES2020 CommonJS — zero Node.js builtins, zero Math.random(), zero Date.now().
 */

const STARTER_ID = '2d-topdown';
const DEFAULT_SEED = ${defaultSeed};
const CONFIG = Object.freeze({
  arenaWidth: ${arenaWidth},
  arenaHeight: ${arenaHeight},
  minX: ${Math.round(startX - arenaWidth / 2)},
  maxX: ${Math.round(startX + arenaWidth / 2)},
  minY: ${Math.round(startY - arenaHeight / 2)},
  maxY: ${Math.round(startY + arenaHeight / 2)},
  playerStartX: ${startX},
  playerStartY: ${startY},
  playerMaxHp: ${maxHp},
  stepDistance: ${stepDistance},
  pickupPoints: ${pickupPoints},
});

function resolveKernelModule(explicitKernel) {
  if (explicitKernel && typeof explicitKernel.createKernel === 'function') {
    return explicitKernel;
  }
  if (typeof globalThis !== 'undefined' && globalThis.CrafteraKernel) {
    return globalThis.CrafteraKernel;
  }
  return require('simulation/kernel/index.js');
}

function clampInt(value, min, max) {
  const n = Math.trunc(Number(value) || 0);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function createStarterSession(kernelModule, options = {}) {
  const km = resolveKernelModule(kernelModule);
  const seed = options.seed !== undefined ? options.seed : DEFAULT_SEED;
  const kernel = km.createKernel({ seed });

  kernel.apply([
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'player',
          x: CONFIG.playerStartX,
          y: CONFIG.playerStartY,
          facing: 'right',
        },
      },
    },
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'arena',
          width: CONFIG.arenaWidth,
          height: CONFIG.arenaHeight,
          wave: 1,
        },
      },
    },
    {
      type: 'open-health',
      payload: { id: 'e1', min: 0, max: CONFIG.playerMaxHp, value: CONFIG.playerMaxHp },
    },
    {
      type: 'define-resource',
      payload: { name: 'score', unit: 'pt' },
    },
    {
      type: 'open-inventory',
      payload: { id: 'e1' },
    },
  ]);

  return kernel;
}

function stepStarter(kernel, action = {}) {
  const state = kernel.exportState();
  const player = state.entities.e1 ? state.entities.e1.components : null;
  if (!player) {
    throw new Error('Player entity e1 is missing from arena kernel state.');
  }

  const dx = clampInt(action.dx, -1, 1);
  const dy = clampInt(action.dy, -1, 1);
  const dashScale = action.dash === true ? 2 : 1;
  const nextX = clampInt(player.x + dx * CONFIG.stepDistance * dashScale, CONFIG.minX, CONFIG.maxX);
  const nextY = clampInt(player.y + dy * CONFIG.stepDistance * dashScale, CONFIG.minY, CONFIG.maxY);

  const commands = [
    { type: 'set-component', payload: { id: 'e1', name: 'x', value: nextX } },
    { type: 'set-component', payload: { id: 'e1', name: 'y', value: nextY } },
    { type: 'draw-random', payload: { count: 1 } },
  ];

  if (action.collectPickup === true) {
    const pts = Number.isSafeInteger(action.points) && action.points > 0 ? action.points : CONFIG.pickupPoints;
    commands.push({ type: 'produce', payload: { id: 'e1', resource: 'score', amount: pts } });
  }

  const ticks = Number.isSafeInteger(action.ticks) && action.ticks > 0 ? action.ticks : 1;
  commands.push({ type: 'advance', payload: { ticks } });

  const events = kernel.apply(commands);
  return {
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events,
    summary: summarizeState(kernel),
  };
}

function summarizeState(kernel) {
  const state = kernel.exportState();
  const player = state.entities.e1 ? state.entities.e1.components : {};
  const health = state.health.e1 || { value: 0, max: CONFIG.playerMaxHp };
  const inv = state.inventories.e1 || {};

  return {
    starterId: STARTER_ID,
    tick: state.tick,
    stateHash: kernel.stateHash(),
    player: {
      x: player.x || 0,
      y: player.y || 0,
      hp: health.value,
      maxHp: health.max,
    },
    score: inv.score || 0,
    entityCount: Object.keys(state.entities).length,
  };
}

if (typeof globalThis !== 'undefined' && globalThis.CrafteraHost && typeof globalThis.CrafteraHost.registerApp === 'function') {
  let bundledKernel = null;
  globalThis.CrafteraHost.registerApp({
    starter_init: (argJson, ctx) => {
      const opts = argJson ? JSON.parse(argJson) : {};
      bundledKernel = createStarterSession(ctx.kernelModule, opts);
      return summarizeState(bundledKernel);
    },
    starter_step: (argJson, ctx) => {
      if (!bundledKernel) {
        bundledKernel = createStarterSession(ctx.kernelModule, {});
      }
      const action = argJson ? JSON.parse(argJson) : {};
      return stepStarter(bundledKernel, action);
    },
    starter_summary: () => {
      if (!bundledKernel) {
        throw new Error('Starter session not initialized; call app:starter_init first.');
      }
      return summarizeState(bundledKernel);
    },
  });
}

module.exports = {
  STARTER_ID,
  DEFAULT_SEED,
  CONFIG,
  createStarterSession,
  stepStarter,
  summarizeState,
};
`;
}

function buildManagementSimStarterRules(template) {
  const cfg = (template.simulation && template.simulation.config) || {};
  const defaultSeed = (template.simulation && template.simulation.defaultSeed) || 42;
  const startingEnergy = Number(cfg.startingEnergy) || 120;
  const startingSupplies = Number(cfg.startingSupplies) || 80;
  const startingCredits = Number(cfg.startingCredits) || 500;
  const energyProd = Number(cfg.energyProductionPerCycle) || 18;
  const energyUpkeep = Number(cfg.energyUpkeepPerCycle) || 6;
  const suppliesProd = Number(cfg.suppliesProductionPerCycle) || 10;
  const suppliesUpkeep = Number(cfg.suppliesUpkeepPerCycle) || 6;
  const creditsIncome = Number(cfg.creditsIncomePerCycle) || 25;
  const bayCost = Number(cfg.bayBuildCostCredits) || 100;
  const startingBays = Number(cfg.startingBaysBuilt) || 3;
  const maxBays = Number(cfg.maxBays) || 6;

  return `'use strict';

/**
 * Deterministic Resource & Base Management Sim Starter Rules (QuickJS & Node compatible).
 * Pure ES2020 CommonJS — zero Node.js builtins, zero Math.random(), zero Date.now().
 */

const STARTER_ID = 'management-sim';
const DEFAULT_SEED = ${defaultSeed};
const CONFIG = Object.freeze({
  startingEnergy: ${startingEnergy},
  startingSupplies: ${startingSupplies},
  startingCredits: ${startingCredits},
  energyProductionPerCycle: ${energyProd},
  energyUpkeepPerCycle: ${energyUpkeep},
  suppliesProductionPerCycle: ${suppliesProd},
  suppliesUpkeepPerCycle: ${suppliesUpkeep},
  creditsIncomePerCycle: ${creditsIncome},
  bayBuildCostCredits: ${bayCost},
  startingBaysBuilt: ${startingBays},
  maxBays: ${maxBays},
});

function resolveKernelModule(explicitKernel) {
  if (explicitKernel && typeof explicitKernel.createKernel === 'function') {
    return explicitKernel;
  }
  if (typeof globalThis !== 'undefined' && globalThis.CrafteraKernel) {
    return globalThis.CrafteraKernel;
  }
  return require('simulation/kernel/index.js');
}

function createStarterSession(kernelModule, options = {}) {
  const km = resolveKernelModule(kernelModule);
  const seed = options.seed !== undefined ? options.seed : DEFAULT_SEED;
  const kernel = km.createKernel({ seed });

  kernel.apply([
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'command_core',
          baysBuilt: CONFIG.startingBaysBuilt,
          maxBays: CONFIG.maxBays,
          paused: false,
        },
      },
    },
    { type: 'define-resource', payload: { name: 'energy', unit: 'kwh' } },
    { type: 'define-resource', payload: { name: 'supplies', unit: 'crate' } },
    { type: 'define-resource', payload: { name: 'credits', unit: 'cr' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'energy', amount: CONFIG.startingEnergy } },
    { type: 'produce', payload: { id: 'e1', resource: 'supplies', amount: CONFIG.startingSupplies } },
    { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: CONFIG.startingCredits } },
  ]);

  return kernel;
}

function buildBay(kernel, bayKind = 'solar_array') {
  const state = kernel.exportState();
  const base = state.entities.e1 ? state.entities.e1.components : null;
  const inv = state.inventories.e1 || {};
  if (!base) {
    throw new Error('CommandCore entity e1 is missing from management sim kernel state.');
  }
  const built = Number(base.baysBuilt) || 0;
  if (built >= CONFIG.maxBays) {
    throw new Error('All buildable sector bays are already occupied.');
  }
  if ((inv.credits || 0) < CONFIG.bayBuildCostCredits) {
    throw new Error('Insufficient credits to build a new sector bay.');
  }

  const safeKind = typeof bayKind === 'string' && bayKind.trim() ? bayKind.trim() : 'solar_array';
  const events = kernel.apply([
    { type: 'consume', payload: { id: 'e1', resource: 'credits', amount: CONFIG.bayBuildCostCredits } },
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'bay',
          bayType: safeKind,
          slot: built + 1,
        },
      },
    },
    { type: 'set-component', payload: { id: 'e1', name: 'baysBuilt', value: built + 1 } },
  ]);

  return {
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events,
    summary: summarizeState(kernel),
  };
}

function stepStarter(kernel, action = {}) {
  if (action.buildBay) {
    buildBay(kernel, typeof action.buildBay === 'string' ? action.buildBay : 'solar_array');
  }

  const cycles = Number.isSafeInteger(action.cycles) && action.cycles > 0 ? action.cycles : 1;
  const commands = [];

  for (let i = 0; i < cycles; i += 1) {
    commands.push(
      { type: 'produce', payload: { id: 'e1', resource: 'energy', amount: CONFIG.energyProductionPerCycle } },
      { type: 'consume', payload: { id: 'e1', resource: 'energy', amount: CONFIG.energyUpkeepPerCycle } },
      { type: 'produce', payload: { id: 'e1', resource: 'supplies', amount: CONFIG.suppliesProductionPerCycle } },
      { type: 'consume', payload: { id: 'e1', resource: 'supplies', amount: CONFIG.suppliesUpkeepPerCycle } },
      { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: CONFIG.creditsIncomePerCycle } },
      { type: 'advance', payload: { ticks: 1 } }
    );
  }

  const events = kernel.apply(commands);
  return {
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events,
    summary: summarizeState(kernel),
  };
}

function summarizeState(kernel) {
  const state = kernel.exportState();
  const base = state.entities.e1 ? state.entities.e1.components : {};
  const inv = state.inventories.e1 || {};

  return {
    starterId: STARTER_ID,
    tick: state.tick,
    stateHash: kernel.stateHash(),
    resources: {
      energy: inv.energy || 0,
      supplies: inv.supplies || 0,
      credits: inv.credits || 0,
    },
    baysBuilt: base.baysBuilt || 0,
    maxBays: base.maxBays || CONFIG.maxBays,
    entityCount: Object.keys(state.entities).length,
  };
}

if (typeof globalThis !== 'undefined' && globalThis.CrafteraHost && typeof globalThis.CrafteraHost.registerApp === 'function') {
  let bundledKernel = null;
  globalThis.CrafteraHost.registerApp({
    starter_init: (argJson, ctx) => {
      const opts = argJson ? JSON.parse(argJson) : {};
      bundledKernel = createStarterSession(ctx.kernelModule, opts);
      return summarizeState(bundledKernel);
    },
    starter_step: (argJson, ctx) => {
      if (!bundledKernel) {
        bundledKernel = createStarterSession(ctx.kernelModule, {});
      }
      const action = argJson ? JSON.parse(argJson) : {};
      return stepStarter(bundledKernel, action);
    },
    starter_summary: () => {
      if (!bundledKernel) {
        throw new Error('Starter session not initialized; call app:starter_init first.');
      }
      return summarizeState(bundledKernel);
    },
  });
}

module.exports = {
  STARTER_ID,
  DEFAULT_SEED,
  CONFIG,
  createStarterSession,
  buildBay,
  stepStarter,
  summarizeState,
};
`;
}

function buildCardTacticsStarterRules(template) {
  const cfg = (template.simulation && template.simulation.config) || {};
  const defaultSeed = (template.simulation && template.simulation.defaultSeed) || 42;
  const gridColumns = Number(cfg.gridColumns) || 3;
  const gridRows = Number(cfg.gridRows) || 3;
  const heroMaxHp = Number(cfg.heroMaxHp) || 30;
  const enemyMaxHp = Number(cfg.enemyMaxHp) || 24;
  const apPerTurn = Number(cfg.apPerTurn) || 3;
  const handSize = Number(cfg.handSize) || 3;
  const deckSize = Number(cfg.deckSize) || 9;

  return `'use strict';

/**
 * Deterministic Card & 3x3 Grid Tactics Starter Rules (QuickJS & Node compatible).
 * Pure ES2020 CommonJS — zero Node.js builtins, zero Math.random(), zero Date.now().
 */

const STARTER_ID = 'card-tactics';
const DEFAULT_SEED = ${defaultSeed};
const CONFIG = Object.freeze({
  gridColumns: ${gridColumns},
  gridRows: ${gridRows},
  heroMaxHp: ${heroMaxHp},
  enemyMaxHp: ${enemyMaxHp},
  apPerTurn: ${apPerTurn},
  handSize: ${handSize},
  deckSize: ${deckSize},
});

${renderCardPoolLiteral(template)}

function resolveKernelModule(explicitKernel) {
  if (explicitKernel && typeof explicitKernel.createKernel === 'function') {
    return explicitKernel;
  }
  if (typeof globalThis !== 'undefined' && globalThis.CrafteraKernel) {
    return globalThis.CrafteraKernel;
  }
  return require('simulation/kernel/index.js');
}

function findCard(cardId) {
  for (let i = 0; i < CARD_POOL.length; i += 1) {
    if (CARD_POOL[i].id === cardId) {
      return CARD_POOL[i];
    }
  }
  return CARD_POOL[0];
}

function createStarterSession(kernelModule, options = {}) {
  const km = resolveKernelModule(kernelModule);
  const seed = options.seed !== undefined ? options.seed : DEFAULT_SEED;
  const kernel = km.createKernel({ seed });

  kernel.apply([
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'unit',
          team: 'player',
          gx: 0,
          gy: 1,
          shield: 0,
        },
      },
    },
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'unit',
          team: 'enemy',
          gx: CONFIG.gridColumns - 1,
          gy: 1,
        },
      },
    },
    {
      type: 'create-entity',
      payload: {
        components: {
          kind: 'match',
          turn: 1,
          hand: ['strike', 'aegis', 'flank'],
          deckCount: CONFIG.deckSize,
          discardCount: 0,
        },
      },
    },
    { type: 'open-health', payload: { id: 'e1', min: 0, max: CONFIG.heroMaxHp, value: CONFIG.heroMaxHp } },
    { type: 'open-health', payload: { id: 'e2', min: 0, max: CONFIG.enemyMaxHp, value: CONFIG.enemyMaxHp } },
    { type: 'define-resource', payload: { name: 'ap', unit: 'pt' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'ap', amount: CONFIG.apPerTurn } },
  ]);

  return kernel;
}

function playCard(kernel, cardIndex = 0) {
  const state = kernel.exportState();
  const hero = state.entities.e1 ? state.entities.e1.components : null;
  const match = state.entities.e3 ? state.entities.e3.components : null;
  const inv = state.inventories.e1 || {};
  const enemyHealth = state.health.e2 || { value: 0 };

  if (!hero || !match) {
    throw new Error('Match entities e1/e3 are missing from card-tactics kernel state.');
  }

  const hand = Array.isArray(match.hand) ? match.hand.slice() : [];
  if (cardIndex < 0 || cardIndex >= hand.length) {
    throw new Error('Card index out of bounds for current hand.');
  }

  const card = findCard(hand[cardIndex]);
  const currentAp = inv.ap || 0;
  if (currentAp < card.apCost) {
    throw new Error('Insufficient AP to play card ' + card.id + '.');
  }

  const commands = [
    { type: 'consume', payload: { id: 'e1', resource: 'ap', amount: card.apCost } },
  ];

  if (card.damage > 0 && enemyHealth.value > 0) {
    const actualDamage = Math.min(card.damage, enemyHealth.value);
    if (actualDamage > 0) {
      commands.push({ type: 'change-health', payload: { id: 'e2', delta: -actualDamage } });
    }
  }
  if (card.shield > 0) {
    commands.push({
      type: 'set-component',
      payload: { id: 'e1', name: 'shield', value: (Number(hero.shield) || 0) + card.shield },
    });
  }

  hand.splice(cardIndex, 1);
  commands.push(
    { type: 'set-component', payload: { id: 'e3', name: 'hand', value: hand } },
    { type: 'set-component', payload: { id: 'e3', name: 'discardCount', value: (Number(match.discardCount) || 0) + 1 } }
  );

  const events = kernel.apply(commands);
  return {
    playedCard: card.id,
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events,
    summary: summarizeState(kernel),
  };
}

function endTurn(kernel) {
  const before = kernel.exportState();
  const match = before.entities.e3 ? before.entities.e3.components : null;
  const inv = before.inventories.e1 || {};
  if (!match) {
    throw new Error('Match entity e3 is missing from card-tactics kernel state.');
  }

  const drawEvents = kernel.apply([{ type: 'draw-random', payload: { count: CONFIG.handSize } }]);
  const drawnValues =
    drawEvents.length > 0 && Array.isArray(drawEvents[0].values) ? drawEvents[0].values : [0, 1, 2];

  const nextHand = [];
  for (let i = 0; i < drawnValues.length; i += 1) {
    nextHand.push(CARD_POOL[drawnValues[i] % CARD_POOL.length].id);
  }

  const currentAp = inv.ap || 0;
  const apNeeded = CONFIG.apPerTurn - currentAp;
  const nextTurn = (Number(match.turn) || 1) + 1;
  const nextDiscard = (Number(match.discardCount) || 0) + (Array.isArray(match.hand) ? match.hand.length : 0);

  const commands = [
    { type: 'set-component', payload: { id: 'e3', name: 'turn', value: nextTurn } },
    { type: 'set-component', payload: { id: 'e3', name: 'hand', value: nextHand } },
    { type: 'set-component', payload: { id: 'e3', name: 'discardCount', value: nextDiscard } },
  ];

  if (apNeeded > 0) {
    commands.push({ type: 'produce', payload: { id: 'e1', resource: 'ap', amount: apNeeded } });
  }
  commands.push({ type: 'advance', payload: { ticks: 1 } });

  const turnEvents = kernel.apply(commands);
  return {
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events: drawEvents.concat(turnEvents),
    summary: summarizeState(kernel),
  };
}

function stepStarter(kernel, action = {}) {
  if (Number.isInteger(action.playCardIndex)) {
    playCard(kernel, action.playCardIndex);
  }
  if (action.endTurn !== false) {
    return endTurn(kernel);
  }
  return {
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    events: [],
    summary: summarizeState(kernel),
  };
}

function summarizeState(kernel) {
  const state = kernel.exportState();
  const hero = state.entities.e1 ? state.entities.e1.components : {};
  const match = state.entities.e3 ? state.entities.e3.components : {};
  const heroHealth = state.health.e1 || { value: 0, max: CONFIG.heroMaxHp };
  const enemyHealth = state.health.e2 || { value: 0, max: CONFIG.enemyMaxHp };
  const inv = state.inventories.e1 || {};

  return {
    starterId: STARTER_ID,
    tick: state.tick,
    stateHash: kernel.stateHash(),
    turn: match.turn || 1,
    ap: inv.ap || 0,
    heroHp: heroHealth.value,
    enemyHp: enemyHealth.value,
    heroShield: hero.shield || 0,
    hand: Array.isArray(match.hand) ? match.hand.slice() : [],
    deckCount: match.deckCount || CONFIG.deckSize,
    discardCount: match.discardCount || 0,
  };
}

if (typeof globalThis !== 'undefined' && globalThis.CrafteraHost && typeof globalThis.CrafteraHost.registerApp === 'function') {
  let bundledKernel = null;
  globalThis.CrafteraHost.registerApp({
    starter_init: (argJson, ctx) => {
      const opts = argJson ? JSON.parse(argJson) : {};
      bundledKernel = createStarterSession(ctx.kernelModule, opts);
      return summarizeState(bundledKernel);
    },
    starter_step: (argJson, ctx) => {
      if (!bundledKernel) {
        bundledKernel = createStarterSession(ctx.kernelModule, {});
      }
      const action = argJson ? JSON.parse(argJson) : {};
      return stepStarter(bundledKernel, action);
    },
    starter_summary: () => {
      if (!bundledKernel) {
        throw new Error('Starter session not initialized; call app:starter_init first.');
      }
      return summarizeState(bundledKernel);
    },
  });
}

module.exports = {
  STARTER_ID,
  DEFAULT_SEED,
  CONFIG,
  CARD_POOL,
  createStarterSession,
  playCard,
  endTurn,
  stepStarter,
  summarizeState,
};
`;
}

function buildStarterRulesSource(template) {
  switch (template.id) {
    case '2d-topdown':
      return buildTopDownStarterRules(template);
    case 'management-sim':
      return buildManagementSimStarterRules(template);
    case 'card-tactics':
      return buildCardTacticsStarterRules(template);
    default:
      throw createCodedError(`No starter rules generator for template "${template.id}".`, 'UNSUPPORTED_TEMPLATE');
  }
}

function buildStarterTestSource(template) {
  return `'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rules = require('../rules/starterRules.js');

function resolveCrafteraKernel() {
  const manifestPath = path.join(__dirname, '..', 'craftera.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const candidates = [];
  if (process.env.CRAFTERA_ENGINE_DIR) {
    candidates.push(path.resolve(process.env.CRAFTERA_ENGINE_DIR));
  }
  if (manifest.enginePath) {
    candidates.push(path.resolve(path.dirname(manifestPath), manifest.enginePath));
  }
  candidates.push(path.resolve(__dirname, '..', '..', 'Craftera'));

  for (const root of candidates) {
    const kernelPath = path.join(root, 'simulation', 'kernel', 'index.js');
    if (fs.existsSync(kernelPath)) {
      return require(kernelPath);
    }
  }
  throw new Error('Unable to locate Craftera simulation/kernel/index.js via craftera.json enginePath or CRAFTERA_ENGINE_DIR.');
}

test('${template.id} starter rules are deterministic across fresh runs', () => {
  const kernelModule = resolveCrafteraKernel();
  const k1 = rules.createStarterSession(kernelModule, { seed: rules.DEFAULT_SEED });
  const k2 = rules.createStarterSession(kernelModule, { seed: rules.DEFAULT_SEED });

  assert.equal(k1.stateHash(), k2.stateHash());

  const step1 = rules.stepStarter(k1, {});
  const step2 = rules.stepStarter(k2, {});

  assert.equal(step1.tick, step2.tick);
  assert.ok(step1.tick >= 1);
  assert.equal(step1.stateHash, step2.stateHash);
  assert.deepEqual(step1.summary, step2.summary);
});
`;
}

// ---------------------------------------------------------------------------
// Godot 4.7 Scene (.tscn) & Typed Presentation-Only GDScript (.gd) Builders
// ---------------------------------------------------------------------------

function buildTopDownGodotFiles({ gameName }) {
  const safeTitle = escapeGdString(gameName);

  // load_steps = ext_resources + sub_resources + 1 (matches runtime/godot/sceneCompiler.js).
  const mainTscn = [
    '[gd_scene load_steps=7 format=3]',
    '',
    '[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]',
    '[ext_resource type="Theme" path="res://themes/ui_theme.tres" id="2_theme"]',
    '',
    '[sub_resource type="CircleShape2D" id="CircleShape2D_player"]',
    'radius = 20.0',
    '',
    '[sub_resource type="RectangleShape2D" id="RectangleShape2D_wall_h"]',
    'size = Vector2(1016, 24)',
    '',
    '[sub_resource type="RectangleShape2D" id="RectangleShape2D_wall_v"]',
    'size = Vector2(24, 520)',
    '',
    '[node name="ArenaRoot" type="Node2D"]',
    'script = ExtResource("1_main")',
    '',
    '[node name="ArenaBackdrop" type="Polygon2D" parent="."]',
    'position = Vector2(640, 360)',
    'color = Color(0.0627, 0.0863, 0.1137, 1)',
    'polygon = PackedVector2Array(-680, -400, 680, -400, 680, 400, -680, 400)',
    '',
    '[node name="ArenaFloor" type="Polygon2D" parent="."]',
    'position = Vector2(640, 360)',
    'color = Color(0.098, 0.1373, 0.1843, 1)',
    'polygon = PackedVector2Array(-520, -260, 520, -260, 520, 260, -520, 260)',
    '',
    '[node name="ArenaCenterPlate" type="Polygon2D" parent="."]',
    'position = Vector2(640, 360)',
    'color = Color(0.1255, 0.1765, 0.2353, 1)',
    'polygon = PackedVector2Array(-180, -110, 180, -110, 180, 110, -180, 110)',
    '',
    '[node name="Walls" type="Node2D" parent="."]',
    '',
    '[node name="WallNorth" type="StaticBody2D" parent="Walls"]',
    'position = Vector2(640, 100)',
    '',
    '[node name="CollisionShape2D" type="CollisionShape2D" parent="Walls/WallNorth"]',
    'shape = SubResource("RectangleShape2D_wall_h")',
    '',
    '[node name="Visual" type="Polygon2D" parent="Walls/WallNorth"]',
    'color = Color(0.1765, 0.8314, 0.749, 0.9)',
    'polygon = PackedVector2Array(-508, -12, 508, -12, 508, 12, -508, 12)',
    '',
    '[node name="WallSouth" type="StaticBody2D" parent="Walls"]',
    'position = Vector2(640, 620)',
    '',
    '[node name="CollisionShape2D" type="CollisionShape2D" parent="Walls/WallSouth"]',
    'shape = SubResource("RectangleShape2D_wall_h")',
    '',
    '[node name="Visual" type="Polygon2D" parent="Walls/WallSouth"]',
    'color = Color(0.1765, 0.8314, 0.749, 0.9)',
    'polygon = PackedVector2Array(-508, -12, 508, -12, 508, 12, -508, 12)',
    '',
    '[node name="WallWest" type="StaticBody2D" parent="Walls"]',
    'position = Vector2(120, 360)',
    '',
    '[node name="CollisionShape2D" type="CollisionShape2D" parent="Walls/WallWest"]',
    'shape = SubResource("RectangleShape2D_wall_v")',
    '',
    '[node name="Visual" type="Polygon2D" parent="Walls/WallWest"]',
    'color = Color(0.1765, 0.8314, 0.749, 0.9)',
    'polygon = PackedVector2Array(-12, -260, 12, -260, 12, 260, -12, 260)',
    '',
    '[node name="WallEast" type="StaticBody2D" parent="Walls"]',
    'position = Vector2(1160, 360)',
    '',
    '[node name="CollisionShape2D" type="CollisionShape2D" parent="Walls/WallEast"]',
    'shape = SubResource("RectangleShape2D_wall_v")',
    '',
    '[node name="Visual" type="Polygon2D" parent="Walls/WallEast"]',
    'color = Color(0.1765, 0.8314, 0.749, 0.9)',
    'polygon = PackedVector2Array(-12, -260, 12, -260, 12, 260, -12, 260)',
    '',
    '[node name="ObjectiveBeacon" type="Node2D" parent="."]',
    'position = Vector2(880, 360)',
    '',
    '[node name="BeaconOuter" type="Polygon2D" parent="ObjectiveBeacon"]',
    'color = Color(0.9608, 0.6196, 0.0431, 0.9)',
    'polygon = PackedVector2Array(0, -28, 28, 0, 0, 28, -28, 0)',
    '',
    '[node name="BeaconCore" type="Polygon2D" parent="ObjectiveBeacon"]',
    'color = Color(0.9961, 0.9412, 0.5412, 1)',
    'polygon = PackedVector2Array(0, -13, 13, 0, 0, 13, -13, 0)',
    '',
    '[node name="Player" type="CharacterBody2D" parent="."]',
    'position = Vector2(640, 360)',
    '',
    '[node name="CollisionShape2D" type="CollisionShape2D" parent="Player"]',
    'shape = SubResource("CircleShape2D_player")',
    '',
    '[node name="PlayerAura" type="Polygon2D" parent="Player"]',
    'color = Color(0.1765, 0.8314, 0.749, 0.35)',
    'polygon = PackedVector2Array(0, -34, 24, -24, 34, 0, 24, 24, 0, 34, -24, 24, -34, 0, -24, -24)',
    '',
    '[node name="EmblemSprite" type="Sprite2D" parent="Player"]',
    'scale = Vector2(0.75, 0.75)',
    '',
    '[node name="Camera2D" type="Camera2D" parent="Player"]',
    'position_smoothing_enabled = true',
    'position_smoothing_speed = 8.0',
    '',
    '[node name="HUD" type="CanvasLayer" parent="."]',
    '',
    '[node name="HudRoot" type="Control" parent="HUD"]',
    'layout_mode = 3',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'mouse_filter = 2',
    'theme = ExtResource("2_theme")',
    '',
    '[node name="TopMargin" type="MarginContainer" parent="HUD/HudRoot"]',
    'layout_mode = 1',
    'anchors_preset = 10',
    'anchor_right = 1.0',
    'offset_bottom = 84.0',
    'grow_horizontal = 2',
    'mouse_filter = 2',
    'theme_override_constants/margin_left = 18',
    'theme_override_constants/margin_top = 12',
    'theme_override_constants/margin_right = 18',
    'theme_override_constants/margin_bottom = 8',
    '',
    '[node name="TopPanel" type="PanelContainer" parent="HUD/HudRoot/TopMargin"]',
    'layout_mode = 2',
    '',
    '[node name="TopRow" type="HBoxContainer" parent="HUD/HudRoot/TopMargin/TopPanel"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 16',
    '',
    '[node name="TitleLabel" type="Label" parent="HUD/HudRoot/TopMargin/TopPanel/TopRow"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 20',
    `text = "${safeTitle}"`,
    '',
    '[node name="Spacer" type="Control" parent="HUD/HudRoot/TopMargin/TopPanel/TopRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    '',
    '[node name="ScoreLabel" type="Label" parent="HUD/HudRoot/TopMargin/TopPanel/TopRow"]',
    'layout_mode = 2',
    'text = "SCORE: 0"',
    '',
    '[node name="StatusLabel" type="Label" parent="HUD/HudRoot/TopMargin/TopPanel/TopRow"]',
    'layout_mode = 2',
    'text = "TICK: 0  |  HP: 100/100"',
    '',
    '[node name="BottomMargin" type="MarginContainer" parent="HUD/HudRoot"]',
    'layout_mode = 1',
    'anchors_preset = 12',
    'anchor_top = 1.0',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'offset_top = -68.0',
    'grow_horizontal = 2',
    'grow_vertical = 0',
    'mouse_filter = 2',
    'theme_override_constants/margin_left = 18',
    'theme_override_constants/margin_top = 8',
    'theme_override_constants/margin_right = 18',
    'theme_override_constants/margin_bottom = 12',
    '',
    '[node name="HintPanel" type="PanelContainer" parent="HUD/HudRoot/BottomMargin"]',
    'layout_mode = 2',
    '',
    '[node name="HintLabel" type="Label" parent="HUD/HudRoot/BottomMargin/HintPanel"]',
    'layout_mode = 2',
    'text = "WASD / Arrow Keys: Move  |  Space: Dash  |  Esc: Pause"',
    '',
  ].join('\n');

  const mainGd = [
    'extends Node2D',
    '',
    'const EMBLEM_PATH: String = "res://assets/emblem.png"',
    '',
    '@export var move_speed: float = 280.0',
    '@export var dash_multiplier: float = 1.8',
    '',
    '@onready var player: CharacterBody2D = $Player',
    '@onready var emblem_sprite: Sprite2D = $Player/EmblemSprite',
    '@onready var score_label: Label = $HUD/HudRoot/TopMargin/TopPanel/TopRow/ScoreLabel',
    '@onready var status_label: Label = $HUD/HudRoot/TopMargin/TopPanel/TopRow/StatusLabel',
    '',
    'var _display_score: int = 0',
    'var _display_tick: int = 0',
    'var _display_hp: int = 100',
    'var _display_max_hp: int = 100',
    '',
    'func _ready() -> void:',
    '\tvar tex: Texture2D = _load_png_texture(EMBLEM_PATH)',
    '\tif tex != null:',
    '\t\temblem_sprite.texture = tex',
    '\t_refresh_hud()',
    '',
    'func _physics_process(_delta: float) -> void:',
    '\tvar input_dir: Vector2 = Input.get_vector(&"move_left", &"move_right", &"move_up", &"move_down")',
    '\tvar speed: float = move_speed',
    '\tif Input.is_action_pressed(&"action_dash"):',
    '\t\tspeed *= dash_multiplier',
    '\tplayer.velocity = input_dir * speed',
    '\tplayer.move_and_slide()',
    '',
    'func apply_sim_snapshot(snapshot: Dictionary) -> void:',
    '\t_display_score = int(snapshot.get("score", _display_score))',
    '\t_display_tick = int(snapshot.get("tick", _display_tick))',
    '\tvar player_state: Dictionary = snapshot.get("player", {})',
    '\t_display_hp = int(player_state.get("hp", _display_hp))',
    '\t_display_max_hp = int(player_state.get("maxHp", _display_max_hp))',
    '\t_refresh_hud()',
    '',
    'func _refresh_hud() -> void:',
    '\tscore_label.text = "SCORE: %d" % _display_score',
    '\tstatus_label.text = "TICK: %d  |  HP: %d/%d" % [_display_tick, _display_hp, _display_max_hp]',
    '',
    'func _load_png_texture(res_path: String) -> Texture2D:',
    '\tif not FileAccess.file_exists(res_path):',
    '\t\treturn null',
    '\tvar bytes: PackedByteArray = FileAccess.get_file_as_bytes(res_path)',
    '\tif bytes.is_empty():',
    '\t\treturn null',
    '\tvar image := Image.new()',
    '\tvar err: Error = image.load_png_from_buffer(bytes)',
    '\tif err != OK:',
    '\t\treturn null',
    '\treturn ImageTexture.create_from_image(image)',
    '',
  ].join('\n');

  return { mainTscn, mainGd };
}

function buildManagementSimGodotFiles({ gameName }) {
  const safeTitle = escapeGdString(gameName);

  const mainTscn = [
    '[gd_scene load_steps=3 format=3]',
    '',
    '[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]',
    '[ext_resource type="Theme" path="res://themes/ui_theme.tres" id="2_theme"]',
    '',
    '[node name="ManagementRoot" type="Control"]',
    'layout_mode = 3',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'theme = ExtResource("2_theme")',
    'script = ExtResource("1_main")',
    '',
    '[node name="Backdrop" type="ColorRect" parent="."]',
    'layout_mode = 1',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'color = Color(0.0784, 0.0902, 0.1098, 1)',
    '',
    '[node name="MainMargin" type="MarginContainer" parent="."]',
    'layout_mode = 1',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'theme_override_constants/margin_left = 20',
    'theme_override_constants/margin_top = 18',
    'theme_override_constants/margin_right = 20',
    'theme_override_constants/margin_bottom = 18',
    '',
    '[node name="LayoutVBox" type="VBoxContainer" parent="MainMargin"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 16',
    '',
    '[node name="ResourceHudBar" type="PanelContainer" parent="MainMargin/LayoutVBox"]',
    'layout_mode = 2',
    '',
    '[node name="HudRow" type="HBoxContainer" parent="MainMargin/LayoutVBox/ResourceHudBar"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 16',
    '',
    '[node name="EmblemRect" type="TextureRect" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'custom_minimum_size = Vector2(44, 44)',
    'layout_mode = 2',
    'expand_mode = 1',
    'stretch_mode = 5',
    '',
    '[node name="GameTitle" type="Label" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 20',
    `text = "${safeTitle}"`,
    '',
    '[node name="SpacerLeft" type="Control" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    '',
    '[node name="EnergyLabel" type="Label" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "ENERGY: 120 (+12)"',
    '',
    '[node name="SuppliesLabel" type="Label" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "SUPPLIES: 80 (+4)"',
    '',
    '[node name="CreditsLabel" type="Label" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "CREDITS: 500 (+25)"',
    '',
    '[node name="SpacerRight" type="Control" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    '',
    '[node name="SpeedStatusLabel" type="Label" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "CYCLE 0  |  1x"',
    '',
    '[node name="PauseButton" type="Button" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "PAUSE"',
    '',
    '[node name="Speed1xButton" type="Button" parent="MainMargin/LayoutVBox/ResourceHudBar/HudRow"]',
    'layout_mode = 2',
    'text = "1x"',
    '',
    '[node name="WorkspaceRow" type="HBoxContainer" parent="MainMargin/LayoutVBox"]',
    'layout_mode = 2',
    'size_flags_vertical = 3',
    'theme_override_constants/separation = 16',
    '',
    '[node name="BayGridPanel" type="PanelContainer" parent="MainMargin/LayoutVBox/WorkspaceRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    '',
    '[node name="BayVBox" type="VBoxContainer" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 12',
    '',
    '[node name="BayHeader" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 18',
    'text = "BUILDABLE SECTOR BAYS (3x2)"',
    '',
    '[node name="BayGrid" type="GridContainer" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox"]',
    'layout_mode = 2',
    'size_flags_vertical = 3',
    'theme_override_constants/h_separation = 12',
    'theme_override_constants/v_separation = 12',
    'columns = 3',
    '',
    '[node name="Bay_1" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 01\\n[SOLAR ARRAY]\\n+18 Energy / -6 Upkeep"',
    '',
    '[node name="Bay_2" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 02\\n[SUPPLY DEPOT]\\n+10 Supplies / -6 Upkeep"',
    '',
    '[node name="Bay_3" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 03\\n[TRADE RELAY]\\n+25 Credits / Cycle"',
    '',
    '[node name="Bay_4" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 04\\n[OPEN BAY]\\nBuild Cost: 100 Credits"',
    '',
    '[node name="Bay_5" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 05\\n[OPEN BAY]\\nBuild Cost: 100 Credits"',
    '',
    '[node name="Bay_6" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    'text = "BAY 06\\n[OPEN BAY]\\nBuild Cost: 100 Credits"',
    '',
    '[node name="InspectorPanel" type="PanelContainer" parent="MainMargin/LayoutVBox/WorkspaceRow"]',
    'custom_minimum_size = Vector2(340, 0)',
    'layout_mode = 2',
    '',
    '[node name="InspectorVBox" type="VBoxContainer" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 12',
    '',
    '[node name="InspectorTitle" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 18',
    'text = "COMMAND TELEMETRY"',
    '',
    '[node name="SelectionLabel" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'layout_mode = 2',
    'text = "Selected: Sector Overview (3 / 6 bays active)."',
    'autowrap_mode = 3',
    '',
    '[node name="EnergyBarLabel" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'layout_mode = 2',
    'text = "Power Reserve"',
    '',
    '[node name="EnergyBar" type="ProgressBar" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'custom_minimum_size = Vector2(0, 24)',
    'layout_mode = 2',
    'max_value = 200.0',
    'value = 120.0',
    '',
    '[node name="SuppliesBarLabel" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'layout_mode = 2',
    'text = "Supply Stockpile"',
    '',
    '[node name="SuppliesBar" type="ProgressBar" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'custom_minimum_size = Vector2(0, 24)',
    'layout_mode = 2',
    'max_value = 200.0',
    'value = 80.0',
    '',
    '[node name="AdvanceCycleButton" type="Button" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'custom_minimum_size = Vector2(0, 44)',
    'layout_mode = 2',
    'text = "ADVANCE CYCLE (+1)"',
    '',
    '[node name="LogLabel" type="Label" parent="MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox"]',
    'layout_mode = 2',
    'text = "Authoritative economy ticks live in rules/starterRules.js."',
    'autowrap_mode = 3',
    '',
  ].join('\n');

  const mainGd = [
    'extends Control',
    '',
    'const EMBLEM_PATH: String = "res://assets/emblem.png"',
    '',
    '@onready var emblem_rect: TextureRect = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/EmblemRect',
    '@onready var energy_label: Label = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/EnergyLabel',
    '@onready var supplies_label: Label = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/SuppliesLabel',
    '@onready var credits_label: Label = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/CreditsLabel',
    '@onready var speed_status_label: Label = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/SpeedStatusLabel',
    '@onready var pause_button: Button = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/PauseButton',
    '@onready var speed_1x_button: Button = $MainMargin/LayoutVBox/ResourceHudBar/HudRow/Speed1xButton',
    '@onready var bay_grid: GridContainer = $MainMargin/LayoutVBox/WorkspaceRow/BayGridPanel/BayVBox/BayGrid',
    '@onready var selection_label: Label = $MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox/SelectionLabel',
    '@onready var energy_bar: ProgressBar = $MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox/EnergyBar',
    '@onready var supplies_bar: ProgressBar = $MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox/SuppliesBar',
    '@onready var advance_cycle_button: Button = $MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox/AdvanceCycleButton',
    '@onready var log_label: Label = $MainMargin/LayoutVBox/WorkspaceRow/InspectorPanel/InspectorVBox/LogLabel',
    '',
    'var _is_paused: bool = false',
    'var _display_cycle: int = 0',
    'var _display_energy: int = 120',
    'var _display_supplies: int = 80',
    'var _display_credits: int = 500',
    '',
    'func _ready() -> void:',
    '\tvar tex: Texture2D = _load_png_texture(EMBLEM_PATH)',
    '\tif tex != null:',
    '\t\temblem_rect.texture = tex',
    '\tpause_button.pressed.connect(_on_pause_pressed)',
    '\tspeed_1x_button.pressed.connect(_on_speed_1x_pressed)',
    '\tadvance_cycle_button.pressed.connect(_on_advance_cycle_pressed)',
    '\tfor child in bay_grid.get_children():',
    '\t\tif child is Button:',
    '\t\t\tvar bay_btn: Button = child as Button',
    '\t\t\tbay_btn.pressed.connect(_on_bay_selected.bind(String(bay_btn.name)))',
    '\t_refresh_hud()',
    '',
    'func _unhandled_input(event: InputEvent) -> void:',
    '\tif event.is_action_pressed(&"sim_toggle_pause"):',
    '\t\t_is_paused = not _is_paused',
    '\t\t_refresh_hud()',
    '\telif event.is_action_pressed(&"sim_speed_1x"):',
    '\t\t_is_paused = false',
    '\t\t_refresh_hud()',
    '',
    'func apply_sim_snapshot(snapshot: Dictionary) -> void:',
    '\t_display_cycle = int(snapshot.get("tick", _display_cycle))',
    '\tvar res_map: Dictionary = snapshot.get("resources", {})',
    '\t_display_energy = int(res_map.get("energy", _display_energy))',
    '\t_display_supplies = int(res_map.get("supplies", _display_supplies))',
    '\t_display_credits = int(res_map.get("credits", _display_credits))',
    '\t_refresh_hud()',
    '',
    'func _on_pause_pressed() -> void:',
    '\t_is_paused = true',
    '\t_refresh_hud()',
    '',
    'func _on_speed_1x_pressed() -> void:',
    '\t_is_paused = false',
    '\t_refresh_hud()',
    '',
    'func _on_advance_cycle_pressed() -> void:',
    '\tlog_label.text = "Queued advance-cycle command for Craftera kernel host."',
    '',
    'func _on_bay_selected(bay_name: String) -> void:',
    '\tselection_label.text = "Selected: %s — ready to dispatch build/inspect command." % bay_name',
    '',
    'func _refresh_hud() -> void:',
    '\tenergy_label.text = "ENERGY: %d (+12)" % _display_energy',
    '\tsupplies_label.text = "SUPPLIES: %d (+4)" % _display_supplies',
    '\tcredits_label.text = "CREDITS: %d (+25)" % _display_credits',
    '\tvar speed_text: String = "PAUSED" if _is_paused else "1x"',
    '\tspeed_status_label.text = "CYCLE %d  |  %s" % [_display_cycle, speed_text]',
    '\tenergy_bar.value = clampf(float(_display_energy), 0.0, energy_bar.max_value)',
    '\tsupplies_bar.value = clampf(float(_display_supplies), 0.0, supplies_bar.max_value)',
    '',
    'func _load_png_texture(res_path: String) -> Texture2D:',
    '\tif not FileAccess.file_exists(res_path):',
    '\t\treturn null',
    '\tvar bytes: PackedByteArray = FileAccess.get_file_as_bytes(res_path)',
    '\tif bytes.is_empty():',
    '\t\treturn null',
    '\tvar image := Image.new()',
    '\tvar err: Error = image.load_png_from_buffer(bytes)',
    '\tif err != OK:',
    '\t\treturn null',
    '\treturn ImageTexture.create_from_image(image)',
    '',
  ].join('\n');

  return { mainTscn, mainGd };
}

function buildCardTacticsGodotFiles({ gameName }) {
  const safeTitle = escapeGdString(gameName);

  const tileNodes = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      let tileText = `(${col}, ${row})\\nOPEN`;
      if (col === 0 && row === 1) {
        tileText = '(0, 1)\\n[VANGUARD]\\nHP 30';
      } else if (col === 2 && row === 1) {
        tileText = '(2, 1)\\n[SENTINEL]\\nHP 24';
      } else if (col === 1 && row === 1) {
        tileText = '(1, 1)\\n[OBJECTIVE]\\n+1 AP';
      }
      tileNodes.push(
        `[node name="Tile_${col}_${row}" type="Button" parent="MainMargin/RootVBox/ArenaRow/BoardPanel/BoardVBox/BoardCenter/TacticalGrid"]`,
        'custom_minimum_size = Vector2(156, 112)',
        'layout_mode = 2',
        `text = "${tileText}"`,
        ''
      );
    }
  }

  const mainTscn = [
    '[gd_scene load_steps=3 format=3]',
    '',
    '[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]',
    '[ext_resource type="Theme" path="res://themes/ui_theme.tres" id="2_theme"]',
    '',
    '[node name="CardTacticsRoot" type="Control"]',
    'layout_mode = 3',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'theme = ExtResource("2_theme")',
    'script = ExtResource("1_main")',
    '',
    '[node name="Backdrop" type="ColorRect" parent="."]',
    'layout_mode = 1',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'color = Color(0.0745, 0.0784, 0.1412, 1)',
    '',
    '[node name="MainMargin" type="MarginContainer" parent="."]',
    'layout_mode = 1',
    'anchors_preset = 15',
    'anchor_right = 1.0',
    'anchor_bottom = 1.0',
    'grow_horizontal = 2',
    'grow_vertical = 2',
    'theme_override_constants/margin_left = 20',
    'theme_override_constants/margin_top = 16',
    'theme_override_constants/margin_right = 20',
    'theme_override_constants/margin_bottom = 16',
    '',
    '[node name="RootVBox" type="VBoxContainer" parent="MainMargin"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 14',
    '',
    '[node name="TopStatusBar" type="PanelContainer" parent="MainMargin/RootVBox"]',
    'layout_mode = 2',
    '',
    '[node name="StatusRow" type="HBoxContainer" parent="MainMargin/RootVBox/TopStatusBar"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 16',
    '',
    '[node name="EmblemRect" type="TextureRect" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'custom_minimum_size = Vector2(44, 44)',
    'layout_mode = 2',
    'expand_mode = 1',
    'stretch_mode = 5',
    '',
    '[node name="GameTitle" type="Label" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 20',
    `text = "${safeTitle}"`,
    '',
    '[node name="Spacer" type="Control" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    '',
    '[node name="TurnLabel" type="Label" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'layout_mode = 2',
    'text = "TURN 1  |  AP: 3/3"',
    '',
    '[node name="HealthLabel" type="Label" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'layout_mode = 2',
    'text = "HERO HP: 30  |  FOE HP: 24"',
    '',
    '[node name="DeckLabel" type="Label" parent="MainMargin/RootVBox/TopStatusBar/StatusRow"]',
    'layout_mode = 2',
    'text = "DECK: 9  |  DISCARD: 0"',
    '',
    '[node name="ArenaRow" type="HBoxContainer" parent="MainMargin/RootVBox"]',
    'layout_mode = 2',
    'size_flags_vertical = 3',
    'theme_override_constants/separation = 16',
    '',
    '[node name="BoardPanel" type="PanelContainer" parent="MainMargin/RootVBox/ArenaRow"]',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'size_flags_vertical = 3',
    '',
    '[node name="BoardVBox" type="VBoxContainer" parent="MainMargin/RootVBox/ArenaRow/BoardPanel"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 10',
    '',
    '[node name="BoardTitle" type="Label" parent="MainMargin/RootVBox/ArenaRow/BoardPanel/BoardVBox"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 18',
    'text = "3x3 TACTICAL BOARD"',
    '',
    '[node name="BoardCenter" type="CenterContainer" parent="MainMargin/RootVBox/ArenaRow/BoardPanel/BoardVBox"]',
    'layout_mode = 2',
    'size_flags_vertical = 3',
    '',
    '[node name="TacticalGrid" type="GridContainer" parent="MainMargin/RootVBox/ArenaRow/BoardPanel/BoardVBox/BoardCenter"]',
    'layout_mode = 2',
    'theme_override_constants/h_separation = 12',
    'theme_override_constants/v_separation = 12',
    'columns = 3',
    '',
    ...tileNodes,
    '[node name="LogPanel" type="PanelContainer" parent="MainMargin/RootVBox/ArenaRow"]',
    'custom_minimum_size = Vector2(340, 0)',
    'layout_mode = 2',
    '',
    '[node name="LogVBox" type="VBoxContainer" parent="MainMargin/RootVBox/ArenaRow/LogPanel"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 12',
    '',
    '[node name="LogTitle" type="Label" parent="MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox"]',
    'layout_mode = 2',
    'theme_override_font_sizes/font_size = 18',
    'text = "TACTICAL BRIEFING"',
    '',
    '[node name="SelectedCardLabel" type="Label" parent="MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox"]',
    'layout_mode = 2',
    'text = "Active Card: None — select a card below, then choose a grid tile."',
    'autowrap_mode = 3',
    '',
    '[node name="IntentLabel" type="Label" parent="MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox"]',
    'layout_mode = 2',
    'text = "Enemy Intent: Sentinel holds (2, 1) and prepares a 5 DMG counter."',
    'autowrap_mode = 3',
    '',
    '[node name="StatusNote" type="Label" parent="MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox"]',
    'layout_mode = 2',
    'text = "Turn order and seeded deck RNG live in rules/starterRules.js."',
    'autowrap_mode = 3',
    '',
    '[node name="HandBar" type="PanelContainer" parent="MainMargin/RootVBox"]',
    'layout_mode = 2',
    '',
    '[node name="HandRow" type="HBoxContainer" parent="MainMargin/RootVBox/HandBar"]',
    'layout_mode = 2',
    'theme_override_constants/separation = 14',
    '',
    '[node name="CardSlot1" type="Button" parent="MainMargin/RootVBox/HandBar/HandRow"]',
    'custom_minimum_size = Vector2(0, 92)',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'text = "[1] STRIKE  (1 AP)\\nDeal 6 tactical damage"',
    '',
    '[node name="CardSlot2" type="Button" parent="MainMargin/RootVBox/HandBar/HandRow"]',
    'custom_minimum_size = Vector2(0, 92)',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'text = "[2] AEGIS PULSE  (1 AP)\\nGain +5 Shield"',
    '',
    '[node name="CardSlot3" type="Button" parent="MainMargin/RootVBox/HandBar/HandRow"]',
    'custom_minimum_size = Vector2(0, 92)',
    'layout_mode = 2',
    'size_flags_horizontal = 3',
    'text = "[3] FLANK STEP  (1 AP)\\nDeal 3 DMG + Gain 2 Shield"',
    '',
    '[node name="EndTurnButton" type="Button" parent="MainMargin/RootVBox/HandBar/HandRow"]',
    'custom_minimum_size = Vector2(184, 92)',
    'layout_mode = 2',
    'text = "END TURN\\n[SPACE]"',
    '',
  ].join('\n');

  const mainGd = [
    'extends Control',
    '',
    'const EMBLEM_PATH: String = "res://assets/emblem.png"',
    '',
    '@onready var emblem_rect: TextureRect = $MainMargin/RootVBox/TopStatusBar/StatusRow/EmblemRect',
    '@onready var turn_label: Label = $MainMargin/RootVBox/TopStatusBar/StatusRow/TurnLabel',
    '@onready var health_label: Label = $MainMargin/RootVBox/TopStatusBar/StatusRow/HealthLabel',
    '@onready var deck_label: Label = $MainMargin/RootVBox/TopStatusBar/StatusRow/DeckLabel',
    '@onready var tactical_grid: GridContainer = $MainMargin/RootVBox/ArenaRow/BoardPanel/BoardVBox/BoardCenter/TacticalGrid',
    '@onready var selected_card_label: Label = $MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox/SelectedCardLabel',
    '@onready var status_note: Label = $MainMargin/RootVBox/ArenaRow/LogPanel/LogVBox/StatusNote',
    '@onready var card_slot_1: Button = $MainMargin/RootVBox/HandBar/HandRow/CardSlot1',
    '@onready var card_slot_2: Button = $MainMargin/RootVBox/HandBar/HandRow/CardSlot2',
    '@onready var card_slot_3: Button = $MainMargin/RootVBox/HandBar/HandRow/CardSlot3',
    '@onready var end_turn_button: Button = $MainMargin/RootVBox/HandBar/HandRow/EndTurnButton',
    '',
    'var _selected_card_index: int = -1',
    'var _display_turn: int = 1',
    'var _display_ap: int = 3',
    'var _display_hero_hp: int = 30',
    'var _display_enemy_hp: int = 24',
    'var _display_deck: int = 9',
    'var _display_discard: int = 0',
    '',
    'func _ready() -> void:',
    '\tvar tex: Texture2D = _load_png_texture(EMBLEM_PATH)',
    '\tif tex != null:',
    '\t\temblem_rect.texture = tex',
    '\tcard_slot_1.pressed.connect(_on_card_selected.bind(0, "STRIKE"))',
    '\tcard_slot_2.pressed.connect(_on_card_selected.bind(1, "AEGIS PULSE"))',
    '\tcard_slot_3.pressed.connect(_on_card_selected.bind(2, "FLANK STEP"))',
    '\tend_turn_button.pressed.connect(_on_end_turn_pressed)',
    '\tfor child in tactical_grid.get_children():',
    '\t\tif child is Button:',
    '\t\t\tvar tile_btn: Button = child as Button',
    '\t\t\ttile_btn.pressed.connect(_on_tile_clicked.bind(String(tile_btn.name)))',
    '\t_refresh_hud()',
    '',
    'func _unhandled_input(event: InputEvent) -> void:',
    '\tif event.is_action_pressed(&"select_card_1"):',
    '\t\t_on_card_selected(0, "STRIKE")',
    '\telif event.is_action_pressed(&"select_card_2"):',
    '\t\t_on_card_selected(1, "AEGIS PULSE")',
    '\telif event.is_action_pressed(&"select_card_3"):',
    '\t\t_on_card_selected(2, "FLANK STEP")',
    '\telif event.is_action_pressed(&"end_turn"):',
    '\t\t_on_end_turn_pressed()',
    '\telif event.is_action_pressed(&"cancel_selection"):',
    '\t\t_selected_card_index = -1',
    '\t\tselected_card_label.text = "Active Card: None — select a card below, then choose a grid tile."',
    '',
    'func apply_sim_snapshot(snapshot: Dictionary) -> void:',
    '\t_display_turn = int(snapshot.get("turn", _display_turn))',
    '\t_display_ap = int(snapshot.get("ap", _display_ap))',
    '\t_display_hero_hp = int(snapshot.get("heroHp", _display_hero_hp))',
    '\t_display_enemy_hp = int(snapshot.get("enemyHp", _display_enemy_hp))',
    '\t_display_deck = int(snapshot.get("deckCount", _display_deck))',
    '\t_display_discard = int(snapshot.get("discardCount", _display_discard))',
    '\t_refresh_hud()',
    '',
    'func _on_card_selected(card_index: int, card_title: String) -> void:',
    '\t_selected_card_index = card_index',
    '\tselected_card_label.text = "Active Card: [%d] %s — click a board tile to target." % [card_index + 1, card_title]',
    '',
    'func _on_tile_clicked(tile_name: String) -> void:',
    '\tif _selected_card_index >= 0:',
    '\t\tstatus_note.text = "Queued card slot %d on %s for Craftera kernel host." % [_selected_card_index + 1, tile_name]',
    '\t\t_selected_card_index = -1',
    '\telse:',
    '\t\tstatus_note.text = "Inspected board tile %s." % tile_name',
    '',
    'func _on_end_turn_pressed() -> void:',
    '\t_selected_card_index = -1',
    '\tstatus_note.text = "Queued end-turn + seeded deck draw for Craftera kernel host."',
    '',
    'func _refresh_hud() -> void:',
    '\tturn_label.text = "TURN %d  |  AP: %d/3" % [_display_turn, _display_ap]',
    '\thealth_label.text = "HERO HP: %d  |  FOE HP: %d" % [_display_hero_hp, _display_enemy_hp]',
    '\tdeck_label.text = "DECK: %d  |  DISCARD: %d" % [_display_deck, _display_discard]',
    '',
    'func _load_png_texture(res_path: String) -> Texture2D:',
    '\tif not FileAccess.file_exists(res_path):',
    '\t\treturn null',
    '\tvar bytes: PackedByteArray = FileAccess.get_file_as_bytes(res_path)',
    '\tif bytes.is_empty():',
    '\t\treturn null',
    '\tvar image := Image.new()',
    '\tvar err: Error = image.load_png_from_buffer(bytes)',
    '\tif err != OK:',
    '\t\treturn null',
    '\treturn ImageTexture.create_from_image(image)',
    '',
  ].join('\n');

  return { mainTscn, mainGd };
}

function buildGodotSceneAndScript({ template, gameName }) {
  switch (template.id) {
    case '2d-topdown':
      return buildTopDownGodotFiles({ gameName });
    case 'management-sim':
      return buildManagementSimGodotFiles({ gameName });
    case 'card-tactics':
      return buildCardTacticsGodotFiles({ gameName });
    default:
      throw createCodedError(`No Godot starter scene generator for template "${template.id}".`, 'UNSUPPORTED_TEMPLATE');
  }
}

// ---------------------------------------------------------------------------
// Core Scaffolder
// ---------------------------------------------------------------------------

/**
 * Scaffolds a complete external Craftera + Godot 4.7 game from a starterpack template.
 *
 * @param {object} params
 * @param {string} params.templateId
 * @param {string} params.targetDir
 * @param {string} params.gameName
 * @param {string} [params.gameId]
 * @param {string|null} [params.enginePath]
 * @param {object} [options]
 * @param {string} [options.engineRoot]
 * @param {string} [options.startersDir]
 * @param {string[]} [options.allowedRoots]
 */
function scaffoldStarterGame(params = {}, options = {}) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw createCodedError('scaffoldStarterGame requires a parameters object.', 'INVALID_PARAMS');
  }

  const template = loadStarterTemplate(params.templateId, options);

  if (typeof params.targetDir !== 'string' || params.targetDir.includes('\0') || !params.targetDir.trim()) {
    throw createCodedError('targetDir must be a non-empty directory path string.', 'INVALID_PATH');
  }
  const targetDir = path.resolve(params.targetDir.trim());
  assertAllowedRoots(targetDir, options.allowedRoots, 'targetDir');

  if (typeof params.gameName !== 'string' || !params.gameName.trim()) {
    throw createCodedError('gameName must be a non-empty string.', 'INVALID_PARAMS');
  }
  const gameName = params.gameName.trim();
  const gameId =
    typeof params.gameId === 'string' && params.gameId.trim()
      ? params.gameId.trim()
      : deriveGameId(gameName, template.id);

  const engineRoot = resolveEngineRoot(options);
  const enginePath =
    params.enginePath !== undefined ? params.enginePath : engineRoot;

  // Validate manifest before writing anything to disk.
  const manifest = createExternalGameManifest({
    id: gameId,
    name: gameName,
    enginePath,
    projectDir: '.',
    godotDir: 'godot',
    rulesDir: 'rules',
    contentDir: 'content',
    entry: (template.simulation && template.simulation.entry) || 'rules/starterRules.js',
  });

  const godotDir = path.join(targetDir, 'godot');
  const mainScene = (template.godot && template.godot.mainScene) || 'res://scenes/main.tscn';

  fs.mkdirSync(path.join(targetDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(targetDir, 'content'), { recursive: true });
  fs.mkdirSync(path.join(targetDir, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'themes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'assets'), { recursive: true });

  const filesCreated = [];
  const writeText = (relPath, content) => {
    const absPath = path.join(targetDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
    filesCreated.push(toPosixPath(relPath));
    return absPath;
  };
  const writeBuffer = (relPath, buffer) => {
    const absPath = path.join(targetDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buffer);
    filesCreated.push(toPosixPath(relPath));
    return absPath;
  };

  // 1. craftera.json
  const manifestPath = writeExternalGameManifest(targetDir, manifest);
  filesCreated.push('craftera.json');

  // 2. package.json
  writeText('package.json', buildPackageJson({ gameId, gameName, template }));

  // 3. game.project.json
  const gameProject = buildGameProject({ gameId, gameName, template });
  writeText(PROJECT_FILENAME, `${serializeProject(gameProject)}\n`);

  // 4. rules/starterRules.js (pure JS, QuickJS-safe)
  writeText('rules/starterRules.js', buildStarterRulesSource(template));

  // 5. tests/starterRules.test.js (runnable via `node --test`)
  writeText('tests/starterRules.test.js', buildStarterTestSource(template));

  // 6. content/meta.json (versioned JSON content pack; bundled as content/meta.json)
  writeText(
    'content/meta.json',
    `${JSON.stringify(buildContentMeta({ gameId, gameName, template }), null, 2)}\n`
  );

  // 7. godot/themes/ui_theme.tres (generated via assetTools.js)
  const palette = template.palette || {};
  const themeRes = generatePlaceholderThemeTres({
    color: palette.surface || '#1b1e23',
    accentColor: palette.accent || '#d4af37',
    themeName: palette.themeName || 'CrafteraUI',
  });
  writeText('godot/themes/ui_theme.tres', themeRes.content);

  // 8. godot/audio/default_bus_layout.tres (generated via assetTools.js)
  const busRes = generateAudioBusLayoutTres(template.audioBuses);
  writeText('godot/audio/default_bus_layout.tres', busRes.content);

  // 9. godot/assets/emblem.png (generated RGBA PNG via assetTools.js)
  const emblemSpec = template.emblem || {};
  const pngRes = generatePlaceholderPngBuffer({
    width: emblemSpec.width || 64,
    height: emblemSpec.height || 64,
    color: palette.surface || '#1b1e23',
    accentColor: palette.accent || '#d4af37',
  });
  writeBuffer('godot/assets/emblem.png', pngRes.buffer);

  // 10. godot/project.godot (Godot 4.7, 1280x720, InputMap, Theme, AudioBusLayout wired)
  writeText('godot/project.godot', buildProjectGodot({ gameName, template }));

  // 11. godot/scenes/main.tscn + godot/scripts/main.gd
  const { mainTscn, mainGd } = buildGodotSceneAndScript({ template, gameName });
  writeText('godot/scenes/main.tscn', mainTscn);
  writeText('godot/scripts/main.gd', mainGd);

  filesCreated.sort();

  return {
    ok: true,
    templateId: template.id,
    genre: template.genre,
    gameId,
    gameName,
    targetDir,
    godotDir,
    mainScene,
    manifestPath,
    filesCreated,
  };
}

// ---------------------------------------------------------------------------
// MCP Tool Registration
// ---------------------------------------------------------------------------

/**
 * Registers the MCP-20 starterpack listing & scaffolding tools on `registry`.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string} [options.engineRoot]
 * @param {string} [options.startersDir]
 * @param {string[]} [options.allowedRoots]
 */
function registerTemplateTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw createCodedError('registerTemplateTools requires an McpRegistry instance.', 'INVALID_PARAMS');
  }

  // 1. template_list
  registry.registerTool({
    name: 'template_list',
    description:
      'Lists tested Craftera + Godot 4.7 genre starterpacks (2d-topdown, management-sim, card-tactics) with features, palettes, and simulation metadata.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: async () => {
      const templates = listStarterTemplates(options).map(summarizeStarterForList);
      return {
        ok: true,
        count: templates.length,
        templates,
      };
    },
  });

  // 2. template_scaffold
  registry.registerTool({
    name: 'template_scaffold',
    description:
      'Scaffolds a complete, immediately runnable and testable external Craftera + Godot 4.7 game from a starterpack (craftera.json, package.json, game.project.json, QuickJS-safe rules/starterRules.js, content/meta.json, tests/starterRules.test.js, Godot 4.7 project.godot, Theme .tres, AudioBusLayout .tres, procedural PNG emblem, main.tscn, and typed presentation-only main.gd).',
    inputSchema: {
      type: 'object',
      required: ['templateId', 'targetDir', 'gameName'],
      properties: {
        templateId: {
          type: 'string',
          enum: ['2d-topdown', 'management-sim', 'card-tactics'],
          description: 'Starterpack ID: "2d-topdown", "management-sim", or "card-tactics".',
        },
        targetDir: {
          type: 'string',
          description: 'Target directory where the new external Craftera + Godot 4.7 game will be scaffolded.',
        },
        gameName: {
          type: 'string',
          description: 'Human-readable title of the new game.',
        },
        gameId: {
          type: 'string',
          description:
            'Optional lowercase game slug (/^[a-z0-9][a-z0-9._-]{0,63}$/). Auto-derived from gameName if omitted.',
        },
        enginePath: {
          type: ['string', 'null'],
          description:
            'Optional relative or absolute path to the Craftera engine root written to craftera.json.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => scaffoldStarterGame(args || {}, options),
  });

  return {
    tools: Array.from(TEMPLATE_TOOL_NAMES),
  };
}

module.exports = {
  TEMPLATE_TOOL_NAMES,
  DEFAULT_STARTERS_DIR,
  registerTemplateTools,
  listStarterTemplates,
  loadStarterTemplate,
  scaffoldStarterGame,
  deriveGameId,
};
