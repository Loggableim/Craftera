'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');
const {
  registerProjectTools,
  createProjectSessionStore,
} = require('../mcp/tools/projectTools.js');
const { loadProject, PROJECT_FILENAME } = require('../engine/serialization.js');
const { registerCommand } = require('../engine/commands/commandDispatcher.js');

const EXPECTED_TOOLS = [
  'project_init',
  'project_inspect',
  'scene_list',
  'command_apply',
  'command_batch',
  'command_undo',
  'command_redo',
  'project_save',
  'project_build_godot',
];

function makeTempDir(t, prefix = 'craftera-mcp03-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function createTestServer(options = {}) {
  const server = createMcpServer();
  const registration = registerProjectTools(server.registry, options);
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
    const payload = JSON.parse(response.result.content[0].text);
    return {
      isError: Boolean(response.result.isError),
      payload,
      raw: response,
    };
  }

  async function listTools() {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/list',
    });
    return response.result.tools;
  }

  return { server, registration, callTool, listTools };
}

test('MCP-03 registers all 9 project & command tools on McpRegistry', async () => {
  const { listTools } = createTestServer();
  const tools = await listTools();
  const names = tools.map((tool) => tool.name);

  for (const expected of EXPECTED_TOOLS) {
    assert.ok(names.includes(expected), `Expected tool "${expected}" to be registered`);
  }
});

test('MCP-03 lifecycle: project_init -> project_inspect -> scene_list and godot detection', async (t) => {
  const baseDir = makeTempDir(t);
  const projectDir = path.join(baseDir, 'nested', 'my-game');
  const { callTool } = createTestServer();

  // 1. project_init creates missing directories and initial scene
  const initRes = await callTool('project_init', {
    projectDir,
    name: 'Project Black Prototype',
    experienceId: 'exp_black_01',
    initialSceneName: 'MainMenu',
  });
  assert.equal(initRes.isError, false);
  assert.equal(initRes.payload.ok, true);
  assert.equal(initRes.payload.name, 'Project Black Prototype');
  assert.equal(initRes.payload.experienceId, 'exp_black_01');
  assert.equal(initRes.payload.sceneCount, 1);
  assert.equal(initRes.payload.entityCount, 0);
  assert.equal(initRes.payload.dirty, false);
  assert.equal(initRes.payload.canUndo, false);
  assert.equal(initRes.payload.canRedo, false);
  assert.ok(initRes.payload.initialScene && initRes.payload.initialScene.sceneId);
  assert.equal(initRes.payload.initialScene.name, 'MainMenu');
  assert.ok(fs.existsSync(path.join(projectDir, PROJECT_FILENAME)));

  const mainSceneId = initRes.payload.initialScene.sceneId;

  // 2. project_inspect returns full structure and reports hasGodotProject: false initially
  const inspectRes = await callTool('project_inspect', { projectDir });
  assert.equal(inspectRes.isError, false);
  assert.equal(inspectRes.payload.ok, true);
  assert.equal(inspectRes.payload.summary.name, 'Project Black Prototype');
  assert.equal(inspectRes.payload.summary.sceneCount, 1);
  assert.equal(inspectRes.payload.summary.entityCount, 0);
  assert.equal(inspectRes.payload.summary.componentCount, 0);
  assert.equal(inspectRes.payload.scenes.length, 1);
  assert.equal(inspectRes.payload.entities.length, 0);
  assert.equal(inspectRes.payload.components.length, 0);
  assert.equal(inspectRes.payload.assets.length, 0);
  assert.equal(inspectRes.payload.dirty, false);
  assert.equal(inspectRes.payload.canUndo, false);
  assert.equal(inspectRes.payload.canRedo, false);
  assert.equal(inspectRes.payload.hasGodotProject, false);

  // Create godot/project.godot and verify project_inspect detects it
  fs.mkdirSync(path.join(projectDir, 'godot'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'godot', 'project.godot'), 'config_version=5\n', 'utf8');
  const inspectWithGodot = await callTool('project_inspect', { projectDir });
  assert.equal(inspectWithGodot.isError, false);
  assert.equal(inspectWithGodot.payload.hasGodotProject, true);
  assert.equal(inspectWithGodot.payload.summary.hasGodotProject, true);

  // 3. scene_list returns scenes with counts and entity IDs/names
  const createEntRes = await callTool('command_apply', {
    projectDir,
    command: { command: 'CreateEntity', sceneId: mainSceneId, name: 'CameraRig' },
  });
  assert.equal(createEntRes.isError, false);
  const cameraId = createEntRes.payload.result.entity.entityId;

  const listRes = await callTool('scene_list', { projectDir });
  assert.equal(listRes.isError, false);
  assert.equal(listRes.payload.ok, true);
  assert.equal(listRes.payload.sceneCount, 1);
  assert.equal(listRes.payload.totalEntities, 1);
  assert.equal(listRes.payload.scenes[0].sceneId, mainSceneId);
  assert.equal(listRes.payload.scenes[0].name, 'MainMenu');
  assert.equal(listRes.payload.scenes[0].entityCount, 1);
  assert.deepEqual(
    listRes.payload.scenes[0].entities.map((e) => ({ entityId: e.entityId, name: e.name })),
    [{ entityId: cameraId, name: 'CameraRig' }]
  );
});

