'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');
const { detectGodotBinary, parseTscn } = require('../mcp/tools/godotTools.js');
const {
  registerGodotEditTools,
  GODOT_EDIT_TOOL_NAMES,
} = require('../mcp/tools/godotEditTools.js');

function makeTempDir(t, prefix = 'craftera-mcp08-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function createTestServer(options = {}) {
  const server = createMcpServer();
  registerGodotEditTools(server.registry, options);
  let nextId = 1;

  async function callTool(name, args = {}) {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    assert.ok(response && response.result, `tools/call(${name}) should return a JSON-RPC result`);
    assert.ok(Array.isArray(response.result.content) && response.result.content.length > 0);
    const textItem = response.result.content.find((item) => item.type === 'text');
    assert.ok(textItem && typeof textItem.text === 'string', 'tool result must contain text block');
    return {
      isError: Boolean(response.result.isError),
      payload: JSON.parse(textItem.text),
      raw: response,
    };
  }

  async function listTools() {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/list',
    });
    assert.ok(response && response.result && Array.isArray(response.result.tools));
    return response.result.tools;
  }

  return { server, callTool, listTools };
}

function createTempGodotProject(projectDir, opts = {}) {
  fs.mkdirSync(path.join(projectDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(projectDir, 'scripts'), { recursive: true });

  const projectGodot =
    opts.projectGodot ||
    [
      '; Engine configuration file.',
      '; Keep this header comment intact.',
      '',
      'config_version=5',
      '',
      '[application]',
      '',
      '; Application name comment',
      `config/name=${JSON.stringify(opts.name || 'Mcp08TestProject')}`,
      `run/main_scene=${JSON.stringify(opts.mainScene || 'res://scenes/main.tscn')}`,
      'config/features=PackedStringArray("4.7")',
      '',
    ].join('\n');

  fs.writeFileSync(path.join(projectDir, 'project.godot'), projectGodot, 'utf8');

  const mainSceneContent =
    opts.mainSceneContent ||
    [
      '[gd_scene load_steps=2 format=3]',
      '',
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_panel"]',
      'bg_color = Color(0.1, 0.14, 0.2, 0.95)',
      'corner_radius_top_left = 8',
      '',
      '[node name="Main" type="Control"]',
      'layout_mode = 3',
      'anchors_preset = 15',
      'anchor_right = 1.0',
      'anchor_bottom = 1.0',
      '',
      '; Primary title label',
      '[node name="Title" type="Label" parent="."]',
      'offset_left = 24.0',
      'offset_top = 24.0',
      'text = "Initial Title"',
      '',
      '[node name="Panel" type="PanelContainer" parent="."]',
      'theme_override_styles/panel = SubResource("StyleBoxFlat_panel")',
      '',
      '[node name="PanelLabel" type="Label" parent="Panel"]',
      'text = "Inside Panel"',
      '',
    ].join('\n');

  fs.writeFileSync(path.join(projectDir, 'scenes', 'main.tscn'), mainSceneContent, 'utf8');

  if (opts.scripts) {
    for (const [relPath, content] of Object.entries(opts.scripts)) {
      const abs = path.join(projectDir, relPath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
    }
  }
}

test('MCP-08 registration: registers all 4 Godot edit & lint tools through createMcpServer', async () => {
  const { listTools } = createTestServer();
  const tools = await listTools();
  const byName = new Map(tools.map((t) => [t.name, t]));

  for (const name of GODOT_EDIT_TOOL_NAMES) {
    const def = byName.get(name);
    assert.ok(def, `Expected tool "${name}" to be registered`);
    assert.ok(def.description.length > 0, `Tool "${name}" must have a description`);
    assert.equal(def.inputSchema.type, 'object', `Tool "${name}" inputSchema must be object`);
  }
});

test('MCP-08 godot_project_config_set: sets display viewport, adds autoload & inputAction, preserves comments, rejects invalid names, and validates in Godot 4.7.1', async (t) => {
  const tmpDir = makeTempDir(t, 'craftera-mcp08-cfg-');
  const godotDir = path.join(tmpDir, 'godot');

  createTempGodotProject(godotDir, {
    name: 'ConfigEditTest',
    scripts: {
      'scripts/game_audio.gd': 'extends Node\n\nfunc ping() -> bool:\n\treturn true\n',
    },
  });

  const { callTool } = createTestServer();

  // 1. Set display viewport width & height (pass parent dir to verify auto godot/ resolution)
  const wRes = await callTool('godot_project_config_set', {
    godotDir: tmpDir,
    section: 'display',
    key: 'window/size/viewport_width',
    value: 1920,
  });
  assert.equal(wRes.isError, false);
  assert.equal(wRes.payload.ok, true);
  assert.equal(wRes.payload.action, 'added');
  assert.equal(wRes.payload.rawValue, '1920');

  const hRes = await callTool('godot_project_config_set', {
    godotDir,
    section: 'display',
    key: 'window/size/viewport_height',
    value: 1080,
  });
  assert.equal(hRes.isError, false);
  assert.equal(hRes.payload.action, 'added');

  // Update existing display width
  const wUpdate = await callTool('godot_project_config_set', {
    godotDir,
    section: 'display',
    key: 'window/size/viewport_width',
    value: 1600,
  });
  assert.equal(wUpdate.isError, false);
  assert.equal(wUpdate.payload.action, 'updated');
  assert.equal(wUpdate.payload.previousRawValue, '1920');
  assert.equal(wUpdate.payload.rawValue, '1600');

  // 2. Add an [autoload]
  const autoRes = await callTool('godot_project_config_set', {
    godotDir,
    section: 'autoload',
    key: 'GameAudio',
    value: '*res://scripts/game_audio.gd',
  });
  assert.equal(autoRes.isError, false);
  assert.equal(autoRes.payload.ok, true);
  assert.equal(autoRes.payload.action, 'added');
  assert.equal(autoRes.payload.rawValue, '"*res://scripts/game_audio.gd"');

  // 3. Add an [input] action via inputAction (InputBridge format)
  const inputRes = await callTool('godot_project_config_set', {
    godotDir,
    section: 'input',
    inputAction: {
      name: 'move_up',
      keys: ['W', 'Up'],
    },
  });
  assert.equal(inputRes.isError, false);
  assert.equal(inputRes.payload.ok, true);
  assert.equal(inputRes.payload.section, 'input');
  assert.equal(inputRes.payload.key, 'move_up');
  assert.equal(inputRes.payload.action, 'added');
  assert.equal(inputRes.payload.inputAction.keys.length, 2);
  assert.equal(inputRes.payload.inputAction.keys[0].physicalKeycode, 87);
  assert.equal(inputRes.payload.inputAction.keys[1].physicalKeycode, 4194320);

  // Add a temporary input action then remove it to test multi-line removal
  const tempInput = await callTool('godot_project_config_set', {
    godotDir,
    inputAction: {
      name: 'temp_action',
      keys: ['Space'],
    },
  });
  assert.equal(tempInput.isError, false);
  assert.equal(tempInput.payload.action, 'added');

  const removeInput = await callTool('godot_project_config_set', {
    godotDir,
    section: 'input',
    key: 'temp_action',
    remove: true,
  });
  assert.equal(removeInput.isError, false);
  assert.equal(removeInput.payload.action, 'removed');
  assert.equal(removeInput.payload.changed, true);

  // 4. Verify comments & entries preserved on disk
  const cfgText = fs.readFileSync(path.join(godotDir, 'project.godot'), 'utf8');
  assert.match(cfgText, /; Keep this header comment intact\./);
  assert.match(cfgText, /; Application name comment/);
  assert.match(cfgText, /window\/size\/viewport_width=1600/);
  assert.match(cfgText, /window\/size\/viewport_height=1080/);
  assert.match(cfgText, /GameAudio="\*res:\/\/scripts\/game_audio\.gd"/);
  assert.match(cfgText, /move_up=\{\r?\n"deadzone": 0\.5,/);
  assert.match(cfgText, /Object\(InputEventKey,.*"physical_keycode":87/);
  assert.match(cfgText, /Object\(InputEventKey,.*"physical_keycode":4194320/);
  assert.doesNotMatch(cfgText, /temp_action=/);

  // 5. Reject invalid section / key names cleanly
  const badSection = await callTool('godot_project_config_set', {
    godotDir,
    section: 'bad section]',
    key: 'foo',
    value: 1,
  });
  assert.equal(badSection.isError, true);
  assert.equal(badSection.payload.code, 'INVALID_SECTION');

  const badKey = await callTool('godot_project_config_set', {
    godotDir,
    section: 'display',
    key: 'bad=key\ninjected=1',
    value: 1,
  });
  assert.equal(badKey.isError, true);
  assert.equal(badKey.payload.code, 'INVALID_KEY');

  const badInputKey = await callTool('godot_project_config_set', {
    godotDir,
    inputAction: { name: 'broken_action', keys: ['NotARealKeyName'] },
  });
  assert.equal(badInputKey.isError, true);
  assert.equal(badInputKey.payload.code, 'INVALID_INPUT_KEY');

  // 6. Real Godot 4.7.1 validation via MCP godot_validate + runtime InputMap/Autoload probe
  const validateRes = await callTool('godot_validate', { godotDir, timeoutMs: 30000 });
  assert.equal(validateRes.isError, false);
  assert.equal(
    validateRes.payload.ok,
    true,
    `Godot 4.7.1 should validate edited project.godot cleanly; stderr=${validateRes.payload.stderr}`
  );
  assert.equal(validateRes.payload.errors.length, 0);

  const godotBin = detectGodotBinary();
  assert.ok(godotBin, 'Godot 4.7.1 binary must be present');
  const probeScript = path.join(godotDir, 'scripts', 'verify_config.gd');
  fs.writeFileSync(
    probeScript,
    [
      'extends SceneTree',
      'func _initialize() -> void:',
      '\tvar has_move_up := InputMap.has_action("move_up")',
      '\tvar event_count := InputMap.action_get_events("move_up").size()',
      '\tvar width := int(ProjectSettings.get_setting("display/window/size/viewport_width"))',
      '\tvar height := int(ProjectSettings.get_setting("display/window/size/viewport_height"))',
      '\tvar has_audio := get_root().has_node("GameAudio")',
      '\tprint("CFG_VERIFY %s %d %dx%d %s" % [str(has_move_up), event_count, width, height, str(has_audio)])',
      '\tquit(0)',
      '',
    ].join('\n'),
    'utf8'
  );
  const probe = spawnSync(
    godotBin,
    ['--headless', '--path', godotDir, '--script', 'res://scripts/verify_config.gd'],
    { encoding: 'utf8', timeout: 30000 }
  );
  assert.equal(probe.status, 0, `probe failed: ${probe.stderr}`);
  assert.match(probe.stdout, /CFG_VERIFY true 2 1600x1080 true/);
});

test('MCP-08 godot_scene_add_node: adds Button with scriptPath, updates load_steps & ext_resource, prevents duplicates, and loads cleanly in Godot 4.7.1', async (t) => {
  const godotDir = makeTempDir(t, 'craftera-mcp08-add-');

  createTempGodotProject(godotDir, {
    name: 'SceneAddNodeTest',
    scripts: {
      'scripts/btn.gd': [
        'extends Button',
        '',
        'func _ready() -> void:',
        '\tpass',
        '',
      ].join('\n'),
    },
  });

  // Also create a child scene to test instanceScenePath
  fs.writeFileSync(
    path.join(godotDir, 'scenes', 'badge.tscn'),
    '[gd_scene format=3]\n\n[node name="Badge" type="Label"]\ntext = "v1"\n',
    'utf8'
  );

  const { callTool } = createTestServer();

  // Initial main.tscn has 0 ext_resources + 1 sub_resource => load_steps=2
  const addRes = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    name: 'StartButton',
    type: 'Button',
    parent: '.',
    scriptPath: 'res://scripts/btn.gd',
    properties: {
      text: 'Start Game',
      custom_minimum_size: 'Vector2(200, 48)',
      visible: true,
    },
  });

  assert.equal(addRes.isError, false);
  assert.equal(addRes.payload.ok, true);
  assert.equal(addRes.payload.nodePath, 'StartButton');
  assert.equal(addRes.payload.overwritten, false);
  assert.equal(addRes.payload.previousLoadSteps, 2);
  // 1 + 1 ext_resource + 1 sub_resource = 3
  assert.equal(addRes.payload.loadSteps, 3);
  assert.equal(addRes.payload.extResourcesAdded.length, 1);
  assert.equal(addRes.payload.extResourcesAdded[0].type, 'Script');
  assert.equal(addRes.payload.extResourcesAdded[0].path, 'res://scripts/btn.gd');
  const scriptExtId = addRes.payload.extResourcesAdded[0].id;
  assert.equal(addRes.payload.node.properties.script, `ExtResource("${scriptExtId}")`);
  assert.equal(addRes.payload.node.properties.text, 'Start Game');
  assert.equal(addRes.payload.node.properties.custom_minimum_size, 'Vector2(200, 48)');
  assert.equal(addRes.payload.node.properties.visible, true);

  // Adding a second button under Panel reusing the exact same scriptPath must reuse ext_resource
  const addSecond = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'scenes/main.tscn',
    name: 'PanelButton',
    type: 'Button',
    parent: 'Panel',
    scriptPath: 'res://scripts/btn.gd',
    properties: { text: 'Secondary' },
  });
  assert.equal(addSecond.isError, false);
  assert.equal(addSecond.payload.nodePath, 'Panel/PanelButton');
  assert.equal(addSecond.payload.loadSteps, 3, 'reusing existing ext_resource must keep load_steps=3');
  assert.equal(addSecond.payload.extResourcesAdded.length, 0);
  assert.equal(addSecond.payload.extResourcesReused.length, 1);
  assert.equal(addSecond.payload.extResourcesReused[0].id, scriptExtId);

  // Instancing a PackedScene increments load_steps to 4
  const addInstance = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    name: 'VersionBadge',
    parent: '.',
    instanceScenePath: 'res://scenes/badge.tscn',
  });
  assert.equal(addInstance.isError, false);
  assert.equal(addInstance.payload.loadSteps, 4);
  assert.equal(addInstance.payload.extResourcesAdded.length, 1);
  assert.equal(addInstance.payload.extResourcesAdded[0].type, 'PackedScene');
  assert.match(addInstance.payload.node.instance, /^ExtResource\("[^"]+"\)$/);

  // Duplicate sibling without overwrite must fail cleanly
  const dupRes = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    name: 'StartButton',
    type: 'Button',
    parent: '.',
  });
  assert.equal(dupRes.isError, true);
  assert.equal(dupRes.payload.code, 'DUPLICATE_NODE');

  // Duplicate sibling WITH overwrite: true succeeds
  const overwriteRes = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    name: 'StartButton',
    type: 'Button',
    parent: '.',
    scriptPath: 'res://scripts/btn.gd',
    properties: { text: 'Play Now' },
    overwrite: true,
  });
  assert.equal(overwriteRes.isError, false);
  assert.equal(overwriteRes.payload.overwritten, true);
  assert.equal(overwriteRes.payload.node.properties.text, 'Play Now');
  assert.equal(overwriteRes.payload.loadSteps, 4);

  // Missing parent fails cleanly
  const badParent = await callTool('godot_scene_add_node', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    name: 'Orphan',
    type: 'Label',
    parent: 'DoesNotExist',
  });
  assert.equal(badParent.isError, true);
  assert.equal(badParent.payload.code, 'PARENT_NOT_FOUND');

  // Verify scene structure & sub_resource preservation via parseTscn
  const savedSceneText = fs.readFileSync(path.join(godotDir, 'scenes', 'main.tscn'), 'utf8');
  assert.match(savedSceneText, /bg_color = Color\(0\.1, 0\.14, 0\.2, 0\.95\)/);
  assert.match(savedSceneText, /; Primary title label/);
  const parsed = parseTscn(savedSceneText);
  assert.equal(parsed.header.load_steps, 1 + parsed.extResources.length + parsed.subResources.length);
  assert.equal(parsed.header.load_steps, 4);

  // Verify Godot 4.7.1 loads & instantiates the modified scene with zero errors!
  const smokeRes = await callTool('godot_run_smoke', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    frames: 3,
    headless: true,
    timeoutMs: 30000,
  });
  assert.equal(smokeRes.isError, false);
  assert.equal(
    smokeRes.payload.ok,
    true,
    `Godot 4.7.1 smoke failed on edited scene: stderr=${smokeRes.payload.stderr}`
  );
  assert.equal(smokeRes.payload.errors.length, 0);
  // Main + Title + Panel + PanelLabel + PanelButton + StartButton + VersionBadge = 7 nodes
  assert.equal(smokeRes.payload.nodeCount, 7);
});

