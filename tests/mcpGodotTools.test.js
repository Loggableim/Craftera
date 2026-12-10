'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { McpRegistry } = require('../mcp/registry.js');
const {
  registerGodotTools,
  detectGodotBinary,
  parseGodotDiagnostics,
} = require('../mcp/tools/godotTools.js');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PROJECT_BLACK_ROOT = 'C:\\Users\\proki\\Documents\\ProjectBlack';
const PROJECT_BLACK_GODOT_DIR = path.join(PROJECT_BLACK_ROOT, 'godot');
const PROJECT_BLACK_MAIN_MENU = path.join(PROJECT_BLACK_GODOT_DIR, 'scenes', 'main_menu.tscn');
const HAS_PROJECT_BLACK = fs.existsSync(path.join(PROJECT_BLACK_GODOT_DIR, 'project.godot'));

function makeRegistry() {
  const registry = new McpRegistry();
  registerGodotTools(registry);
  return registry;
}

function parseToolJson(result) {
  assert.ok(result && Array.isArray(result.content), 'MCP result must have content array');
  const textItem = result.content.find((item) => item.type === 'text');
  assert.ok(textItem && typeof textItem.text === 'string', 'MCP result must contain a text block');
  return JSON.parse(textItem.text);
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createMinimalGodotProject(projectDir, opts = {}) {
  const mainScene = opts.mainScene || 'res://scenes/main.tscn';
  fs.mkdirSync(path.join(projectDir, 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(projectDir, 'scripts'), { recursive: true });

  fs.writeFileSync(
    path.join(projectDir, 'project.godot'),
    [
      'config_version=5',
      '',
      '[application]',
      `config/name=${JSON.stringify(opts.name || 'TempGodotTest')}`,
      `run/main_scene=${JSON.stringify(mainScene)}`,
      '',
    ].join('\n'),
    'utf8'
  );

  if (opts.scriptContent !== undefined) {
    fs.writeFileSync(path.join(projectDir, 'scripts', 'main.gd'), opts.scriptContent, 'utf8');
  }

  const sceneContent =
    opts.sceneContent ||
    [
      '[gd_scene format=3]',
      '',
      '[node name="Main" type="Control"]',
      'layout_mode = 3',
      'anchors_preset = 15',
      'anchor_right = 1.0',
      'anchor_bottom = 1.0',
      '',
      '[node name="Backdrop" type="ColorRect" parent="."]',
      'layout_mode = 1',
      'anchors_preset = 15',
      'anchor_right = 1.0',
      'anchor_bottom = 1.0',
      'color = Color(0.12, 0.22, 0.34, 1)',
      '',
      '[node name="Title" type="Label" parent="."]',
      'layout_mode = 0',
      'offset_left = 32.0',
      'offset_top = 32.0',
      'text = "Craftera MCP Test"',
      '',
    ].join('\n');

  fs.writeFileSync(path.join(projectDir, 'scenes', 'main.tscn'), sceneContent, 'utf8');
}

test('MCP-04 registration: registers all 5 Godot tools with valid inputSchemas', () => {
  const registry = makeRegistry();
  const tools = registry.listTools();
  const names = tools.map((t) => t.name).sort();

  assert.deepEqual(names, [
    'godot_detect',
    'godot_inspect_scene',
    'godot_render_screenshot',
    'godot_run_smoke',
    'godot_validate',
  ]);

  for (const tool of tools) {
    assert.ok(tool.description.length > 0, `tool ${tool.name} needs a description`);
    assert.equal(tool.inputSchema.type, 'object', `tool ${tool.name} inputSchema must be object`);
  }
});

test('MCP-04 diagnostics parser: parses ERROR, SCRIPT ERROR, WARNING, and Parse Error cleanly', () => {
  const sampleStderr = [
    'SCRIPT ERROR: Parse Error: Expected expression as the function argument.',
    '   at: GDScript::reload (res://scripts/broken.gd:4)',
    'ERROR: Failed to load script "res://scripts/broken.gd" with error "Parse error".',
    '   at: load (modules/gdscript/gdscript_resource_format.cpp:46)',
    'WARNING: sample test warning',
    '   at: push_warning (core/variant/variant_utility.cpp:1033)',
    '   GDScript backtrace (most recent call first):',
    '       [0] _ready (res://scripts/warn.gd:7)',
    'Parse Error: Unexpected EOF at line 12',
  ].join('\n');

  const { errors, warnings } = parseGodotDiagnostics('', sampleStderr);

  assert.equal(errors.length, 3);
  assert.equal(errors[0].type, 'SCRIPT ERROR');
  assert.equal(errors[0].file, 'res://scripts/broken.gd');
  assert.equal(errors[0].line, 4);
  assert.equal(errors[1].type, 'ERROR');
  assert.equal(errors[2].type, 'Parse Error');

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].type, 'WARNING');
  assert.equal(warnings[0].message, 'sample test warning');
  assert.deepEqual(warnings[0].backtrace, ['[0] _ready (res://scripts/warn.gd:7)']);
});

