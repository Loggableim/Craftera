'use strict';

/**
 * Craftera SceneCompiler (AP-7.4 / MCP-07).
 *
 * Kompiliert eine einzelne Scene (engine/scene.js) zusammen mit ihren
 * Entities (engine/entity.js) in eine Godot-4-PackedScene (.tscn).
 *
 * Unterstützt:
 *   - Scene-Root-Typen (`scene.rootType` oder abgeleitet: Node3D / CanvasLayer / Node2D)
 *   - 2D-, 3D-, UI-, Physics- und Audio-Nodes (über `entity.nodeType` oder Components)
 *   - Parent-Hierarchie (`entity.parent` / `entity.parentId`, Default `.`)
 *   - 3D-Transforms (`Transform3D` / `Vector3`), 2D-Transforms (`Vector2`), Control-Layout
 *   - Inline-SubResources (`RectangleShape2D`, `CircleShape2D`, `BoxShape3D`,
 *     `SphereShape3D`, `BoxMesh`, `SphereMesh`, `PlaneMesh`, `StandardMaterial3D`)
 *   - Optionale `scriptPath` (`res://...`) ExtResources mit exaktem `load_steps`
 *
 * Verifikation (DoD): "Godot lädt Scene" — die kompilierte .tscn lässt sich
 * als Main-Scene eines Godot-Projekts headless laden (Exit 0, 0 Fehler).
 */

const fs = require('node:fs');
const path = require('node:path');

const NODE_2D_TYPES = new Set([
  'Node2D',
  'Sprite2D',
  'Camera2D',
  'CharacterBody2D',
  'StaticBody2D',
  'Area2D',
  'CollisionShape2D',
  'AudioStreamPlayer2D',
]);

const NODE_3D_TYPES = new Set([
  'Node3D',
  'Camera3D',
  'DirectionalLight3D',
  'OmniLight3D',
  'MeshInstance3D',
  'CharacterBody3D',
  'StaticBody3D',
  'Area3D',
  'CollisionShape3D',
  'AudioStreamPlayer3D',
]);

const UI_CONTROL_TYPES = new Set([
  'Control',
  'Panel',
  'ColorRect',
  'VBoxContainer',
  'HBoxContainer',
  'CenterContainer',
  'Button',
  'Label',
]);

const CONTAINER_CONTROL_TYPES = new Set([
  'VBoxContainer',
  'HBoxContainer',
  'CenterContainer',
]);

const OTHER_NODE_TYPES = new Set([
  'CanvasLayer',
  'AudioStreamPlayer',
  'Node',
]);

const SUPPORTED_NODE_TYPES = new Set([
  ...NODE_2D_TYPES,
  ...NODE_3D_TYPES,
  ...UI_CONTROL_TYPES,
  ...OTHER_NODE_TYPES,
]);

const CANONICAL_NODE_TYPES = new Map(
  [...SUPPORTED_NODE_TYPES].map((typeName) => [typeName.toLowerCase(), typeName])
);

const COMPONENT_TO_NODE_TYPE = {
  // 2D
  node2d: 'Node2D',
  node_2d: 'Node2D',
  sprite2d: 'Sprite2D',
  sprite_2d: 'Sprite2D',
  camera2d: 'Camera2D',
  camera_2d: 'Camera2D',
  characterbody2d: 'CharacterBody2D',
  character_body_2d: 'CharacterBody2D',
  character2d: 'CharacterBody2D',
  staticbody2d: 'StaticBody2D',
  static_body_2d: 'StaticBody2D',
  area2d: 'Area2D',
  area_2d: 'Area2D',
  collisionshape2d: 'CollisionShape2D',
  collision_shape_2d: 'CollisionShape2D',
  collider2d: 'CollisionShape2D',
  collision2d: 'CollisionShape2D',
  audiostreamplayer2d: 'AudioStreamPlayer2D',
  audio_stream_player_2d: 'AudioStreamPlayer2D',
  audio2d: 'AudioStreamPlayer2D',
  audio_2d: 'AudioStreamPlayer2D',

  // 3D
  node3d: 'Node3D',
  node_3d: 'Node3D',
  camera3d: 'Camera3D',
  camera_3d: 'Camera3D',
  directionallight3d: 'DirectionalLight3D',
  directional_light_3d: 'DirectionalLight3D',
  directional_light: 'DirectionalLight3D',
  sun_light: 'DirectionalLight3D',
  omnilight3d: 'OmniLight3D',
  omni_light_3d: 'OmniLight3D',
  omni_light: 'OmniLight3D',
  point_light: 'OmniLight3D',
  meshinstance3d: 'MeshInstance3D',
  mesh_instance_3d: 'MeshInstance3D',
  mesh3d: 'MeshInstance3D',
  mesh_3d: 'MeshInstance3D',
  mesh: 'MeshInstance3D',
  box_mesh: 'MeshInstance3D',
  sphere_mesh: 'MeshInstance3D',
  plane_mesh: 'MeshInstance3D',
  characterbody3d: 'CharacterBody3D',
  character_body_3d: 'CharacterBody3D',
  character3d: 'CharacterBody3D',
  staticbody3d: 'StaticBody3D',
  static_body_3d: 'StaticBody3D',
  area3d: 'Area3D',
  area_3d: 'Area3D',
  collisionshape3d: 'CollisionShape3D',
  collision_shape_3d: 'CollisionShape3D',
  collider3d: 'CollisionShape3D',
  collision3d: 'CollisionShape3D',
  audiostreamplayer3d: 'AudioStreamPlayer3D',
  audio_stream_player_3d: 'AudioStreamPlayer3D',
  audio3d: 'AudioStreamPlayer3D',
  audio_3d: 'AudioStreamPlayer3D',

  // UI & Audio
  canvaslayer: 'CanvasLayer',
  canvas_layer: 'CanvasLayer',
  control: 'Control',
  ui_control: 'Control',
  panel: 'Panel',
  ui_panel: 'Panel',
  colorrect: 'ColorRect',
  color_rect: 'ColorRect',
  vboxcontainer: 'VBoxContainer',
  vbox_container: 'VBoxContainer',
  vbox: 'VBoxContainer',
  hboxcontainer: 'HBoxContainer',
  hbox_container: 'HBoxContainer',
  hbox: 'HBoxContainer',
  centercontainer: 'CenterContainer',
  center_container: 'CenterContainer',
  button: 'Button',
  ui_button: 'Button',
  label: 'Label',
  ui_label: 'Label',
  audiostreamplayer: 'AudioStreamPlayer',
  audio_stream_player: 'AudioStreamPlayer',
  audio: 'AudioStreamPlayer',
};

