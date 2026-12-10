'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');
const { ERROR_CODES } = require('../mcp/protocol.js');
const { registerGuideResources, GUIDE_RESOURCE_URIS } = require('../mcp/resources/guides.js');
const { registerPlaybookPrompts, PLAYBOOK_PROMPT_NAMES } = require('../mcp/prompts/playbooks.js');
const { COMMAND_TYPES } = require('../simulation/kernel/commands.js');
const { SCHEMA_VERSION, RNG_ALGORITHM, ID_STRATEGY } = require('../simulation/kernel/index.js');
const { FORMAT_VERSION } = require('../engine/project.js');
const { PROJECT_FILENAME } = require('../engine/serialization.js');

function createServerWithGuidesAndPrompts(options = {}) {
  const server = createMcpServer();
  registerGuideResources(server.registry, options);
  registerPlaybookPrompts(server.registry, options);
  return server;
}

test('MCP-06 resources/list exposes all 5 guide and catalog resources with expected MIME types', async () => {
  const server = createServerWithGuidesAndPrompts();

  const res = await server.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'resources/list',
  });

  assert.equal(res.error, undefined);
  assert.ok(Array.isArray(res.result.resources));

  const byUri = new Map(res.result.resources.map((r) => [r.uri, r]));
  const expected = [
    [GUIDE_RESOURCE_URIS.ARCHITECTURE, 'text/markdown'],
    [GUIDE_RESOURCE_URIS.GODOT4_RULES, 'text/markdown'],
    [GUIDE_RESOURCE_URIS.SIMULATION_KERNEL, 'text/markdown'],
    [GUIDE_RESOURCE_URIS.CATALOG_COMPONENTS, 'application/json'],
    [GUIDE_RESOURCE_URIS.CATALOG_TEMPLATES, 'application/json'],
  ];

  assert.equal(expected.length, 5);
  for (const [uri, mimeType] of expected) {
    const item = byUri.get(uri);
    assert.ok(item, `Missing registered resource: ${uri}`);
    assert.equal(item.mimeType, mimeType, `Unexpected mimeType for ${uri}`);
    assert.ok(item.name && item.name.trim().length > 0, `Resource ${uri} should have a name`);
    assert.ok(item.description && item.description.trim().length > 0, `Resource ${uri} should have a description`);
  }
});

test('MCP-06 resources/read serves markdown guides with live engine facts and zero drift', async () => {
  const server = createServerWithGuidesAndPrompts();

  // 1. Architecture guide
  const archRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 10,
    method: 'resources/read',
    params: { uri: 'craftera://guides/architecture' },
  });
  assert.equal(archRes.error, undefined);
  assert.equal(archRes.result.contents.length, 1);
  assert.equal(archRes.result.contents[0].mimeType, 'text/markdown');
  const archText = archRes.result.contents[0].text;
  assert.ok(archText.length > 500, 'architecture guide should be substantive');
  assert.match(archText, /Plan B/i);
  assert.match(archText, /ADR-SIM-001/);
  assert.match(archText, /ADR-SIM-002/);
  assert.match(archText, /ADR-MCP-001/);
  assert.match(archText, /node-in-process/);
  assert.match(archText, /godot-in-process/);
  assert.match(archText, /godot-presentation/);
  assert.match(archText, /godot_validate/);
  assert.match(archText, /godot_render_screenshot/);

  // 2. Godot 4.7 rules guide
  const godotRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 11,
    method: 'resources/read',
    params: { uri: 'craftera://guides/godot4-rules' },
  });
  assert.equal(godotRes.error, undefined);
  assert.equal(godotRes.result.contents[0].mimeType, 'text/markdown');
  const godotText = godotRes.result.contents[0].text;
  assert.ok(godotText.length > 500, 'godot4-rules guide should be substantive');
  assert.match(godotText, /4\.7/);
  assert.match(godotText, /format=3/);
  assert.match(godotText, /load_steps/);
  assert.match(godotText, /ext_resource/);
  assert.match(godotText, /sub_resource/);
  assert.match(godotText, /parent="\."/);
  assert.match(godotText, /@export/);
  assert.match(godotText, /@onready/);
  assert.match(godotText, /canvas_items/);

  // 3. Simulation kernel guide (live COMMAND_TYPES + live metadata)
  const simRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 12,
    method: 'resources/read',
    params: { uri: 'craftera://guides/simulation-kernel' },
  });
  assert.equal(simRes.error, undefined);
  assert.equal(simRes.result.contents[0].mimeType, 'text/markdown');
  const simText = simRes.result.contents[0].text;
  assert.ok(simText.length > 800, 'simulation-kernel guide should be substantive');
  assert.ok(simText.includes(String(SCHEMA_VERSION)), 'must include live SCHEMA_VERSION');
  assert.ok(simText.includes(RNG_ALGORITHM), 'must include live RNG_ALGORITHM');
  assert.ok(simText.includes(ID_STRATEGY), 'must include live ID_STRATEGY');
  assert.match(simText, /stateHash/);
  assert.match(simText, /bundleKernel\.js/);
  assert.match(simText, /replay/i);
  assert.ok(COMMAND_TYPES.length > 0, 'expected non-empty live COMMAND_TYPES');

  for (const commandType of COMMAND_TYPES) {
    assert.ok(
      simText.includes(`\`${commandType}\``),
      `simulation-kernel guide is missing live COMMAND_TYPES entry: ${commandType}`
    );
  }
});

