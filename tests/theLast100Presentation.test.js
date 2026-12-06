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
    'materials/concrete_dark.tres',
    'materials/steel.tres',
    'materials/rock_dark.tres',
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
  // Intentional loop entry is main_menu.tscn (presentation scene flow).
  assert.match(project, /run\/main_scene="res:\/\/scenes\/main_menu\.tscn"/);
  assert.doesNotMatch(project, /run\/main_scene="res:\/\/scenes\/intro\.tscn"/);
  assert.match(project, /window\/size\/viewport_width=1280/);
  assert.match(project, /window\/size\/viewport_height=720/);
  assert.match(project, /window\/handheld\/orientation=4/);
  assert.match(project, /camera_pan_left/);
  assert.match(project, /camera_zoom_in/);
  assert.doesNotMatch(project, /leaderboard|store|iap|monetization/i);
});

test('cutaway scene is orthographic with modular room scenes', () => {
  const scene = read('scenes/bunker_cutaway.tscn');
  assert.match(scene, /\[node name="Camera3D" type="Camera3D"/);
  assert.match(scene, /projection = 1/);
  assert.doesNotMatch(scene, /PLACEHOLDER —/);
  assert.doesNotMatch(scene, /PLACEHOLDER_Room_/);
  assert.doesNotMatch(scene, /name="Label3D"|type="Label3D"/);
  const rooms = {
    'room_generator.tscn': 'room.generator',
    'room_water_treatment.tscn': 'room.water-treatment',
    'room_ventilation.tscn': 'room.ventilation',
    'room_storage.tscn': 'room.storage',
    'room_workshop.tscn': 'room.workshop',
    'room_dormitory.tscn': 'room.dormitory',
    'room_canteen.tscn': 'room.canteen',
    'room_hydroponics.tscn': 'room.hydroponics',
    'room_clinic.tscn': 'room.clinic',
    'room_security.tscn': 'room.security',
  };
  for (const [file, nodeId] of Object.entries(rooms)) {
    assert.match(scene, new RegExp(`scenes/rooms/${file.replace('.', '\\.')}`));
    assert.match(scene, new RegExp(`name="${nodeId.replace('.', '\\.')}"`));
    const room = read(`scenes/rooms/${file}`);
    assert.match(room, /name="Shell"/);
    assert.match(room, /name="Props"/);
    assert.match(room, /type="OmniLight3D"/);
    assert.doesNotMatch(room, /PLACEHOLDER —/);
    assert.doesNotMatch(room, /type="Label3D"/);
  }
});

test('camera script exposes pan, zoom, and phone touch hooks', () => {
  const camera = read('scripts/bunker_camera.gd');
  assert.match(camera, /func pan_by\(offset: Vector2\)/);
  assert.match(camera, /func zoom_by\(delta: float\)/);
  assert.match(camera, /PROJECTION_ORTHOGONAL/);
  assert.match(camera, /InputEventScreenTouch/);
  assert.match(camera, /InputEventScreenDrag/);
  assert.match(camera, /_screen_to_world_scale/);
  assert.match(camera, /_pinch_midpoint/);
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

test('README states presentation role and that Godot may be missing on CI', () => {
  const readme = read('README.md');
  assert.match(readme, /presentation/i);
  assert.match(readme, /not a finished playable bunker/i);
  assert.match(readme, /DESKTOP_SIDECAR/);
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
  assert.match(hud, /Presentation clock/);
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
  assert.match(binder, /button\.disabled = not enabled/);
  assert.match(binder, /func set_time_controls_enabled/);
  assert.match(binder, /presentation clock/i);
  assert.match(binder, /const UNBOUND := "—"/);
  assert.match(hud, /func apply_snapshot\(snapshot: Dictionary\)/);
  assert.match(hud, /Last100HudBinder\.apply_snapshot/);
  assert.match(hud, /advance_pressed|pause_pressed/);
  assert.match(hud, /_control_source/);
  assert.match(root, /get_node_or_null\("HUD"\)/);
  assert.match(root, /hud\.apply_snapshot\(_with_offline_shortage_alert\(snapshot\) if _offline_shortage_projection else snapshot\)/);
  assert.match(readme, /apply_snapshot\(snapshot: Dictionary\)/);
  assert.match(readme, /not a finished playable bunker/i);
  assert.match(readme, /DESKTOP_SIDECAR/);
  assert.match(readme, /presentation clock/i);
  assert.doesNotMatch(binder, /simulation\/kernel|gold_balance|func tick\s*\(/);
  assert.doesNotMatch(hud, /simulation\/kernel/);
});

test('bunker presentation clock enables Pause/1x without sidecar', () => {
  const report = read('scripts/host_report_stub.gd');
  const hud = read('scripts/hud.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(report, /Presentation clock/);
  assert.match(report, /_presentation_tick/);
  assert.match(report, /_reload_presentation_snapshot|_enable_presentation_controls/);
  assert.match(report, /set_sidecar_controls\(true, _presentation_paused, _presentation_tick, "presentation"\)/);
  assert.match(hud, /"presentation"/);
  assert.match(status, /presentation clock/i);
  assert.doesNotMatch(report, /func tick\s*\(|simulation\/kernel/);
});

test('network overlay ghost lines stay off until toggled', () => {
  const script = read('scripts/network_overlay.gd');
  const scene = read('scenes/network_overlay.tscn');
  const root = read('scripts/presentation_root.gd');
  const readme = read('README.md');
  assert.match(script, /func apply_network_overlay\(graph: Dictionary\)/);
  assert.match(script, /func set_network_visible\(network: String, enabled: bool\)/);
  assert.match(script, /_layer_on/);
  assert.match(script, /UTILITY_POWER/);
  assert.match(script, /UTILITY_WATER/);
  assert.match(script, /UTILITY_AIR/);
  assert.match(script, /"from"/);
  assert.match(script, /"to"/);
  assert.match(script, /"network"/);
  assert.match(script, /"broken"/);
  assert.match(script, /brokenEdgeIds/);
  assert.match(script, /PowerToggle/);
  assert.match(script, /\$PowerGhost/);
  assert.match(script, /\$WaterGhost/);
  assert.match(script, /\$AirGhost/);
  assert.match(script, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.doesNotMatch(script, /PLACEHOLDER_PowerGhost|PLACEHOLDER_WaterGhost|PLACEHOLDER_AirGhost/);
  assert.match(scene, /name="PowerGhost"/);
  assert.match(scene, /name="WaterGhost"/);
  assert.match(scene, /name="AirGhost"/);
  assert.doesNotMatch(scene, /PLACEHOLDER_PowerGhost|PLACEHOLDER_WaterGhost|PLACEHOLDER_AirGhost/);
  assert.match(scene, /visible = false/);
  assert.match(scene, /button_pressed = false/);
  assert.match(scene, /auto_translate_mode = 2/);
  assert.match(scene, /text = "Power"/);
  assert.match(scene, /text = "Water"/);
  assert.match(scene, /text = "Air"/);
  assert.match(scene, /offset_top = 600\.0/);
  assert.match(read('scenes/bunker_cutaway.tscn'), /network_overlay\.tscn/);
  assert.match(root, /func apply_network_overlay\(graph: Dictionary\)/);
  assert.match(readme, /apply_network_overlay\(graph: Dictionary\)/);
  assert.match(readme, /not a playable routing UI/);
  assert.doesNotMatch(script, /simulation\/kernel|func tick\s*\(|place_cable|route_edge/);
});

test('procedural bunker surfaces use solid albedo without sprite atlas sampling', () => {
  const surfaces = [
    'concrete_dark', 'steel', 'rock_dark', 'industrial_tiles', 'factory_steel_loot',
    'kaykit_crate', 'plant_grow', 'crate_timber', 'hydroponics_green',
  ];
  for (const name of surfaces) {
    const body = read(`materials/${name}.tres`);
    assert.match(body, /albedo_color/, name);
    assert.doesNotMatch(body, /albedo_texture|tex_hydroponics|tex_concrete/, name);
  }
  assert.ok(!fs.existsSync(path.join(PRESENTATION, 'materials/concrete_placeholder.tres')));
  assert.ok(!fs.existsSync(path.join(PRESENTATION, 'materials/steel_placeholder.tres')));
  assert.ok(!fs.existsSync(path.join(PRESENTATION, 'materials/rock_placeholder.tres')));
});

test('presentation status and crew shell stay unbound', () => {
  const status = fs.readFileSync(path.join(PRESENTATION, 'PRESENTATION_STATUS.md'), 'utf8');
  const crew = read('ui/crew_builder_shell.tscn');
  assert.match(status, /not a finished playable bunker/i);
  assert.match(status, /desktop-only sidecar/i);
  assert.match(status, /Android cannot/i);
  assert.match(status, /may be missing/i);
  assert.match(status, /does \*\*not\*\* spawn `godot`/);
  assert.match(status, /apply_snapshot/);
  assert.match(status, /apply_network_overlay/);
  assert.match(status, /presentation clock/i);
  assert.match(status, /creation points/i);
  assert.match(status, /not\*\* instanced by the cutaway/);
  assert.match(status, /presentation-only counters/i);
  assert.match(crew, /text = "Creation points —"/);
  assert.match(crew, /text = "Crew size —"/);
  assert.match(crew, /disabled = true/);
  assert.match(crew, /Add generalist \(presentation\)/);
  assert.match(crew, /Add expert \(presentation\)/);
  assert.doesNotMatch(crew, /disabled = false|createFoundingCrewRules|founding-crew\.json|ext_resource type="Script"/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /crew_builder_shell/);
});

test('crew binder fills snapshot numbers and enables presentation add buttons', () => {
  const binder = read('scripts/crew_binder.gd');
  const stub = read('scripts/crew_accept_stub.gd');
  const crewScene = read('scenes/crew_builder.tscn');
  assert.match(binder, /func apply_crew_snapshot\(shell: Node, snapshot: Dictionary\)/);
  assert.match(binder, /func set_presentation_add_buttons/);
  assert.match(binder, /pointsRemaining/);
  assert.match(binder, /crewSize/);
  assert.match(binder, /members/);
  assert.match(binder, /Creation points /);
  assert.match(binder, /Crew size /);
  assert.match(binder, /Add generalist \(presentation\)/);
  assert.match(binder, /presentation-only/i);
  assert.match(binder, /value: Variant/);
  assert.match(binder, /members: Variant/);
  assert.match(stub, /_on_add_generalist|_add_presentation_member/);
  assert.match(stub, /presentation-only/i);
  assert.match(stub, /func _set_accept_enabled\(enabled: bool\)/);
  assert.match(stub, /_set_accept_enabled\(true\)/);
  assert.match(stub, /_set_accept_enabled\(false\)/);
  assert.match(stub, /not _sidecar\.connected/);
  assert.match(stub, /var data_raw: Variant/);
  assert.match(stub, /var crew_raw: Variant/);
  assert.match(stub, /var cmd_raw: Variant/);
  assert.match(crewScene, /AcceptCrewButton/);
  assert.match(crewScene, /disabled = true/);
  assert.match(crewScene, /auto_translate_mode = 2/);
  assert.match(read('ui/crew_builder_shell.tscn'), /text = "Members —"/);
  assert.doesNotMatch(binder, /simulation\/kernel|createFoundingCrewRules|founding-crew\.json|func tick\s*\(/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /apply_crew_snapshot/);
});

test('in-house Bewohner look panel is presentation-only and CC0-safe', () => {
  const panel = read('ui/bewohner_builder_panel.tscn');
  const script = read('scripts/bewohner_builder.gd');
  const crewScene = read('scenes/crew_builder.tscn');
  const runState = read('scripts/run_state.gd');
  const note = fs.readFileSync(path.join(ROOT, 'tools', 'character-creator-NOTE.md'), 'utf8');
  assert.match(crewScene, /bewohner_builder_panel\.tscn/);
  assert.match(crewScene, /bewohner_builder\.gd/);
  assert.match(panel, /Bewohner look \(presentation\)/);
  assert.match(panel, /disabled = true/);
  assert.doesNotMatch(panel, /disabled = false/);
  assert.match(script, /Last100RunState\.upsert_bewohner|ensure_starter_bewohner/);
  assert.match(script, /Never founding-crew rules \/ kernel|not kernel/i);
  assert.match(runState, /crewRoster|crew_roster/);
  assert.match(runState, /func upsert_bewohner/);
  assert.match(runState, /func founding_accept_payload/);
  assert.match(runState, /SKIN_TONES/);
  assert.match(note, /\*\*skip\*\*/);
  assert.match(note, /Grumoth/);
  assert.match(note, /LordVasilescu/);
  assert.match(note, /in-house/i);
  assert.doesNotMatch(script, /createFoundingCrewRules|simulation\/kernel|Grumoth|LordVasilescu/);
  assert.doesNotMatch(panel, /createFoundingCrewRules|founding-crew\.json|\.glb|\.fbx/);
});

test('sealed crewRoster paints bunker inhabitants and Accept posts residents', () => {
  const inhabitants = read('scripts/bunker_inhabitants.gd');
  const root = read('scripts/presentation_root.gd');
  const stub = read('scripts/crew_accept_stub.gd');
  const report = read('scripts/host_report_stub.gd');
  const client = read('scripts/host_sidecar_client.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(inhabitants, /class_name Last100BunkerInhabitants/);
  assert.match(inhabitants, /InhabitantStrip/);
  assert.match(inhabitants, /get_crew_roster/);
  assert.match(root, /_apply_sealed_inhabitants/);
  assert.match(root, /Last100BunkerInhabitants\.apply/);
  assert.match(stub, /founding_accept_payload/);
  assert.match(stub, /accept_crew\(template, payload\)/);
  assert.match(report, /founding_accept_payload/);
  assert.match(client, /roster_payload/);
  assert.match(client, /residents|templateId/);
  assert.match(status, /sealed roster|crewRoster/i);
  assert.match(status, /bunker_inhabitants/);
  assert.doesNotMatch(inhabitants, /simulation\/kernel|createFoundingCrewRules/);
});

test('intro cinematic hook stays unbound and is not the main scene', () => {
  const scene = read('scenes/intro.tscn');
  const script = read('scripts/intro_story.gd');
  const project = read('project.godot');
  assert.match(scene, /intro_story\.gd/);
  assert.match(scene, /CPUParticles2D/);
  assert.match(scene, /\[node name="Runners"/);
  assert.match(scene, /\[node name="SealPlate"/);
  assert.match(scene, /text = "Skip"/);
  assert.match(scene, /Continue — Main menu/);
  assert.match(scene, /\[node name="SkipButton"/);
  assert.match(scene, /\[node name="ContinueButton"/);
  assert.match(scene, /\[node name="Art" type="ColorRect"/);
  assert.doesNotMatch(scene, /ashfall_skyline\.jpg|compact_runners\.jpg|hatch_seal\.jpg|shaft_descent\.jpg/);
  assert.match(scene, /\[node name="ReviewVideo"/);
  assert.doesNotMatch(scene, /intro-bunker\.ogv/);
  assert.doesNotMatch(scene, /intro-bunker\.mp4/);
  assert.match(script, /func play_intro\(\)/);
  assert.match(script, /func play_attack\(\)/);
  assert.match(script, /USE_REVIEW_VIDEO := false/);
  assert.match(script, /func _apply_safe_area_chrome\(\)/);
  assert.match(script, /get_display_safe_area/);
  assert.match(script, /continue_button\.visible = true/);
  assert.match(script, /The Sealing/);
  assert.match(script, /Ashfall/);
  assert.match(script, /change_scene_to_file\(MENU_SCENE\)/);
  assert.doesNotMatch(script, /simulation\/kernel|func tick\s*\(/);
  assert.doesNotMatch(project, /run\/main_scene="res:\/\/scenes\/intro\.tscn"/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /scenes\/intro\.tscn/);
  if (fs.existsSync(path.join(PRESENTATION, 'scenes', 'main_menu.tscn'))) {
    assert.doesNotMatch(read('scenes/main_menu.tscn'), /scenes\/intro\.tscn/);
  }
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'attack-approach.jpg')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'ASSET_CINEMATIC_ATTACK.ogv')));
  assert.ok(fs.existsSync(path.join(ROOT, 'games', 'the-last-100', 'design', 'cinematics', 'ASSET_CINEMATIC_ATTACK.mp4')));
  assert.ok(fs.existsSync(path.join(ROOT, 'games', 'the-last-100', 'design', 'LORE.md')));
  const lore = fs.readFileSync(path.join(ROOT, 'games', 'the-last-100', 'design', 'LORE.md'), 'utf8');
  assert.match(lore, /Ashfall/);
  assert.match(lore, /Last Compact/);
  assert.match(lore, /Capacity is a seal/);
  const status = fs.readFileSync(path.join(PRESENTATION, 'PRESENTATION_STATUS.md'), 'utf8');
  assert.match(status, /hand-animated|The Sealing/i);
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
  assert.match(catalog, /hand-animated|The Sealing/i);
  assert.match(catalog, /intro_story\.gd/);
  assert.match(catalog, /Shot list — not generated/);
  assert.match(catalog, /ASSET_CINEMATIC_TRADE/);
  assert.match(catalog, /ASSET_CINEMATIC_TEACHING/);
  assert.match(catalog, /ASSET_CINEMATIC_EPIDEMIC/);
  assert.match(catalog, /The files do not exist/);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_TRADE.mp4')), false);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_TEACHING.mp4')), false);
  assert.strictEqual(fs.existsSync(path.join(design, 'cinematics', 'ASSET_CINEMATIC_EPIDEMIC.mp4')), false);
});

test('scene flow is menu, unbound crew shell, then cutaway', () => {
  const flow = read('scripts/scene_flow.gd');
  const menu = read('scenes/main_menu.tscn');
  const crew = read('scenes/crew_builder.tscn');
  const chrome = read('scenes/flow_chrome.tscn');
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const root = read('scripts/presentation_root.gd');
  const status = read('PRESENTATION_STATUS.md');
  const project = read('project.godot');
  const nextFn = flow.slice(flow.indexOf('func go_next'), flow.indexOf('func go_back'));
  const backFn = flow.slice(flow.indexOf('func go_back'), flow.indexOf('func _change'));

  assert.match(project, /run\/main_scene="res:\/\/scenes\/main_menu\.tscn"/);
  assert.match(flow, /godot-presentation/);
  assert.match(flow, /Authority stays in the JavaScript host and kernel/);
  assert.match(flow, /change_scene_to_file/);
  assert.match(flow, /Last100Transition/);
  assert.match(project, /Last100Transition/);
  assert.match(status, /Last100Transition|Soft scene fade|cashew-universal-transition/);
  assert.ok(
    fs.existsSync(path.join(PRESENTATION, 'assets/shaders/cashew-universal-transition/transition.gdshader')),
    'mirrored Cashew transition shader'
  );
  assert.ok(
    fs.existsSync(path.join(PRESENTATION, 'scripts/scene_transition.gd')),
    'scene_transition autoload script'
  );
  assert.match(flow, /const SCENE_MAIN_MENU := "res:\/\/scenes\/main_menu\.tscn"/);
  assert.match(flow, /const SCENE_CREW_BUILDER := "res:\/\/scenes\/crew_builder\.tscn"/);
  assert.match(flow, /const SCENE_BUNKER_CUTAWAY := "res:\/\/scenes\/bunker_cutaway\.tscn"/);
  assert.match(nextFn, /flow_screen == "main_menu"/);
  assert.match(nextFn, /SCENE_CREW_BUILDER/);
  assert.match(nextFn, /flow_screen == "crew_builder"/);
  assert.match(nextFn, /SCENE_BUNKER_CUTAWAY/);
  assert.match(nextFn, /flow_screen == "bunker_cutaway"/);
  assert.match(nextFn, /SCENE_ATTACK/);
  assert.match(flow, /const SCENE_ATTACK := "res:\/\/scenes\/attack_interstitial\.tscn"/);
  assert.match(backFn, /flow_screen == "crew_builder"/);
  assert.match(backFn, /SCENE_MAIN_MENU/);
  assert.match(backFn, /flow_screen == "bunker_cutaway"/);
  assert.match(backFn, /SCENE_CREW_BUILDER/);
  assert.doesNotMatch(backFn, /flow_screen == "main_menu"/);
  assert.doesNotMatch(flow, /func tick\s*\(|simulation\/kernel|gold_balance|disabled = false|createFoundingCrewRules|founding-crew\.json/);

  assert.match(menu, /flow_screen = "main_menu"/);
  assert.match(menu, /text = "Start · Choose crew"/);
  assert.doesNotMatch(menu, /name="BackButton"|method="go_back"/);
  assert.match(menu, /method="go_next"/);
  assert.match(menu, /The story/);
  assert.match(menu, /Gather your crew and keep the bunker alive/);
  assert.doesNotMatch(menu, /crew_builder_shell|disabled = false|scenes\/intro\.tscn/);

  assert.match(crew, /flow_screen = "crew_builder"/);
  assert.match(crew, /res:\/\/ui\/crew_builder_shell\.tscn/);
  assert.match(crew, /text = "Back — Main menu"/);
  assert.match(crew, /text = "Next — Bunker cutaway"/);
  assert.match(crew, /BodyScroll/);
  assert.match(flow, /_apply_crew_builder_layout/);
  assert.match(crew, /method="go_next"/);
  assert.match(crew, /method="go_back"/);
  assert.match(crew, /BodyScroll|pinned Nav/);
  assert.match(crew, /recruit at least four survivors/);
  assert.match(crew, /Recruit cost · Daily needs/);
  assert.match(crew, /AcceptCrewButton/);
  assert.match(flow, /_apply_crew_builder_layout/);
  assert.match(flow, /nav\.visible = true|Next — Bunker/);
  assert.doesNotMatch(crew, /disabled = false|createFoundingCrewRules|founding-crew\.json|apply_crew_snapshot|scenes\/intro\.tscn/);

  assert.match(chrome, /flow_screen = "bunker_cutaway"/);
  assert.match(chrome, /text = "Back — Crew builder"/);
  assert.match(chrome, /text = "Attack"/);
  assert.match(chrome, /method="go_back"/);
  assert.match(chrome, /method="go_next"/);
  assert.doesNotMatch(chrome, /VictoryButton|GameOverButton|open_victory|open_game_over|Authority stays in the JavaScript host and kernel/);
  assert.doesNotMatch(chrome, /Next — unbound|disabled = true|disabled = false|crew_builder_shell|2x|5x|scenes\/intro\.tscn/);

  assert.match(cutaway, /res:\/\/scenes\/flow_chrome\.tscn/);
  assert.doesNotMatch(cutaway, /crew_builder_shell|apply_crew_snapshot|scenes\/intro\.tscn/);
  assert.match(root, /func go_next\(\)/);
  assert.match(root, /func go_back\(\)/);
  assert.match(root, /get_node_or_null\("FlowChrome"\)/);
  assert.match(status, /main_menu\.tscn/);
  assert.match(status, /Authority stays in the JavaScript host and kernel/);
  assert.match(status, /go_next\(\)/);
  assert.match(status, /go_back\(\)/);
  assert.match(status, /not a playable vertical slice|finished vertical slice/i);
});

test('attack interstitial is a presentation beat from the bunker chrome', () => {
  const scene = read('scenes/attack_interstitial.tscn');
  const script = read('scripts/attack_interstitial.gd');
  const flow = read('scripts/scene_flow.gd');
  const chrome = read('scenes/flow_chrome.tscn');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(scene, /VideoStreamPlayer/);
  assert.match(scene, /\[node name="Still" type="ColorRect"/);
  assert.doesNotMatch(scene, /VideoStreamTheora|ASSET_CINEMATIC_ATTACK\.ogv|attack-approach\.jpg/);
  assert.match(scene, /autoplay = false/);
  assert.match(scene, /text = "Skip — abandon"/);
  assert.match(scene, /text = "Back — Bunker"/);
  assert.match(scene, /text = "Hold the ridge"/);
  assert.match(scene, /not kernel combat|Presentation stakes/i);
  assert.match(script, /func play_attack\(\)/);
  assert.match(script, /func return_to_bunker\(\)/);
  assert.match(script, /func open_raid_hold\(\)/);
  assert.match(script, /func skip_to_bunker\(\)/);
  assert.match(script, /apply_attack_skip/);
  assert.match(script, /raid_hold\.tscn/);
  assert.match(script, /skip_button\.disabled = false/);
  assert.match(script, /bunker_cutaway\.tscn/);
  assert.match(script, /video\.stream = null|no-video|Solid panel/i);
  assert.doesNotMatch(script, /ASSET_CINEMATIC_ATTACK\.ogv|attack-approach\.jpg/);
  assert.doesNotMatch(script, /simulation\/kernel|func tick\s*\(/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /scenes\/attack_interstitial\.tscn/);
  assert.match(flow, /SCENE_ATTACK/);
  assert.match(chrome, /text = "Attack"/);
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'ASSET_CINEMATIC_ATTACK.ogv')));
  assert.match(status, /attack_interstitial\.tscn/);
  assert.match(status, /Raid Hold demo|Hold the ridge/i);
  assert.match(status, /Skip — abandon|bunker scar|apply_attack_skip/i);
  assert.match(status, /appliedToKernel|not kernel combat/i);
  assert.match(status, /unhooked|solid/i);
});

test('victory and game-over scenes are presentation stubs', () => {
  const victory = read('scenes/victory.tscn');
  const gameOver = read('scenes/game_over.tscn');
  const script = read('scripts/outcome_stub.gd');
  const attack = read('scenes/attack_interstitial.tscn');
  const attackScript = read('scripts/attack_interstitial.gd');
  const chrome = read('scenes/flow_chrome.tscn');
  const flow = read('scripts/scene_flow.gd');
  const status = read('PRESENTATION_STATUS.md');
  const catalog = fs.readFileSync(path.join(ROOT, 'games', 'the-last-100', 'design', 'CINEMATICS.md'), 'utf8');

  assert.match(victory, /\[node name="Still" type="ColorRect"/);
  assert.doesNotMatch(victory, /ASSET_CINEMATIC_VICTORY\.jpg/);
  assert.match(victory, /text = "Continue — Main menu"/);
  assert.match(victory, /text = "Retry — Bunker"/);
  assert.match(victory, /presentation stub/i);
  assert.match(victory, /method="continue_to_menu"/);
  assert.match(victory, /method="retry_bunker"/);
  assert.match(gameOver, /\[node name="Still" type="ColorRect"/);
  assert.doesNotMatch(gameOver, /ASSET_CINEMATIC_GAME_OVER\.jpg/);
  assert.match(gameOver, /text = "Continue — Main menu"/);
  assert.match(gameOver, /text = "Retry — Bunker"/);
  assert.match(gameOver, /presentation stub/i);
  assert.match(gameOver, /method="continue_to_menu"/);
  assert.match(gameOver, /method="retry_bunker"/);
  assert.match(script, /godot-presentation/);
  assert.match(script, /func continue_to_menu\(\)/);
  assert.match(script, /func retry_bunker\(\)/);
  assert.match(script, /main_menu\.tscn/);
  assert.match(script, /bunker_cutaway\.tscn/);
  assert.doesNotMatch(script, /simulation\/kernel|func tick\s*\(|disabled = false|gold_balance/);

  assert.match(attack, /text = "Victory"/);
  assert.match(attack, /text = "Game over"/);
  assert.match(attack, /method="open_victory"/);
  assert.match(attack, /method="open_game_over"/);
  assert.match(attackScript, /victory\.tscn/);
  assert.match(attackScript, /game_over\.tscn/);
  assert.doesNotMatch(chrome, /VictoryButton|GameOverButton|open_victory|open_game_over/);
  assert.doesNotMatch(flow, /SCENE_VICTORY|SCENE_GAME_OVER|open_victory|open_game_over/);
  assert.doesNotMatch(read('scenes/bunker_cutaway.tscn'), /scenes\/victory\.tscn|scenes\/game_over\.tscn/);
  assert.doesNotMatch(read('scenes/main_menu.tscn'), /scenes\/victory\.tscn|scenes\/game_over\.tscn/);
  assert.doesNotMatch(read('scenes/crew_builder.tscn'), /scenes\/victory\.tscn|scenes\/game_over\.tscn/);
  assert.match(status, /victory\.tscn/);
  assert.match(status, /game_over\.tscn/);
  assert.match(status, /Not a kernel outcome/);
  assert.match(catalog, /scenes\/victory\.tscn/);
  assert.match(catalog, /scenes\/game_over\.tscn/);
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'ASSET_CINEMATIC_VICTORY.jpg')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'assets', 'cinematics', 'ASSET_CINEMATIC_GAME_OVER.jpg')));
});

test('presentation tree does not implement the simulation kernel', () => {
  assert.strictEqual(fs.existsSync(path.join(PRESENTATION, 'kernel')), false);
  const scripts = [];
  walk(path.join(PRESENTATION, 'scripts'), (file) => {
    if (file.endsWith('.gd')) {
      scripts.push({ file, body: fs.readFileSync(file, 'utf8') });
    }
  });
  const joined = scripts.map((row) => row.body).join('\n');
  assert.doesNotMatch(joined, /simulation\/kernel/);
  for (const { file, body } of scripts) {
    // Presentation maintenance helper — not the JS sim kernel. Keep scavenge
    // kernel markers asserted separately on scavenge_sweep_play.gd.
    if (path.basename(file) === 'room_devices.gd') {
      assert.match(body, /static func tick\(/);
      continue;
    }
    assert.doesNotMatch(body, /func tick\s*\(/, path.basename(file));
  }
});

test('bunker Scavenge button opens an offline presentation mini-loop', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const scene = read('scenes/scavenge_sweep.tscn');
  const play = read('scripts/scavenge_sweep_play.gd');
  const rules = read('scripts/scavenge_sweep_rules.gd');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const state = read('scripts/scavenge_demo_state.gd');
  const report = read('scripts/host_report_stub.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(cutaway, /text = "Scavenge"/);
  assert.match(cutaway, /scavenge_demo_launch\.gd/);
  assert.match(cutaway, /scenes\/hud\.tscn/);
  assert.match(launch, /scenes\/scavenge_sweep\.tscn/);
  assert.match(launch, /BUTTON_LABEL := "Scavenge"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(scene, /scavenge_sweep_play\.gd/);
  assert.match(scene, /Sweep lane 0/);
  assert.match(scene, /Pass/);
  assert.match(scene, /ActionRow/);
  assert.match(scene, /Close — Bunker cutaway/);
  assert.match(play, /Last100ScavengeSweepRules/);
  assert.match(play, /Last100ScavengeDemoState\.record_finish/);
  assert.match(play, /user:\/\/scavenge_input_log\.json/);
  assert.match(play, /appliedToKernel/);
  assert.match(play, /Last100HostSidecarClient/);
  assert.match(play, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(play, /mark_kernel_applied/);
  assert.match(play, /bunker_cutaway\.tscn/);
  assert.match(play, /Close — Bunker cutaway/);
  assert.match(play, /steps remaining|remaining/);
  assert.match(play, /Suggested: sweep lane|_highlight_suggested_lane/);
  assert.match(play, /COLOR_OK|COLOR_BAD/);
  assert.match(scene, /auto_translate_mode = 2/);
  assert.match(rules, /class_name Last100ScavengeSweepRules/);
  assert.match(rules, /scavenge-sweep/);
  assert.match(rules, /"appliedToKernel": false/);
  assert.match(rules, /spare-parts/);
  assert.match(state, /presentation_food_bonus/);
  assert.match(state, /apply_presentation_bonus/);
  assert.match(state, /HOST_SCAVENGE_ID|minigame\.scavenge/);
  assert.match(state, /mark_kernel_applied/);
  assert.match(state, /last_applied_to_kernel/);
  assert.match(state, /appliedToKernel true|desktop sidecar/i);
  assert.match(report, /apply_presentation_bonus/);
  assert.match(report, /scavenge_demo_state\.gd/);
  assert.match(status, /Scavenge Sweep demo/);
  assert.match(status, /minigame-reward|appliedToKernel.*true/i);
  assert.match(status, /Kernel-authoritative vs stub/);
  assert.doesNotMatch(play, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(rules, /simulation\/kernel|createKernel/);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'score-last100-minigame.js')));
  assert.ok(fs.existsSync(path.join(ROOT, 'games', 'the-last-100', 'host', 'scoreMinigameLog.js')));
});

test('bunker Pipe Patch and Power Balance open offline presentation mini-loops', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const pipeScene = read('scenes/pipe_patch.tscn');
  const powerScene = read('scenes/power_balance.tscn');
  const pipePlay = read('scripts/pipe_patch_play.gd');
  const powerPlay = read('scripts/power_balance_play.gd');
  const pipeRules = read('scripts/pipe_patch_rules.gd');
  const powerRules = read('scripts/power_balance_rules.gd');
  const shared = read('scripts/minigame_shared.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(cutaway, /text = "Pipe Patch"/);
  assert.match(cutaway, /text = "Power Balance"/);
  assert.match(launch, /scenes\/pipe_patch\.tscn/);
  assert.match(launch, /scenes\/power_balance\.tscn/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(pipeScene, /pipe_patch_play\.gd/);
  assert.match(pipeScene, /Finish round/);
  assert.match(pipeScene, /LinkScroll/);
  assert.match(pipeScene, /Close — Bunker cutaway/);
  assert.match(powerScene, /power_balance_play\.gd/);
  assert.match(powerScene, /Nudge/);
  assert.match(powerScene, /NeedleBar/);
  assert.match(powerScene, /type="ProgressBar"/);
  assert.match(powerScene, /Close — Bunker cutaway/);
  assert.match(pipePlay, /Last100PipePatchRules/);
  assert.match(pipePlay, /Last100ScavengeDemoState\.record_finish/);
  assert.match(pipePlay, /user:\/\/pipe_patch_input_log\.json/);
  assert.match(pipePlay, /bunker_cutaway\.tscn/);
  assert.match(pipePlay, /Close — Bunker cutaway/);
  assert.match(pipePlay, /Attempts left:/);
  assert.match(pipeScene, /name="Workbench"/);
  assert.match(pipePlay, /Connected %s|was_connected/);
  assert.match(pipePlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(pipePlay, /Last100HostSidecarClient/);
  assert.match(pipePlay, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(powerPlay, /Last100PowerBalanceRules/);
  assert.match(powerPlay, /Last100ScavengeDemoState\.record_finish/);
  assert.match(powerPlay, /user:\/\/power_balance_input_log\.json/);
  assert.match(powerPlay, /bunker_cutaway\.tscn/);
  assert.match(powerPlay, /Close — Bunker cutaway/);
  assert.match(powerPlay, /needle_bar/);
  assert.match(powerPlay, /next drift/);
  assert.match(powerPlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(powerPlay, /Last100HostSidecarClient/);
  assert.match(powerPlay, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(pipeScene, /auto_translate_mode = 2/);
  assert.match(powerScene, /auto_translate_mode = 2/);
  assert.match(pipeRules, /class_name Last100PipePatchRules/);
  assert.match(pipeRules, /pipe-patch/);
  assert.match(pipeRules, /"appliedToKernel": false/);
  assert.match(powerRules, /class_name Last100PowerBalanceRules/);
  assert.match(powerRules, /power-balance/);
  assert.match(powerRules, /"appliedToKernel": false/);
  assert.match(powerRules, /generator-fuel/);
  assert.match(shared, /class_name Last100MinigameShared/);
  assert.match(status, /Pipe Patch demo/);
  assert.match(status, /Power Balance demo/);
  assert.match(status, /minigame\.pipe-patch|minigame-reward|appliedToKernel.*true/i);
  assert.match(status, /minigame\.power-balance|minigame-reward|appliedToKernel.*true/i);
  assert.doesNotMatch(pipePlay, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(powerPlay, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(pipeRules, /simulation\/kernel|createKernel/);
  assert.doesNotMatch(powerRules, /simulation\/kernel|createKernel/);
});

test('bunker Ruin Crawl and Cache Crack open offline loot presentation mini-loops', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const ruinScene = read('scenes/ruin_crawl.tscn');
  const cacheScene = read('scenes/cache_crack.tscn');
  const ruinPlay = read('scripts/ruin_crawl_play.gd');
  const cachePlay = read('scripts/cache_crack_play.gd');
  const ruinRules = read('scripts/ruin_crawl_rules.gd');
  const cacheRules = read('scripts/cache_crack_rules.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(cutaway, /text = "Ruin Crawl"/);
  assert.match(cutaway, /text = "Cache Crack"/);
  assert.match(launch, /scenes\/ruin_crawl\.tscn/);
  assert.match(launch, /scenes\/cache_crack\.tscn/);
  assert.match(launch, /RUIN_LABEL := "Ruin Crawl"/);
  assert.match(launch, /CACHE_LABEL := "Cache Crack"/);
  assert.match(ruinScene, /ruin_crawl_play\.gd/);
  assert.match(ruinScene, /Enter site/);
  assert.match(ruinScene, /Return to bunker/);
  assert.match(cacheScene, /cache_crack_play\.gd/);
  assert.match(cacheScene, /Set 0/);
  assert.match(cacheScene, /Finish early/);
  assert.match(cacheScene, /Close — Bunker cutaway/);
  assert.match(ruinPlay, /Last100RuinCrawlRules/);
  assert.match(ruinPlay, /Last100ScavengeDemoState\.record_finish/);
  assert.match(ruinPlay, /user:\/\/ruin_crawl_input_log\.json/);
  assert.match(ruinPlay, /bunker_cutaway\.tscn/);
  assert.match(ruinPlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(ruinPlay, /Last100HostSidecarClient/);
  assert.match(ruinPlay, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(cachePlay, /Last100CacheCrackRules/);
  assert.match(cachePlay, /Last100ScavengeDemoState\.record_finish/);
  assert.match(cachePlay, /user:\/\/cache_crack_input_log\.json/);
  assert.match(cachePlay, /bunker_cutaway\.tscn/);
  assert.match(cachePlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(cachePlay, /Last100HostSidecarClient/);
  assert.match(cachePlay, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(ruinRules, /class_name Last100RuinCrawlRules/);
  assert.match(ruinRules, /ruin-crawl/);
  assert.match(ruinRules, /"appliedToKernel": false/);
  assert.match(ruinRules, /construction-material/);
  assert.match(cacheRules, /class_name Last100CacheCrackRules/);
  assert.match(cacheRules, /cache-crack/);
  assert.match(cacheRules, /"appliedToKernel": false/);
  assert.match(cacheRules, /electronics/);
  assert.match(status, /Ruin Crawl demo/);
  assert.match(status, /Cache Crack demo/);
  assert.match(status, /minigame\.ruin-crawl|minigame-reward|appliedToKernel.*true/i);
  assert.match(status, /minigame\.cache-crack|minigame-reward|appliedToKernel.*true/i);
  assert.doesNotMatch(ruinPlay, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(cachePlay, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(ruinRules, /simulation\/kernel|createKernel/);
  assert.doesNotMatch(cacheRules, /simulation\/kernel|createKernel/);
});

test('bunker Incident opens consequential event decision presentation panel', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const scene = read('scenes/event_decision.tscn');
  const script = read('scripts/event_decision.gd');
  const stub = fs.readFileSync(
    path.join(PRESENTATION, 'data', 'event_decision_stub.json'),
    'utf8',
  );
  const status = read('PRESENTATION_STATUS.md');
  assert.match(cutaway, /text = "Incident"/);
  assert.match(cutaway, /IncidentButton/);
  assert.match(launch, /scenes\/event_decision\.tscn/);
  assert.match(launch, /INCIDENT_LABEL := "Incident"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(scene, /event_decision\.gd/);
  assert.match(scene, /Continue — Bunker/);
  assert.match(scene, /auto_translate_mode = 2/);
  assert.match(script, /func apply_event\(payload: Dictionary\)/);
  assert.match(script, /immediateTags/);
  assert.match(script, /later:/);
  assert.match(script, /appliedToKernel/);
  assert.match(script, /bunker_cutaway\.tscn/);
  assert.match(script, /event_decision_stub\.json/);
  assert.match(script, /event_choose|event-choose/);
  assert.match(script, /appliedToKernel true|_kernel_post_pending|last_applied_to_kernel/);
  assert.match(script, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(stub, /"eventId"/);
  assert.match(stub, /"choices"/);
  assert.match(stub, /"immediateTags"/);
  assert.match(stub, /"afterDays"/);
  assert.match(stub, /"appliedToKernel": false/);
  assert.match(status, /Event decision/);
  assert.match(status, /event-choose|appliedToKernel.*true/i);
  assert.doesNotMatch(script, /simulation\/kernel|createKernel|OS\.execute/);
});

test('presentation run state persists loot bag across mini-games', () => {
  const runState = read('scripts/run_state.gd');
  const demoState = read('scripts/scavenge_demo_state.gd');
  const root = read('scripts/presentation_root.gd');
  const host = read('scripts/host_report_stub.gd');
  const hud = read('scripts/hud.gd');
  const expand = read('scripts/expand_bay.gd');
  const loot = read('scripts/loot_inventory.gd');
  const ruinRules = read('scripts/ruin_crawl_rules.gd');
  const event = read('scripts/event_decision.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'scripts', 'run_state.gd')));
  assert.match(runState, /class_name Last100RunState/);
  assert.match(runState, /user:\/\/last100_run_state\.json/);
  assert.match(runState, /"metal"/);
  assert.match(runState, /"wood"/);
  assert.match(runState, /"sand"/);
  assert.match(runState, /"construction-material"/);
  assert.match(runState, /"spare-parts"/);
  assert.match(runState, /"ammunition"/);
  assert.match(runState, /"electronics"/);
  assert.match(runState, /itemInstances/);
  assert.match(runState, /item_instances/);
  assert.match(runState, /builtRoomIds/);
  assert.match(runState, /attraction/);
  assert.match(runState, /morale/);
  assert.match(runState, /flags/);
  assert.match(runState, /func save\(/);
  assert.match(runState, /func load\(/);
  assert.match(runState, /apply_minigame_result/);
  assert.match(runState, /hud_summary/);
  assert.match(runState, /auto_hint/);
  assert.match(runState, /merge_into_hud/);
  assert.match(runState, /can_afford_storage_bay/);
  assert.match(runState, /appliedToKernel/);
  // Persist / coerce: save must not reload-from-disk; load coerces missing keys safely.
  assert.match(runState, /Never load-from-disk here/);
  assert.match(runState, /_coerce_nonneg_int/);
  assert.match(runState, /_coerce_nonneg_float/);
  assert.match(runState, /item_instances/);
  assert.match(runState, /data\.get\("itemInstances", data\.get\("item_instances"/);
  // Raid attraction bump.
  assert.match(runState, /gameId", result\.get\("game_id"/);
  assert.match(runState, /RAID_ATTRACTION_BUMP/);
  assert.match(runState, /bump_attraction\(RAID_ATTRACTION_BUMP\)/);
  // Afford fail-closed (unknown cost keys / sand) + atomic try_build.
  assert.match(runState, /Fail closed/);
  assert.match(runState, /not MATERIAL_KEYS\.has\(resource\):\s*\n\s*return false/m);
  assert.match(runState, /try_build_room/);
  // HUD merge must preserve chips (no empty {} wipe).
  assert.match(runState, /Preserve host chips|wipe water\/power\/air/);
  assert.match(runState, /next\.erase\("chips"\)/);
  // Presentation survival chips move on Advance / loot (not frozen embedded snapshot).
  assert.match(runState, /survival_chips|survivalChips/);
  assert.match(runState, /last_chip_deltas/);
  assert.match(runState, /_apply_presentation_day_consume|bump_survival_chip/);
  assert.match(runState, /prefer_host_chips/);
  assert.match(host, /prefer_host_chips|spawn_chip_delta_floats|consume_last_chip_deltas/);
  assert.match(root, /get_snapshot/);
  assert.match(hud, /func get_snapshot\(/);
  // Demo food note must not re-bump chips already merged from the bag.
  assert.match(demoState, /Last100RunState\.apply_minigame_result/);
  assert.match(demoState, /do not double-count|double-count after record_finish/);
  assert.doesNotMatch(demoState, /chips\["hud\.chip\.food"\]/);
  // Expand local path: afford/built before spend; both itemInstances keys.
  assert.match(expand, /Affordance \+ already-built checks happen before any spend/);
  assert.match(expand, /itemInstances", saved\.get\("item_instances"/);
  assert.match(expand, /builtRoomIds", saved\.get\("built_room_ids"/);
  assert.match(expand, /confirm_button\.disabled = .*_pending_room_id/);
  assert.match(expand, /button\.pressed\.connect\(_select_room\.bind\(room_id\)\)/);
  assert.match(loot, /Last100RunState\.itemInstances/);
  assert.match(loot, /sync_materials_from_host|_try_sync_kernel_bag/);
  assert.match(runState, /sync_materials_from_host/);
  assert.match(root, /_apply_run_state_bay_progress/);
  assert.match(root, /Last100RunState/);
  assert.match(host, /merge_into_hud/);
  assert.match(ruinRules, /itemDrops/);
  assert.match(event, /apply_event_tags/);
  assert.match(status, /Presentation run state|run_state\.gd|Last100RunState/);
  assert.doesNotMatch(runState, /simulation\/kernel|createKernel/);
});

test('bunker Loot opens conditioned item inventory panel', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const scene = read('scenes/loot_inventory.tscn');
  const script = read('scripts/loot_inventory.gd');
  const runState = read('scripts/run_state.gd');
  const status = read('PRESENTATION_STATUS.md');
  const desktop = read('DESKTOP_SIDECAR.md');
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'scenes', 'loot_inventory.tscn')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'scripts', 'loot_inventory.gd')));
  assert.match(cutaway, /text = "Inventory"/);
  assert.match(cutaway, /LootButton/);
  assert.match(launch, /scenes\/loot_inventory\.tscn/);
  assert.match(launch, /LOOT_LABEL := "Inventory"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(launch, /syncs kernel stocks|appliedToKernel true/);
  assert.match(scene, /loot_inventory\.gd/);
  assert.match(scene, /ItemGrid/);
  assert.match(scene, /Close — Bunker cutaway/);
  assert.match(scene, /auto_translate_mode = 2/);
  assert.match(scene, /custom_minimum_size = Vector2\(48, 48\)/);
  assert.match(script, /Last100RunState/);
  assert.match(script, /item_instances|itemInstances/);
  assert.match(script, /ensure_sample_inventory/);
  assert.match(script, /CONDITION_BORDERS|conditionId/);
  assert.match(script, /Trade value/);
  assert.match(script, /assets\/loot\/items/);
  assert.match(script, /appliedToKernel/);
  assert.match(script, /Last100HostSidecarClient/);
  assert.match(script, /sync_materials_from_host|_try_sync_kernel_bag/);
  assert.match(script, /appliedToKernel true|_applied_to_kernel/);
  assert.match(script, /bunker_cutaway\.tscn/);
  assert.match(script, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(script, /ffe08a|ultrarare/);
  assert.match(script, /Use — stock Food/);
  assert.match(script, /_on_use_item_pressed/);
  assert.match(script, /use_item_instance/);
  assert.doesNotMatch(script, /b388ff/);
  assert.match(runState, /ensure_sample_inventory/);
  assert.match(runState, /itemInstances/);
  assert.match(runState, /_sample_item_rolls/);
  assert.match(runState, /sync_materials_from_host/);
  assert.match(runState, /kernel_materials_synced/);
  assert.match(runState, /"medicine"/);
  assert.match(runState, /func use_item_instance/);
  assert.match(runState, /consume-food|foodGained/);
  assert.match(runState, /last_mats_gained\["food"\]/);
  assert.match(runState, /_apply_material_to_survival_chip\("food"/);
  assert.match(status, /Loot inventory/);
  assert.match(status, /Use — stock Food|use_item_instance/);
  assert.match(status, /snapshot.*materials|materials.*appliedToKernel.*true/i);
  assert.match(desktop, /materials/);
  assert.doesNotMatch(script, /simulation\/kernel|createKernel|OS\.execute/);
});

test('bunker Expand opens bay expand spend-loot presentation panel', () => {
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const scene = read('scenes/expand_bay.tscn');
  const script = read('scripts/expand_bay.gd');
  const root = read('scripts/presentation_root.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'scenes', 'expand_bay.tscn')));
  assert.ok(fs.existsSync(path.join(PRESENTATION, 'scripts', 'expand_bay.gd')));
  assert.match(cutaway, /text = "Expand"/);
  assert.match(cutaway, /ExpandButton/);
  assert.match(launch, /scenes\/expand_bay\.tscn/);
  assert.match(launch, /EXPAND_LABEL := "Expand"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(scene, /expand_bay\.gd/);
  assert.match(scene, /Continue — Bunker/);
  assert.match(scene, /auto_translate_mode = 2/);
  assert.match(scene, /custom_minimum_size = Vector2\(48, 48\)/);
  assert.match(script, /rooms\.json/);
  assert.match(script, /build\.materials|EMBEDDED_ROOMS|materials/);
  assert.match(script, /builtRoomIds/);
  assert.match(script, /attraction/);
  assert.match(script, /Last100RunState/);
  assert.match(script, /user:\/\/last100_run_state\.json/);
  assert.match(script, /appliedToKernel/);
  assert.match(script, /expand_spend|_try_post_expand_spend/);
  assert.match(script, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(script, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(script, /bunker_cutaway\.tscn/);
  assert.match(script, /room\.storage/);
  assert.match(script, /room\.workshop/);
  assert.match(script, /room\.canteen/);
  assert.match(script, /room\.hydroponics/);
  assert.match(script, /room\.clinic/);
  assert.match(script, /room\.security/);
  assert.match(root, /_apply_run_state_bay_progress|apply_bay_progress/);
  assert.match(root, /last100_run_state\.json|built_room_ids|builtRoomIds/);
  assert.match(status, /Expand bay|Expand/);
  assert.match(status, /expand-spend|appliedToKernel.*true/i);
  assert.doesNotMatch(script, /simulation\/kernel|createKernel|OS\.execute/);
});

test('continuous presentation loop wires loot expand incident raid refresh', () => {
  const root = read('scripts/presentation_root.gd');
  const host = read('scripts/host_report_stub.gd');
  const demoState = read('scripts/scavenge_demo_state.gd');
  const runState = read('scripts/run_state.gd');
  const launch = read('scripts/scavenge_demo_launch.gd');
  const flow = read('scripts/scene_flow.gd');
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const chrome = read('scenes/flow_chrome.tscn');
  const playFiles = [
    'scripts/scavenge_sweep_play.gd',
    'scripts/pipe_patch_play.gd',
    'scripts/power_balance_play.gd',
    'scripts/ruin_crawl_play.gd',
    'scripts/cache_crack_play.gd',
    'scripts/raid_hold_play.gd',
  ];
  const returnScripts = [
    'scripts/expand_bay.gd',
    'scripts/loot_inventory.gd',
    'scripts/event_decision.gd',
    'scripts/raid_hold_play.gd',
  ];
  const status = read('PRESENTATION_STATUS.md');
  assert.match(root, /refresh_from_run_state/);
  assert.match(root, /_merge_run_state_hud_summary|reapply_run_state_hud/);
  assert.match(root, /apply_bay_progress/);
  assert.match(root, /Last100RunState/);
  assert.match(root, /Expand \/ Inventory \/ Raid \/ Incident/);
  assert.match(host, /reapply_run_state_hud/);
  assert.match(host, /merge_into_hud/);
  assert.match(demoState, /Last100RunState\.apply_minigame_result/);
  // Food chips come from the run bag — presentation_food_bonus must not also bump chips.
  assert.doesNotMatch(demoState, /food \+= presentation_food_bonus/);
  assert.match(demoState, /merge_into_hud|session bag/);
  assert.match(runState, /next\["builtRoomIds"\]/);
  for (const rel of playFiles) {
    assert.match(read(rel), /Last100ScavengeDemoState\.record_finish/);
  }
  for (const rel of returnScripts) {
    assert.match(read(rel), /bunker_cutaway\.tscn/);
  }
  assert.match(launch, /EXPAND_LABEL := "Expand"/);
  assert.match(launch, /LOOT_LABEL := "Inventory"/);
  assert.doesNotMatch(launch, /LOOT_LABEL := "Loot"/);
  assert.match(launch, /INCIDENT_LABEL := "Incident"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(cutaway, /ExpandButton/);
  assert.match(cutaway, /LootButton/);
  assert.match(cutaway, /text = "Inventory"/);
  assert.doesNotMatch(cutaway, /text = "Loot"/);
  assert.match(cutaway, /IncidentButton/);
  assert.match(chrome, /text = "Attack"/);
  assert.match(chrome, /auto_translate_mode = 2/);
  assert.match(flow, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(flow, /"Defend bunker" if OS\.has_feature\("android"\) else "Attack"/);
  assert.match(status, /Continuous loop|refresh_from_run_state/);
  assert.match(status, /Expand \/ Inventory \/ Raid \/ Incident/);
  assert.match(status, /builtRoomIds/);
  assert.match(status, /appliedToKernel/);
});

test('phone bunker action column packs eight buttons in two columns', () => {
  const launch = read('scripts/scavenge_demo_launch.gd');
  const overlay = read('scripts/network_overlay.gd');
  const cutaway = read('scenes/bunker_cutaway.tscn');
  const expand = read('scripts/expand_bay.gd');
  const inventory = read('scripts/loot_inventory.gd');
  const props = read('scripts/bunker_props.gd');
  const root = read('scripts/presentation_root.gd');
  assert.match(launch, /_layout_phone_columns|_uses_phone_action_layout/);
  assert.match(launch, /ScrollContainer/);
  assert.match(launch, /PHONE_COL_WIDTH|per_col|columns = 2/);
  assert.match(launch, /EXPAND_LABEL := "Expand"/);
  assert.match(launch, /LOOT_LABEL := "Inventory"/);
  assert.match(launch, /INCIDENT_LABEL := "Incident"/);
  assert.match(launch, /AUTO_TRANSLATE_MODE_DISABLED/);
  assert.match(launch, /appliedToKernel false/);
  assert.match(launch, /FLOW_CHROME_RESERVE|safe_bottom/);
  assert.match(launch, /_ensure_action_buttons_live/);
  assert.match(overlay, /_layout_toggles/);
  assert.match(overlay, /has_feature\("mobile"\)|has_feature\("android"\)/);
  assert.match(expand, /_layout_for_viewport/);
  assert.match(expand, /TOUCH_ACTION_SIZE|custom_minimum_size = Vector2\(48, 64\)/);
  assert.match(inventory, /custom_minimum_size = Vector2\(48, 64\)/);
  assert.match(props, /_apply_standins_for_room/);
  assert.match(props, /_ensure_props|_ensure_looted_holder/);
  assert.match(root, /_apply_run_state_bay_progress\(\)/);
  for (const name of [
    'ScavengeButton',
    'PipePatchButton',
    'PowerBalanceButton',
    'RuinCrawlButton',
    'CacheCrackButton',
    'IncidentButton',
    'LootButton',
    'ExpandButton',
  ]) {
    assert.match(cutaway, new RegExp(`name="${name}"`));
  }
});

test('Attack Hold the ridge opens Raid Hold presentation combat mini-loop', () => {
  const attack = read('scenes/attack_interstitial.tscn');
  const attackScript = read('scripts/attack_interstitial.gd');
  const raidScene = read('scenes/raid_hold.tscn');
  const raidPlay = read('scripts/raid_hold_play.gd');
  const raidRules = read('scripts/raid_hold_rules.gd');
  const runState = read('scripts/run_state.gd');
  const props = read('scripts/bunker_props.gd');
  const root = read('scripts/presentation_root.gd');
  const status = read('PRESENTATION_STATUS.md');
  assert.match(attack, /text = "Hold the ridge"/);
  assert.match(attack, /method="open_raid_hold"/);
  assert.match(attackScript, /raid_hold\.tscn/);
  assert.match(attackScript, /func open_raid_hold\(\)/);
  assert.match(raidScene, /raid_hold_play\.gd/);
  assert.match(raidScene, /Place turret/);
  assert.match(raidScene, /Reinforce/);
  assert.match(raidScene, /Hold fire/);
  assert.match(raidScene, /Close — Bunker cutaway/);
  assert.match(raidPlay, /Last100RaidHoldRules/);
  assert.match(raidPlay, /Last100ScavengeDemoState\.record_finish/);
  assert.match(raidPlay, /user:\/\/raid_hold_input_log\.json/);
  assert.match(raidPlay, /bunker_cutaway\.tscn/);
  assert.match(raidPlay, /victory\.tscn/);
  assert.match(raidPlay, /game_over\.tscn/);
  assert.match(raidPlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(raidPlay, /Last100HostSidecarClient/);
  assert.match(raidPlay, /appliedToKernel true|last_applied_to_kernel/);
  assert.match(raidRules, /class_name Last100RaidHoldRules/);
  assert.match(raidRules, /raid-hold/);
  assert.match(raidRules, /"appliedToKernel": false/);
  assert.match(raidRules, /ammunition/);
  assert.match(raidRules, /spare-parts/);
  assert.match(runState, /func apply_raid_outcome/);
  assert.match(runState, /bunker_scar_level|bunkerScarLevel/);
  assert.match(runState, /apply_raid_outcome\(score,/);
  assert.match(props, /func attach_raid_scars/);
  assert.match(root, /_apply_raid_scar_fx|attach_raid_scars/);
  assert.match(root, /_play_attack_return_juice|play_bunker_return_attack/);
  assert.match(status, /Raid Hold demo/);
  assert.match(status, /minigame\.raid|minigame-reward|appliedToKernel.*true/i);
  assert.match(status, /bunkerScarLevel|attach_raid_scars|apply_raid_outcome/i);
  assert.doesNotMatch(raidPlay, /simulation\/kernel|createKernel|OS\.execute/);
  assert.doesNotMatch(raidRules, /simulation\/kernel|createKernel/);
});
