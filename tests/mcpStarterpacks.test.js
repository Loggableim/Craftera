'use strict';

/**
 * MCP-20: Genre Starterpacks, `template_scaffold`, and the end-to-end
 * zero-to-screenshot smoke test.
 *
 * Requires a live Godot 4.7.1 binary (GODOT_BIN, %USERPROFILE%\craftera-tools\godot,
 * or PATH). The Godot checks deliberately fail instead of skipping when Godot is
 * missing, because a silently skipped "live" verification is a false pass.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const { McpRegistry } = require('../mcp/registry.js');
const { registerSimulationTools } = require('../mcp/tools/simulationTools.js');
const { registerGodotTools } = require('../mcp/tools/godotTools.js');
const {
  registerTemplateTools,
  listStarterTemplates,
  TEMPLATE_TOOL_NAMES,
} = require('../mcp/tools/templateTools.js');
const {
  readExternalGameManifest,
  validateExternalGameManifest,
  resolveCrafteraEngine,
} = require('../mcp/externalGame.js');
const { deserializeProject } = require('../engine/serialization.js');
const {
  FORBIDDEN_NODE_BUILTINS,
  stripJsComments,
} = require('../simulation/hosts/godot/bundleKernel.js');

const ENGINE_ROOT = path.resolve(__dirname, '..');
const STARTER_IDS = Object.freeze(['2d-topdown', 'management-sim', 'card-tactics']);
const SMOKE_BUDGET_MS = 60000;

const REQUIRED_FILES = Object.freeze([
  'craftera.json',
  'package.json',
  'game.project.json',
  'rules/starterRules.js',
  'content/meta.json',
  'godot/project.godot',
  'godot/themes/ui_theme.tres',
  'godot/audio/default_bus_layout.tres',
  'godot/assets/emblem.png',
  'godot/scenes/main.tscn',
  'godot/scripts/main.gd',
]);

// Per-genre markers proving the scene actually contains the advertised feature.
const SCENE_MARKERS = Object.freeze({
  '2d-topdown': ['type="CharacterBody2D"', 'type="Camera2D"', 'name="Player"', 'name="ScoreLabel"'],
  'management-sim': [
    'name="EnergyLabel"',
    'name="SuppliesLabel"',
    'name="CreditsLabel"',
    'name="PauseButton"',
    'name="Speed1xButton"',
    'name="Bay_6"',
  ],
  'card-tactics': [
    'name="Tile_2_2"',
    'name="CardSlot1"',
    'name="CardSlot3"',
    'name="EndTurnButton"',
  ],
});

const SIMULATION_AUTHORITY_PATTERN =
  /\b(?:OS\s*\.\s*(?:execute|create_process|shell_open|kill)|(?:randi|randf|randi_range|randf_range|randomize)\s*\(|RandomNumberGenerator|JavaScriptBridge|FileAccess\s*\.\s*open\s*\()/;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NODE_ONLY_GLOBALS = Object.freeze(['require', 'process', 'Buffer', 'global', 'setTimeout', 'setInterval', 'setImmediate', 'fetch', 'structuredClone']);

/**
 * Registers the template tools and the real tool modules they are verified with
 * (QuickJS bundler + Godot 4 verify/render) on one registry.
 */
function createRegistry() {
  const registry = new McpRegistry();
  registerSimulationTools(registry);
  registerGodotTools(registry);
  registerTemplateTools(registry);
  return registry;
}

async function callTool(registry, name, args = {}) {
  const result = await registry.callTool(name, args);
  assert.ok(result && Array.isArray(result.content), `${name} must return MCP content`);
  const textItem = result.content.find((item) => item.type === 'text');
  assert.ok(textItem && typeof textItem.text === 'string', `${name} must return a text block`);
  return { isError: Boolean(result.isError), payload: JSON.parse(textItem.text), result };
}

async function callOk(registry, name, args = {}) {
  const { isError, payload } = await callTool(registry, name, args);
  assert.equal(isError, false, `${name} failed: ${JSON.stringify(payload)}`);
  return payload;
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeTempDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Best-effort cleanup of a temp directory.
  }
}

