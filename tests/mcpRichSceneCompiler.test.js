'use strict';

/**
 * MCP-07 Tests: Rich SceneCompiler Primitives (2D, 3D, UI, Physics, Audio),
 * Input Commands (AddInputAction / RemoveInputAction), ProjectBuilder Integration,
 * and LIVE Godot 4.7.1 headless validation.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createProject } = require('../engine/project.js');
const { createScene } = require('../engine/scene.js');
const { createEntity } = require('../engine/entity.js');
const { addComponent } = require('../engine/component.js');
const {
  executeAddInputAction,
  executeRemoveInputAction,
} = require('../engine/commands/inputCommands.js');
const {
  compileScene,
  buildTransform3D,
  formatGodotColor,
  SUPPORTED_NODE_TYPES,
} = require('../runtime/godot/sceneCompiler.js');
const { ProjectBuilder } = require('../runtime/godot/projectBuilder.js');
const { buildProjectGodotWithInput } = require('../runtime/godot/inputBridge.js');
const {
  detectGodotBinary,
  parseGodotDiagnostics,
} = require('../mcp/tools/godotTools.js');

function makeTempDir(t, prefix = 'craftera-mcp07-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function runGodotHeadless(godotBin, projectDir, extraArgs = [], timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const args = ['--headless', '--path', projectDir, ...extraArgs, '--quit'];
    const child = spawn(godotBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Godot timed out after ${timeoutMs}ms (args: ${args.join(' ')})`));
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, stdout, stderr });
    });
  });
}

function countPattern(text, regex) {
  return (text.match(regex) || []).length;
}

function extractLoadSteps(tscn) {
  const match = tscn.match(/\[gd_scene(?:\s+load_steps=(\d+))?\s+format=3\]/);
  assert.ok(match, `Missing valid [gd_scene ... format=3] header in:\n${tscn}`);
  return match[1] ? Number(match[1]) : 1;
}

test('MCP-07 inputCommands: executeAddInputAction & executeRemoveInputAction with undo and InputBridge compatibility', () => {
  const project = createProject({ name: 'InputCmdTest' });
  assert.equal(project.inputActions, undefined);

  // Add first action (creates inputActions array and deduplicates keys)
  const addLeft = executeAddInputAction(project, {
    name: 'move_left',
    keys: ['A', 'Left', 'A', '  '],
  });
  assert.match(addLeft.action.actionId, /^act_[a-z0-9]+$/);
  assert.equal(addLeft.action.name, 'move_left');
  assert.deepEqual(addLeft.action.keys, ['A', 'Left']);
  assert.equal(project.inputActions.length, 1);

  // Add second action
  const addJump = executeAddInputAction(project, {
    name: 'jump',
    keys: ['Space'],
  });
  assert.equal(project.inputActions.length, 2);

  // Update existing action by name and verify undo restores old keys
  const updateLeft = executeAddInputAction(project, {
    name: 'move_left',
    keys: ['A', 'Left', 'Q'],
  });
  assert.equal(project.inputActions.length, 2);
  assert.deepEqual(project.inputActions[0].keys, ['A', 'Left', 'Q']);
  updateLeft.undo();
  assert.deepEqual(project.inputActions[0].keys, ['A', 'Left']);

  // Remove action and verify undo restores it at original index
  const removed = executeRemoveInputAction(project, { name: 'move_left' });
  assert.equal(removed.action.name, 'move_left');
  assert.equal(project.inputActions.length, 1);
  assert.equal(project.inputActions[0].name, 'jump');

  removed.undo();
  assert.equal(project.inputActions.length, 2);
  assert.equal(project.inputActions[0].name, 'move_left');
  assert.equal(project.inputActions[1].name, 'jump');

  // Undo addJump removes jump
  addJump.undo();
  assert.equal(project.inputActions.length, 1);

  // Re-add jump and verify compatibility with InputBridge
  executeAddInputAction(project, { name: 'jump', keys: ['Space'] });
  const projectGodot = buildProjectGodotWithInput(project, 'scenes/main.tscn');
  assert.match(projectGodot, /\[input\]/);
  assert.match(projectGodot, /input\/move_left=/);
  assert.match(projectGodot, /input\/jump=/);
  assert.match(projectGodot, /"physical_keycode":65/);
  assert.match(projectGodot, /"physical_keycode":32/);

  // Validation errors
  assert.throws(() => executeAddInputAction(project, { name: '', keys: ['A'] }), /name/);
  assert.throws(() => executeAddInputAction(project, { name: 'bad', keys: 'Space' }), /Array/);
  assert.throws(() => executeRemoveInputAction(project, { name: 'does_not_exist' }), /nicht gefunden/);
  assert.throws(() => executeRemoveInputAction({}, { name: 'jump' }), /inputActions-Array/);
});

test('MCP-07 SceneCompiler 3D: Node3D, Camera3D, Lights, Meshes, Physics3D, Audio, Transform3D, scriptPath & load_steps', () => {
  const project = createProject({ name: 'Rich3D' });
  const scene = createScene({ name: 'Arena3D' });
  // Leave scene.rootType unset to verify Node3D inference!
  project.scenes.push(scene);

  const camera = createEntity({
    sceneId: scene.sceneId,
    name: 'MainCamera',
    transform: { x: 0, y: 4, z: 8, rx: -0.35, ry: 0, rz: 0 },
  });
  camera.nodeType = 'Camera3D';
  camera.props = { fov: 70, current: true };

  const sun = createEntity({
    sceneId: scene.sceneId,
    name: 'SunLight',
    transform: { x: 0, y: 10, z: 0, rx: -0.8, ry: 0.6, rz: 0 },
  });
  sun.nodeType = 'DirectionalLight3D';
  sun.props = { light_energy: 1.5, shadow_enabled: true, color: '#fff4d6' };

  const lamp = createEntity({
    sceneId: scene.sceneId,
    name: 'LampLight',
    transform: { x: 2, y: 3, z: -2 },
  });
  lamp.nodeType = 'OmniLight3D';
  lamp.props = { omni_range: 12, light_energy: 2.0 };

  const crateMesh = createEntity({
    sceneId: scene.sceneId,
    name: 'CrateMesh',
    transform: { x: 0, y: 1, z: 0, sx: 1.5, sy: 1.5, sz: 1.5 },
  });
  crateMesh.nodeType = 'MeshInstance3D';
  crateMesh.props = {
    mesh: { type: 'BoxMesh', size: [2, 2, 2] },
    albedo_color: '#3388ff',
  };

  const orbMesh = createEntity({
    sceneId: scene.sceneId,
    name: 'OrbMesh',
    transform: { x: 3, y: 1.5, z: 0 },
  });
  addComponent(orbMesh, { type: 'sphere_mesh', props: { radius: 0.75, height: 1.5 } });

  const groundVisual = createEntity({
    sceneId: scene.sceneId,
    name: 'GroundPlane',
    transform: { x: 0, y: 0, z: 0 },
  });
  groundVisual.nodeType = 'MeshInstance3D';
  groundVisual.props = { mesh: { type: 'PlaneMesh', size: [20, 20] } };

  const floorBody = createEntity({
    sceneId: scene.sceneId,
    name: 'FloorBody',
    transform: { x: 0, y: -0.5, z: 0 },
  });
  floorBody.nodeType = 'StaticBody3D';
  floorBody.scriptPath = 'res://scripts/floor_3d.gd';

  const floorCollider = createEntity({
    sceneId: scene.sceneId,
    name: 'FloorShape',
    transform: { x: 0, y: 0, z: 0 },
  });
  floorCollider.nodeType = 'CollisionShape3D';
  floorCollider.parent = 'FloorBody';
  floorCollider.props = { shape: { type: 'BoxShape3D', size: [20, 1, 20] } };

  const orbTrigger = createEntity({
    sceneId: scene.sceneId,
    name: 'OrbArea',
    transform: { x: 3, y: 1.5, z: 0 },
  });
  orbTrigger.nodeType = 'Area3D';

  const orbCollider = createEntity({
    sceneId: scene.sceneId,
    name: 'OrbShape',
    transform: { x: 0, y: 0, z: 0 },
  });
  orbCollider.nodeType = 'CollisionShape3D';
  orbCollider.parent = 'OrbArea';
  orbCollider.props = { shape: { type: 'SphereShape3D', radius: 1.0 } };

  const bgm = createEntity({
    sceneId: scene.sceneId,
    name: 'BgmPlayer',
  });
  bgm.nodeType = 'AudioStreamPlayer';
  bgm.props = { volume_db: -6, autoplay: false, bus: 'Master' };

  const sfx3d = createEntity({
    sceneId: scene.sceneId,
    name: 'CrateSfx',
    transform: { x: 0, y: 1, z: 0 },
  });
  sfx3d.nodeType = 'AudioStreamPlayer3D';
  sfx3d.props = { max_distance: 25 };

  project.entities.push(
    camera,
    sun,
    lamp,
    crateMesh,
    orbMesh,
    groundVisual,
    floorBody,
    floorCollider,
    orbTrigger,
    orbCollider,
    bgm,
    sfx3d
  );

  const tscn = compileScene(scene, project);

  // Inferred Node3D root without Node2D root.gd script
  assert.match(tscn, /\[node name="Root" type="Node3D"\]/);
  assert.ok(!tscn.includes('res://scripts/root.gd'), 'Node3D root must not attach Node2D root.gd');

  // Nodes & hierarchy
  assert.match(tscn, /\[node name="MainCamera" type="Camera3D" parent="\."\]/);
  assert.match(tscn, /transform = Transform3D\(/);
  assert.match(tscn, /fov = 70\.0/);
  assert.match(tscn, /current = true/);
  assert.match(tscn, /\[node name="SunLight" type="DirectionalLight3D" parent="\."\]/);
  assert.match(tscn, /shadow_enabled = true/);
  assert.match(tscn, /\[node name="LampLight" type="OmniLight3D" parent="\."\]/);
  assert.match(tscn, /position = Vector3\(2, 3, -2\)/);
  assert.match(tscn, /omni_range = 12\.0/);
  assert.match(tscn, /\[node name="CrateMesh" type="MeshInstance3D" parent="\."\]/);
  assert.match(tscn, /\[sub_resource type="BoxMesh" id="BoxMesh_\d+"\]/);
  assert.match(tscn, /size = Vector3\(2, 2, 2\)/);
  assert.match(tscn, /\[sub_resource type="StandardMaterial3D" id="StandardMaterial3D_\d+"\]/);
  assert.match(tscn, /\[sub_resource type="SphereMesh" id="SphereMesh_\d+"\]/);
  assert.match(tscn, /\[sub_resource type="PlaneMesh" id="PlaneMesh_\d+"\]/);
  assert.match(tscn, /\[node name="FloorBody" type="StaticBody3D" parent="\."\]/);
  assert.match(tscn, /\[node name="FloorShape" type="CollisionShape3D" parent="FloorBody"\]/);
  assert.match(tscn, /\[sub_resource type="BoxShape3D" id="BoxShape3D_\d+"\]/);
  assert.match(tscn, /size = Vector3\(20, 1, 20\)/);
  assert.match(tscn, /\[node name="OrbShape" type="CollisionShape3D" parent="OrbArea"\]/);
  assert.match(tscn, /\[sub_resource type="SphereShape3D" id="SphereShape3D_\d+"\]/);
  assert.match(tscn, /\[node name="BgmPlayer" type="AudioStreamPlayer" parent="\."\]/);
  assert.match(tscn, /volume_db = -6/);
  assert.match(tscn, /bus = &"Master"/);
  assert.match(tscn, /\[node name="CrateSfx" type="AudioStreamPlayer3D" parent="\."\]/);

  // scriptPath ext_resource and exact load_steps calculation
  assert.match(tscn, /\[ext_resource type="Script" path="res:\/\/scripts\/floor_3d\.gd" id="1_floor_3d"\]/);
  assert.match(tscn, /script = ExtResource\("1_floor_3d"\)/);

  const extCount = countPattern(tscn, /^\[ext_resource /gm);
  const subCount = countPattern(tscn, /^\[sub_resource /gm);
  assert.equal(extCount, 1);
  assert.equal(subCount, 6); // BoxMesh, StandardMaterial3D, SphereMesh, PlaneMesh, BoxShape3D, SphereShape3D
  assert.equal(extractLoadSteps(tscn), extCount + subCount + 1);

  // Helpers sanity checks
  assert.equal(buildTransform3D({ x: 1, y: 2, z: 3, sx: 2, sy: 3, sz: 4 }), 'Transform3D(2, 0, 0, 0, 3, 0, 0, 0, 4, 1, 2, 3)');
  assert.equal(formatGodotColor('#ff0000'), 'Color(1, 0, 0, 1)');
  assert.ok(SUPPORTED_NODE_TYPES.has('MeshInstance3D'));
  assert.ok(SUPPORTED_NODE_TYPES.has('VBoxContainer'));
  assert.ok(SUPPORTED_NODE_TYPES.has('CharacterBody2D'));
});

test('MCP-07 SceneCompiler UI HUD: CanvasLayer, ColorRect, Panel, Containers, Label & Button hierarchy', () => {
  const project = createProject({ name: 'HudTest' });
  const scene = createScene({ name: 'Hud' });
  // Omit rootType to verify automatic CanvasLayer inference for pure UI scenes
  project.scenes.push(scene);

  const backdrop = createEntity({ sceneId: scene.sceneId, name: 'Backdrop' });
  backdrop.nodeType = 'ColorRect';
  backdrop.props = { anchors_preset: 15, color: '#102030cc' };

  const panel = createEntity({ sceneId: scene.sceneId, name: 'HudPanel' });
  panel.nodeType = 'Panel';
  panel.props = {
    offset_left: 24,
    offset_top: 24,
    offset_right: 360,
    offset_bottom: 220,
  };

  const vbox = createEntity({ sceneId: scene.sceneId, name: 'MenuVBox' });
  vbox.nodeType = 'VBoxContainer';
  vbox.parent = 'HudPanel';
  vbox.props = { anchors_preset: 15, offset_left: 12, offset_top: 12, offset_right: -12, offset_bottom: -12 };

  const title = createEntity({ sceneId: scene.sceneId, name: 'TitleLabel' });
  title.nodeType = 'Label';
  title.parent = 'MenuVBox'; // Single node name resolves to HudPanel/MenuVBox!
  title.props = { text: 'Craftera Arena' };

  const buttonRow = createEntity({ sceneId: scene.sceneId, name: 'ButtonRow' });
  buttonRow.nodeType = 'HBoxContainer';
  buttonRow.parent = 'HudPanel/MenuVBox';

  const startBtn = createEntity({ sceneId: scene.sceneId, name: 'StartButton' });
  startBtn.nodeType = 'Button';
  startBtn.parent = 'ButtonRow';
  startBtn.props = { text: 'Play Now' };

  const center = createEntity({ sceneId: scene.sceneId, name: 'OverlayCenter' });
  center.nodeType = 'CenterContainer';
  center.props = { anchors_preset: 8 };

  project.entities.push(backdrop, panel, vbox, title, buttonRow, startBtn, center);

  const tscn = compileScene(scene, project);

  assert.match(tscn, /\[gd_scene format=3\]/);
  assert.match(tscn, /\[node name="Root" type="CanvasLayer"\]/);
  assert.match(tscn, /\[node name="Backdrop" type="ColorRect" parent="\."\]/);
  assert.match(tscn, /anchors_preset = 15/);
  assert.match(tscn, /anchor_right = 1\.0/);
  assert.match(tscn, /anchor_bottom = 1\.0/);
  assert.match(tscn, /color = Color\(/);
  assert.match(tscn, /\[node name="HudPanel" type="Panel" parent="\."\]/);
  assert.match(tscn, /offset_left = 24\.0/);
  assert.match(tscn, /offset_right = 360\.0/);
  assert.match(tscn, /\[node name="MenuVBox" type="VBoxContainer" parent="HudPanel"\]/);
  assert.match(tscn, /\[node name="TitleLabel" type="Label" parent="HudPanel\/MenuVBox"\]/);
  assert.match(tscn, /text = "Craftera Arena"/);
  assert.match(tscn, /\[node name="ButtonRow" type="HBoxContainer" parent="HudPanel\/MenuVBox"\]/);
  assert.match(tscn, /\[node name="StartButton" type="Button" parent="HudPanel\/MenuVBox\/ButtonRow"\]/);
  assert.match(tscn, /text = "Play Now"/);
  assert.match(tscn, /\[node name="OverlayCenter" type="CenterContainer" parent="\."\]/);
});

test('MCP-07 SceneCompiler 2D Physics: CharacterBody2D, CollisionShape2D, Camera2D, StaticBody2D, Area2D, Audio2D', () => {
  const project = createProject({ name: 'Physics2DTest' });
  const scene = createScene({ name: 'Level2D' });
  project.scenes.push(scene);

  const player = createEntity({
    sceneId: scene.sceneId,
    name: 'Player',
    transform: { x: 120, y: 240 },
  });
  player.nodeType = 'CharacterBody2D';
  player.scriptPath = 'res://scripts/player_2d.gd';

  const playerShape = createEntity({
    sceneId: scene.sceneId,
    name: 'PlayerCollision',
    transform: { x: 0, y: 0 },
  });
  playerShape.nodeType = 'CollisionShape2D';
  playerShape.parent = 'Player';
  playerShape.props = { shape: { type: 'CircleShape2D', radius: 20 } };

  const playerCam = createEntity({
    sceneId: scene.sceneId,
    name: 'FollowCamera',
    transform: { x: 0, y: 0 },
  });
  playerCam.nodeType = 'Camera2D';
  playerCam.parent = 'Player';
  playerCam.props = { zoom: [1.5, 1.5], enabled: true };

  const ground = createEntity({
    sceneId: scene.sceneId,
    name: 'Platform',
    transform: { x: 120, y: 360 },
  });
  ground.nodeType = 'StaticBody2D';

  const groundShape = createEntity({
    sceneId: scene.sceneId,
    name: 'PlatformCollision',
    transform: { x: 0, y: 0 },
  });
  groundShape.nodeType = 'CollisionShape2D';
  groundShape.parent = 'Platform';
  groundShape.props = { shape: { type: 'RectangleShape2D', size: [400, 32] } };

  const goalZone = createEntity({
    sceneId: scene.sceneId,
    name: 'GoalZone',
    transform: { x: 420, y: 240 },
  });
  goalZone.nodeType = 'Area2D';

  const goalShape = createEntity({
    sceneId: scene.sceneId,
    name: 'GoalCollision',
    transform: { x: 0, y: 0 },
  });
  goalShape.nodeType = 'CollisionShape2D';
  goalShape.parent = 'GoalZone';
  goalShape.props = { shape: { type: 'RectangleShape2D', size: [48, 64] } };

  const sfx2d = createEntity({
    sceneId: scene.sceneId,
    name: 'JumpSfx',
    transform: { x: 0, y: 0 },
  });
  sfx2d.nodeType = 'AudioStreamPlayer2D';
  sfx2d.parent = 'Player';
  sfx2d.props = { volume_db: -3 };

  project.entities.push(
    player,
    playerShape,
    playerCam,
    ground,
    groundShape,
    goalZone,
    goalShape,
    sfx2d
  );

  const tscn = compileScene(scene, project);

  assert.match(tscn, /\[node name="Root" type="Node2D"\]/);
  assert.match(tscn, /\[ext_resource type="Script" path="res:\/\/scripts\/root\.gd" id="1_root"\]/);
  assert.match(tscn, /\[ext_resource type="Script" path="res:\/\/scripts\/player_2d\.gd" id="2_player_2d"\]/);
  assert.match(tscn, /\[node name="Player" type="CharacterBody2D" parent="\."\]/);
  assert.match(tscn, /position = Vector2\(120, 240\)/);
  assert.match(tscn, /script = ExtResource\("2_player_2d"\)/);
  assert.match(tscn, /\[node name="PlayerCollision" type="CollisionShape2D" parent="Player"\]/);
  assert.match(tscn, /\[sub_resource type="CircleShape2D" id="CircleShape2D_1"\]/);
  assert.match(tscn, /radius = 20\.0/);
  assert.match(tscn, /\[node name="FollowCamera" type="Camera2D" parent="Player"\]/);
  assert.match(tscn, /zoom = Vector2\(1\.5, 1\.5\)/);
  assert.match(tscn, /enabled = true/);
  assert.match(tscn, /\[node name="GoalZone" type="Area2D" parent="\."\]/);
  assert.match(tscn, /\[sub_resource type="RectangleShape2D" id="RectangleShape2D_2"\]/);
  assert.match(tscn, /size = Vector2\(400, 32\)/);
  assert.match(tscn, /\[node name="JumpSfx" type="AudioStreamPlayer2D" parent="Player"\]/);

  const extCount = countPattern(tscn, /^\[ext_resource /gm);
  const subCount = countPattern(tscn, /^\[sub_resource /gm);
  assert.equal(extCount, 2);
  assert.equal(subCount, 3);
  assert.equal(extractLoadSteps(tscn), extCount + subCount + 1);
});

test('MCP-07 SceneCompiler edge cases: parentId ordering, scriptPath deduplication, and PNG sprite backwards compatibility', () => {
  const project = createProject({ name: 'EdgeCases' });
  const scene = createScene({ name: 'Mixed2D' });
  project.scenes.push(scene);

  project.assets.push({
    assetId: 'asset_png_1',
    type: 'image',
    name: 'hero.png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  });

  // Child added BEFORE parent using parentId — compiler must emit parent before child!
  const parentBody = createEntity({ sceneId: scene.sceneId, name: 'EnemyBody', transform: { x: 50, y: 60 } });
  parentBody.nodeType = 'CharacterBody2D';
  parentBody.scriptPath = 'res://scripts/shared_ai.gd';

  const childCollider = createEntity({
    sceneId: scene.sceneId,
    parentId: parentBody.entityId,
    name: 'EnemyCollider',
  });
  childCollider.nodeType = 'CollisionShape2D';
  childCollider.props = { shape: 'RectangleShape2D', size: [24, 24] };

  const secondEnemy = createEntity({ sceneId: scene.sceneId, name: 'EnemyTwo', transform: { x: 150, y: 60 } });
  secondEnemy.nodeType = 'CharacterBody2D';
  secondEnemy.scriptPath = 'res://scripts/shared_ai.gd'; // Duplicate path should reuse ext_resource

  const pngHero = createEntity({ sceneId: scene.sceneId, name: 'PngHero', transform: { x: 10, y: 20, rotation: 30 } });
  addComponent(pngHero, { type: 'sprite', props: { assetId: 'asset_png_1' } });

  project.entities.push(childCollider, parentBody, secondEnemy, pngHero);

  const tscn = compileScene(scene, project);

  // Parent must appear before child
  const parentIdx = tscn.indexOf('[node name="EnemyBody"');
  const childIdx = tscn.indexOf('[node name="EnemyCollider"');
  assert.ok(parentIdx !== -1 && childIdx !== -1 && parentIdx < childIdx, 'Parent node must precede child node');
  assert.match(tscn, /\[node name="EnemyCollider" type="CollisionShape2D" parent="EnemyBody"\]/);

  // Deduplicated script ext_resource (1_root + 2_shared_ai = 2 ext_resources total)
  assert.equal(countPattern(tscn, /^\[ext_resource /gm), 2);
  assert.equal(countPattern(tscn, /res:\/\/scripts\/shared_ai\.gd/g), 1);
  assert.equal(countPattern(tscn, /script = ExtResource\("2_shared_ai"\)/g), 2);

  // Legacy PNG sprite support preserved
  assert.match(tscn, /\[sub_resource type="GDScript" id="GDScript_png_sprite"\]/);
  assert.match(tscn, /\[node name="PngHero" type="Sprite2D" parent="\."\]/);
  assert.match(tscn, /rotation_degrees = 30/);
  assert.match(tscn, /png_asset_id = "asset_png_1"/);

  const extCount = countPattern(tscn, /^\[ext_resource /gm);
  const subCount = countPattern(tscn, /^\[sub_resource /gm);
  assert.equal(extractLoadSteps(tscn), extCount + subCount + 1);
});

test('MCP-07 LIVE Godot 4.7.1 validation: ProjectBuilder builds 3D + UI HUD + 2D Physics + InputActions with exit 0 & 0 errors', async (t) => {
  const godotBin = detectGodotBinary();
  assert.ok(godotBin && fs.existsSync(godotBin), `Godot 4.7.1 binary must be installed; got ${godotBin}`);

  const outDir = makeTempDir(t, 'craftera-mcp07-godot-');
  const project = createProject({ name: 'MCP07 Live Verification' });

  // Add input actions via inputCommands.js
  executeAddInputAction(project, { name: 'move_left', keys: ['A', 'Left'] });
  executeAddInputAction(project, { name: 'move_right', keys: ['D', 'Right'] });
  executeAddInputAction(project, { name: 'jump', keys: ['Space'] });
  executeAddInputAction(project, { name: 'temp_action', keys: ['Escape'] });
  executeRemoveInputAction(project, { name: 'temp_action' });

  // --- Scene 1: Rich 3D Scene (Main Scene) ---
  const scene3d = createScene({ name: 'World3D' });
  scene3d.rootType = 'Node3D';
  project.scenes.push(scene3d);

  const cam3d = createEntity({
    sceneId: scene3d.sceneId,
    name: 'Camera3D',
    transform: { x: 0, y: 5, z: 10, rx: -0.4, ry: 0, rz: 0 },
  });
  cam3d.nodeType = 'Camera3D';
  cam3d.props = { fov: 75, current: true };

  const sun3d = createEntity({
    sceneId: scene3d.sceneId,
    name: 'DirectionalLight3D',
    transform: { x: 0, y: 8, z: 0, rx: -0.7, ry: 0.5, rz: 0 },
  });
  sun3d.nodeType = 'DirectionalLight3D';
  sun3d.props = { light_energy: 1.2, shadow_enabled: true };

  const cube = createEntity({
    sceneId: scene3d.sceneId,
    name: 'HeroCube',
    transform: { x: 0, y: 1, z: 0, sx: 1, sy: 1, sz: 1 },
  });
  cube.nodeType = 'MeshInstance3D';
  cube.props = { mesh: { type: 'BoxMesh', size: [2, 2, 2] }, albedo_color: '#22aaee' };
  cube.scriptPath = 'res://scripts/hero_3d.gd';

  // Component-derived SphereMesh to verify ScriptBridge + SceneCompiler interoperability live in Godot!
  const orb = createEntity({
    sceneId: scene3d.sceneId,
    name: 'OrbSphere',
    transform: { x: 3, y: 1.5, z: 0 },
  });
  addComponent(orb, { type: 'sphere_mesh', props: { radius: 0.75, height: 1.5 } });

  const floor = createEntity({
    sceneId: scene3d.sceneId,
    name: 'Floor',
    transform: { x: 0, y: -0.5, z: 0 },
  });
  floor.nodeType = 'StaticBody3D';

  const floorShape = createEntity({
    sceneId: scene3d.sceneId,
    name: 'FloorCollider',
    transform: { x: 0, y: 0, z: 0 },
  });
  floorShape.nodeType = 'CollisionShape3D';
  floorShape.parent = 'Floor';
  floorShape.props = { shape: { type: 'BoxShape3D', size: [16, 1, 16] } };

  const bgm = createEntity({
    sceneId: scene3d.sceneId,
    name: 'AmbientAudio',
  });
  bgm.nodeType = 'AudioStreamPlayer';
  bgm.props = { volume_db: -8, bus: 'Master' };

  project.entities.push(cam3d, sun3d, cube, orb, floor, floorShape, bgm);

  // --- Scene 2: UI HUD Scene ---
  const sceneHud = createScene({ name: 'HudOverlay' });
  sceneHud.rootType = 'CanvasLayer';
  project.scenes.push(sceneHud);

  const hudPanel = createEntity({ sceneId: sceneHud.sceneId, name: 'HudPanel' });
  hudPanel.nodeType = 'Panel';
  hudPanel.props = { offset_left: 20, offset_top: 20, offset_right: 320, offset_bottom: 160 };
  hudPanel.scriptPath = 'res://scripts/hud_panel.gd';

  const hudVBox = createEntity({ sceneId: sceneHud.sceneId, name: 'HudVBox' });
  hudVBox.nodeType = 'VBoxContainer';
  hudVBox.parent = 'HudPanel';
  hudVBox.props = { anchors_preset: 15 };

  const hudLabel = createEntity({ sceneId: sceneHud.sceneId, name: 'ScoreLabel' });
  hudLabel.nodeType = 'Label';
  hudLabel.parent = 'HudVBox';
  hudLabel.props = { text: 'SCORE: 100' };

  const hudButton = createEntity({ sceneId: sceneHud.sceneId, name: 'ResumeButton' });
  hudButton.nodeType = 'Button';
  hudButton.parent = 'HudVBox';
  hudButton.props = { text: 'Resume' };

  project.entities.push(hudPanel, hudVBox, hudLabel, hudButton);

  // --- Scene 3: 2D Physics Scene ---
  const scene2d = createScene({ name: 'Platformer2D' });
  scene2d.rootType = 'Node2D';
  project.scenes.push(scene2d);

  const player2d = createEntity({
    sceneId: scene2d.sceneId,
    name: 'Player2D',
    transform: { x: 100, y: 200 },
  });
  player2d.nodeType = 'CharacterBody2D';
  player2d.scriptPath = 'res://scripts/player_2d.gd';

  const player2dShape = createEntity({
    sceneId: scene2d.sceneId,
    name: 'BodyShape',
    transform: { x: 0, y: 0 },
  });
  player2dShape.nodeType = 'CollisionShape2D';
  player2dShape.parent = 'Player2D';
  player2dShape.props = { shape: { type: 'RectangleShape2D', size: [32, 48] } };

  const cam2d = createEntity({
    sceneId: scene2d.sceneId,
    name: 'PlayerCamera',
    transform: { x: 0, y: 0 },
  });
  cam2d.nodeType = 'Camera2D';
  cam2d.parent = 'Player2D';
  cam2d.props = { enabled: true };

  const trigger2d = createEntity({
    sceneId: scene2d.sceneId,
    name: 'CheckpointArea',
    transform: { x: 320, y: 200 },
  });
  trigger2d.nodeType = 'Area2D';

  const trigger2dShape = createEntity({
    sceneId: scene2d.sceneId,
    name: 'CheckpointShape',
    transform: { x: 0, y: 0 },
  });
  trigger2dShape.nodeType = 'CollisionShape2D';
  trigger2dShape.parent = 'CheckpointArea';
  trigger2dShape.props = { shape: { type: 'CircleShape2D', radius: 24 } };

  project.entities.push(player2d, player2dShape, cam2d, trigger2d, trigger2dShape);

  // Build project with ProjectBuilder
  const builder = new ProjectBuilder({ outputDir: outDir });
  const built = await builder.build(project);

  assert.equal(built.scenes.length, 3);
  assert.equal(built.mainScene, `scenes/${scene3d.sceneId}.tscn`);

  // Write live verification scripts referenced via `scriptPath` ext_resources
  fs.writeFileSync(
    path.join(outDir, 'scripts', 'hero_3d.gd'),
    [
      'extends MeshInstance3D',
      'func _ready() -> void:',
      '\tassert(mesh is BoxMesh, "HeroCube must have BoxMesh")',
      '\tassert(get_node("../OrbSphere").mesh is SphereMesh, "OrbSphere must have SphereMesh")',
      '\tassert(get_node("../Floor/FloorCollider").shape is BoxShape3D, "FloorCollider must have BoxShape3D")',
      '\tassert(get_node("../Camera3D") is Camera3D, "Camera3D missing")',
      '\tassert(get_node("../DirectionalLight3D") is DirectionalLight3D, "DirectionalLight3D missing")',
      '\tassert(get_node("../AmbientAudio") is AudioStreamPlayer, "AmbientAudio missing")',
      '\tassert(InputMap.has_action("move_left") or InputMap.has_action("input/move_left"), "InputMap missing move_left")',
      '\tassert(InputMap.has_action("move_right") or InputMap.has_action("input/move_right"), "InputMap missing move_right")',
      '\tassert(InputMap.has_action("jump") or InputMap.has_action("input/jump"), "InputMap missing jump")',
      '\tassert(not InputMap.has_action("temp_action") and not InputMap.has_action("input/temp_action"), "InputMap must not contain removed temp_action")',
      '\tprint("MCP07_LIVE_3D_OK")',
      '',
    ].join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(outDir, 'scripts', 'hud_panel.gd'),
    [
      'extends Panel',
      'func _ready() -> void:',
      '\tassert(get_parent() is CanvasLayer, "HUD root must be CanvasLayer")',
      '\tassert(get_node("HudVBox") is VBoxContainer, "HudVBox must be VBoxContainer")',
      '\tassert(get_node("HudVBox/ScoreLabel").text == "SCORE: 100", "ScoreLabel text mismatch")',
      '\tassert(get_node("HudVBox/ResumeButton").text == "Resume", "ResumeButton text mismatch")',
      '\tprint("MCP07_LIVE_HUD_OK")',
      '',
    ].join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(outDir, 'scripts', 'player_2d.gd'),
    [
      'extends CharacterBody2D',
      'func _ready() -> void:',
      '\tassert(get_node("BodyShape").shape is RectangleShape2D, "BodyShape must have RectangleShape2D")',
      '\tassert(get_node("PlayerCamera") is Camera2D, "PlayerCamera must be Camera2D")',
      '\tassert(get_node("../CheckpointArea") is Area2D, "CheckpointArea must be Area2D")',
      '\tassert(get_node("../CheckpointArea/CheckpointShape").shape is CircleShape2D, "CheckpointShape must have CircleShape2D")',
      '\tprint("MCP07_LIVE_2D_OK")',
      '',
    ].join('\n'),
    'utf8'
  );

  // Verify project.godot has InputActions from inputCommands.js
  const projectGodot = fs.readFileSync(path.join(outDir, 'project.godot'), 'utf8');
  assert.match(projectGodot, /input\/move_left=/);
  assert.match(projectGodot, /input\/move_right=/);
  assert.match(projectGodot, /input\/jump=/);
  assert.ok(!projectGodot.includes('input/temp_action='));

  // 1. Live Godot 4.7.1 headless check on main project (`--headless --path <dir> --quit`)
  const mainRun = await runGodotHeadless(godotBin, outDir);
  const mainDiag = parseGodotDiagnostics(mainRun.stdout, mainRun.stderr);
  assert.equal(
    mainRun.exitCode,
    0,
    `Godot main project run failed (exit ${mainRun.exitCode}):\nSTDOUT:\n${mainRun.stdout}\nSTDERR:\n${mainRun.stderr}`
  );
  assert.equal(
    mainDiag.errors.length,
    0,
    `Expected zero Godot errors on main 3D project, got: ${JSON.stringify(mainDiag.errors)}\nSTDERR:\n${mainRun.stderr}`
  );
  assert.match(mainRun.stdout, /MCP07_LIVE_3D_OK/, `Expected 3D _ready() probe output; stdout=${mainRun.stdout}`);

  // 2. Also live-load all 3 compiled scenes individually in Godot 4.7.1 and confirm every _ready() probe passes!
  const expectedMarkers = [
    [built.scenes[0], 'MCP07_LIVE_3D_OK'],
    [built.scenes[1], 'MCP07_LIVE_HUD_OK'],
    [built.scenes[2], 'MCP07_LIVE_2D_OK'],
  ];
  for (const [sceneRel, marker] of expectedMarkers) {
    const resPath = `res://${sceneRel}`;
    const sceneRun = await runGodotHeadless(godotBin, outDir, [resPath]);
    const sceneDiag = parseGodotDiagnostics(sceneRun.stdout, sceneRun.stderr);
    assert.equal(
      sceneRun.exitCode,
      0,
      `Godot failed loading ${resPath} (exit ${sceneRun.exitCode}):\nSTDOUT:\n${sceneRun.stdout}\nSTDERR:\n${sceneRun.stderr}`
    );
    assert.equal(
      sceneDiag.errors.length,
      0,
      `Expected zero Godot errors loading ${resPath}, got: ${JSON.stringify(sceneDiag.errors)}\nSTDERR:\n${sceneRun.stderr}`
    );
    assert.ok(
      sceneRun.stdout.includes(marker),
      `Expected ${marker} from live Godot execution of ${resPath}; stdout=${sceneRun.stdout}\nstderr=${sceneRun.stderr}`
    );
  }
});