test('MCP-06 resources/read serves valid JSON catalogs for components and templates', async (t) => {
  const server = createServerWithGuidesAndPrompts();

  // 4. Components catalog
  const compRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 20,
    method: 'resources/read',
    params: { uri: 'craftera://catalog/components' },
  });
  assert.equal(compRes.error, undefined);
  assert.equal(compRes.result.contents[0].mimeType, 'application/json');
  const compCatalog = JSON.parse(compRes.result.contents[0].text);

  assert.equal(compCatalog.projectFormatVersion, FORMAT_VERSION);
  assert.equal(compCatalog.projectFilename, PROJECT_FILENAME);
  assert.ok(Array.isArray(compCatalog.commands));

  const commandNames = new Set(compCatalog.commands.map((c) => c.command));
  const expectedEngineCommands = [
    'CreateEntity',
    'DeleteEntity',
    'MoveEntity',
    'ScaleEntity',
    'AddComponent',
    'RemoveComponent',
    'SetProperty',
    'CreateScene',
    'DeleteScene',
  ];
  for (const cmd of expectedEngineCommands) {
    assert.ok(commandNames.has(cmd), `components catalog missing engine command: ${cmd}`);
  }

  assert.ok(Array.isArray(compCatalog.components) && compCatalog.components.length >= 2);
  assert.ok(compCatalog.components.some((c) => c.type === 'Sprite'));
  assert.ok(Array.isArray(compCatalog.behaviors));
  const behaviorTypes = new Set(compCatalog.behaviors.map((b) => b.type));
  assert.ok(behaviorTypes.has('follow'));
  assert.ok(behaviorTypes.has('patrol'));
  assert.ok(behaviorTypes.has('collect'));
  assert.ok(compCatalog.models && compCatalog.models.GameProject && compCatalog.models.Entity);

  // 5. Templates catalog (default repo templates/ + builtin blueprints)
  const tplRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 21,
    method: 'resources/read',
    params: { uri: 'craftera://catalog/templates' },
  });
  assert.equal(tplRes.error, undefined);
  assert.equal(tplRes.result.contents[0].mimeType, 'application/json');
  const tplCatalog = JSON.parse(tplRes.result.contents[0].text);

  assert.ok(Array.isArray(tplCatalog.repositoryTemplates));
  assert.ok(Array.isArray(tplCatalog.builtinBlueprints) && tplCatalog.builtinBlueprints.length >= 3);
  assert.ok(Array.isArray(tplCatalog.templates) && tplCatalog.templates.length >= tplCatalog.builtinBlueprints.length);
  assert.equal(tplCatalog.counts.total, tplCatalog.templates.length);
  assert.ok(tplCatalog.templates.every((item) => item.id && item.name && item.description));

  // Verify dynamic scanning of templates/ with a temporary directory
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp06-tpl-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  fs.writeFileSync(path.join(tmpRoot, '.gitkeep'), '', 'utf8');
  const customDir = path.join(tmpRoot, 'voxel-sandbox');
  fs.mkdirSync(customDir, { recursive: true });
  fs.writeFileSync(
    path.join(customDir, 'template.json'),
    JSON.stringify({
      id: 'voxel-sandbox',
      name: 'Voxel Sandbox Starter',
      genre: 'sandbox',
      description: 'Sample repo starter template for test verification.',
    }),
    'utf8'
  );
  fs.writeFileSync(path.join(customDir, 'project.godot'), 'config_version=5\n', 'utf8');

  const customServer = createServerWithGuidesAndPrompts({ templatesDir: tmpRoot });
  const customTplRes = await customServer.handleMessage({
    jsonrpc: '2.0',
    id: 22,
    method: 'resources/read',
    params: { uri: 'craftera://catalog/templates' },
  });
  const customCatalog = JSON.parse(customTplRes.result.contents[0].text);
  assert.equal(customCatalog.repositoryTemplates.length, 1);
  assert.equal(customCatalog.repositoryTemplates[0].id, 'voxel-sandbox');
  assert.equal(customCatalog.repositoryTemplates[0].name, 'Voxel Sandbox Starter');
  assert.equal(customCatalog.repositoryTemplates[0].hasGodotProject, true);
  assert.ok(customCatalog.templates.some((item) => item.id === 'voxel-sandbox' && item.source === 'repository'));
});