test('MCP-03 command_apply: CreateEntity, MoveEntity, AddComponent + autoSave & project_save', async (t) => {
  const projectDir = makeTempDir(t);
  const { callTool } = createTestServer();

  const init = await callTool('project_init', {
    projectDir,
    name: 'Command Apply Game',
    initialSceneName: 'Arena',
  });
  const sceneId = init.payload.initialScene.sceneId;

  // CreateEntity (autoSave default = true)
  const created = await callTool('command_apply', {
    projectDir,
    command: { command: 'CreateEntity', sceneId, name: 'Hero' },
  });
  assert.equal(created.isError, false);
  assert.equal(created.payload.command, 'CreateEntity');
  assert.equal(created.payload.saved, true);
  assert.equal(created.payload.dirty, false);
  assert.equal(created.payload.canUndo, true);
  assert.equal(created.payload.canRedo, false);
  const entityId = created.payload.result.entity.entityId;
  assert.match(entityId, /^ent_/);
  assert.equal(created.payload.result.undo, undefined, 'undo closure must not leak into tool output');

  // MoveEntity (autoSave: false -> dirty: true until project_save)
  const moved = await callTool('command_apply', {
    projectDir,
    command: { command: 'MoveEntity', entityId, x: 120, y: 240 },
    autoSave: false,
  });
  assert.equal(moved.isError, false);
  assert.equal(moved.payload.saved, false);
  assert.equal(moved.payload.dirty, true);
  assert.equal(moved.payload.result.transform.x, 120);
  assert.equal(moved.payload.result.transform.y, 240);

  // Disk should still have old position (0, 0) before project_save
  const diskBeforeSave = await loadProject(projectDir);
  assert.equal(diskBeforeSave.entities[0].transform.x, 0);
  assert.equal(diskBeforeSave.entities[0].transform.y, 0);

  // Explicit project_save persists dirty state
  const savedRes = await callTool('project_save', { projectDir });
  assert.equal(savedRes.isError, false);
  assert.equal(savedRes.payload.saved, true);
  assert.equal(savedRes.payload.dirty, false);

  const diskAfterSave = await loadProject(projectDir);
  assert.equal(diskAfterSave.entities[0].transform.x, 120);
  assert.equal(diskAfterSave.entities[0].transform.y, 240);

  // AddComponent
  const added = await callTool('command_apply', {
    projectDir,
    command: {
      command: 'AddComponent',
      entityId,
      type: 'sprite',
      props: { color: '#00ff88', speed: 250 },
    },
  });
  assert.equal(added.isError, false);
  assert.equal(added.payload.saved, true);
  const compId = added.payload.result.component.componentId;
  assert.match(compId, /^comp_/);

  // Verify via project_inspect
  const inspect = await callTool('project_inspect', { projectDir });
  assert.equal(inspect.payload.entities.length, 1);
  assert.equal(inspect.payload.entities[0].transform.x, 120);
  assert.equal(inspect.payload.entities[0].transform.y, 240);
  assert.equal(inspect.payload.components.length, 1);
  assert.equal(inspect.payload.components[0].componentId, compId);
  assert.equal(inspect.payload.components[0].entityId, entityId);
  assert.equal(inspect.payload.components[0].type, 'sprite');
  assert.equal(inspect.payload.components[0].props.color, '#00ff88');
});

