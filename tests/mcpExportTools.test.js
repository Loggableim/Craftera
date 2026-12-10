'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');
const { parseExportPresets, detectExportTemplates } = require('../mcp/tools/exportTools.js');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function call(server, name, args) {
  return server.registry.callTool(name, args);
}

function parse(result) {
  return JSON.parse(result.content[0].text);
}

test('MCP-19 parseExportPresets reads realistic export_presets.cfg', () => {
  const dir = tempDir('craftera-mcp19-');
  fs.writeFileSync(
    path.join(dir, 'export_presets.cfg'),
    `[preset.0]

name="Windows Desktop"
platform="Windows Desktop"
runnable=true
export_path="../build/game.exe"

[preset.1]

name="Web"
platform="Web"
runnable=true
export_path="../build/web/index.html"
`
  );
  const presets = parseExportPresets(path.join(dir, 'export_presets.cfg'));
  assert.equal(presets.length, 2);
  assert.equal(presets[0].name, 'Windows Desktop');
  assert.equal(presets[0].exportPath, '../build/game.exe');
  assert.equal(presets[1].platform, 'Web');
});

test('MCP-19 godot_export_preset_check reports presets and template state honestly', async () => {
  const server = createMcpServer();
  const dir = tempDir('craftera-mcp19-');
  fs.mkdirSync(path.join(dir, 'godot'));
  fs.writeFileSync(path.join(dir, 'godot', 'project.godot'), 'config_version=5\n');
  fs.writeFileSync(
    path.join(dir, 'godot', 'export_presets.cfg'),
    `[preset.0]

name="Windows Desktop"
platform="Windows Desktop"
export_path="../out/game.exe"
`
  );

  const res = parse(await call(server, 'godot_export_preset_check', { godotDir: dir }));
  assert.equal(res.ok, true);
  assert.equal(res.presets.length, 1);
  assert.equal(res.presets[0].name, 'Windows Desktop');
  assert.equal(typeof res.templatesInstalled, 'boolean');
  assert.equal(typeof res.templatesDir, 'string');

  // Passing the nested godot/ folder directly resolves to the same project.
  const nested = parse(
    await call(server, 'godot_export_preset_check', { godotDir: path.join(dir, 'godot') })
  );
  assert.equal(nested.ok, true);
  assert.equal(nested.presets.length, 1);

  const bare = tempDir('craftera-mcp19-');
  fs.writeFileSync(path.join(bare, 'project.godot'), 'config_version=5\n');
  const noPresets = parse(await call(server, 'godot_export_preset_check', { godotDir: bare }));
  assert.equal(noPresets.ok, true);
  assert.deepEqual(noPresets.presets, []);
});

test('MCP-19 godot_export fails honestly on missing preset and missing templates', async () => {
  const server = createMcpServer();
  const dir = tempDir('craftera-mcp19-');
  fs.writeFileSync(path.join(dir, 'project.godot'), 'config_version=5\n');

  const missingPreset = parse(
    await call(server, 'godot_export', {
      godotDir: dir,
      presetName: 'Does Not Exist',
      outputPath: path.join(dir, 'out', 'game.exe'),
    })
  );
  assert.equal(missingPreset.ok, false);
  assert.equal(missingPreset.error, 'MISSING_EXPORT_PRESET');

  fs.writeFileSync(
    path.join(dir, 'export_presets.cfg'),
    `[preset.0]

name="Windows Desktop"
platform="Windows Desktop"
`
  );
  const templates = detectExportTemplates('4.7.1.stable');
  const result = parse(
    await call(server, 'godot_export', {
      godotDir: dir,
      presetName: 'Windows Desktop',
      outputPath: path.join(dir, 'out', 'game.exe'),
    })
  );
  if (templates.installed && result.ok) {
    assert.ok(result.bytes > 0, 'a real export must produce a non-empty file');
  } else {
    assert.equal(result.error, 'MISSING_EXPORT_TEMPLATE');
    assert.ok(Array.isArray(result.expectedFiles));
  }
});

test('MCP-19 quickjs_toolchain_check reports CMake/compilers/NDK honestly', async () => {
  const server = createMcpServer();
  const res = parse(await call(server, 'quickjs_toolchain_check', {}));
  assert.equal(res.ok, true);
  assert.equal(res.cmakeListsExists, true);
  assert.equal(res.gdextensionManifestExists, true);
  assert.equal(typeof res.canBuildWindowsDll, 'boolean');
  assert.equal(typeof res.canBuildAndroidSo, 'boolean');
  assert.ok(Array.isArray(res.existingArtifacts));
  if (!res.canBuildWindowsDll) {
    assert.ok(res.missingForWindowsDll.length > 0);
  }
});
