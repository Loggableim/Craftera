'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');
const { ASSET_TOOL_NAMES, registerAssetTools } = require('../mcp/tools/assetTools.js');
const { detectGodotBinary, readPngMetadata } = require('../mcp/tools/godotTools.js');

const ENGINE_ROOT = path.resolve(__dirname, '..');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeTempDir(t, prefix = 'craftera-mcp09-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function createTestServer(options = {}) {
  const server = createMcpServer();
  const registration = registerAssetTools(server.registry, options);
  let nextId = 1;

  async function callTool(name, args = {}) {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    assert.equal(
      response.error,
      undefined,
      `tools/call(${name}) returned JSON-RPC error: ${JSON.stringify(response.error)}`
    );
    assert.ok(response && response.result, `tools/call(${name}) must return a JSON-RPC result`);
    assert.ok(Array.isArray(response.result.content) && response.result.content.length > 0);
    const textBlock = response.result.content.find((c) => c.type === 'text');
    assert.ok(textBlock, `tools/call(${name}) result must contain a text content block`);
    return {
      isError: response.result.isError === true,
      payload: JSON.parse(textBlock.text),
      raw: response,
    };
  }

  async function listTools() {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/list',
    });
    assert.equal(response.error, undefined);
    return response.result.tools;
  }

  return { server, registration, callTool, listTools };
}

function runGodotImport(godotDir) {
  const bin = detectGodotBinary();
  assert.ok(bin, 'Godot 4.7.1 binary must be available for live verification');
  const res = spawnSync(bin, ['--headless', '--path', godotDir, '--import'], {
    encoding: 'utf8',
    timeout: 45000,
    windowsHide: true,
  });
  assert.equal(
    res.error,
    undefined,
    `Godot --import spawn failed: ${res.error ? res.error.message : ''}`
  );
  assert.equal(res.status, 0, `Godot --import exited with ${res.status}: ${res.stderr}`);
  return res;
}

test('MCP-09 registration: registers all 4 asset & audio pipeline tools via createMcpServer', async () => {
  const { listTools, registration } = createTestServer();
  const tools = await listTools();
  const names = tools.map((tool) => tool.name);

  assert.equal(ASSET_TOOL_NAMES.length, 4);
  assert.deepEqual(registration.tools, Array.from(ASSET_TOOL_NAMES));

  for (const expected of ASSET_TOOL_NAMES) {
    assert.ok(names.includes(expected), `tools/list missing "${expected}"`);
    const def = tools.find((tool) => tool.name === expected);
    assert.ok(def.description.length > 0, `${expected} must have a description`);
    assert.equal(def.inputSchema.type, 'object', `${expected} inputSchema must be an object`);
  }
});