test('MCP-03 command_batch: atomic rollback leaves memory and disk state completely unchanged', async (t) => {
  const projectDir = makeTempDir(t);
  const { callTool } = createTestServer();

  const init = await callTool('project_init', {
    projectDir,
    name: 'Atomic Batch Test',
    initialSceneName: 'Level1',
  });
  const sceneId = init.payload.initialScene.sceneId;

  const beforeDisk = await loadProject(projectDir);

  // First command is valid, second command is invalid -> atomic rollback must trigger!
  const batchRes = await callTool('command_batch', {
    projectDir,
    commands: [
      { command: 'CreateEntity', sceneId, name: 'ShouldBeRolledBack' },
      { command: 'MoveEntity', entityId: 'ent_does_not_exist', x: 50, y: 60 },
    ],
  });

  assert.equal(batchRes.isError, true);
  assert.equal(batchRes.payload.ok, false);
  assert.equal(batchRes.payload.code, 'BATCH_ROLLED_BACK');
  assert.equal(batchRes.payload.atomic, true);
  assert.equal(batchRes.payload.rolledBack, true);
  assert.equal(batchRes.payload.failedIndex, 1);
  assert.equal(batchRes.payload.failedCommand, 'MoveEntity');
  assert.equal(batchRes.payload.applied, 0);
  assert.equal(batchRes.payload.appliedBeforeFailure, 1);
  assert.equal(batchRes.payload.errors.length, 1);
  assert.equal(batchRes.payload.saved, false);
  assert.equal(batchRes.payload.canUndo, false);

  // In-memory state must be unchanged
  const inspectAfter = await callTool('project_inspect', { projectDir });
  assert.equal(inspectAfter.payload.entities.length, 0);
  assert.equal(inspectAfter.payload.canUndo, false);
  assert.equal(inspectAfter.payload.dirty, false);

  // Disk state must also be unchanged
  const afterDisk = await loadProject(projectDir);
  assert.deepEqual(afterDisk, beforeDisk);

  // Non-atomic batch applies valid commands and reports failures
  const nonAtomic = await callTool('command_batch', {
    projectDir,
    atomic: false,
    commands: [
      { command: 'CreateEntity', sceneId, name: 'Survived' },
      { command: 'UnknownCmd', foo: 'bar' },
    ],
  });
  assert.equal(nonAtomic.isError, true);
  assert.equal(nonAtomic.payload.code, 'BATCH_PARTIAL_FAILURE');
  assert.equal(nonAtomic.payload.rolledBack, false);
  assert.equal(nonAtomic.payload.applied, 1);
  assert.equal(nonAtomic.payload.failed, 1);
  assert.equal(nonAtomic.payload.saved, true);

  const inspectPartial = await callTool('project_inspect', { projectDir });
  assert.equal(inspectPartial.payload.entities.length, 1);
  assert.equal(inspectPartial.payload.entities[0].name, 'Survived');
});