test('MCP-06 prompts/list exposes all 4 playbook prompts with exact argument specs', async () => {
  const server = createServerWithGuidesAndPrompts();

  const res = await server.handleMessage({
    jsonrpc: '2.0',
    id: 30,
    method: 'prompts/list',
  });

  assert.equal(res.error, undefined);
  assert.ok(Array.isArray(res.result.prompts));
  const byName = new Map(res.result.prompts.map((p) => [p.name, p]));

  const expectedArgs = {
    [PLAYBOOK_PROMPT_NAMES.NEW_GAME_BLUEPRINT]: [
      { name: 'gameName', required: true },
      { name: 'genre', required: true },
      { name: 'projectDir', required: false },
    ],
    [PLAYBOOK_PROMPT_NAMES.ADD_FEATURE_SLICE]: [
      { name: 'feature', required: true },
      { name: 'projectDir', required: false },
    ],
    [PLAYBOOK_PROMPT_NAMES.DEBUG_SCENE_VISUAL]: [
      { name: 'scenePath', required: true },
      { name: 'godotDir', required: false },
      { name: 'issue', required: false },
    ],
    [PLAYBOOK_PROMPT_NAMES.BALANCE_SIMULATION]: [
      { name: 'goal', required: true },
      { name: 'seeds', required: false },
    ],
  };

  for (const [name, argsSpec] of Object.entries(expectedArgs)) {
    const prompt = byName.get(name);
    assert.ok(prompt, `Missing registered prompt: ${name}`);
    assert.ok(prompt.description && prompt.description.trim().length > 0);
    const actualArgs = prompt.arguments.map((a) => ({ name: a.name, required: Boolean(a.required) }));
    assert.deepEqual(actualArgs, argsSpec, `Argument specification mismatch for ${name}`);
  }
});