const ANCHOR_PRESET_DEFAULTS = {
  1: { anchor_left: 1, anchor_right: 1 },
  2: { anchor_top: 1, anchor_bottom: 1 },
  3: { anchor_left: 1, anchor_top: 1, anchor_right: 1, anchor_bottom: 1 },
  4: { anchor_top: 0.5, anchor_bottom: 0.5 },
  5: { anchor_left: 0.5, anchor_right: 0.5 },
  6: { anchor_left: 1, anchor_top: 0.5, anchor_right: 1, anchor_bottom: 0.5 },
  7: { anchor_left: 0.5, anchor_top: 1, anchor_right: 0.5, anchor_bottom: 1 },
  8: { anchor_left: 0.5, anchor_top: 0.5, anchor_right: 0.5, anchor_bottom: 0.5 },
  9: { anchor_bottom: 1 },
  10: { anchor_right: 1 },
  11: { anchor_left: 1, anchor_right: 1, anchor_bottom: 1 },
  12: { anchor_top: 1, anchor_right: 1, anchor_bottom: 1 },
  13: { anchor_left: 0.5, anchor_right: 0.5, anchor_bottom: 1 },
  14: { anchor_top: 0.5, anchor_right: 1, anchor_bottom: 0.5 },
  15: { anchor_right: 1, anchor_bottom: 1 },
};

/** Embed each PNG once per scene so its texture needs no Godot editor import. */
function buildPngSpriteScript(assets) {
  const pngData = JSON.stringify(Object.fromEntries(assets));
  return [
    'extends Sprite2D',
    `const PNG_DATA := ${pngData}`,
    '@export var png_asset_id: String',
    'static var textures: Dictionary = {}',
    'func _ready() -> void:',
    '\tif not textures.has(png_asset_id):',
    '\t\tvar image := Image.new()',
    '\t\tif image.load_png_from_buffer(Marshalls.base64_to_raw(PNG_DATA[png_asset_id])) != OK:',
    '\t\t\tpush_error("Craftera: invalid PNG for asset " + png_asset_id)',
    '\t\t\treturn',
    '\t\ttextures[png_asset_id] = ImageTexture.create_from_image(image)',
    '\ttexture = textures[png_asset_id]',
  ].join('\n');
}

/**
 * Escaped einen String für Godot-Textformate (.tscn).
 */
function godotEscape(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Erzeugt einen gültigen Godot-Node-Namen aus einem Entity-Namen.
 */
function nodeNameFor(entity) {
  const name = (entity.name || 'Entity').replace(/[^A-Za-z0-9_]/g, '_');
  return name || 'Entity';
}

function sanitizeSegment(segment) {
  const cleaned = String(segment || '').replace(/[^A-Za-z0-9_]/g, '_');
  return cleaned || 'Entity';
}

function formatNum(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || Math.abs(n) < 1e-12) return '0';
  return String(Number(n.toFixed(6)));
}

function formatFloat(value) {
  const s = formatNum(value);
  return s.includes('.') ? s : `${s}.0`;
}

function numOr(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeNodeType(rawType) {
  if (typeof rawType !== 'string') return null;
  const trimmed = rawType.trim();
  if (!trimmed) return null;
  const canonical = CANONICAL_NODE_TYPES.get(trimmed.toLowerCase());
  if (canonical) return canonical;
  const normalizedKey = trimmed.toLowerCase().replace(/[-\s]+/g, '_');
  if (COMPONENT_TO_NODE_TYPE[normalizedKey]) return COMPONENT_TO_NODE_TYPE[normalizedKey];
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) return trimmed;
  return null;
}

function is3DNodeType(type) {
  return NODE_3D_TYPES.has(type) || /3D$/.test(type);
}

function is2DNodeType(type) {
  return NODE_2D_TYPES.has(type) || /2D$/.test(type);
}

function isControlNodeType(type) {
  return UI_CONTROL_TYPES.has(type) || /Container$/.test(type);
}

function isContainerNodeType(type) {
  return CONTAINER_CONTROL_TYPES.has(type) || /Container$/.test(type);
}

function normalizeResPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('res://')) return trimmed;
  return `res://${trimmed.replace(/^\/+/, '')}`;
}

/**
 * Parst eine Farbe (Hex, Array, Objekt oder Godot-Color-String) in `Color(r, g, b, a)`.
 */
function formatGodotColor(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^Color\s*\(/.test(trimmed)) return trimmed;
    const hexMatch = trimmed.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
    if (hexMatch) {
      const hex = hexMatch[1];
      let r;
      let g;
      let b;
      let a = 255;
      if (hex.length === 3 || hex.length === 4) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
        if (hex.length === 4) a = parseInt(hex[3] + hex[3], 16);
      } else {
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16);
      }
      return `Color(${formatNum(r / 255)}, ${formatNum(g / 255)}, ${formatNum(b / 255)}, ${formatNum(a / 255)})`;
    }
    return null;
  }
  if (Array.isArray(value) && value.length >= 3) {
    const r = numOr(value[0], 1);
    const g = numOr(value[1], 1);
    const b = numOr(value[2], 1);
    const a = value.length >= 4 ? numOr(value[3], 1) : 1;
    return `Color(${formatNum(r)}, ${formatNum(g)}, ${formatNum(b)}, ${formatNum(a)})`;
  }
  if (typeof value === 'object') {
    const r = numOr(value.r, 1);
    const g = numOr(value.g, 1);
    const b = numOr(value.b, 1);
    const a = value.a !== undefined ? numOr(value.a, 1) : 1;
    return `Color(${formatNum(r)}, ${formatNum(g)}, ${formatNum(b)}, ${formatNum(a)})`;
  }
  return null;
}

function parseVector2(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return [value, value];
  if (Array.isArray(value) && value.length >= 2) {
    return [numOr(value[0], fallback[0]), numOr(value[1], fallback[1])];
  }
  if (typeof value === 'object') {
    if (value.x !== undefined || value.y !== undefined) {
      return [numOr(value.x, fallback[0]), numOr(value.y, fallback[1])];
    }
    if (value.width !== undefined || value.height !== undefined || value.depth !== undefined) {
      return [numOr(value.width, fallback[0]), numOr(value.height ?? value.depth, fallback[1])];
    }
  }
  return fallback;
}

function parseVector3(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return [value, value, value];
  if (Array.isArray(value) && value.length >= 3) {
    return [numOr(value[0], fallback[0]), numOr(value[1], fallback[1]), numOr(value[2], fallback[2])];
  }
  if (typeof value === 'object') {
    if (value.x !== undefined || value.y !== undefined || value.z !== undefined) {
      return [numOr(value.x, fallback[0]), numOr(value.y, fallback[1]), numOr(value.z, fallback[2])];
    }
    if (value.width !== undefined || value.height !== undefined || value.depth !== undefined) {
      return [numOr(value.width, fallback[0]), numOr(value.height, fallback[1]), numOr(value.depth, fallback[2])];
    }
  }
  return fallback;
}

/**
 * Berechnet einen Godot-4 `Transform3D(...)`-Ausdruck aus Position, Euler-Rotation
 * (Godot YXZ-Konvention, Radiant) und Skalierung.
 */