test('MCP-08 godot_scene_patch: sets/removes properties, adds connection, removes subtree, verifies atomic rollback and Godot 4.7.1 load', async (t) => {
  const godotDir = makeTempDir(t, 'craftera-mcp08-patch-');

  createTempGodotProject(godotDir, {
    name: 'ScenePatchTest',
    scripts: {
      'scripts/main.gd': [
        'extends Control',
        '',
        'func _on_start_pressed() -> void:',
        '\tpass',
        '',
      ].join('\n'),
    },
    mainSceneContent: [
      '[gd_scene load_steps=2 format=3]',
      '',
      '[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]',
      '',
      '[node name="Main" type="Control"]',
      'script = ExtResource("1_main")',
      '',
      '[node name="Title" type="Label" parent="."]',
      'offset_left = 10.0',
      'text = "Old Title"',
      '',
      '[node name="StartButton" type="Button" parent="."]',
      'text = "Go"',
      '',
      '[node name="ObsoleteBox" type="VBoxContainer" parent="."]',
      '',
      '[node name="ObsoleteChild" type="Label" parent="ObsoleteBox"]',
      'text = "Will be removed with parent"',
      '',
    ].join('\n'),
  });

  const { callTool } = createTestServer();
  const sceneFile = path.join(godotDir, 'scenes', 'main.tscn');

  // 1. Atomic rollback test: valid ops followed by an invalid op must NOT touch the file on disk!
  const beforeRollbackText = fs.readFileSync(sceneFile, 'utf8');
  const failedPatch = await callTool('godot_scene_patch', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    operations: [
      { op: 'set_property', nodePath: 'Title', key: 'text', value: 'Should Never Persist' },
      { op: 'remove_node', nodePath: 'ObsoleteBox' },
      { op: 'set_property', nodePath: 'GhostNode', key: 'visible', value: false },
    ],
  });
  assert.equal(failedPatch.isError, true);
  assert.equal(failedPatch.payload.code, 'NODE_NOT_FOUND');
  assert.equal(
    fs.readFileSync(sceneFile, 'utf8'),
    beforeRollbackText,
    'Failed godot_scene_patch must roll back completely without modifying .tscn on disk'
  );

  // Also reject attempting to remove scene root "." or unknown operation
  const removeRootRes = await callTool('godot_scene_patch', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    operations: [{ op: 'remove_node', nodePath: '.' }],
  });
  assert.equal(removeRootRes.isError, true);
  assert.equal(removeRootRes.payload.code, 'CANNOT_REMOVE_ROOT');
  assert.equal(fs.readFileSync(sceneFile, 'utf8'), beforeRollbackText);

  const unknownOpRes = await callTool('godot_scene_patch', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    operations: [
      { op: 'set_property', nodePath: 'Title', key: 'text', value: 'Temp' },
      { op: 'nuke_everything', nodePath: 'Title' },
    ],
  });
  assert.equal(unknownOpRes.isError, true);
  assert.equal(unknownOpRes.payload.code, 'UNKNOWN_OPERATION');
  assert.equal(fs.readFileSync(sceneFile, 'utf8'), beforeRollbackText);

  // 2. Apply valid atomic batch: set_property, remove_property, add_connection, remove_node (subtree)
  const patchRes = await callTool('godot_scene_patch', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    operations: [
      { op: 'set_property', nodePath: 'Title', key: 'text', value: 'Patched Title' },
      { op: 'remove_property', nodePath: 'Title', key: 'offset_left' },
      {
        op: 'add_connection',
        signal: 'pressed',
        from: 'StartButton',
        to: '.',
        method: '_on_start_pressed',
      },
      { op: 'remove_node', nodePath: 'ObsoleteBox' },
    ],
  });

  assert.equal(patchRes.isError, false);
  assert.equal(patchRes.payload.ok, true);
  assert.equal(patchRes.payload.appliedCount, 4);
  assert.equal(patchRes.payload.loadSteps, 2);
  assert.equal(patchRes.payload.nodeCount, 3);
  assert.equal(patchRes.payload.connectionCount, 1);
  assert.deepEqual(patchRes.payload.results[3].removedNodes, [
    'ObsoleteBox',
    'ObsoleteBox/ObsoleteChild',
  ]);

  // Verify via godot_inspect_scene
  const inspectRes = await callTool('godot_inspect_scene', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
  });
  assert.equal(inspectRes.isError, false);
  const inspected = inspectRes.payload;
  assert.equal(inspected.header.load_steps, 2);
  assert.deepEqual(
    inspected.nodes.map((n) => n.name),
    ['Main', 'Title', 'StartButton']
  );
  const titleNode = inspected.nodes.find((n) => n.name === 'Title');
  assert.equal(titleNode.properties.text, 'Patched Title');
  assert.equal(titleNode.properties.offset_left, undefined);
  assert.deepEqual(inspected.connections, [
    {
      signal: 'pressed',
      from: 'StartButton',
      to: '.',
      method: '_on_start_pressed',
    },
  ]);

  // Verify Godot 4.7.1 loads and smokes the patched scene with zero errors!
  const smokeRes = await callTool('godot_run_smoke', {
    godotDir,
    scenePath: 'res://scenes/main.tscn',
    frames: 3,
    headless: true,
    timeoutMs: 30000,
  });
  assert.equal(smokeRes.isError, false);
  assert.equal(
    smokeRes.payload.ok,
    true,
    `Patched scene must load cleanly in Godot 4.7.1; stderr=${smokeRes.payload.stderr}`
  );
  assert.equal(smokeRes.payload.errors.length, 0);
  assert.equal(smokeRes.payload.nodeCount, 3);
});