function readPngHeader(buffer, label) {
  assert.ok(Buffer.isBuffer(buffer) && buffer.length > 1000, `${label} must be larger than 1000 bytes`);
  assert.ok(buffer.subarray(0, 8).equals(PNG_MAGIC), `${label} must start with the PNG magic bytes`);
  assert.equal(buffer.toString('ascii', 12, 16), 'IHDR', `${label} must have an IHDR chunk first`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/**
 * Executes a QuickJS bundle in a bare context that has none of Node's globals,
 * then drives the scaffolded starter rules through the CrafteraHost app handlers.
 */
function bootBundle(bundleCode) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(bundleCode, sandbox, { filename: 'craftera-bundle.js' });
  for (const name of NODE_ONLY_GLOBALS) {
    assert.equal(typeof sandbox[name], 'undefined', `bundle sandbox must not expose Node global "${name}"`);
  }
  const host = sandbox.CrafteraHost;
  assert.equal(typeof host.call, 'function', 'bundle must expose globalThis.CrafteraHost');
  return { sandbox, host };
}

function appCall(host, handler, arg) {
  const raw = host.call(`app:${handler}`, JSON.stringify(arg));
  const parsed = JSON.parse(raw);
  assert.equal(parsed.ok, true, `app:${handler} rejected ${JSON.stringify(arg)}: ${raw}`);
  return parsed.result;
}

/** `starter_step` returns { tick, stateHash, events, summary }; expose the summary. */
function appStep(host, action) {
  const step = appCall(host, 'starter_step', action);
  assert.ok(step.summary && typeof step.summary === 'object', 'starter_step must return a summary');
  return step.summary;
}

function findForbiddenRequires(source) {
  const stripped = stripJsComments(source);
  const found = [];
  const re = /\brequire\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  let match;
  while ((match = re.exec(stripped)) !== null) {
    const spec = match[2];
    if (spec.startsWith('node:') || FORBIDDEN_NODE_BUILTINS.includes(spec.split('/')[0])) {
      found.push(spec);
    }
  }
  return found;
}

function scaffoldViaTool(registry, templateId, targetDir, extra = {}) {
  return callOk(registry, 'template_scaffold', {
    templateId,
    targetDir,
    gameName: `MCP-20 ${templateId}`,
    gameId: `mcp20-${templateId}`,
    enginePath: ENGINE_ROOT,
    ...extra,
  });
}

test('MCP-20 template_list returns all 3 starterpacks', async () => {
  const registry = createRegistry();

  for (const name of TEMPLATE_TOOL_NAMES) {
    assert.ok(registry.listTools().some((tool) => tool.name === name), `registry must expose ${name}`);
  }

  const listed = await callOk(registry, 'template_list', {});
  assert.equal(listed.ok, true);
  assert.equal(listed.count, 3);
  assert.deepEqual(
    listed.templates.map((tpl) => tpl.id).sort(),
    STARTER_IDS.slice().sort()
  );

  for (const tpl of listed.templates) {
    for (const field of ['id', 'title', 'genre', 'description']) {
      assert.equal(typeof tpl[field], 'string', `${tpl.id}.${field} must be a string`);
      assert.ok(tpl[field].trim().length > 0, `${tpl.id}.${field} must be non-empty`);
    }
    assert.ok(Array.isArray(tpl.features) && tpl.features.length > 0, `${tpl.id}.features must be non-empty`);
    assert.ok(tpl.features.every((feature) => typeof feature === 'string' && feature.trim().length > 0));
  }

  // The direct API and the tool agree on the descriptor set.
  assert.deepEqual(
    listStarterTemplates().map((tpl) => tpl.id).sort(),
    STARTER_IDS.slice().sort()
  );
});

test('MCP-20 template_scaffold rejects bad input without writing anything', async (t) => {
  const registry = createRegistry();
  const parent = createTempDir('craftera-mcp20-reject-');
  t.after(() => removeTempDir(parent));

  const unknown = await callTool(registry, 'template_scaffold', {
    templateId: 'does-not-exist',
    targetDir: path.join(parent, 'unknown'),
    gameName: 'Nope',
  });
  assert.equal(unknown.isError, true);
  assert.equal(unknown.payload.code, 'TEMPLATE_NOT_FOUND');

  const badId = await callTool(registry, 'template_scaffold', {
    templateId: 'card-tactics',
    targetDir: path.join(parent, 'bad-id'),
    gameName: 'Nope',
    gameId: 'Not A Valid Slug',
  });
  assert.equal(badId.isError, true);
  assert.equal(badId.payload.code, 'INVALID_MANIFEST');

  assert.deepEqual(fs.readdirSync(parent), [], 'a rejected scaffold must not create files');
});

for (const templateId of STARTER_IDS) {
  test(`MCP-20 ${templateId}: scaffold writes a complete, valid, runnable game`, async (t) => {
    const registry = createRegistry();
    const targetDir = createTempDir(`craftera-mcp20-${templateId}-`);
    t.after(() => removeTempDir(targetDir));

    const result = await scaffoldViaTool(registry, templateId, targetDir);

    assert.equal(result.ok, true);
    assert.equal(result.templateId, templateId);
    assert.equal(result.targetDir, targetDir);
    assert.equal(result.godotDir, path.join(targetDir, 'godot'));
    assert.equal(result.mainScene, 'res://scenes/main.tscn');
    assert.ok(Array.isArray(result.filesCreated) && result.filesCreated.length > 0);
    for (const relPath of REQUIRED_FILES) {
      assert.ok(result.filesCreated.includes(relPath), `filesCreated must list ${relPath}`);
      assert.ok(fs.existsSync(path.join(targetDir, relPath)), `${relPath} must exist on disk`);
    }

    // craftera.json: valid manifest that resolves back to this engine checkout.
    const manifest = readExternalGameManifest(targetDir);
    assert.equal(manifest.id, `mcp20-${templateId}`);
    assert.equal(validateExternalGameManifest(manifest).valid, true);
    // enginePath is written to the manifest, so the game resolves back to this engine checkout.
    if (!process.env.CRAFTERA_ENGINE_DIR) {
      assert.equal(resolveCrafteraEngine(targetDir, manifest), ENGINE_ROOT);
    }
    assert.equal(manifest.entry, 'rules/starterRules.js');

    // package.json with a test script that really passes.
    const pkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'));
    assert.equal(typeof pkg.scripts.test, 'string');
    assert.ok(pkg.scripts.test.trim().length > 0);
    const spawned = spawnSync(process.execPath, ['--test'], { cwd: targetDir, encoding: 'utf8' });
    assert.equal(
      spawned.status,
      0,
      `scaffolded tests must pass via "node --test":\n${spawned.stdout || ''}\n${spawned.stderr || ''}`
    );

    // game.project.json: loads as a Craftera GameProject with real content.
    const project = deserializeProject(
      fs.readFileSync(path.join(targetDir, 'game.project.json'), 'utf8')
    );
    assert.ok(Array.isArray(project.scenes) && project.scenes.length >= 1);
    assert.ok(Array.isArray(project.entities) && project.entities.length >= 1);

    // content/meta.json: valid JSON pack tied to this template.
    const meta = JSON.parse(fs.readFileSync(path.join(targetDir, 'content', 'meta.json'), 'utf8'));
    assert.equal(meta.templateId, templateId);
    assert.ok(Array.isArray(meta.entries) && meta.entries.length > 0);

    // project.godot: 1280x720, theme + bus layout wired, input actions present.
    const projectGodot = fs.readFileSync(path.join(targetDir, 'godot', 'project.godot'), 'utf8');
    assert.match(projectGodot, /window\/size\/viewport_width=1280/);
    assert.match(projectGodot, /window\/size\/viewport_height=720/);
    assert.match(projectGodot, /run\/main_scene="res:\/\/scenes\/main\.tscn"/);
    assert.match(projectGodot, /gui[\s\S]*theme\/custom="res:\/\/themes\/ui_theme\.tres"/);
    assert.match(projectGodot, /\[audio\][\s\S]*buses\/default_bus_layout="res:\/\/audio\/default_bus_layout\.tres"/);
    assert.ok(fs.statSync(path.join(targetDir, 'godot', 'assets', 'emblem.png')).size > 100);

    // The scene contains the advertised genre feature.
    const scene = fs.readFileSync(path.join(targetDir, 'godot', 'scenes', 'main.tscn'), 'utf8');
    assert.match(scene, /^\[gd_scene load_steps=\d+ format=3\]/);
    for (const marker of SCENE_MARKERS[templateId]) {
      assert.ok(scene.includes(marker), `${templateId} main.tscn must contain ${marker}`);
    }

    // GDScript is presentation-only: it renders snapshots and holds no simulation authority.
    const gd = fs.readFileSync(path.join(targetDir, 'godot', 'scripts', 'main.gd'), 'utf8');
    assert.match(gd, /func apply_sim_snapshot\(/);
    assert.doesNotMatch(gd, SIMULATION_AUTHORITY_PATTERN, 'main.gd must not hold simulation authority');

    // rules/starterRules.js is pure JS with no Node builtins and no ambient nondeterminism.
    const rulesSource = fs.readFileSync(path.join(targetDir, 'rules', 'starterRules.js'), 'utf8');
    assert.deepEqual(findForbiddenRequires(rulesSource), []);
    const rulesCode = stripJsComments(rulesSource);
    assert.doesNotMatch(rulesCode, /\bMath\.random\s*\(/, 'rules must not call Math.random()');
    assert.doesNotMatch(rulesCode, /\bDate\.now\s*\(/, 'rules must not call Date.now()');
    assert.doesNotMatch(rulesCode, /\bnew Date\s*\(/, 'rules must not read the wall clock');
  });
}

for (const templateId of STARTER_IDS) {
  test(`MCP-20 ${templateId}: rules bundle cleanly through sim_bundle_quickjs (zero Node builtins)`, async (t) => {
    const registry = createRegistry();
    const targetDir = createTempDir(`craftera-mcp20-bundle-${templateId}-`);
    t.after(() => removeTempDir(targetDir));
    await scaffoldViaTool(registry, templateId, targetDir);

    const outFile = path.join(targetDir, 'build', 'kernel-bundle.js');
    const bundleArgs = {
      outFile,
      extraDirs: [
        { prefix: 'rules', dir: path.join(targetDir, 'rules') },
        { prefix: 'content', dir: path.join(targetDir, 'content') },
      ],
      entry: 'rules/starterRules.js',
    };
    const bundle = await callOk(registry, 'sim_bundle_quickjs', bundleArgs);
    assert.equal(bundle.ok, true);
    assert.ok(bundle.modules.includes('rules/starterRules.js'), 'bundle must contain the starter rules');
    assert.ok(bundle.modules.includes('content/meta.json'), 'bundle must contain the content pack');
    assert.equal(bundle.entry, 'rules/starterRules.js');

    // Bundling is byte-for-byte deterministic.
    const again = await callOk(registry, 'sim_bundle_quickjs', {
      ...bundleArgs,
      outFile: path.join(targetDir, 'build', 'kernel-bundle-2.js'),
    });
    assert.equal(again.sha256, bundle.sha256);

    const bundleCode = fs.readFileSync(outFile, 'utf8');
    const rulesFactoryStart = bundleCode.indexOf('"rules/starterRules.js": function');
    assert.ok(rulesFactoryStart !== -1, 'bundle must embed a factory for rules/starterRules.js');

    // Execute without any Node global and drive the rules through the host contract.
    const { host } = bootBundle(bundleCode);
    const init = appCall(host, 'starter_init', {});
    assert.equal(init.starterId, templateId);

    const replay = bootBundle(bundleCode).host;
    appCall(replay, 'starter_init', {});

    if (templateId === '2d-topdown') {
      assert.equal(init.player.x, 640);
      assert.equal(init.player.hp, 100);
      const east = appStep(host, { dx: 1, dy: 0 });
      appStep(replay, { dx: 1, dy: 0 });
      assert.equal(east.player.x, 656);
      const pickedUp = appStep(host, { collectPickup: true });
      appStep(replay, { collectPickup: true });
      assert.equal(pickedUp.score, 25);
      assert.equal(pickedUp.tick, 2);
    } else if (templateId === 'management-sim') {
      assert.deepEqual(init.resources, { energy: 120, supplies: 80, credits: 500 });
      const cycles = appStep(host, { cycles: 5 });
      appStep(replay, { cycles: 5 });
      assert.deepEqual(cycles.resources, { energy: 180, supplies: 100, credits: 625 });
      const built = appStep(host, { buildBay: 'supply_depot' });
      appStep(replay, { buildBay: 'supply_depot' });
      assert.equal(built.baysBuilt, 4);
      assert.equal(built.resources.credits, 550, 'building a bay must cost 100 credits');
    } else {
      assert.deepEqual(init.hand, ['strike', 'aegis', 'flank']);
      const strike = appStep(host, { playCardIndex: 0, endTurn: false });
      appStep(replay, { playCardIndex: 0, endTurn: false });
      assert.equal(strike.enemyHp, 18);
      assert.equal(strike.ap, 2);
      const nextTurn = appStep(host, {});
      appStep(replay, {});
      assert.equal(nextTurn.turn, 2);
      assert.equal(nextTurn.ap, 3);
      assert.equal(nextTurn.hand.length, 3);
    }

    // Same seed + same actions => same authoritative state.
    assert.equal(appCall(host, 'starter_summary', {}).stateHash, appCall(replay, 'starter_summary', {}).stateHash);
  });
}

test('MCP-20 card-tactics: content/meta.json cards match the authoritative rules deck', async (t) => {
  const registry = createRegistry();
  const targetDir = createTempDir('craftera-mcp20-cards-');
  t.after(() => removeTempDir(targetDir));
  await scaffoldViaTool(registry, 'card-tactics', targetDir);

  const rules = require(path.join(targetDir, 'rules', 'starterRules.js'));
  const meta = JSON.parse(fs.readFileSync(path.join(targetDir, 'content', 'meta.json'), 'utf8'));
  const metaCards = meta.entries.filter((entry) => entry.kind === 'card');
  assert.equal(metaCards.length, rules.CARD_POOL.length);
  assert.deepEqual(
    rules.CARD_POOL.map((card) => card.id),
    metaCards.map((card) => card.id)
  );
  assert.ok(rules.CARD_POOL.some((card) => card.id === 'overcharge' && card.apCost === 2));
});

test('MCP-20 godot_validate passes live in Godot 4.7.1 for all 3 starterpacks', async (t) => {
  const registry = createRegistry();
  const detect = await callOk(registry, 'godot_detect', {});
  assert.ok(detect.found, 'MCP-20 requires a live Godot binary (set GODOT_BIN)');
  assert.match(detect.version, /^4\.7\.1\b/, `expected Godot 4.7.1, got: ${detect.version}`);
  t.diagnostic(`godot: ${detect.version} (${detect.binaryPath})`);

  for (const templateId of STARTER_IDS) {
    const targetDir = createTempDir(`craftera-mcp20-validate-${templateId}-`);
    t.after(() => removeTempDir(targetDir));
    await scaffoldViaTool(registry, templateId, targetDir);

    const validation = await callOk(registry, 'godot_validate', { godotDir: targetDir });
    t.diagnostic(
      `godot_validate ${templateId}: exit=${validation.exitCode} errors=${validation.errors.length} warnings=${validation.warnings.length} in ${validation.durationMs}ms`
    );
    assert.equal(validation.exitCode, 0, `${templateId} must exit 0:\n${validation.stderr || ''}`);
    assert.equal(validation.errors.length, 0, `${templateId} must have zero errors: ${JSON.stringify(validation.errors)}`);
    assert.equal(validation.ok, true);
  }
});

test('MCP-20 godot_render_screenshot renders every starterpack without Godot errors', async (t) => {
  const registry = createRegistry();

  for (const templateId of STARTER_IDS) {
    const targetDir = createTempDir(`craftera-mcp20-shot-${templateId}-`);
    t.after(() => removeTempDir(targetDir));
    await scaffoldViaTool(registry, templateId, targetDir);

    const outputPath = path.join(targetDir, 'build', 'shot.png');
    const shot = await callTool(registry, 'godot_render_screenshot', { godotDir: targetDir, outputPath });
    assert.equal(shot.isError, false, `${templateId} screenshot failed: ${JSON.stringify(shot.payload)}`);
    assert.equal(shot.payload.errors.length, 0, `${templateId} render errors: ${JSON.stringify(shot.payload.errors)}`);
    assert.equal(shot.payload.width, 1280);
    assert.equal(shot.payload.height, 720);
    t.diagnostic(`godot_render_screenshot ${templateId}: ${shot.payload.width}x${shot.payload.height} ${shot.payload.byteSize} bytes in ${shot.payload.durationMs}ms`);
  }
});

test('MCP-20 end-to-end smoke: zero to a real 1280x720 screenshot in under 60 seconds', async (t) => {
  const registry = createRegistry();
  const parent = createTempDir('craftera-mcp20-e2e-');
  t.after(() => removeTempDir(parent));
  const targetDir = path.join(parent, 'my-first-game');
  const outputPath = path.join(parent, 'my-first-game.png');
  const timings = {};
  const startedAt = performance.now();

  // 1. Scaffold a brand-new game from an empty directory via the MCP tool.
  let mark = performance.now();
  const scaffold = await callOk(registry, 'template_scaffold', {
    templateId: '2d-topdown',
    targetDir,
    gameName: 'Zero To Screenshot',
    gameId: 'zero-to-screenshot',
  });
  timings.scaffoldMs = Math.round(performance.now() - mark);
  assert.equal(scaffold.ok, true);
  assert.equal(scaffold.templateId, '2d-topdown');
  assert.equal(scaffold.targetDir, targetDir);
  assert.equal(scaffold.godotDir, path.join(targetDir, 'godot'));
  assert.equal(scaffold.mainScene, 'res://scenes/main.tscn');
  assert.ok(fs.existsSync(path.join(scaffold.godotDir, 'project.godot')));

  const manifest = readExternalGameManifest(targetDir);
  assert.equal(validateExternalGameManifest(manifest).valid, true);
  assert.equal(manifest.id, 'zero-to-screenshot');

  // 2. Validate it live in Godot.
  mark = performance.now();
  const validation = await callOk(registry, 'godot_validate', { godotDir: targetDir });
  timings.validateMs = Math.round(performance.now() - mark);
  assert.equal(validation.exitCode, 0, `validation must exit 0:\n${validation.stderr || ''}`);
  assert.equal(validation.errors.length, 0, JSON.stringify(validation.errors));

  // 3. Render a real screenshot.
  mark = performance.now();
  const shotResult = await registry.callTool('godot_render_screenshot', { godotDir: targetDir, outputPath });
  timings.screenshotMs = Math.round(performance.now() - mark);
  assert.ok(shotResult && Array.isArray(shotResult.content));
  assert.equal(Boolean(shotResult.isError), false, JSON.stringify(shotResult.content));

  const elapsedMs = Math.round(performance.now() - startedAt);
  timings.totalMs = elapsedMs;
  t.diagnostic(
    `zero-to-screenshot: scaffold=${timings.scaffoldMs}ms validate=${timings.validateMs}ms screenshot=${timings.screenshotMs}ms total=${elapsedMs}ms (budget ${SMOKE_BUDGET_MS}ms)`
  );

  const textItem = shotResult.content.find((item) => item.type === 'text');
  const imageItem = shotResult.content.find((item) => item.type === 'image');
  assert.ok(textItem && imageItem, 'screenshot must return MCP text metadata and image content');
  const metadata = JSON.parse(textItem.text);
  assert.equal(metadata.ok, true);
  assert.equal(metadata.errors.length, 0, JSON.stringify(metadata.errors));

  const png = fs.readFileSync(outputPath);
  const header = readPngHeader(png, 'screenshot PNG');
  assert.equal(header.width, 1280);
  assert.equal(header.height, 720);
  assert.equal(metadata.width, 1280);
  assert.equal(metadata.height, 720);
  assert.equal(metadata.byteSize, png.length);
  assert.equal(imageItem.mimeType, 'image/png');
  assert.ok(Buffer.from(imageItem.data, 'base64').equals(png), 'MCP image content must match the PNG on disk');

  assert.ok(elapsedMs < SMOKE_BUDGET_MS, `zero-to-screenshot took ${elapsedMs}ms, over the ${SMOKE_BUDGET_MS}ms budget`);
});