test('MCP-03 command_undo and command_redo roundtrip with disk persistence and snapshot safety', async (t) => {
  const projectDir = makeTempDir(t);
  const { callTool } = createTestServer();

  const init = await callTool('project_init', {
    projectDir,
    name: 'Undo Redo Game',
    initialSceneName: 'Stage1',
  });
  const sceneId = init.payload.initialScene.sceneId;

  // Register a custom command that deliberately returns NO undo closure
  registerCommand('TestStampNoteNoUndo', (project, cmd) => {
    project.customNote = cmd.note;
    return { stamped: cmd.note };
  });

  // Apply 1: CreateEntity
  const step1 = await callTool('command_apply', {
    projectDir,
    command: { command: 'CreateEntity', sceneId, name: 'Scout' },
  });
  const entityId = step1.payload.result.entity.entityId;

  // Apply 2: MoveEntity
  await callTool('command_apply', {
    projectDir,
    command: { command: 'MoveEntity', entityId, x: 42, y: 84 },
  });

  // Apply 3: Custom command without undo closure
  const step3 = await callTool('command_apply', {
    projectDir,
    command: { command: 'TestStampNoteNoUndo', note: 'checkpoint-1' },
  });
  assert.equal(step3.isError, false);
  assert.equal(step3.payload.result.stamped, 'checkpoint-1');

  // Verify on disk before undo
  let disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 1);
  assert.equal(disk.entities[0].transform.x, 42);
  assert.equal(disk.customNote, 'checkpoint-1');

  // Undo 3 (custom no-undo command)
  const undo3 = await callTool('command_undo', { projectDir });
  assert.equal(undo3.isError, false);
  assert.equal(undo3.payload.undone, true);
  assert.equal(undo3.payload.saved, true);
  assert.equal(undo3.payload.canUndo, true);
  assert.equal(undo3.payload.canRedo, true);

  disk = await loadProject(projectDir);
  assert.equal(disk.customNote, undefined);
  assert.equal(disk.entities[0].transform.x, 42);

  // Undo 2 (MoveEntity)
  const undo2 = await callTool('command_undo', { projectDir });
  assert.equal(undo2.payload.undone, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities[0].transform.x, 0);
  assert.equal(disk.entities[0].transform.y, 0);

  // Undo 1 (CreateEntity)
  const undo1 = await callTool('command_undo', { projectDir });
  assert.equal(undo1.payload.undone, true);
  assert.equal(undo1.payload.canUndo, false);
  assert.equal(undo1.payload.canRedo, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 0);

  // Extra undo on empty stack is clean no-op
  const undoEmpty = await callTool('command_undo', { projectDir });
  assert.equal(undoEmpty.isError, false);
  assert.equal(undoEmpty.payload.undone, false);

  // Redo 1 -> Scout returns at (0, 0)
  const redo1 = await callTool('command_redo', { projectDir });
  assert.equal(redo1.isError, false);
  assert.equal(redo1.payload.redone, true);
  assert.equal(redo1.payload.saved, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 1);
  assert.equal(disk.entities[0].entityId, entityId);
  assert.equal(disk.entities[0].transform.x, 0);

  // Redo 2 -> Scout moves back to (42, 84)
  const redo2 = await callTool('command_redo', { projectDir });
  assert.equal(redo2.payload.redone, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities[0].transform.x, 42);
  assert.equal(disk.entities[0].transform.y, 84);

  // Redo 3 -> customNote returns
  const redo3 = await callTool('command_redo', { projectDir });
  assert.equal(redo3.payload.redone, true);
  assert.equal(redo3.payload.canRedo, false);
  disk = await loadProject(projectDir);
  assert.equal(disk.customNote, 'checkpoint-1');

  // Batch undo/redo acts as a single history step
  const batchOk = await callTool('command_batch', {
    projectDir,
    commands: [
      { command: 'CreateEntity', sceneId, name: 'DroneA' },
      { command: 'CreateEntity', sceneId, name: 'DroneB' },
    ],
  });
  assert.equal(batchOk.isError, false);
  assert.equal(batchOk.payload.applied, 2);

  disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 3);

  const undoBatch = await callTool('command_undo', { projectDir });
  assert.equal(undoBatch.payload.undone, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 1);

  const redoBatch = await callTool('command_redo', { projectDir });
  assert.equal(redoBatch.payload.redone, true);
  disk = await loadProject(projectDir);
  assert.equal(disk.entities.length, 3);
});