test('MCP-09 asset_catalog_search: finds real CC0 sprites, 3D models, UI, audio, and studio catalog entries while excluding restricted packs', async () => {
  const { callTool } = createTestServer();

  // 1. Real CC0 sprites in runtime/assets/sprites/
  const boxSprites = await callTool('asset_catalog_search', {
    query: 'box',
    category: 'props',
    kind: 'sprite',
    limit: 20,
  });
  assert.equal(boxSprites.isError, false);
  assert.equal(boxSprites.payload.ok, true);
  assert.ok(boxSprites.payload.results.length >= 1, 'should find CC0 prop boxes in runtime/assets/sprites/props');
  for (const item of boxSprites.payload.results) {
    assert.ok(typeof item.id === 'string' && item.id.length > 0);
    assert.ok(typeof item.name === 'string' && item.name.length > 0);
    assert.equal(item.category, 'props');
    assert.equal(item.kind, 'sprite');
    assert.match(item.relativePath, /^runtime\/assets\/sprites\/props\//);
    assert.equal(item.license, 'CC0');
    assert.equal(item.exists, true);
    assert.ok(fs.existsSync(path.join(ENGINE_ROOT, item.relativePath)), `file must exist: ${item.relativePath}`);
  }

  // 2. Real CC0 3D models in runtime/assets/models/
  const factoryModels = await callTool('asset_catalog_search', {
    query: 'factory',
    kind: 'model',
    limit: 15,
  });
  assert.equal(factoryModels.isError, false);
  assert.ok(factoryModels.payload.results.length >= 1, 'should find CC0 factory 3D models');
  assert.ok(factoryModels.payload.results.length <= 15);
  for (const item of factoryModels.payload.results) {
    assert.equal(item.kind, 'model');
    assert.match(item.relativePath, /^runtime\/assets\/models\/.+\.(?:glb|gltf|fbx|obj)$/i);
    assert.equal(item.license, 'CC0');
    assert.equal(item.exists, true);
    assert.ok(fs.existsSync(path.join(ENGINE_ROOT, item.relativePath)));
  }

  // 3. Real CC0 UI assets
  const uiAssets = await callTool('asset_catalog_search', {
    kind: 'ui',
    query: 'icon',
    limit: 10,
  });
  assert.equal(uiAssets.isError, false);
  assert.ok(uiAssets.payload.results.length >= 1, 'should find CC0 UI assets');
  for (const item of uiAssets.payload.results) {
    assert.equal(item.kind, 'ui');
    assert.equal(item.license, 'CC0');
    assert.equal(item.exists, true);
  }

  // 4. Real CC0 audio assets in runtime/assets/audio/
  const audioAssets = await callTool('asset_catalog_search', {
    kind: 'audio',
    query: 'click',
    limit: 10,
  });
  assert.equal(audioAssets.isError, false);
  assert.ok(audioAssets.payload.results.length >= 1, 'should find CC0 audio SFX in runtime/assets/audio/');
  assert.ok(
    audioAssets.payload.results.some((item) => item.relativePath.includes('kenney-ui-audio')),
    'should find kenney-ui-audio click WAV files'
  );
  for (const item of audioAssets.payload.results) {
    assert.equal(item.kind, 'audio');
    assert.equal(item.license, 'CC0');
    assert.equal(item.exists, true);
  }

  // 5. Real CC0 sprites from studio/assets/catalog.json
  const studioCoins = await callTool('asset_catalog_search', {
    query: 'coin',
    category: 'platformer',
    kind: 'all',
    limit: 10,
  });
  assert.equal(studioCoins.isError, false);
  assert.ok(
    studioCoins.payload.results.some(
      (item) =>
        item.relativePath === 'studio/assets/platformer/kenney_platformer_coin_gold.png' &&
        item.license === 'CC0' &&
        item.exists === true
    ),
    'should index studio/assets/catalog.json entries with exists: true'
  );

  // 6. Restricted packs must NOT leak into the CC0 catalog
  const restrictedSearch = await callTool('asset_catalog_search', {
    query: 'atomic-realm',
    kind: 'all',
  });
  assert.equal(restrictedSearch.isError, false);
  assert.equal(restrictedSearch.payload.results.length, 0, 'restricted packs must be excluded from CC0 search');

  // 7. Invalid kind returns structured tool error
  const invalidKind = await callTool('asset_catalog_search', { kind: 'video' });
  assert.equal(invalidKind.isError, true);
  assert.equal(invalidKind.payload.code, 'INVALID_PARAMS');
});

test('MCP-09 asset_generate_placeholder: creates valid PNG, SVG, and Godot 4 Theme .tres and validates cleanly in Godot 4.7.1', async (t) => {
  const tmpRoot = makeTempDir(t, 'craftera-mcp09-gen-');
  const godotDir = path.join(tmpRoot, 'godot');
  const pngPath = path.join(godotDir, 'assets', 'hero_badge.png');
  const spritePath = path.join(godotDir, 'assets', 'tile_placeholder.png');
  const svgPath = path.join(godotDir, 'assets', 'hq_card.svg');
  const themePath = path.join(godotDir, 'themes', 'tactical_ui.tres');

  const { callTool } = createTestServer();

  // 1. Generate RGBA PNG (kind: 'png')
  const pngRes = await callTool('asset_generate_placeholder', {
    outputPath: pngPath,
    kind: 'png',
    width: 96,
    height: 64,
    color: '#1b1e23',
    accentColor: '#d4af37',
  });
  assert.equal(pngRes.isError, false);
  assert.equal(pngRes.payload.ok, true);
  assert.equal(pngRes.payload.outputPath, pngPath);
  assert.equal(pngRes.payload.kind, 'png');
  assert.equal(pngRes.payload.format, 'png');
  assert.deepEqual(pngRes.payload.dimensions, { width: 96, height: 64 });
  assert.ok(pngRes.payload.bytes > 64);

  const pngBuf = fs.readFileSync(pngPath);
  assert.equal(pngBuf.length, pngRes.payload.bytes);
  assert.ok(pngBuf.subarray(0, 8).equals(PNG_MAGIC), 'generated PNG must start with PNG magic signature');
  assert.equal(pngBuf.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(pngBuf.readUInt32BE(16), 96, 'IHDR width must be 96');
  assert.equal(pngBuf.readUInt32BE(20), 64, 'IHDR height must be 64');
  assert.equal(pngBuf[24], 8, 'IHDR bit depth must be 8');
  assert.equal(pngBuf[25], 6, 'IHDR color type must be 6 (RGBA)');
  assert.ok(pngBuf.includes(Buffer.from('IDAT', 'ascii')), 'PNG must contain IDAT chunk');
  assert.ok(pngBuf.includes(Buffer.from('IEND', 'ascii')), 'PNG must contain IEND chunk');
  const pngMeta = readPngMetadata(pngBuf);
  assert.equal(pngMeta.valid, true);
  assert.equal(pngMeta.width, 96);
  assert.equal(pngMeta.height, 64);

  // 2. Generate sprite alias (kind: 'sprite')
  const spriteRes = await callTool('asset_generate_placeholder', {
    outputPath: spritePath,
    kind: 'sprite',
  });
  assert.equal(spriteRes.isError, false);
  assert.equal(spriteRes.payload.kind, 'sprite');
  assert.deepEqual(spriteRes.payload.dimensions, { width: 64, height: 64 });
  assert.equal(readPngMetadata(fs.readFileSync(spritePath)).valid, true);

  // 3. Generate SVG card with XML special characters in label
  const svgRes = await callTool('asset_generate_placeholder', {
    outputPath: svgPath,
    kind: 'svg',
    width: 160,
    height: 96,
    color: '#1e293b',
    accentColor: '#22d3ee',
    label: 'HQ <Alpha> & 1',
  });
  assert.equal(svgRes.isError, false);
  assert.equal(svgRes.payload.ok, true);
  assert.equal(svgRes.payload.kind, 'svg');
  assert.deepEqual(svgRes.payload.dimensions, { width: 160, height: 96 });
  assert.ok(svgRes.payload.bytes > 100);

  const svgText = fs.readFileSync(svgPath, 'utf8');
  assert.match(svgText, /^<svg\s+xmlns="http:\/\/www\.w3\.org\/2000\/svg"\s+width="160"\s+height="96"/);
  assert.ok(svgText.includes('#1e293b'));
  assert.ok(svgText.includes('#22d3ee'));
  assert.ok(svgText.includes('HQ &lt;Alpha&gt; &amp; 1'), 'SVG label must be XML-escaped');
  assert.match(svgText.trim(), /<\/svg>$/);

  // 4. Generate Godot 4 UI Theme .tres
  const themeRes = await callTool('asset_generate_placeholder', {
    outputPath: themePath,
    kind: 'theme',
    color: '#1b1e23',
    accentColor: '#d4af37',
    themeName: 'TacticalUI',
  });
  assert.equal(themeRes.isError, false);
  assert.equal(themeRes.payload.ok, true);
  assert.equal(themeRes.payload.kind, 'theme');
  assert.equal(themeRes.payload.themeName, 'TacticalUI');
  assert.ok(themeRes.payload.bytes > 200);

  const themeText = fs.readFileSync(themePath, 'utf8');
  assert.match(themeText, /^\[gd_resource type="Theme" load_steps=\d+ format=3\]/);
  assert.ok(themeText.includes('[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_panel"]'));
  assert.ok(themeText.includes('Button/styles/normal = SubResource("StyleBoxFlat_btn_normal")'));
  assert.ok(themeText.includes('PanelContainer/styles/panel = SubResource("StyleBoxFlat_panel")'));
  assert.ok(themeText.includes('TacticalUI/colors/accent = '));

  // 5. Build a real temp Godot 4 project referencing the generated Theme + PNG + SVG
  //    and verify Godot 4.7.1 imports, validates, and runs smoke assertions with ZERO errors!
  fs.mkdirSync(path.join(godotDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scripts'), { recursive: true });

  fs.writeFileSync(
    path.join(godotDir, 'project.godot'),
    [
      'config_version=5',
      '',
      '[application]',
      'config/name="PlaceholderVerify"',
      'run/main_scene="res://scenes/main.tscn"',
      '',
      '[gui]',
      'theme/custom="res://themes/tactical_ui.tres"',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'verify_assets.gd'),
    [
      'extends Control',
      '',
      'func _ready() -> void:',
      '\tif theme == null or not (theme is Theme):',
      '\t\tpush_error("Theme resource failed to load")',
      '\tvar badge := get_node("Panel/VBox/Badge") as TextureRect',
      '\tif badge == null or badge.texture == null:',
      '\t\tpush_error("Generated PNG texture failed to load")',
      '\telif badge.texture.get_width() != 96 or badge.texture.get_height() != 64:',
      '\t\tpush_error("Unexpected PNG dimensions: %dx%d" % [badge.texture.get_width(), badge.texture.get_height()])',
      '\tvar card := get_node("Panel/VBox/Card") as TextureRect',
      '\tif card == null or card.texture == null:',
      '\t\tpush_error("Generated SVG texture failed to load")',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=5 format=3]',
      '',
      '[ext_resource type="Theme" path="res://themes/tactical_ui.tres" id="1_theme"]',
      '[ext_resource type="Texture2D" path="res://assets/hero_badge.png" id="2_png"]',
      '[ext_resource type="Texture2D" path="res://assets/hq_card.svg" id="3_svg"]',
      '[ext_resource type="Script" path="res://scripts/verify_assets.gd" id="4_script"]',
      '',
      '[node name="Main" type="Control"]',
      'layout_mode = 3',
      'anchors_preset = 15',
      'theme = ExtResource("1_theme")',
      'script = ExtResource("4_script")',
      '',
      '[node name="Panel" type="PanelContainer" parent="."]',
      'layout_mode = 0',
      'offset_right = 320.0',
      'offset_bottom = 240.0',
      '',
      '[node name="VBox" type="VBoxContainer" parent="Panel"]',
      'layout_mode = 2',
      '',
      '[node name="Badge" type="TextureRect" parent="Panel/VBox"]',
      'layout_mode = 2',
      'texture = ExtResource("2_png")',
      '',
      '[node name="Card" type="TextureRect" parent="Panel/VBox"]',
      'layout_mode = 2',
      'texture = ExtResource("3_svg")',
      '',
      '[node name="ActionButton" type="Button" parent="Panel/VBox"]',
      'layout_mode = 2',
      'text = "Launch"',
      '',
    ].join('\n'),
    'utf8'
  );

  runGodotImport(godotDir);

  const validateRes = await callTool('godot_validate', { godotDir, timeoutMs: 30000 });
  assert.equal(validateRes.isError, false);
  assert.equal(
    validateRes.payload.ok,
    true,
    `Godot 4.7.1 validation failed for generated Theme+PNG+SVG: stderr=${validateRes.payload.stderr}`
  );
  assert.deepEqual(validateRes.payload.errors, []);

  const smokeRes = await callTool('godot_run_smoke', {
    godotDir,
    frames: 3,
    headless: true,
    timeoutMs: 30000,
  });
  assert.equal(smokeRes.isError, false);
  assert.equal(
    smokeRes.payload.ok,
    true,
    `Godot 4.7.1 smoke failed for generated Theme+PNG+SVG: errors=${JSON.stringify(smokeRes.payload.errors)}`
  );
  assert.deepEqual(smokeRes.payload.errors, []);
  assert.equal(smokeRes.payload.nodeCount, 6);

  // Invalid color / kind return clean errors
  const badColor = await callTool('asset_generate_placeholder', {
    outputPath: path.join(tmpRoot, 'bad.png'),
    kind: 'png',
    color: 'not-a-color',
  });
  assert.equal(badColor.isError, true);
  assert.equal(badColor.payload.code, 'INVALID_COLOR');
});

test('MCP-09 audio_setup_buses: creates default_bus_layout.tres, wires project.godot, and validates live in Godot 4.7.1', async (t) => {
  const tmpRoot = makeTempDir(t, 'craftera-mcp09-audio-');
  const godotDir = path.join(tmpRoot, 'godot');
  fs.mkdirSync(path.join(godotDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scripts'), { recursive: true });

  fs.writeFileSync(
    path.join(godotDir, 'project.godot'),
    [
      'config_version=5',
      '',
      '[application]',
      'config/name="AudioBusVerify"',
      'run/main_scene="res://scenes/main.tscn"',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'verify_audio.gd'),
    [
      'extends Node',
      '',
      'func _ready() -> void:',
      '\tif AudioServer.bus_count != 4:',
      '\t\tpush_error("Expected 4 audio buses, got %d" % AudioServer.bus_count)',
      '\t\treturn',
      '\tvar expected := ["Master", "Music", "SFX", "UI"]',
      '\tfor i in range(expected.size()):',
      '\t\tif AudioServer.get_bus_name(i) != expected[i]:',
      '\t\t\tpush_error("Bus %d mismatch: %s != %s" % [i, AudioServer.get_bus_name(i), expected[i]])',
      '\tif not is_equal_approx(AudioServer.get_bus_volume_db(1), -4.0):',
      '\t\tpush_error("Music bus volume mismatch: %f" % AudioServer.get_bus_volume_db(1))',
      '\tif not is_equal_approx(AudioServer.get_bus_volume_db(3), -2.0):',
      '\t\tpush_error("UI bus volume mismatch: %f" % AudioServer.get_bus_volume_db(3))',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=2 format=3]',
      '',
      '[ext_resource type="Script" path="res://scripts/verify_audio.gd" id="1_audio"]',
      '',
      '[node name="Main" type="Node"]',
      'script = ExtResource("1_audio")',
      '',
    ].join('\n'),
    'utf8'
  );

  const { callTool } = createTestServer();

  // Pass parent directory tmpRoot to verify resolveGodotDir auto-resolves godot/
  const setupRes = await callTool('audio_setup_buses', { godotDir: tmpRoot });
  assert.equal(setupRes.isError, false);
  assert.equal(setupRes.payload.ok, true);
  assert.equal(setupRes.payload.godotDir, godotDir);
  assert.equal(setupRes.payload.resPath, 'res://audio/default_bus_layout.tres');
  assert.equal(setupRes.payload.wiredProjectGodot, true);
  assert.equal(setupRes.payload.buses.length, 4);
  assert.deepEqual(
    setupRes.payload.buses.map((b) => ({ name: b.name, volumeDb: b.volumeDb, send: b.send })),
    [
      { name: 'Master', volumeDb: 0, send: 'Master' },
      { name: 'Music', volumeDb: -4, send: 'Master' },
      { name: 'SFX', volumeDb: 0, send: 'Master' },
      { name: 'UI', volumeDb: -2, send: 'Master' },
    ]
  );

  const busFile = path.join(godotDir, 'audio', 'default_bus_layout.tres');
  assert.ok(fs.existsSync(busFile), 'default_bus_layout.tres must be written on disk');
  const busTres = fs.readFileSync(busFile, 'utf8');
  assert.match(busTres, /^\[gd_resource type="AudioBusLayout" format=3\]/);
  assert.ok(busTres.includes('bus/0/name = &"Master"'));
  assert.ok(busTres.includes('bus/1/name = &"Music"'));
  assert.ok(busTres.includes('bus/1/volume_db = -4.0'));
  assert.ok(busTres.includes('bus/2/name = &"SFX"'));
  assert.ok(busTres.includes('bus/3/name = &"UI"'));
  assert.ok(busTres.includes('bus/3/volume_db = -2.0'));

  const projectGodot = fs.readFileSync(path.join(godotDir, 'project.godot'), 'utf8');
  assert.ok(projectGodot.includes('[audio]'));
  assert.ok(projectGodot.includes('buses/default_bus_layout="res://audio/default_bus_layout.tres"'));

  // Validate + live smoke test in Godot 4.7.1 verifying AudioServer loaded the exact buses!
  const validateRes = await callTool('godot_validate', { godotDir, timeoutMs: 30000 });
  assert.equal(validateRes.isError, false);
  assert.equal(
    validateRes.payload.ok,
    true,
    `Godot 4.7.1 validation failed after audio_setup_buses: stderr=${validateRes.payload.stderr}`
  );
  assert.deepEqual(validateRes.payload.errors, []);

  const smokeRes = await callTool('godot_run_smoke', {
    godotDir,
    frames: 3,
    headless: true,
    timeoutMs: 30000,
  });
  assert.equal(smokeRes.isError, false);
  assert.equal(
    smokeRes.payload.ok,
    true,
    `Godot 4.7.1 AudioServer bus smoke failed: errors=${JSON.stringify(smokeRes.payload.errors)}`
  );
  assert.deepEqual(smokeRes.payload.errors, []);

  // Custom buses without Master auto-prepends Master and updates [audio] in place without duplicating header
  const customRes = await callTool('audio_setup_buses', {
    godotDir,
    outputPath: 'audio/custom_layout.tres',
    buses: [
      { name: 'Ambience', volumeDb: -6.5 },
      { name: 'Voice', volumeDb: -1.5, send: 'Master' },
    ],
    wireProjectGodot: true,
  });
  assert.equal(customRes.isError, false);
  assert.equal(customRes.payload.resPath, 'res://audio/custom_layout.tres');
  assert.deepEqual(
    customRes.payload.buses.map((b) => b.name),
    ['Master', 'Ambience', 'Voice']
  );

  const updatedProjectGodot = fs.readFileSync(path.join(godotDir, 'project.godot'), 'utf8');
  assert.equal(
    (updatedProjectGodot.match(/^\[audio\]$/gm) || []).length,
    1,
    'updating existing [audio] section must not duplicate [audio]'
  );
  assert.ok(updatedProjectGodot.includes('buses/default_bus_layout="res://audio/custom_layout.tres"'));

  // wireProjectGodot: false writes the layout file without modifying project.godot
  const unwiredRes = await callTool('audio_setup_buses', {
    godotDir,
    outputPath: 'res://audio/unwired_layout.tres',
    wireProjectGodot: false,
  });
  assert.equal(unwiredRes.isError, false);
  assert.equal(unwiredRes.payload.wiredProjectGodot, false);
  assert.ok(fs.existsSync(path.join(godotDir, 'audio', 'unwired_layout.tres')));
  assert.equal(
    fs.readFileSync(path.join(godotDir, 'project.godot'), 'utf8'),
    updatedProjectGodot,
    'wireProjectGodot: false must leave project.godot untouched'
  );

  // Path traversal outside godotDir is rejected
  const traversalRes = await callTool('audio_setup_buses', {
    godotDir,
    outputPath: '../../escape.tres',
  });
  assert.equal(traversalRes.isError, true);
  assert.equal(traversalRes.payload.code, 'INVALID_OUTPUT_PATH');
});

test('MCP-09 asset_hygiene_check: detects missing res:// refs, unreferenced assets, oversized files, and license manifest presence', async (t) => {
  const tmpRoot = makeTempDir(t, 'craftera-mcp09-hygiene-');
  const godotDir = path.join(tmpRoot, 'godot');

  fs.mkdirSync(path.join(godotDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'themes'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, 'assets', 'sprites'), { recursive: true });
  fs.mkdirSync(path.join(godotDir, '.godot', 'imported'), { recursive: true });

  const { callTool } = createTestServer();

  // Create real referenced and unreferenced placeholder assets
  await callTool('asset_generate_placeholder', {
    outputPath: path.join(godotDir, 'assets', 'sprites', 'used_icon.png'),
    kind: 'png',
    width: 32,
    height: 32,
  });
  await callTool('asset_generate_placeholder', {
    outputPath: path.join(godotDir, 'assets', 'sprites', 'unused_prop.png'),
    kind: 'png',
    width: 32,
    height: 32,
  });
  await callTool('asset_generate_placeholder', {
    outputPath: path.join(godotDir, 'themes', 'ui.tres'),
    kind: 'theme',
  });

  // Godot sidecar file under assets/ (must NOT be flagged as unreferenced)
  fs.writeFileSync(
    path.join(godotDir, 'assets', 'sprites', 'used_icon.png.import'),
    '[remap]\nimporter="texture"\n',
    'utf8'
  );

  // Large blob inside .godot/ (must be completely ignored)
  fs.writeFileSync(path.join(godotDir, '.godot', 'imported', 'huge_cache.bin'), Buffer.alloc(24576, 1));

  // Oversized real asset (16 KB, checked with maxFileSizeMB: 0.01 ~= 10.24 KB)
  fs.writeFileSync(path.join(godotDir, 'assets', 'heavy_texture.bin'), Buffer.alloc(16384, 7));

  fs.writeFileSync(
    path.join(godotDir, 'project.godot'),
    [
      'config_version=5',
      '',
      '[application]',
      'config/name="HygieneTest"',
      'run/main_scene="res://scenes/main.tscn"',
      '',
      '[autoload]',
      'GameState="*res://scripts/autoload_state.gd"',
      '',
      '[gui]',
      'theme/custom="res://themes/ui.tres"',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scripts', 'autoload_state.gd'),
    [
      'extends Node',
      '# Comment referencing "res://assets/comment_only_ignored.png"',
      'const MISSING_SFX := "res://assets/audio/missing_click.wav"',
      'const DYNAMIC_FMT := "res://assets/sprites/%s.png"',
      'const HEAVY_REF := "res://assets/heavy_texture.bin"',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(godotDir, 'scenes', 'main.tscn'),
    [
      '[gd_scene load_steps=3 format=3]',
      '',
      '[ext_resource type="Texture2D" path="res://assets/sprites/used_icon.png" id="1_used"]',
      '[ext_resource type="Texture2D" path="res://assets/sprites/missing_banner.png" id="2_missing"]',
      '',
      '[node name="Main" type="Control"]',
      '',
    ].join('\n'),
    'utf8'
  );

  // First check: no license manifest yet, threshold ~10 KB to catch heavy_texture.bin (16 KB)
  const check1 = await callTool('asset_hygiene_check', {
    godotDir: tmpRoot,
    maxFileSizeMB: 0.01,
  });
  assert.equal(check1.isError, false);
  const report1 = check1.payload;

  assert.equal(report1.ok, true);
  assert.equal(report1.healthy, false);
  assert.equal(report1.godotDir, godotDir);
  assert.equal(report1.hasLicenseManifest, false);
  assert.deepEqual(report1.licenseManifestFiles, []);

  // Missing references must include both .tscn and .gd broken refs (and NOT comments or %s templates)
  assert.deepEqual(report1.missingReferences, [
    {
      resPath: 'res://assets/audio/missing_click.wav',
      referencedBy: ['scripts/autoload_state.gd'],
    },
    {
      resPath: 'res://assets/sprites/missing_banner.png',
      referencedBy: ['scenes/main.tscn'],
    },
  ]);

  // Unreferenced assets must catch unused_prop.png and ignore used_icon.png + .import sidecar
  assert.deepEqual(
    report1.unreferencedAssets.map((a) => a.resPath),
    ['res://assets/sprites/unused_prop.png']
  );

  // Oversized files must catch heavy_texture.bin and ignore .godot/imported/huge_cache.bin
  assert.deepEqual(
    report1.oversizedFiles.map((f) => f.relativePath),
    ['assets/heavy_texture.bin']
  );

  // Now add a license manifest under assets/ and re-run with default 25 MB limit
  fs.writeFileSync(
    path.join(godotDir, 'assets', 'SOURCE.md'),
    '# Asset Sources\n\nAll placeholder assets are CC0.\n',
    'utf8'
  );

  const check2 = await callTool('asset_hygiene_check', { godotDir });
  assert.equal(check2.isError, false);
  const report2 = check2.payload;
  assert.equal(report2.hasLicenseManifest, true);
  assert.deepEqual(report2.licenseManifestFiles, ['assets/SOURCE.md']);
  assert.deepEqual(report2.oversizedFiles, []);
  assert.deepEqual(
    report2.unreferencedAssets.map((a) => a.resPath),
    ['res://assets/sprites/unused_prop.png'],
    'SOURCE.md license manifest must not be reported as an unreferenced asset'
  );
});