test('MCP-08 godot_gdscript_lint: passes clean scripts, catches missing res:// paths, flags OS.execute("node", ...), detects style issues, and catches real Godot 4.7.1 syntax errors', async (t) => {
  const godotDir = makeTempDir(t, 'craftera-mcp08-lint-');

  createTempGodotProject(godotDir, {
    name: 'GdscriptLintTest',
    scripts: {
      'scripts/helper.gd': [
        'class_name CleanHelper',
        '',
        'static func greet() -> String:',
        '\treturn "ok"',
        '',
      ].join('\n'),
      'scripts/clean.gd': [
        'extends Control',
        '',
        'const HELPER_SCRIPT := preload("res://scripts/helper.gd")',
        '',
        'func _ready() -> void:',
        '\t# Comment mentioning OS.execute("node", []) and preload("res://commented_missing.gd") must be ignored',
        '\tvar _msg: String = HELPER_SCRIPT.greet()',
        '',
      ].join('\n'),
      // File inside .godot/ must be ignored during full scan
      '.godot/ignored_cache.gd': 'broken syntax inside .godot cache(((\n',
    },
  });

  const { callTool } = createTestServer();

  // 1. Clean project passes with zero errors and zero warnings (including real Godot 4.7.1 check)
  const cleanRes = await callTool('godot_gdscript_lint', { godotDir });
  assert.equal(cleanRes.isError, false);
  assert.equal(cleanRes.payload.ok, true, `clean project should pass: ${JSON.stringify(cleanRes.payload)}`);
  assert.equal(cleanRes.payload.godotCheckRan, true);
  assert.equal(cleanRes.payload.scriptsChecked, 2, 'must scan clean.gd & helper.gd while skipping .godot/');
  assert.equal(cleanRes.payload.errorCount, 0);
  assert.equal(cleanRes.payload.warningCount, 0);
  assert.equal(cleanRes.payload.presentationViolationCount, 0);

  // 2. Missing res:// preload path caught statically (and by Godot)
  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'missing_preload.gd'),
    [
      'extends Node',
      '',
      'const MISSING := preload("res://scenes/does_not_exist.tscn")',
      '',
      'func _ready() -> void:',
      '\tpass',
      '',
    ].join('\n'),
    'utf8'
  );

  const missingPathRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['res://scripts/missing_preload.gd'],
    runGodotCheck: false,
  });
  assert.equal(missingPathRes.isError, false);
  assert.equal(missingPathRes.payload.ok, false);
  assert.ok(
    missingPathRes.payload.errors.some(
      (e) => e.rule === 'missing-res-path' && e.resPath === 'res://scenes/does_not_exist.tscn'
    ),
    `expected missing-res-path error, got: ${JSON.stringify(missingPathRes.payload.errors)}`
  );

  // 3. ADR-SIM-001 presentation rule: flags OS.execute("node", ...)
  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'bad_arch.gd'),
    [
      'extends Node',
      '',
      'func _ready() -> void:',
      '\tvar output: Array = []',
      '\tOS.execute("node", ["sim/server.js"], output)',
      '',
    ].join('\n'),
    'utf8'
  );

  const archRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['res://scripts/bad_arch.gd'],
    enforcePresentationRules: true,
    runGodotCheck: true,
  });
  assert.equal(archRes.isError, false);
  assert.ok(
    archRes.payload.presentationViolationCount >= 1,
    'must flag ADR-SIM-001 presentation violation'
  );
  assert.ok(
    archRes.payload.warnings.some((w) => w.rule === 'adr-sim-001/no-node-subprocess'),
    `expected adr-sim-001/no-node-subprocess warning, got: ${JSON.stringify(archRes.payload.warnings)}`
  );

  // When enforcePresentationRules: false, architecture violation is suppressed
  const archDisabledRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['res://scripts/bad_arch.gd'],
    enforcePresentationRules: false,
    runGodotCheck: false,
  });
  assert.equal(archDisabledRes.isError, false);
  assert.equal(archDisabledRes.payload.presentationViolationCount, 0);

  // 4. Static style checks: mixed indentation & missing extends
  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'style_issues.gd'),
    [
      'func _ready() -> void:',
      '\tvar a := 1',
      '    var b := 2',
      '',
    ].join('\n'),
    'utf8'
  );

  const styleRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['scripts/style_issues.gd'],
    runGodotCheck: false,
  });
  assert.equal(styleRes.isError, false);
  assert.ok(
    styleRes.payload.warnings.some((w) => w.rule === 'indentation-mixed'),
    `expected indentation-mixed warning, got: ${JSON.stringify(styleRes.payload.warnings)}`
  );
  assert.ok(
    styleRes.payload.warnings.some((w) => w.rule === 'missing-extends'),
    `expected missing-extends warning, got: ${JSON.stringify(styleRes.payload.warnings)}`
  );

  // 5. Real GDScript syntax error caught by Godot 4.7.1 --headless --check-only --script
  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'syntax_broken.gd'),
    [
      'extends Node',
      '',
      'func _ready() -> void:',
      '\tvar broken := does_not_compile(',
      '',
    ].join('\n'),
    'utf8'
  );

  const syntaxRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['res://scripts/syntax_broken.gd'],
    runGodotCheck: true,
  });
  assert.equal(syntaxRes.isError, false);
  assert.equal(syntaxRes.payload.ok, false, 'syntax error script must fail lint');
  assert.equal(syntaxRes.payload.godotCheckRan, true);
  assert.equal(syntaxRes.payload.scripts[0].godotCheck.ran, true);
  assert.equal(syntaxRes.payload.scripts[0].godotCheck.ok, false);
  assert.ok(
    syntaxRes.payload.errors.some(
      (e) =>
        e.rule === 'godot-syntax' &&
        e.file === 'res://scripts/syntax_broken.gd' &&
        e.line === 4
    ),
    `expected structured Godot 4.7.1 syntax error at line 4, got: ${JSON.stringify(syntaxRes.payload.errors)}`
  );

  // 6. Rejects path traversal in scriptPaths cleanly
  const traversalRes = await callTool('godot_gdscript_lint', {
    godotDir,
    scriptPaths: ['../../outside.gd'],
    runGodotCheck: false,
  });
  assert.equal(traversalRes.isError, true);
  assert.equal(traversalRes.payload.code, 'INVALID_RESOURCE_PATH');
});