test('MCP-06 prompts/get renders actionable playbooks for all 4 prompts and handles defaults/errors', async () => {
  const server = createServerWithGuidesAndPrompts();

  // 1. new_game_blueprint
  const p1 = await server.handleMessage({
    jsonrpc: '2.0',
    id: 40,
    method: 'prompts/get',
    params: {
      name: 'new_game_blueprint',
      arguments: {
        gameName: 'Iron Haven',
        genre: 'management-sim',
        projectDir: 'C:/games/iron-haven',
      },
    },
  });
  assert.equal(p1.error, undefined);
  assert.equal(p1.result.messages.length, 1);
  assert.equal(p1.result.messages[0].role, 'user');
  const t1 = p1.result.messages[0].content.text;
  assert.match(t1, /Iron Haven/);
  assert.match(t1, /management-sim/);
  assert.match(t1, /C:\/games\/iron-haven/);
  assert.match(t1, /project_init/);
  assert.match(t1, /sim_session_create/);
  assert.match(t1, /godot_validate/);
  assert.match(t1, /godot_render_screenshot/);

  // 2. add_feature_slice
  const p2 = await server.handleMessage({
    jsonrpc: '2.0',
    id: 41,
    method: 'prompts/get',
    params: {
      name: 'add_feature_slice',
      arguments: {
        feature: 'Deterministic workshop crafting queue',
        projectDir: 'C:/games/iron-haven',
      },
    },
  });
  assert.equal(p2.error, undefined);
  const t2 = p2.result.messages[0].content.text;
  assert.match(t2, /Deterministic workshop crafting queue/);
  assert.match(t2, /sim_verify_replay/);
  assert.match(t2, /godot_validate/);
  assert.match(t2, /godot_render_screenshot/);

  // 3. debug_scene_visual (full args)
  const p3 = await server.handleMessage({
    jsonrpc: '2.0',
    id: 42,
    method: 'prompts/get',
    params: {
      name: 'debug_scene_visual',
      arguments: {
        scenePath: 'res://scenes/main_menu.tscn',
        godotDir: 'C:/games/iron-haven/godot',
        issue: 'Start button overlaps version label at 1280x720',
      },
    },
  });
  assert.equal(p3.error, undefined);
  const t3 = p3.result.messages[0].content.text;
  assert.match(t3, /res:\/\/scenes\/main_menu\.tscn/);
  assert.match(t3, /Start button overlaps version label/);
  assert.match(t3, /godot_inspect_scene/);
  assert.match(t3, /godot_validate/);
  assert.match(t3, /godot_render_screenshot/);

  // 3b. debug_scene_visual (optional args omitted)
  const p3Min = await server.handleMessage({
    jsonrpc: '2.0',
    id: 43,
    method: 'prompts/get',
    params: {
      name: 'debug_scene_visual',
      arguments: {
        scenePath: 'res://scenes/hud.tscn',
      },
    },
  });
  assert.equal(p3Min.error, undefined);
  assert.match(p3Min.result.messages[0].content.text, /res:\/\/scenes\/hud\.tscn/);

  // 4. balance_simulation (explicit seeds)
  const p4 = await server.handleMessage({
    jsonrpc: '2.0',
    id: 44,
    method: 'prompts/get',
    params: {
      name: 'balance_simulation',
      arguments: {
        goal: 'Keep 80% of runs alive through tick 120 without food surplus runaway',
        seeds: '7, 42, 99',
      },
    },
  });
  assert.equal(p4.error, undefined);
  const t4 = p4.result.messages[0].content.text;
  assert.match(t4, /Keep 80% of runs alive through tick 120/);
  assert.match(t4, /7, 42, 99/);
  assert.match(t4, /sim_verify_replay/);
  assert.match(t4, /stateHash/);

  // 4b. balance_simulation (default seeds when omitted)
  const p4Default = await server.handleMessage({
    jsonrpc: '2.0',
    id: 45,
    method: 'prompts/get',
    params: {
      name: 'balance_simulation',
      arguments: {
        goal: 'Smooth mid-game power grid progression',
      },
    },
  });
  assert.equal(p4Default.error, undefined);
  assert.match(p4Default.result.messages[0].content.text, /1, 7, 42, 101, 2026/);

  // Missing required argument produces a clean JSON-RPC error
  const missingArg = await server.handleMessage({
    jsonrpc: '2.0',
    id: 46,
    method: 'prompts/get',
    params: {
      name: 'new_game_blueprint',
      arguments: { gameName: 'IncompleteGame' },
    },
  });
  assert.ok(missingArg.error, 'missing required prompt argument should return an error');
  assert.match(missingArg.error.message, /genre/);

  // Unknown resource and prompt still return INVALID_PARAMS
  const unknownRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 47,
    method: 'resources/read',
    params: { uri: 'craftera://guides/does-not-exist' },
  });
  assert.equal(unknownRes.error.code, ERROR_CODES.INVALID_PARAMS);

  const unknownPrompt = await server.handleMessage({
    jsonrpc: '2.0',
    id: 48,
    method: 'prompts/get',
    params: { name: 'does_not_exist', arguments: {} },
  });
  assert.equal(unknownPrompt.error.code, ERROR_CODES.INVALID_PARAMS);
});