function buildTransform3D(t = {}) {
  const ox = numOr(t.x, 0);
  const oy = numOr(t.y, 0);
  const oz = numOr(t.z, 0);

  const rx = numOr(t.rx ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.x : undefined), 0);
  const ry = numOr(t.ry ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.y : undefined), 0);
  const rz = numOr(t.rz ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.z : undefined), 0);

  const uniformScale = numOr(t.scale, 1);
  const sx = t.sx !== undefined ? numOr(t.sx, 1) : uniformScale;
  const sy = t.sy !== undefined ? numOr(t.sy, 1) : uniformScale;
  const sz = t.sz !== undefined ? numOr(t.sz, 1) : uniformScale;

  const cx = Math.cos(rx);
  const sxr = Math.sin(rx);
  const cy = Math.cos(ry);
  const syr = Math.sin(ry);
  const cz = Math.cos(rz);
  const szr = Math.sin(rz);

  // Basis R = Ry * Rx * Rz (Godot 4 default EULER_ORDER_YXZ), then B = R * diag(sx, sy, sz).
  const m00 = (cy * cz + syr * sxr * szr) * sx;
  const m01 = (-cy * szr + syr * sxr * cz) * sy;
  const m02 = (syr * cx) * sz;

  const m10 = (cx * szr) * sx;
  const m11 = (cx * cz) * sy;
  const m12 = (-sxr) * sz;

  const m20 = (-syr * cz + cy * sxr * szr) * sx;
  const m21 = (syr * szr + cy * sxr * cz) * sy;
  const m22 = (cy * cx) * sz;

  const values = [m00, m01, m02, m10, m11, m12, m20, m21, m22, ox, oy, oz].map(formatNum);
  return `Transform3D(${values.join(', ')})`;
}

/**
 * Sammelt effektive Node-Properties aus Components, `entity.props` und direkten Entity-Feldern.
 */
function collectEntityProps(entity) {
  const merged = {};
  for (const comp of entity.components || []) {
    if (comp && comp.props && typeof comp.props === 'object') {
      Object.assign(merged, comp.props);
    }
  }
  if (entity.props && typeof entity.props === 'object') {
    Object.assign(merged, entity.props);
  }
  const directKeys = [
    'text', 'color', 'anchors_preset', 'anchorsPreset',
    'anchor_left', 'anchor_top', 'anchor_right', 'anchor_bottom',
    'anchorLeft', 'anchorTop', 'anchorRight', 'anchorBottom',
    'layout_mode', 'layoutMode',
    'offset_left', 'offset_top', 'offset_right', 'offset_bottom',
    'offsetLeft', 'offsetTop', 'offsetRight', 'offsetBottom',
    'grow_horizontal', 'grow_vertical',
    'custom_minimum_size', 'customMinimumSize',
    'size_flags_horizontal', 'size_flags_vertical',
    'horizontal_alignment', 'vertical_alignment', 'autowrap_mode',
    'disabled', 'flat', 'toggle_mode',
    'visible', 'modulate', 'self_modulate', 'selfModulate', 'mouse_filter', 'z_index',
    'layer', 'follow_viewport_enabled',
    'shape', 'shapeType', 'mesh', 'meshType', 'primitive',
    'size', 'width', 'height', 'depth', 'radius', 'extents',
    'albedo_color', 'albedoColor', 'cast_shadow',
    'fov', 'near', 'far', 'current', 'projection',
    'light_color', 'lightColor', 'light_energy', 'lightEnergy',
    'shadow_enabled', 'shadowEnabled', 'omni_range', 'omniRange', 'omni_attenuation',
    'zoom', 'enabled', 'position_smoothing_enabled', 'position_smoothing_speed',
    'limit_left', 'limit_top', 'limit_right', 'limit_bottom',
    'collision_layer', 'collision_mask', 'monitoring', 'monitorable', 'one_way_collision',
    'volume_db', 'volumeDb', 'pitch_scale', 'pitchScale', 'autoplay', 'bus', 'max_distance', 'unit_size',
    'scriptPath', 'streamPath', 'texturePath',
  ];
  for (const key of directKeys) {
    if (entity[key] !== undefined) {
      merged[key] = entity[key];
    }
  }
  return merged;
}

/**
 * Bestimmt den Godot-Node-Typ einer Entity (explizit via `nodeType`, PNG-Sprite oder Component-Mapping).
 * Bewahrt 100% Abwärtskompatibilität: `{ type: 'sprite', props: { color } }` ohne PNG-Asset bleibt `Node2D`.
 */
function resolveEntityNodeType(entity, options = {}) {
  const { hasPngSprite = false, sceneRootType = null } = options;

  const explicit = normalizeNodeType(entity.nodeType || entity.godotType);
  if (explicit) return explicit;

  if (hasPngSprite) return 'Sprite2D';

  for (const comp of entity.components || []) {
    if (!comp) continue;
    const propNodeType = normalizeNodeType(comp.props?.nodeType);
    if (propNodeType) return propNodeType;

    const key = String(comp.type || '').trim().toLowerCase().replace(/[-\s]+/g, '_');
    if (!key) continue;

    // Legacy backwards compatibility: plain `sprite` component without PNG asset stays Node2D
    // unless a texturePath is explicitly provided.
    if (key === 'sprite') {
      if (comp.props?.texturePath) return 'Sprite2D';
      continue;
    }

    if (COMPONENT_TO_NODE_TYPE[key]) {
      return COMPONENT_TO_NODE_TYPE[key];
    }

    if (key === 'camera') {
      return sceneRootType === 'Node3D' ? 'Camera3D' : 'Camera2D';
    }
    if (key === 'collision' || key === 'collider') {
      const shapeVal = typeof comp.props?.shape === 'string'
        ? comp.props.shape
        : comp.props?.shape?.type || comp.props?.shapeType || '';
      if (/3d|box|sphere/i.test(shapeVal) && !/2d/i.test(shapeVal)) return 'CollisionShape3D';
      if (/2d|rect|circle/i.test(shapeVal)) return 'CollisionShape2D';
      return sceneRootType === 'Node3D' ? 'CollisionShape3D' : 'CollisionShape2D';
    }
    if (key === 'light') {
      return comp.props?.omni_range !== undefined || comp.props?.omniRange !== undefined
        ? 'OmniLight3D'
        : 'DirectionalLight3D';
    }
  }

  // Fallback based on explicit scene rootType or default Node2D.
  if (sceneRootType === 'Node3D') return 'Node3D';
  return 'Node2D';
}

/**
 * Ermittelt den Root-Typ einer Scene (`scene.rootType` oder abgeleitet aus den Entities).
 */