test('MCP-04 godot_detect: detects Godot 4.7.1 on this machine', async () => {
  const binPath = detectGodotBinary();
  assert.ok(typeof binPath === 'string' && binPath.length > 0, 'detectGodotBinary() must find Godot');
  assert.ok(fs.existsSync(binPath), `detected binary must exist on disk: ${binPath}`);

  const registry = makeRegistry();
  const res = await registry.callTool('godot_detect', {});
  assert.equal(res.isError, undefined);

  const payload = parseToolJson(res);
  assert.equal(payload.found, true);
  assert.equal(payload.binaryPath, binPath);
  assert.match(payload.version, /^4\.7\.1\b/, `expected Godot 4.7.1, got: ${payload.version}`);
});

test('MCP-04 godot_inspect_scene: parses temp .tscn, subResources, connections, and detects missing ext_resource', async () => {
  const tmpRoot = createTempDir('craftera-mcp-inspect-');
  const godotDir = path.join(tmpRoot, 'godot');

  try {
    createMinimalGodotProject(godotDir, {
      scriptContent: 'extends Node2D\n\nfunc _on_start() -> void:\n\tpass\n',
      sceneContent: [
        '[gd_scene load_steps=4 format=3 uid="uid://test123"]',
        '',
        '[ext_resource type="Script" uid="uid://scr1" path="res://scripts/main.gd" id="1_main"]',
        '[ext_resource type="Texture2D" path="res://assets/does_not_exist.png" id="2_missing"]',
        '[ext_resource type="PackedScene" path="res://scenes/sub_hud.tscn" id="3_hud"]',
        '',
        '[sub_resource type="RectangleShape2D" id="Rect_1"]',
        'size = Vector2(64, 64)',
        '',
        '[node name="Root" type="Node2D"]',
        'script = ExtResource("1_main")',
        '',
        '; Comment line inside scene',
        '[node name="StartButton" type="Button" parent="."]',
        'text = "Start = Now"',
        'visible = true',
        'z_index = 2',
        '',
        '[node name="HudInstance" parent="." instance=ExtResource("3_hud")]',
        '',
        '[connection signal="pressed" from="StartButton" to="." method="_on_start"]',
        '',
      ].join('\n'),
    });

    const registry = makeRegistry();

    // Pass parent dir (tmpRoot) with relative scenePath to verify auto-resolution of godot/ subdir.
    const relRes = await registry.callTool('godot_inspect_scene', {
      godotDir: tmpRoot,
      scenePath: 'scenes/main.tscn',
    });
    assert.equal(relRes.isError, undefined);
    const parsed = parseToolJson(relRes);

    assert.equal(parsed.ok, true);
    assert.equal(parsed.godotDir, godotDir);
    assert.equal(parsed.scenePath, 'res://scenes/main.tscn');

    assert.deepEqual(parsed.header, {
      load_steps: 4,
      format: 3,
      uid: 'uid://test123',
    });

    assert.equal(parsed.extResources.length, 3);
    assert.deepEqual(parsed.extResources[0], {
      id: '1_main',
      type: 'Script',
      path: 'res://scripts/main.gd',
      uid: 'uid://scr1',
    });
    assert.deepEqual(parsed.extResources[1], {
      id: '2_missing',
      type: 'Texture2D',
      path: 'res://assets/does_not_exist.png',
      uid: null,
    });

    assert.deepEqual(parsed.subResources, [{ id: 'Rect_1', type: 'RectangleShape2D' }]);

    assert.equal(parsed.nodes.length, 3);
    assert.equal(parsed.nodes[0].name, 'Root');
    assert.equal(parsed.nodes[0].type, 'Node2D');
    assert.equal(parsed.nodes[0].parent, null);
    assert.equal(parsed.nodes[0].instance, null);
    assert.equal(parsed.nodes[0].properties.script, 'ExtResource("1_main")');

    assert.equal(parsed.nodes[1].name, 'StartButton');
    assert.equal(parsed.nodes[1].properties.text, 'Start = Now');
    assert.equal(parsed.nodes[1].properties.visible, true);
    assert.equal(parsed.nodes[1].properties.z_index, 2);

    assert.equal(parsed.nodes[2].name, 'HudInstance');
    assert.equal(parsed.nodes[2].type, null);
    assert.equal(parsed.nodes[2].instance, 'ExtResource("3_hud")');

    assert.deepEqual(parsed.connections, [
      {
        signal: 'pressed',
        from: 'StartButton',
        to: '.',
        method: '_on_start',
      },
    ]);

    assert.deepEqual(parsed.missingExtResources, [
      'res://assets/does_not_exist.png',
      'res://scenes/sub_hud.tscn',
    ]);

    // Also verify res:// scenePath works identically.
    const resPathRes = await registry.callTool('godot_inspect_scene', {
      godotDir,
      scenePath: 'res://scenes/main.tscn',
    });
    assert.equal(resPathRes.isError, undefined);
    const parsedFromRes = parseToolJson(resPathRes);
    assert.equal(parsedFromRes.nodes.length, 3);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('MCP-04 godot_inspect_scene: inspects ProjectBlack main_menu.tscn when present', async (t) => {
  if (!fs.existsSync(PROJECT_BLACK_MAIN_MENU)) {
    t.skip(`ProjectBlack main_menu.tscn not found at ${PROJECT_BLACK_MAIN_MENU}`);
    return;
  }

  const registry = makeRegistry();
  // Pass parent directory (ProjectBlack) to exercise auto-resolution of godot/project.godot.
  const res = await registry.callTool('godot_inspect_scene', {
    godotDir: PROJECT_BLACK_ROOT,
    scenePath: 'res://scenes/main_menu.tscn',
  });
  assert.equal(res.isError, undefined);

  const parsed = parseToolJson(res);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.godotDir, PROJECT_BLACK_GODOT_DIR);
  assert.equal(parsed.header.format, 3);
  assert.ok(parsed.extResources.length >= 1, 'main_menu.tscn should have extResources');
  assert.deepEqual(parsed.missingExtResources, []);
  assert.ok(parsed.nodes.length >= 5, 'main_menu.tscn should contain UI hierarchy nodes');
  assert.equal(parsed.nodes[0].name, 'MainMenu');
  assert.equal(parsed.nodes[0].type, 'CanvasLayer');

  const titleNode = parsed.nodes.find((n) => n.name === 'Title');
  assert.ok(titleNode, 'Title label node should be parsed');
  assert.equal(titleNode.properties.text, 'PROJECT BLACK');
});

test('MCP-04 godot_validate: succeeds on valid temp project and catches broken .gd script errors', async () => {
  const tmpRoot = createTempDir('craftera-mcp-validate-');
  const validParent = path.join(tmpRoot, 'valid_parent');
  const validGodotDir = path.join(validParent, 'godot');
  const brokenGodotDir = path.join(tmpRoot, 'broken_godot');

  try {
    createMinimalGodotProject(validGodotDir, {
      name: 'ValidValidationProject',
      scriptContent: 'extends Control\n\nfunc _ready() -> void:\n\tpush_warning("harmless validation warning")\n',
      sceneContent: [
        '[gd_scene load_steps=2 format=3]',
        '',
        '[ext_resource type="Script" path="res://scripts/main.gd" id="1_ok"]',
        '',
        '[node name="Main" type="Control"]',
        'script = ExtResource("1_ok")',
        '',
      ].join('\n'),
    });

    createMinimalGodotProject(brokenGodotDir, {
      name: 'BrokenValidationProject',
      scriptContent: 'extends Node\n\nfunc _ready() -> void:\n\tvar broken := does_not_compile(\n',
      sceneContent: [
        '[gd_scene load_steps=2 format=3]',
        '',
        '[ext_resource type="Script" path="res://scripts/main.gd" id="1_bad"]',
        '',
        '[node name="Main" type="Node"]',
        'script = ExtResource("1_bad")',
        '',
      ].join('\n'),
    });

    const registry = makeRegistry();

    // 1. Valid project via parent dir auto-resolution
    const validRes = await registry.callTool('godot_validate', {
      godotDir: validParent,
      timeoutMs: 30000,
    });
    assert.equal(validRes.isError, undefined);
    const validPayload = parseToolJson(validRes);

    assert.equal(validPayload.ok, true, `expected valid project ok=true; stderr=${validPayload.stderr}`);
    assert.equal(validPayload.godotDir, validGodotDir);
    assert.equal(validPayload.exitCode, 0);
    assert.equal(validPayload.errors.length, 0);
    assert.ok(validPayload.warnings.length >= 1, 'should capture push_warning in warnings array');
    assert.ok(validPayload.durationMs >= 0);

    // 2. Broken .gd script
    const brokenRes = await registry.callTool('godot_validate', {
      godotDir: brokenGodotDir,
      timeoutMs: 30000,
    });
    assert.equal(brokenRes.isError, undefined);
    const brokenPayload = parseToolJson(brokenRes);

    assert.equal(brokenPayload.ok, false, 'broken script must fail validation');
    assert.equal(brokenPayload.godotDir, brokenGodotDir);
    assert.ok(
      brokenPayload.errors.length >= 1,
      `expected structured errors for broken script; stderr=${brokenPayload.stderr}`
    );
    assert.ok(
      brokenPayload.errors.some(
        (e) =>
          e.type === 'SCRIPT ERROR' ||
          e.type === 'Parse Error' ||
          /parse error/i.test(e.message)
      ),
      `expected Parse Error / SCRIPT ERROR diagnostic, got: ${JSON.stringify(brokenPayload.errors)}`
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('MCP-04 godot_render_screenshot: renders real PNG with MCP image content and metadata', async () => {
  const captureTmpDir = createTempDir('craftera-mcp-shot-');
  const outPng = path.join(captureTmpDir, 'live_capture.png');
  const fallbackProjDir = path.join(captureTmpDir, 'fallback_godot');
  let targetDir = PROJECT_BLACK_GODOT_DIR;

  try {
    if (!HAS_PROJECT_BLACK) {
      createMinimalGodotProject(fallbackProjDir, { name: 'FallbackScreenshotProject' });
      targetDir = fallbackProjDir;
    }

    const registry = makeRegistry();
    const res = await registry.callTool('godot_render_screenshot', {
      godotDir: targetDir,
      outputPath: outPng,
      width: 1280,
      height: 720,
      waitFrames: 4,
      waitSeconds: 0.25,
      includeBase64: true,
    });

    assert.equal(res.isError, undefined, `screenshot tool returned error: ${JSON.stringify(res)}`);
    assert.ok(Array.isArray(res.content), 'response must have content array');
    assert.equal(res.content.length, 2, 'response must include both text metadata and image block');

    const textBlock = res.content.find((c) => c.type === 'text');
    const imageBlock = res.content.find((c) => c.type === 'image');
    assert.ok(textBlock, 'response must contain text metadata block');
    assert.ok(imageBlock, 'response must contain image block');

    const meta = JSON.parse(textBlock.text);
    assert.equal(meta.ok, true);
    assert.equal(meta.godotDir, targetDir);
    assert.equal(meta.outputPath, outPng);
    assert.equal(meta.width, 1280);
    assert.equal(meta.height, 720);
    assert.equal(meta.mimeType, 'image/png');
    assert.ok(meta.byteSize > 1000, `expected rendered PNG > 1000 bytes, got ${meta.byteSize}`);

    assert.equal(imageBlock.mimeType, 'image/png');
    assert.ok(typeof imageBlock.data === 'string' && imageBlock.data.length > 100);

    const decoded = Buffer.from(imageBlock.data, 'base64');
    assert.ok(decoded.length > 1000, `decoded PNG buffer should be > 1000 bytes, got ${decoded.length}`);
    assert.ok(decoded.subarray(0, 8).equals(PNG_MAGIC), 'decoded base64 must start with PNG magic bytes');

    assert.ok(fs.existsSync(outPng), 'outputPath PNG file must exist on disk');
    const diskBuf = fs.readFileSync(outPng);
    assert.ok(diskBuf.subarray(0, 8).equals(PNG_MAGIC), 'disk PNG must start with PNG magic bytes');
    assert.equal(diskBuf.length, decoded.length, 'disk PNG size must match base64 payload');
    assert.equal(diskBuf.readUInt32BE(16), 1280);
    assert.equal(diskBuf.readUInt32BE(20), 720);

    // Also verify includeBase64: false returns text-only metadata without image block.
    const metaOnlyPng = path.join(captureTmpDir, 'meta_only.png');
    const metaOnlyRes = await registry.callTool('godot_render_screenshot', {
      godotDir: targetDir,
      outputPath: metaOnlyPng,
      width: 640,
      height: 360,
      waitFrames: 2,
      waitSeconds: 0.1,
      includeBase64: false,
    });
    assert.equal(metaOnlyRes.isError, undefined);
    assert.equal(metaOnlyRes.content.length, 1);
    assert.equal(metaOnlyRes.content[0].type, 'text');
    const metaOnly = JSON.parse(metaOnlyRes.content[0].text);
    assert.equal(metaOnly.ok, true);
    assert.equal(metaOnly.width, 640);
    assert.equal(metaOnly.height, 360);
    assert.ok(fs.existsSync(metaOnlyPng));
    assert.ok(fs.readFileSync(metaOnlyPng).subarray(0, 8).equals(PNG_MAGIC));
  } finally {
    fs.rmSync(captureTmpDir, { recursive: true, force: true });
  }
});

test('MCP-04 godot_run_smoke: executes live SceneTree smoke test and reports root info and nodeCount >= 1', async () => {
  const tmpDir = createTempDir('craftera-mcp-smoke-');
  const fallbackProjDir = path.join(tmpDir, 'smoke_godot');
  let targetDir = PROJECT_BLACK_GODOT_DIR;

  try {
    if (!HAS_PROJECT_BLACK) {
      createMinimalGodotProject(fallbackProjDir, { name: 'FallbackSmokeProject' });
      targetDir = fallbackProjDir;
    }

    const registry = makeRegistry();
    const res = await registry.callTool('godot_run_smoke', {
      godotDir: targetDir,
      frames: 5,
      headless: true,
      timeoutMs: 30000,
    });

    assert.equal(res.isError, undefined);
    const payload = parseToolJson(res);

    assert.equal(payload.ok, true, `expected smoke ok=true; stderr=${payload.stderr}`);
    assert.equal(payload.godotDir, targetDir);
    assert.equal(payload.headless, true);
    assert.equal(payload.exitCode, 0);
    assert.equal(payload.framesRequested, 5);
    assert.equal(payload.framesCompleted, 5);
    assert.equal(payload.errors.length, 0);
    assert.ok(payload.nodeCount >= 1, `expected nodeCount >= 1, got ${payload.nodeCount}`);
    assert.ok(payload.root && typeof payload.root.name === 'string' && payload.root.name.length > 0);
    assert.ok(typeof payload.root.class === 'string' && payload.root.class.length > 0);

    if (HAS_PROJECT_BLACK) {
      assert.equal(payload.scenePath, 'res://scenes/main_menu.tscn');
      assert.equal(payload.root.name, 'MainMenu');
      assert.equal(payload.root.class, 'CanvasLayer');
      assert.ok(payload.nodeCount >= 5, `expected ProjectBlack main_menu nodeCount >= 5, got ${payload.nodeCount}`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP-04 error handling: rejects missing project.godot, path traversal, and missing scenes cleanly', async () => {
  const tmpDir = createTempDir('craftera-mcp-errors-');
  const emptyDir = path.join(tmpDir, 'empty');
  const validDir = path.join(tmpDir, 'valid');
  fs.mkdirSync(emptyDir, { recursive: true });

  try {
    createMinimalGodotProject(validDir, { name: 'ErrorHandlingProject' });
    const registry = makeRegistry();

    const missingProj = await registry.callTool('godot_validate', { godotDir: emptyDir });
    assert.equal(missingProj.isError, true);
    assert.equal(parseToolJson(missingProj).code, 'GODOT_PROJECT_NOT_FOUND');

    const traversal = await registry.callTool('godot_inspect_scene', {
      godotDir: validDir,
      scenePath: '../../outside.tscn',
    });
    assert.equal(traversal.isError, true);
    assert.equal(parseToolJson(traversal).code, 'INVALID_SCENE_PATH');

    const missingScene = await registry.callTool('godot_inspect_scene', {
      godotDir: validDir,
      scenePath: 'res://scenes/nonexistent.tscn',
    });
    assert.equal(missingScene.isError, true);
    assert.equal(parseToolJson(missingScene).code, 'SCENE_NOT_FOUND');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP-04 godot_run_smoke: reports ok=false when scene script has runtime or parse error', async () => {
  const tmpDir = createTempDir('craftera-mcp-smoke-err-');
  const brokenDir = path.join(tmpDir, 'broken_smoke');

  try {
    createMinimalGodotProject(brokenDir, {
      name: 'BrokenSmokeProject',
      scriptContent: 'extends Node\n\nfunc _ready() -> void:\n\tpush_error("intentional runtime smoke error")\n',
      sceneContent: [
        '[gd_scene load_steps=2 format=3]',
        '',
        '[ext_resource type="Script" path="res://scripts/main.gd" id="1_err"]',
        '',
        '[node name="Main" type="Node"]',
        'script = ExtResource("1_err")',
        '',
      ].join('\n'),
    });

    const registry = makeRegistry();
    const res = await registry.callTool('godot_run_smoke', {
      godotDir: brokenDir,
      frames: 3,
      headless: true,
      timeoutMs: 30000,
    });
    assert.equal(res.isError, undefined);
    const payload = parseToolJson(res);

    assert.equal(payload.ok, false);
    assert.ok(payload.errors.length >= 1, `expected runtime error to be captured; stderr=${payload.stderr}`);
    assert.ok(
      payload.errors.some((e) => /intentional runtime smoke error/i.test(e.message)),
      `expected push_error message in errors, got: ${JSON.stringify(payload.errors)}`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