test('MCP-03 project_build_godot compiles real project.godot, .tscn, and scripts on disk', async (t) => {
  const projectDir = makeTempDir(t);
  const { callTool } = createTestServer();

  const init = await callTool('project_init', {
    projectDir,
    name: 'Godot Build Test',
    initialSceneName: 'World',
  });
  const sceneId = init.payload.initialScene.sceneId;

  const ent = await callTool('command_apply', {
    projectDir,
    command: { command: 'CreateEntity', sceneId, name: 'Player' },
  });
  const entityId = ent.payload.result.entity.entityId;

  await callTool('command_batch', {
    projectDir,
    commands: [
      { command: 'MoveEntity', entityId, x: 64, y: 128 },
      { command: 'AddComponent', entityId, type: 'movement', props: { speed: 320 } },
    ],
  });

  // Build with default outputDir (<projectDir>/godot-build)
  const buildRes = await callTool('project_build_godot', { projectDir });
  assert.equal(buildRes.isError, false);
  assert.equal(buildRes.payload.ok, true);
  assert.equal(buildRes.payload.outputDir, path.join(projectDir, 'godot-build'));
  assert.equal(buildRes.payload.mainScene, `scenes/${sceneId}.tscn`);
  assert.deepEqual(buildRes.payload.scenes, [`scenes/${sceneId}.tscn`]);
  assert.ok(Array.isArray(buildRes.payload.assets));
  assert.ok(buildRes.payload.scripts.includes('scripts/movement.gd'));

  const projectGodotPath = path.join(buildRes.payload.outputDir, 'project.godot');
  const scenePath = path.join(buildRes.payload.outputDir, 'scenes', `${sceneId}.tscn`);
  const scriptPath = path.join(buildRes.payload.outputDir, 'scripts', 'movement.gd');

  assert.ok(fs.existsSync(projectGodotPath), 'project.godot must exist on disk');
  assert.ok(fs.existsSync(scenePath), 'compiled .tscn file must exist on disk');
  assert.ok(fs.existsSync(scriptPath), 'compiled component .gd script must exist on disk');

  const godotConfig = fs.readFileSync(projectGodotPath, 'utf8');
  assert.match(godotConfig, new RegExp(`run/main_scene="res://scenes/${sceneId}\\.tscn"`));

  const tscnContent = fs.readFileSync(scenePath, 'utf8');
  assert.match(tscnContent, /\[gd_scene /);
  assert.match(tscnContent, /\[node name="Player" type="Node2D" parent="\."\]/);
  assert.match(tscnContent, /position = Vector2\(64, 128\)/);

  // Also test building into a custom outputDir from a fresh server instance (loads from disk)
  const freshServer = createTestServer();
  const customOut = path.join(projectDir, 'custom-export');
  const buildCustom = await freshServer.callTool('project_build_godot', {
    projectDir,
    outputDir: customOut,
  });
  assert.equal(buildCustom.isError, false);
  assert.equal(buildCustom.payload.outputDir, customOut);
  assert.ok(fs.existsSync(path.join(customOut, 'project.godot')));
  assert.ok(fs.existsSync(path.join(customOut, 'scenes', `${sceneId}.tscn`)));
});

test('MCP-03 error handling: missing game.project.json, invalid paths, and allowedRoots enforcement', async (t) => {
  const rootDir = makeTempDir(t, 'craftera-allowed-');
  const outsideDir = makeTempDir(t, 'craftera-outside-');
  const emptyDir = path.join(rootDir, 'empty-project');
  fs.mkdirSync(emptyDir, { recursive: true });

  const sessionStore = createProjectSessionStore();
  const { callTool } = createTestServer({
    allowedRoots: [rootDir],
    sessionStore,
  });

  // Missing game.project.json across read/write tools returns structured PROJECT_NOT_FOUND error
  for (const [toolName, args] of [
    ['project_inspect', { projectDir: emptyDir }],
    ['scene_list', { projectDir: emptyDir }],
    ['command_apply', { projectDir: emptyDir, command: { command: 'CreateScene', name: 'X' } }],
    ['command_batch', { projectDir: emptyDir, commands: [] }],
    ['command_undo', { projectDir: emptyDir }],
    ['command_redo', { projectDir: emptyDir }],
    ['project_save', { projectDir: emptyDir }],
    ['project_build_godot', { projectDir: emptyDir }],
  ]) {
    const res = await callTool(toolName, args);
    assert.equal(res.isError, true, `${toolName} should fail when game.project.json is missing`);
    assert.equal(res.payload.ok, false);
    assert.equal(res.payload.code, 'PROJECT_NOT_FOUND');
    assert.match(res.payload.error, /game\.project\.json/);
  }

  // Invalid projectDir values (empty string, null byte, non-string)
  for (const badPath of ['', '   ', `${rootDir}\0evil`, null, 42]) {
    const res = await callTool('project_inspect', { projectDir: badPath });
    assert.equal(res.isError, true);
    assert.equal(res.payload.code, 'INVALID_PATH');
  }

  // Outside allowedRoots is rejected (both directly and via .. traversal)
  const outsideRes = await callTool('project_init', {
    projectDir: outsideDir,
    name: 'Blocked Game',
  });
  assert.equal(outsideRes.isError, true);
  assert.equal(outsideRes.payload.code, 'PATH_NOT_ALLOWED');

  const traversalRes = await callTool('project_init', {
    projectDir: path.join(rootDir, '..', path.basename(outsideDir)),
    name: 'Traversal Game',
  });
  assert.equal(traversalRes.isError, true);
  assert.equal(traversalRes.payload.code, 'PATH_NOT_ALLOWED');

  // Inside allowedRoots succeeds, but build outputDir escaping allowedRoots is rejected
  const insideDir = path.join(rootDir, 'valid-game');
  const initInside = await callTool('project_init', {
    projectDir: insideDir,
    name: 'Allowed Game',
  });
  assert.equal(initInside.isError, false);
  assert.equal(sessionStore.has(insideDir), true);

  const escapeBuild = await callTool('project_build_godot', {
    projectDir: insideDir,
    outputDir: outsideDir,
  });
  assert.equal(escapeBuild.isError, true);
  assert.equal(escapeBuild.payload.code, 'PATH_NOT_ALLOWED');
});