function inferSceneRootType(scene, entities, sprites) {
  const explicit = normalizeNodeType(scene.rootType);
  if (explicit) return explicit;

  let count2D = 0;
  let count3D = 0;
  let countUI = 0;

  for (const entity of entities) {
    const resolved = resolveEntityNodeType(entity, {
      hasPngSprite: sprites.has(entity),
      sceneRootType: null,
    });
    if (is3DNodeType(resolved)) {
      count3D += 1;
    } else if (isControlNodeType(resolved) || resolved === 'CanvasLayer') {
      countUI += 1;
    } else if (is2DNodeType(resolved)) {
      count2D += 1;
    }
  }

  if (count3D > 0 && count2D === 0) return 'Node3D';
  if (countUI > 0 && count2D === 0 && count3D === 0) return 'CanvasLayer';
  return 'Node2D';
}

/**
 * Stellt sicher, dass Parent-Entities vor ihren Children ausgegeben werden,
 * wobei die bestehende Reihenfolge (stabil) erhalten bleibt.
 */
function orderEntitiesByHierarchy(entities, scene) {
  if (entities.length <= 1) return entities;

  const byId = new Map();
  const byName = new Map();
  for (const entity of entities) {
    if (entity.entityId) byId.set(entity.entityId, entity);
    const name = nodeNameFor(entity);
    if (!byName.has(name)) byName.set(name, entity);
  }

  function findParentEntity(entity) {
    if (typeof entity.parent === 'string' && entity.parent.trim() && entity.parent.trim() !== '.') {
      const cleaned = entity.parent.trim().replace(/^\.\//, '');
      const segments = cleaned.split('/').filter(Boolean);
      if (segments.length > 0) {
        const directTarget = segments[segments.length - 1];
        if (byId.has(cleaned)) return byId.get(cleaned);
        if (byName.has(sanitizeSegment(directTarget))) {
          return byName.get(sanitizeSegment(directTarget));
        }
      }
      return null;
    }
    if (entity.parentId && entity.parentId !== scene.rootEntityId && byId.has(entity.parentId)) {
      return byId.get(entity.parentId);
    }
    return null;
  }

  const ordered = [];
  const visited = new Set();
  const visiting = new Set();

  function visit(entity) {
    if (visited.has(entity)) return;
    if (visiting.has(entity)) return;
    visiting.add(entity);
    const parent = findParentEntity(entity);
    if (parent && parent !== entity) {
      visit(parent);
    }
    visiting.delete(entity);
    visited.add(entity);
    ordered.push(entity);
  }

  for (const entity of entities) {
    visit(entity);
  }

  return ordered;
}

function buildShapeSubResource(nodeType, props, addSubResource) {
  const rawShape = props.shape;
  if (rawShape === null || rawShape === false) return null;

  const shapeObj = rawShape && typeof rawShape === 'object' ? rawShape : {};
  const shapeKindRaw = typeof rawShape === 'string'
    ? rawShape
    : (shapeObj.type || props.shapeType || props.primitive || '');
  const shapeKind = String(shapeKindRaw).trim().toLowerCase();

  if (nodeType === 'CollisionShape2D') {
    const isCircle = shapeKind === 'circleshape2d' || shapeKind === 'circle' ||
      (!shapeKind && (shapeObj.radius !== undefined || props.radius !== undefined));

    if (isCircle) {
      const radius = numOr(shapeObj.radius ?? props.radius, 16);
      return addSubResource('CircleShape2D', [`radius = ${formatFloat(radius)}`]);
    }

    let size;
    if (shapeObj.extents !== undefined || props.extents !== undefined) {
      const [ex, ey] = parseVector2(shapeObj.extents ?? props.extents, [16, 16]);
      size = [ex * 2, ey * 2];
    } else if (shapeObj.size !== undefined || props.size !== undefined) {
      size = parseVector2(shapeObj.size ?? props.size, [32, 32]);
    } else if (shapeObj.width !== undefined || shapeObj.height !== undefined || props.width !== undefined || props.height !== undefined) {
      size = [numOr(shapeObj.width ?? props.width, 32), numOr(shapeObj.height ?? props.height, 32)];
    } else {
      size = [32, 32];
    }
    return addSubResource('RectangleShape2D', [`size = Vector2(${formatNum(size[0])}, ${formatNum(size[1])})`]);
  }

  if (nodeType === 'CollisionShape3D') {
    const isSphere = shapeKind === 'sphereshape3d' || shapeKind === 'sphere' ||
      (!shapeKind && (shapeObj.radius !== undefined || props.radius !== undefined));

    if (isSphere) {
      const radius = numOr(shapeObj.radius ?? props.radius, 0.5);
      return addSubResource('SphereShape3D', [`radius = ${formatFloat(radius)}`]);
    }

    let size;
    if (shapeObj.size !== undefined || props.size !== undefined) {
      size = parseVector3(shapeObj.size ?? props.size, [1, 1, 1]);
    } else if (
      shapeObj.width !== undefined || shapeObj.height !== undefined || shapeObj.depth !== undefined ||
      props.width !== undefined || props.height !== undefined || props.depth !== undefined
    ) {
      size = [
        numOr(shapeObj.width ?? props.width, 1),
        numOr(shapeObj.height ?? props.height, 1),
        numOr(shapeObj.depth ?? props.depth, 1),
      ];
    } else {
      size = [1, 1, 1];
    }
    return addSubResource('BoxShape3D', [`size = Vector3(${formatNum(size[0])}, ${formatNum(size[1])}, ${formatNum(size[2])})`]);
  }

  return null;
}

function buildMeshSubResource(entity, props, addSubResource) {
  const rawMesh = props.mesh;
  if (rawMesh === null || rawMesh === false) return null;

  const meshObj = rawMesh && typeof rawMesh === 'object' ? rawMesh : {};
  let meshKindRaw = typeof rawMesh === 'string'
    ? rawMesh
    : (meshObj.type || props.meshType || props.primitive || '');

  if (!meshKindRaw) {
    const compTypes = (entity.components || []).map((c) => String(c?.type || '').toLowerCase());
    if (compTypes.includes('sphere_mesh') || compTypes.includes('spheremesh')) meshKindRaw = 'SphereMesh';
    else if (compTypes.includes('plane_mesh') || compTypes.includes('planemesh')) meshKindRaw = 'PlaneMesh';
    else meshKindRaw = 'BoxMesh';
  }

  const meshKind = String(meshKindRaw).trim().toLowerCase();

  if (meshKind === 'spheremesh' || meshKind === 'sphere') {
    const radius = numOr(meshObj.radius ?? props.radius, 0.5);
    const height = numOr(meshObj.height ?? props.height, radius * 2);
    const body = [
      `radius = ${formatFloat(radius)}`,
      `height = ${formatFloat(height)}`,
    ];
    if (meshObj.radial_segments !== undefined) {
      body.push(`radial_segments = ${Math.trunc(numOr(meshObj.radial_segments, 64))}`);
    }
    if (meshObj.rings !== undefined) {
      body.push(`rings = ${Math.trunc(numOr(meshObj.rings, 32))}`);
    }
    return addSubResource('SphereMesh', body);
  }

  if (meshKind === 'planemesh' || meshKind === 'plane' || meshKind === 'quad') {
    let size;
    if (meshObj.size !== undefined || props.size !== undefined) {
      size = parseVector2(meshObj.size ?? props.size, [2, 2]);
    } else if (meshObj.width !== undefined || meshObj.depth !== undefined || props.width !== undefined || props.depth !== undefined) {
      size = [numOr(meshObj.width ?? props.width, 2), numOr(meshObj.depth ?? props.depth, 2)];
    } else {
      size = [2, 2];
    }
    const body = [`size = Vector2(${formatNum(size[0])}, ${formatNum(size[1])})`];
    if (meshObj.subdivide_width !== undefined) {
      body.push(`subdivide_width = ${Math.trunc(numOr(meshObj.subdivide_width, 0))}`);
    }
    if (meshObj.subdivide_depth !== undefined) {
      body.push(`subdivide_depth = ${Math.trunc(numOr(meshObj.subdivide_depth, 0))}`);
    }
    return addSubResource('PlaneMesh', body);
  }

  // Default: BoxMesh
  let size;
  if (meshObj.size !== undefined || props.size !== undefined) {
    size = parseVector3(meshObj.size ?? props.size, [1, 1, 1]);
  } else if (
    meshObj.width !== undefined || meshObj.height !== undefined || meshObj.depth !== undefined ||
    props.width !== undefined || props.height !== undefined || props.depth !== undefined
  ) {
    size = [
      numOr(meshObj.width ?? props.width, 1),
      numOr(meshObj.height ?? props.height, 1),
      numOr(meshObj.depth ?? props.depth, 1),
    ];
  } else {
    size = [1, 1, 1];
  }
  return addSubResource('BoxMesh', [`size = Vector3(${formatNum(size[0])}, ${formatNum(size[1])}, ${formatNum(size[2])})`]);
}

function appendAudioProps(nodeLines, props, addExtResource, nodeType) {
  const streamPath = normalizeResPath(props.streamPath);
  if (streamPath) {
    const extId = addExtResource('AudioStream', streamPath);
    nodeLines.push(`stream = ExtResource("${extId}")`);
  }
  const volumeDb = props.volume_db ?? props.volumeDb;
  if (volumeDb !== undefined) nodeLines.push(`volume_db = ${formatNum(volumeDb)}`);
  const pitchScale = props.pitch_scale ?? props.pitchScale;
  if (pitchScale !== undefined) nodeLines.push(`pitch_scale = ${formatNum(pitchScale)}`);
  if (props.autoplay !== undefined) nodeLines.push(`autoplay = ${Boolean(props.autoplay)}`);
  if (typeof props.bus === 'string' && props.bus.trim()) {
    nodeLines.push(`bus = &"${godotEscape(props.bus.trim())}"`);
  }
  if (nodeType === 'AudioStreamPlayer2D' || nodeType === 'AudioStreamPlayer3D') {
    if (props.max_distance !== undefined) nodeLines.push(`max_distance = ${formatNum(props.max_distance)}`);
  }
  if (nodeType === 'AudioStreamPlayer3D' && props.unit_size !== undefined) {
    nodeLines.push(`unit_size = ${formatNum(props.unit_size)}`);
  }
}

/**
 * Kompiliert eine Scene in den Inhalt einer Godot-PackedScene (.tscn).
 * @param {object} scene - Scene-Objekt (sceneId, name, rootType?, rootName?, scriptPath?).
 * @param {object} project - GameProject (für Entities/Components/Assets).
 * @returns {string} .tscn-Inhalt.
 */
function compileScene(scene, project) {
  if (!scene || !scene.sceneId) {
    throw new Error('SceneCompiler.compileScene: Scene benötigt eine sceneId');
  }
  if (!project || !Array.isArray(project.entities)) {
    throw new Error('SceneCompiler.compileScene: GameProject benötigt ein entities-Array');
  }

  const rawEntities = project.entities.filter((e) => e.sceneId === scene.sceneId);
  const entities = orderEntitiesByHierarchy(rawEntities, scene);

  const pngAssets = new Map(
    (project.assets || [])
      .filter((asset) => typeof asset.data === 'string' && /\.png$/i.test(asset.name))
      .map((asset) => [asset.assetId, asset.data])
  );
  const sprites = new Map();
  const textures = new Map();
  const explicitScriptSprites = new Set();
  for (const entity of entities) {
    const component = (entity.components || []).find((item) => String(item.type).toLowerCase() === 'sprite');
    const assetId = component?.props?.assetId;
    if (assetId && pngAssets.has(assetId)) {
      const entityProps = collectEntityProps(entity);
      if (normalizeResPath(entityProps.scriptPath)) {
        explicitScriptSprites.add(entity);
      } else {
        sprites.set(entity, assetId);
        textures.set(assetId, pngAssets.get(assetId));
      }
    }
  }

  const rootType = inferSceneRootType(scene, entities, sprites);
  const rootName = scene.rootName ? nodeNameFor({ name: scene.rootName }) : 'Root';

  const extResources = [];
  const extResourceMap = new Map(); // `${type}::${path}` -> id
  let extCounter = 0;

  function addExtResource(type, resPath, preferredId) {
    const key = `${type}::${resPath}`;
    if (extResourceMap.has(key)) return extResourceMap.get(key);
    extCounter += 1;
    const baseSlug = path.basename(resPath, path.extname(resPath)).replace(/[^A-Za-z0-9_]/g, '_') || 'res';
    const id = preferredId || `${extCounter}_${baseSlug}`;
    extResourceMap.set(key, id);
    extResources.push({ type, path: resPath, id });
    return id;
  }

  const subResources = [];
  let subCounter = 0;

  function addSubResource(type, bodyLines, preferredId) {
    subCounter += 1;
    const id = preferredId || `${type}_${subCounter}`;
    subResources.push({ type, id, bodyLines });
    return id;
  }

  // Root script attachment:
  // - Explicit scene.scriptPath / scene.rootScriptPath always wins.
  // - Default Node2D scenes keep res://scripts/root.gd ("1_root") for 100% backwards compatibility.
  // - Non-Node2D root types (Node3D, CanvasLayer, Control, ...) omit root.gd unless explicitly provided,
  //   because ProjectBuilder writes `extends Node2D` into res://scripts/root.gd.
  let rootScriptId = null;
  const explicitRootScript = normalizeResPath(scene.scriptPath || scene.rootScriptPath);
  if (explicitRootScript) {
    rootScriptId = addExtResource('Script', explicitRootScript, '1_root');
  } else if (rootType === 'Node2D' && scene.attachRootScript !== false) {
    rootScriptId = addExtResource('Script', 'res://scripts/root.gd', '1_root');
  }

  if (sprites.size) {
    addSubResource(
      'GDScript',
      [`script/source = ${JSON.stringify(buildPngSpriteScript(textures))}`],
      'GDScript_png_sprite'
    );
  }

  // Track compiled node paths and types for parent resolution and Control layout_mode.
  const entityPathById = new Map();
  const entityPathByName = new Map();
  const nodeTypeByPath = new Map();
  nodeTypeByPath.set('.', rootType);

  function resolveParentPath(entity) {
    if (typeof entity.parent === 'string' && entity.parent.trim()) {
      const trimmed = entity.parent.trim();
      if (trimmed === '.' || trimmed === rootName) return '.';
      const withoutDot = trimmed.replace(/^\.\//, '');
      if (withoutDot.includes('/')) {
        return withoutDot.split('/').filter(Boolean).map(sanitizeSegment).join('/');
      }
      if (entityPathById.has(withoutDot)) {
        return entityPathById.get(withoutDot);
      }
      const seg = sanitizeSegment(withoutDot);
      if (entityPathByName.has(seg)) {
        return entityPathByName.get(seg);
      }
      return seg;
    }

    if (entity.parentId && entity.parentId !== scene.rootEntityId) {
      if (entityPathById.has(entity.parentId)) {
        return entityPathById.get(entity.parentId);
      }
    }

    return '.';
  }

  const nodeBlocks = [];

  // Root node block.
  const rootLines = [`[node name="${godotEscape(rootName)}" type="${godotEscape(rootType)}"]`];
  if (rootScriptId) {
    rootLines.push(`script = ExtResource("${rootScriptId}")`);
  }
  if (rootType === 'Control' && scene.props && typeof scene.props === 'object') {
    if (scene.props.anchors_preset !== undefined) {
      rootLines.push(`layout_mode = ${numOr(scene.props.layout_mode, 3)}`);
      rootLines.push(`anchors_preset = ${Math.trunc(numOr(scene.props.anchors_preset, 15))}`);
    }
  }
  nodeBlocks.push(rootLines);

  // Entity node blocks.
  for (const entity of entities) {
    const t = entity.transform || { x: 0, y: 0, scale: 1, rotation: 0 };
    const spriteAssetId = sprites.get(entity);
    const props = collectEntityProps(entity);
    const nodeType = resolveEntityNodeType(entity, {
      hasPngSprite: Boolean(spriteAssetId) || explicitScriptSprites.has(entity),
      sceneRootType: rootType,
    });

    const nodeName = nodeNameFor(entity);
    const parentPath = resolveParentPath(entity);
    const fullPath = parentPath === '.' ? nodeName : `${parentPath}/${nodeName}`;
    const parentType = nodeTypeByPath.get(parentPath) || rootType;

    if (entity.entityId) entityPathById.set(entity.entityId, fullPath);
    if (!entityPathByName.has(nodeName)) entityPathByName.set(nodeName, fullPath);
    nodeTypeByPath.set(fullPath, nodeType);

    const nodeLines = [
      `[node name="${godotEscape(nodeName)}" type="${godotEscape(nodeType)}" parent="${godotEscape(parentPath)}"]`,
    ];

    // 1. Transform / Layout by node category.
    if (is3DNodeType(nodeType)) {
      const ox = numOr(t.x, 0);
      const oy = numOr(t.y, 0);
      const oz = numOr(t.z, 0);
      const rx = numOr(t.rx ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.x : undefined), 0);
      const ry = numOr(t.ry ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.y : undefined), 0);
      const rz = numOr(t.rz ?? (typeof t.rotation === 'object' && t.rotation ? t.rotation.z : undefined), 0);
      const uniformScale = numOr(t.scale, 1);
      const sx = t.sx !== undefined ? numOr(t.sx, 1) : uniformScale;
      const sy = t.sy !== undefined ? numOr(t.sy, 1) : uniformScale;
      const sz = t.sz !== undefined ? numOr(t.sz, 1) : uniformScale;

      const hasBasisTransform = rx !== 0 || ry !== 0 || rz !== 0 || sx !== 1 || sy !== 1 || sz !== 1;
      if (hasBasisTransform) {
        nodeLines.push(`transform = ${buildTransform3D(t)}`);
      } else {
        nodeLines.push(`position = Vector3(${formatNum(ox)}, ${formatNum(oy)}, ${formatNum(oz)})`);
      }

      if (props.visible !== undefined) nodeLines.push(`visible = ${Boolean(props.visible)}`);
    } else if (is2DNodeType(nodeType)) {
      nodeLines.push(`position = Vector2(${Number(t.x) || 0}, ${Number(t.y) || 0})`);
      const rot = Number(t.rotation) || Number(t.rz) || 0;
      if (rot) {
        nodeLines.push(`${spriteAssetId ? 'rotation_degrees' : 'rotation'} = ${rot}`);
      }
      const hasCustomScale = t.sx !== undefined || t.sy !== undefined;
      if (hasCustomScale) {
        const sx = numOr(t.sx, numOr(t.scale, 1));
        const sy = numOr(t.sy, numOr(t.scale, 1));
        if (sx !== 1 || sy !== 1) {
          nodeLines.push(`scale = Vector2(${formatNum(sx)}, ${formatNum(sy)})`);
        }
      } else if (Number(t.scale) && Number(t.scale) !== 1) {
        nodeLines.push(`scale = Vector2(${Number(t.scale)}, ${Number(t.scale)})`);
      }
      if (props.z_index !== undefined) nodeLines.push(`z_index = ${Math.trunc(numOr(props.z_index, 0))}`);
      if (props.visible !== undefined) nodeLines.push(`visible = ${Boolean(props.visible)}`);
    } else if (isControlNodeType(nodeType)) {
      const anchorsPreset = props.anchors_preset ?? props.anchorsPreset;
      const offsetLeft = props.offset_left ?? props.offsetLeft;
      const offsetTop = props.offset_top ?? props.offsetTop;
      const offsetRight = props.offset_right ?? props.offsetRight;
      const offsetBottom = props.offset_bottom ?? props.offsetBottom;
      const hasExplicitOffset =
        offsetLeft !== undefined || offsetTop !== undefined ||
        offsetRight !== undefined || offsetBottom !== undefined;
      const explicitLayoutMode = props.layout_mode ?? props.layoutMode;
      const parentIsContainer = isContainerNodeType(parentType);
      const parentIsControl = isControlNodeType(parentType);

      if (explicitLayoutMode !== undefined) {
        nodeLines.push(`layout_mode = ${Math.trunc(numOr(explicitLayoutMode, 0))}`);
      } else if (anchorsPreset !== undefined) {
        const defaultMode = parentIsContainer ? 2 : (parentIsControl ? 1 : 3);
        nodeLines.push(`layout_mode = ${defaultMode}`);
      } else if (hasExplicitOffset && !parentIsContainer) {
        nodeLines.push('layout_mode = 0');
      } else if (parentIsContainer) {
        nodeLines.push('layout_mode = 2');
      }

      if (anchorsPreset !== undefined) {
        const presetInt = Math.trunc(numOr(anchorsPreset, 0));
        nodeLines.push(`anchors_preset = ${presetInt}`);
        const defaults = ANCHOR_PRESET_DEFAULTS[presetInt] || {};
        const anchorLeft = props.anchor_left ?? props.anchorLeft ?? defaults.anchor_left;
        const anchorTop = props.anchor_top ?? props.anchorTop ?? defaults.anchor_top;
        const anchorRight = props.anchor_right ?? props.anchorRight ?? defaults.anchor_right;
        const anchorBottom = props.anchor_bottom ?? props.anchorBottom ?? defaults.anchor_bottom;
        if (anchorLeft !== undefined) nodeLines.push(`anchor_left = ${formatFloat(anchorLeft)}`);
        if (anchorTop !== undefined) nodeLines.push(`anchor_top = ${formatFloat(anchorTop)}`);
        if (anchorRight !== undefined) nodeLines.push(`anchor_right = ${formatFloat(anchorRight)}`);
        if (anchorBottom !== undefined) nodeLines.push(`anchor_bottom = ${formatFloat(anchorBottom)}`);
      } else {
        const anchorLeft = props.anchor_left ?? props.anchorLeft;
        const anchorTop = props.anchor_top ?? props.anchorTop;
        const anchorRight = props.anchor_right ?? props.anchorRight;
        const anchorBottom = props.anchor_bottom ?? props.anchorBottom;
        if (anchorLeft !== undefined) nodeLines.push(`anchor_left = ${formatFloat(anchorLeft)}`);
        if (anchorTop !== undefined) nodeLines.push(`anchor_top = ${formatFloat(anchorTop)}`);
        if (anchorRight !== undefined) nodeLines.push(`anchor_right = ${formatFloat(anchorRight)}`);
        if (anchorBottom !== undefined) nodeLines.push(`anchor_bottom = ${formatFloat(anchorBottom)}`);
      }

      if (offsetLeft !== undefined) nodeLines.push(`offset_left = ${formatFloat(offsetLeft)}`);
      if (offsetTop !== undefined) nodeLines.push(`offset_top = ${formatFloat(offsetTop)}`);
      if (offsetRight !== undefined) nodeLines.push(`offset_right = ${formatFloat(offsetRight)}`);
      if (offsetBottom !== undefined) nodeLines.push(`offset_bottom = ${formatFloat(offsetBottom)}`);

      if (props.grow_horizontal !== undefined) {
        nodeLines.push(`grow_horizontal = ${Math.trunc(numOr(props.grow_horizontal, 1))}`);
      }
      if (props.grow_vertical !== undefined) {
        nodeLines.push(`grow_vertical = ${Math.trunc(numOr(props.grow_vertical, 1))}`);
      }
      const minSize = props.custom_minimum_size ?? props.customMinimumSize;
      if (minSize !== undefined) {
        const [mw, mh] = parseVector2(minSize, [0, 0]);
        nodeLines.push(`custom_minimum_size = Vector2(${formatNum(mw)}, ${formatNum(mh)})`);
      }
      if (props.size_flags_horizontal !== undefined) {
        nodeLines.push(`size_flags_horizontal = ${Math.trunc(numOr(props.size_flags_horizontal, 1))}`);
      }
      if (props.size_flags_vertical !== undefined) {
        nodeLines.push(`size_flags_vertical = ${Math.trunc(numOr(props.size_flags_vertical, 1))}`);
      }
      if (props.mouse_filter !== undefined) {
        nodeLines.push(`mouse_filter = ${Math.trunc(numOr(props.mouse_filter, 0))}`);
      }
      if (props.visible !== undefined) nodeLines.push(`visible = ${Boolean(props.visible)}`);
    } else if (nodeType === 'CanvasLayer') {
      if (props.layer !== undefined) nodeLines.push(`layer = ${Math.trunc(numOr(props.layer, 1))}`);
      if (props.visible !== undefined) nodeLines.push(`visible = ${Boolean(props.visible)}`);
      if (props.follow_viewport_enabled !== undefined) {
        nodeLines.push(`follow_viewport_enabled = ${Boolean(props.follow_viewport_enabled)}`);
      }
    }

    // Common color modulation for 2D & Control nodes.
    if (is2DNodeType(nodeType) || isControlNodeType(nodeType)) {
      const modulate = formatGodotColor(props.modulate);
      if (modulate) nodeLines.push(`modulate = ${modulate}`);
      const selfModulate = formatGodotColor(props.self_modulate ?? props.selfModulate);
      if (selfModulate) nodeLines.push(`self_modulate = ${selfModulate}`);
    }

    // 2. Node-specific properties & inline sub_resources.
    if (nodeType === 'CollisionShape2D' || nodeType === 'CollisionShape3D') {
      const shapeId = buildShapeSubResource(nodeType, props, addSubResource);
      if (shapeId) {
        nodeLines.push(`shape = SubResource("${shapeId}")`);
      }
      if (props.disabled !== undefined) nodeLines.push(`disabled = ${Boolean(props.disabled)}`);
      if (nodeType === 'CollisionShape2D' && props.one_way_collision !== undefined) {
        nodeLines.push(`one_way_collision = ${Boolean(props.one_way_collision)}`);
      }
    } else if (nodeType === 'MeshInstance3D') {
      const meshId = buildMeshSubResource(entity, props, addSubResource);
      if (meshId) {
        nodeLines.push(`mesh = SubResource("${meshId}")`);
      }
      const albedo = formatGodotColor(props.albedo_color ?? props.albedoColor ?? props.color);
      if (albedo) {
        const matId = addSubResource('StandardMaterial3D', [`albedo_color = ${albedo}`]);
        nodeLines.push(`surface_material_override/0 = SubResource("${matId}")`);
      }
      if (props.cast_shadow !== undefined) {
        nodeLines.push(`cast_shadow = ${Math.trunc(numOr(props.cast_shadow, 1))}`);
      }
    } else if (nodeType === 'Camera3D') {
      if (props.fov !== undefined) nodeLines.push(`fov = ${formatFloat(props.fov)}`);
      if (props.near !== undefined) nodeLines.push(`near = ${formatFloat(props.near)}`);
      if (props.far !== undefined) nodeLines.push(`far = ${formatFloat(props.far)}`);
      if (props.current !== undefined) nodeLines.push(`current = ${Boolean(props.current)}`);
      if (props.projection !== undefined) nodeLines.push(`projection = ${Math.trunc(numOr(props.projection, 0))}`);
      if (props.size !== undefined) nodeLines.push(`size = ${formatFloat(props.size)}`);
    } else if (nodeType === 'Camera2D') {
      if (props.zoom !== undefined) {
        const [zx, zy] = parseVector2(props.zoom, [1, 1]);
        nodeLines.push(`zoom = Vector2(${formatNum(zx)}, ${formatNum(zy)})`);
      }
      if (props.enabled !== undefined) nodeLines.push(`enabled = ${Boolean(props.enabled)}`);
      if (props.position_smoothing_enabled !== undefined) {
        nodeLines.push(`position_smoothing_enabled = ${Boolean(props.position_smoothing_enabled)}`);
      }
      if (props.position_smoothing_speed !== undefined) {
        nodeLines.push(`position_smoothing_speed = ${formatFloat(props.position_smoothing_speed)}`);
      }
      for (const lim of ['limit_left', 'limit_top', 'limit_right', 'limit_bottom']) {
        if (props[lim] !== undefined) nodeLines.push(`${lim} = ${Math.trunc(numOr(props[lim], 0))}`);
      }
    } else if (nodeType === 'DirectionalLight3D' || nodeType === 'OmniLight3D') {
      const lightColor = formatGodotColor(props.light_color ?? props.lightColor ?? props.color);
      if (lightColor) nodeLines.push(`light_color = ${lightColor}`);
      const lightEnergy = props.light_energy ?? props.lightEnergy;
      if (lightEnergy !== undefined) nodeLines.push(`light_energy = ${formatFloat(lightEnergy)}`);
      const shadowEnabled = props.shadow_enabled ?? props.shadowEnabled;
      if (shadowEnabled !== undefined) nodeLines.push(`shadow_enabled = ${Boolean(shadowEnabled)}`);
      if (nodeType === 'OmniLight3D') {
        const omniRange = props.omni_range ?? props.omniRange;
        if (omniRange !== undefined) nodeLines.push(`omni_range = ${formatFloat(omniRange)}`);
        if (props.omni_attenuation !== undefined) {
          nodeLines.push(`omni_attenuation = ${formatFloat(props.omni_attenuation)}`);
        }
      }
    } else if (nodeType === 'ColorRect') {
      const colorVal = formatGodotColor(props.color);
      if (colorVal) nodeLines.push(`color = ${colorVal}`);
    } else if (nodeType === 'Label') {
      if (props.text !== undefined) nodeLines.push(`text = "${godotEscape(props.text)}"`);
      if (props.horizontal_alignment !== undefined) {
        nodeLines.push(`horizontal_alignment = ${Math.trunc(numOr(props.horizontal_alignment, 0))}`);
      }
      if (props.vertical_alignment !== undefined) {
        nodeLines.push(`vertical_alignment = ${Math.trunc(numOr(props.vertical_alignment, 0))}`);
      }
      if (props.autowrap_mode !== undefined) {
        nodeLines.push(`autowrap_mode = ${Math.trunc(numOr(props.autowrap_mode, 0))}`);
      }
    } else if (nodeType === 'Button') {
      if (props.text !== undefined) nodeLines.push(`text = "${godotEscape(props.text)}"`);
      if (props.disabled !== undefined) nodeLines.push(`disabled = ${Boolean(props.disabled)}`);
      if (props.flat !== undefined) nodeLines.push(`flat = ${Boolean(props.flat)}`);
      if (props.toggle_mode !== undefined) nodeLines.push(`toggle_mode = ${Boolean(props.toggle_mode)}`);
    } else if (
      nodeType === 'AudioStreamPlayer' ||
      nodeType === 'AudioStreamPlayer2D' ||
      nodeType === 'AudioStreamPlayer3D'
    ) {
      appendAudioProps(nodeLines, props, addExtResource, nodeType);
    } else if (nodeType === 'Sprite2D') {
      const texturePath = normalizeResPath(props.texturePath);
      if (texturePath) {
        const texId = addExtResource('Texture2D', texturePath);
        nodeLines.push(`texture = ExtResource("${texId}")`);
      }
    }

    // Physics / Area common flags.
    if (
      nodeType === 'CharacterBody2D' || nodeType === 'StaticBody2D' || nodeType === 'Area2D' ||
      nodeType === 'CharacterBody3D' || nodeType === 'StaticBody3D' || nodeType === 'Area3D'
    ) {
      if (props.collision_layer !== undefined) {
        nodeLines.push(`collision_layer = ${Math.trunc(numOr(props.collision_layer, 1))}`);
      }
      if (props.collision_mask !== undefined) {
        nodeLines.push(`collision_mask = ${Math.trunc(numOr(props.collision_mask, 1))}`);
      }
      if (nodeType === 'Area2D' || nodeType === 'Area3D') {
        if (props.monitoring !== undefined) nodeLines.push(`monitoring = ${Boolean(props.monitoring)}`);
        if (props.monitorable !== undefined) nodeLines.push(`monitorable = ${Boolean(props.monitorable)}`);
      }
    }

    // 3. Script attachment: explicit `scriptPath` takes precedence; otherwise keep legacy PNG sprite script.
    const scriptPath = normalizeResPath(props.scriptPath);
    if (scriptPath) {
      const scriptId = addExtResource('Script', scriptPath);
      nodeLines.push(`script = ExtResource("${scriptId}")`);
    } else if (spriteAssetId) {
      nodeLines.push('script = SubResource("GDScript_png_sprite")');
      nodeLines.push(`png_asset_id = "${godotEscape(spriteAssetId)}"`);
    }

    nodeBlocks.push(nodeLines);
  }

  // Assemble final .tscn document with accurate load_steps.
  const loadSteps = extResources.length + subResources.length + 1;
  const lines = [];
  if (loadSteps > 1) {
    lines.push(`[gd_scene load_steps=${loadSteps} format=3]`);
  } else {
    lines.push('[gd_scene format=3]');
  }
  lines.push('');

  if (extResources.length > 0) {
    for (const ext of extResources) {
      lines.push(`[ext_resource type="${godotEscape(ext.type)}" path="${godotEscape(ext.path)}" id="${godotEscape(ext.id)}"]`);
    }
    lines.push('');
  }

  for (const sub of subResources) {
    lines.push(`[sub_resource type="${godotEscape(sub.type)}" id="${godotEscape(sub.id)}"]`);
    for (const bodyLine of sub.bodyLines) {
      lines.push(bodyLine);
    }
    lines.push('');
  }

  for (const block of nodeBlocks) {
    for (const line of block) {
      lines.push(line);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Kompiliert eine Scene und schreibt sie als .tscn-Datei.
 * @param {object} scene - Scene-Objekt.
 * @param {object} project - GameProject.
 * @param {string} outputPath - Zielpfad der .tscn-Datei.
 * @returns {string} Absoluter Pfad der geschriebenen Datei.
 */
function compileSceneToFile(scene, project, outputPath) {
  const content = compileScene(scene, project);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, content, 'utf8');
  return path.resolve(outputPath);
}

module.exports = {
  SceneCompiler: { compileScene, compileSceneToFile },
  compileScene,
  compileSceneToFile,
  godotEscape,
  nodeNameFor,
  SUPPORTED_NODE_TYPES,
  inferSceneRootType,
  resolveEntityNodeType,
  buildTransform3D,
  formatGodotColor,
};
