'use strict';

/**
 * Structure checks for The Last 100 Godot 4 presentation project.
 * Does not spawn Godot. Does not claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PRESENTATION = path.join(ROOT, 'games', 'the-last-100', 'godot');

function read(rel) {
  return fs.readFileSync(path.join(PRESENTATION, rel), 'utf8');
}

function walk(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.godot') continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}

test('Godot 4 presentation project files exist', () => {
  const required = [
    'project.godot',
    'README.md',
    'scenes/main_menu.tscn',
    'scenes/crew_builder.tscn',
    'scenes/flow_chrome.tscn',
    'scenes/bunker_cutaway.tscn',
    'scenes/hud.tscn',
    'scripts/scene_flow.gd',
    'scripts/presentation_root.gd',
    'scripts/bunker_camera.gd',
    'scripts/hud.gd',
    'themes/tokens.gd',
    'themes/bunker_ui.tres',
    'materials/concrete_placeholder.tres',
    'materials/steel_placeholder.tres',
    'materials/rock_placeholder.tres',
    'environments/bunker_env.tres',
    'assets/PLACEHOLDERS.md',
    'icon.svg',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(PRESENTATION, rel)), rel);
  }
});

test('project.godot is Godot 4.7 and does not boot the intro cinematic', () => {
  const project = read('project.godot');
  assert.match(project, /config_version=5/);
  assert.match(project, /PackedStringArray\("4\.7"/);
  assert.match(project, /run\/main_scene="res:\/\/scenes\/(bunker_cutaway|main_menu)\.tscn"/);
  assert.doesNotMatch(project, /run\/main_scene="res:\/\/scenes\/intro\.tscn"/);
  assert.match(project, /window\/size\/viewport_width=1280/);
  assert.match(project, /window\/size\/viewport_height=720/);
  assert.match(project, /window\/handheld\/orientation=4/);
  assert.match(project, /camera_pan_left/);
  assert.match(project, /camera_zoom_in/);
  assert.doesNotMatch(project, /leaderboard|store|iap|monetization/i);
});

test('cutaway scene is orthographic with labeled placeholder rooms', () => {
  const scene = read('scenes/bunker_cutaway.tscn');
  assert.match(scene, /\[node name="Camera3D" type="Camera3D"/);
  assert.match(scene, /projection = 1/);
  assert.match(scene, /type="CSGBox3D"/);
  assert.match(scene, /type="MeshInstance3D"/);
  const rooms = [
    'Generator',
    'Water treatment',
    'Ventilation',
    'Storage',
    'Workshop',
    'Dormitory',
    'Canteen',
    'Hydroponics',
    'Clinic',
    'Security',
  ];
  for (const room of rooms) {
    assert.match(scene, new RegExp(`PLACEHOLDER — ${room}`));
  }
});

test('camera script exposes pan and zoom hooks', () => {
  const camera = read('scripts/bunker_camera.gd');
  assert.match(camera, /func pan_by\(offset: Vector2\)/);
  assert.match(camera, /func zoom_by\(delta: float\)/);
  assert.match(camera, /PROJECTION_ORTHOGONAL/);
  assert.doesNotMatch(camera, /gold_inventory|resident_count|tick\s*\+=/);
});

test('presentation GDScript is non-authoritative and has no fake store', () => {
  const scripts = [];
  walk(path.join(PRESENTATION, 'scripts'), (file) => {
    if (file.endsWith('.gd')) scripts.push(fs.readFileSync(file, 'utf8'));
  });
  assert.ok(scripts.length >= 3);
  const joined = scripts.join('\n');
  assert.match(joined, /godot-presentation/);
  assert.match(joined, /func apply_snapshot/);
  assert.match(joined, /func submit_command/);
  assert.doesNotMatch(joined, /EUR 0\.99|var gold\s*[:=]|gold_balance/);
  assert.strictEqual(fs.existsSync(path.join(PRESENTATION, 'scenes', 'store.tscn')), false);
  assert.strictEqual(fs.existsSync(path.join(PRESENTATION, 'scenes', 'leaderboard.tscn')), false);
});

test('theme tokens use dark charcoal and gold accents', () => {
  const tokens = read('themes/tokens.gd');
  const theme = read('themes/bunker_ui.tres');
  assert.match(tokens, /const GOLD := Color\("d4af37"\)/);
  assert.match(tokens, /const CHARCOAL := Color\("1a1c1e"\)/);
  assert.match(tokens, /UTILITY_POWER/);
  assert.match(tokens, /TOUCH_MIN_SIZE := Vector2\(48, 48\)/);
  assert.match(theme, /Last100\/colors\/gold = Color\(0\.831373, 0\.686275, 0\.215686, 1\)/);
  assert.match(theme, /Last100\/constants\/touch_min_height = 48/);
});

test('README states presentation-only and that Godot may be missing on CI', () => {
  const readme = read('README.md');
  assert.match(readme, /presentation-only/i);
  assert.match(readme, /not a playable game/i);
  assert.match(readme, /JavaScript kernel/);
  assert.match(readme, /may be missing on CI/i);
  assert.match(readme, /do not spawn `godot`/i);
  assert.match(readme, /runtime\/godot\//);
});

test('HUD host instances adaptive shells and leaves values unbound', () => {
  const hud = read('scripts/hud.gd');
  const scene = read('scenes/hud.tscn');
  assert.match(hud, /Last100ThemeTokens\.layout_profile/);
  assert.match(hud, /res:\/\/ui\/adaptive_hud_shell_compact\.tscn/);
  assert.match(hud, /res:\/\/ui\/adaptive_hud_shell_comfortable\.tscn/);
  assert.match(scene, /ShellSlot/);
  assert.match(scene, /kernel snapshot not connected/);
  assert.match(read('scenes/bunker_cutaway.tscn'), /res:\/\/scenes\/hud\.tscn/);
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'ui', 'adaptive_hud_shell_compact.tscn')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'ui', 'adaptive_hud_shell_comfortable.tscn')));
  for (const rel of [
    'ui/resource_row_compact.tscn',
    'ui/resource_row_labeled.tscn',
    'ui/alert_strip.tscn',
  ]) {
    assert.match(read(rel), /text = "—"/);
  }
  assert.match(read('ui/time_controls_compact.tscn'), /disabled = true/);
  assert.match(read('ui/time_controls_labeled.tscn'), /disabled = true/);
  assert.match(read('ui/time_controls_compact.tscn'), /text = "1x"/);
  assert.doesNotMatch(hud, /disabled = false/);
  assert.doesNotMatch(hud, /EUR|gold_balance|func tick\s*\(/);
  assert.doesNotMatch(scene, /BuildButton|OverviewButton|2x|5x/);
});

test('HUD snapshot binder exposes apply_snapshot and content chip ids', () => {
  const binder = read('scripts/hud_binder.gd');
  const hud = read('scripts/hud.gd');
  const root = read('scripts/presentation_root.gd');
  const readme = read('README.md');
  assert.match(binder, /func apply_snapshot\(shell: Node, snapshot: Dictionary\)/);
  assert.match(binder, /func keep_time_controls_disabled/);
  assert.match(binder, /hud\.chip\.food/);
  assert.match(binder, /hud\.chip\.water/);
  assert.match(binder, /hud\.chip\.air/);
  assert.match(binder, /oxygen/);
  assert.match(binder, /hud\.chip\.power/);
  assert.match(binder, /hud\.chip\.gold/);
  assert.match(binder, /hud\.strip\.mini-alerts/);
  assert.match(binder, /"alerts"/);
  assert.match(binder, /Last100AlertCaution/);
  assert.match(binder, /Last100AlertCritical/);
  assert.match(binder, /button\.disabled = true/);
  assert.match(binder, /const UNBOUND := "—"/);
  assert.match(hud, /func apply_snapshot\(snapshot: Dictionary\)/);
  assert.match(hud, /Last100HudBinder\.apply_snapshot/);
  assert.match(root, /get_node_or_null\("HUD"\)/);
  assert.match(root, /hud\.apply_snapshot\(snapshot\)/);
  assert.match(readme, /apply_snapshot\(snapshot: Dictionary\)/);
  assert.match(readme, /not a playable game/i);
  assert.doesNotMatch(binder, /simulation\/kernel|gold_balance|disabled = false|func tick\s*\(/);
  assert.doesNotMatch(hud, /simulation\/kernel|disabled = false/);
});

test('network overlay ghost lines stay off until toggled', () => {
  const script = read('scripts/network_overlay.gd');
  const scene = read('scenes/network_overlay.tscn');
  const root = read('scripts/presentation_root.gd');
  const readme = read('README.md');
  assert.match(script, /func apply_network_overlay\(graph: Dictionary\)/);
  assert.match(script, /func set_network_visible\(network: String, enabled: bool\)/);
  assert.match(script, /UTILITY_POWER/);
  assert.match(script, /UTILITY_WATER/);
  assert.match(script, /UTILITY_AIR/);
  assert.match(script, /"from"/);
  assert.match(script, /"to"/);
  assert.match(script, /"network"/);
  assert.match(script, /"broken"/);
  assert.match(script, /brokenEdgeIds/);
  assert.match(scene, /PLACEHOLDER_PowerGhost/);
  assert.match(scene, /PLACEHOLDER_WaterGhost/);
  assert.match(scene, /PLACEHOLDER_AirGhost/);
  assert.match(scene, /visible = false/);
  assert.match(scene, /button_pressed = false/);
  assert.match(read('scenes/bunker_cutaway.tscn'), /network_overlay\.tscn/);
  assert.match(root, /func apply_network_overlay\(graph: Dictionary\)/);
  assert.match(readme, /apply_network_overlay\(graph: Dictionary\)/);
  assert.match(readme, /not a playable routing UI/);
  assert.doesNotMatch(script, /simulation\/kernel|func tick\s*\(|place_cable|route_edge/);
});

test('presentation status and crew shell stay unbound', () => {
  const status = fs.readFileSync(path.join(PRESENTATION, 'PRESENTATION_STATUS.md'), 'utf8');
  const crew = read('ui/crew_builder_shell.tscn');
  assert.match(status, /not a playable game/i);
  assert.match(status, /may be missing/i);
  assert.match(status, /does \*\*not\*\* spawn `godot`/);
  assert.match(status, /apply_snapshot/);
  assert.match(status, /apply_network_overlay/);
  assert.match(status, /placeholder/i);
  assert.match(status, /creation points/i);
  assert.match(status, /not\*\* instanced by the cutaway/);
  assert.match(crew, /text = "Creation points —"/);
  assert.match(crew, /text = "Crew size —"/);
  assert.match(crew, /disabled = true/);
  assert.match(crew, /Add generalist/);
  assert.match(crew, /Add expert/);
  assert.doesNotMatch(crew, /disabled = false|createFoundingCrewRules|founding-crew\.json|ext_resource type="Script"/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /crew_builder_shell/);
});

test('crew binder fills snapshot numbers and leaves buttons disabled', () => {
  const binder = read('scripts/crew_binder.gd');
  assert.match(binder, /func apply_crew_snapshot\(shell: Node, snapshot: Dictionary\)/);
  assert.match(binder, /pointsRemaining/);
  assert.match(binder, /crewSize/);
  assert.match(binder, /members/);
  assert.match(binder, /Creation points /);
  assert.match(binder, /Crew size /);
  assert.match(binder, /button\.disabled = true/);
  assert.match(read('ui/crew_builder_shell.tscn'), /text = "Members —"/);
  assert.doesNotMatch(binder, /simulation\/kernel|createFoundingCrewRules|founding-crew\.json|disabled = false|func tick\s*\(/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /apply_crew_snapshot/);
});

test('intro cinematic hook stays unbound and is not the main scene', () => {
  const scene = read('scenes/intro.tscn');
  const script = read('scripts/intro.gd');
  const project = read('project.godot');
  assert.match(scene, /VideoStreamPlayer/);
  assert.match(scene, /intro-bunker\.mp4/);
  assert.match(scene, /ASSET_CINEMATIC_ATTACK\.mp4/);
  assert.match(scene, /attack-approach\.jpg/);
  assert.match(scene, /autoplay = false/);
  assert.match(scene, /disabled = true/);
  assert.match(scene, /text = "Skip"/);
  assert.match(script, /func play_intro\(\)/);
  assert.match(script, /func play_attack\(\)/);
  assert.match(script, /skip_button\.disabled = true/);
  assert.doesNotMatch(script, /disabled = false|simulation\/kernel|func tick\s*\(/);
  assert.doesNotMatch(project, /run\/main_scene="res:\/\/scenes\/intro\.tscn"/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /scenes\/intro\.tscn/);
  if (fs.existsSync(path.join(PRESENTATION, 'scenes', 'main_menu.tscn'))) {
    assert.doesNotMatch(read('scenes/main_menu.tscn'), /scenes\/intro\.tscn/);
  }
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'intro-bunker.mp4')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'attack-approach.jpg')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'ASSET_CINEMATIC_ATTACK.mp4')));
  const status = fs.readFileSync(path.join(PRESENTATION, 'PRESENTATION_STATUS.md'), 'utf8');
  assert.match(status, /intro-bunker\.mp4/);
  assert.match(status, /play_attack\(\)/);
  assert.match(status, /not the main scene/i);
});

test('cinematic catalog stills exist and shot list does not claim unauthored clips', () => {
  const design = path.join(ROOT, 'games', 'the-last-100', 'design');
  const catalog = fs.readFileSync(path.join(design, 'CINEMATICS.md'), 'utf8');
  const stills = [
    'ASSET_CINEMATIC_MAIN_MENU_HERO.jpg',
    'ASSET_CINEMATIC_VICTORY.jpg',
    'ASSET_CINEMATIC_GAME_OVER.jpg',
    'ASSET_CINEMATIC_REFUGEE_AT_DOOR.jpg',
    'ASSET_CINEMATIC_HYDROPONICS.jpg',
    'ASSET_CINEMATIC_ATTACK_STILL.jpg',
  ];
  for (const name of stills) {
    assert.ok(fs.existsSync(path.join(design, 'cinematics', name)), name);
    assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', name)), name);
  }
  assert.match(catalog, /ASSET_CINEMATIC_INTRO/);
  assert.match(catalog, /ASSET_CINEMATIC_ATTACK/);
  assert.match(catalog, /VideoStreamPlayer/);
  assert.match(catalog, /Shot list — not generated/);
  assert.match(catalog, /ASSET_CINEMATIC_TRADE/);
  assert.match(catalog, /ASSET_CINEMATIC_TEACHING/);
  assert.match(catalog, /ASSET_CINEMATIC_EPIDEMIC/);
  assert.match(catalog, /The files do not exist/);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_TRADE.mp4')), false);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_TEACHING.mp4')), false);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_EPIDEMIC.mp4')), false);
});

test('presentation tree does not implement the simulation kernel', () => {
  assert.strictEqual(fs.existsSync(path.join(PRESENTATION, 'kernel')), false);
  const scripts = [];
  walk(path.join(PRESENTATION, 'scripts'), (file) => {
    if (file.endsWith('.gd')) scripts.push(fs.readFileSync(file, 'utf8'));
  });
  const joined = scripts.join('\n');
  assert.doesNotMatch(joined, /func tick\s*\(/);
  assert.doesNotMatch(joined, /simulation\/kernel/);
});
