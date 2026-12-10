'use strict';

/**
 * Craftera MCP Interactive Playtest Scripting & Multi-Seed Balancing Loop Tools (MCP-18).
 *
 * Exposes two generic, game-agnostic QA & balancing tools:
 *   1. godot_play_script  — runs a declarative interactive playtest sequence inside
 *                           real Godot 4 (wait_frames, wait_seconds, press_key,
 *                           click_button, call_method, assert_node, capture) with
 *                           filmstrip PNG verification and structured diagnostics.
 *   2. sim_balance_sweep  — runs deterministic multi-seed Monte-Carlo balance sweeps
 *                           on Craftera's simulation kernel via hostContract, with
 *                           Min/Median/Mean/Max aggregates and SHA-256 reportDigest.
 *
 * Pure Node.js >= 18 CommonJS, zero external npm dependencies.
 */

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { toolTextResult } = require('../protocol.js');
const {
  detectGodotBinary,
  resolveGodotDir,
  resolveScenePath,
  readMainSceneFromProjectGodot,
  parseGodotDiagnostics,
  readPngMetadata,
} = require('./godotTools.js');
const defaultKernelModule = require('../../simulation/kernel/index.js');
const {
  createKernelHost: defaultCreateKernelHost,
} = require('../../simulation/hosts/godot/hostContract.js');

const PLAYTEST_TOOL_NAMES = Object.freeze(['godot_play_script', 'sim_balance_sweep']);

const DEFAULT_PLAYTEST_TIMEOUT_MS = 45000;
const DEFAULT_VIEWPORT_WIDTH = 1280;
const DEFAULT_VIEWPORT_HEIGHT = 720;
const DEFAULT_HOLD_FRAMES = 2;
const MAX_PLAYTEST_ACTIONS = 500;
const MAX_WAIT_FRAMES = 6000;
const MAX_WAIT_SECONDS = 60;

const MAX_SWEEP_SEEDS = 100;
const MAX_SWEEP_TICKS = 5000;
const DEFAULT_SWEEP_SEED_COUNT = 5;
const DEFAULT_SWEEP_START_SEED = 1;

const SUPPORTED_PLAYTEST_ACTIONS = Object.freeze([
  'wait_frames',
  'wait_seconds',
  'press_key',
  'click_button',
  'call_method',
  'assert_node',
  'capture',
]);

const DEFAULT_SWEEP_METRICS = Object.freeze([
  'tick',
  'entityCount',
  'journalLength',
  'resourceTotals',
]);

const SUPPORTED_SWEEP_METRICS = Object.freeze([
  'tick',
  'entityCount',
  'journalLength',
  'resourceTotals',
  'randomDrawCount',
  'lastRandomValue',
  'healthTotals',
  'needTotals',
]);

const SAFE_CAPTURE_NAME_RE = /^[A-Za-z0-9._-]+$/;

const GODOT_KEYCODES = Object.freeze({
  // Letters A-Z (ASCII 65..90)
  a: 65, b: 66, c: 67, d: 68, e: 69, f: 70, g: 71, h: 72,
  i: 73, j: 74, k: 75, l: 76, m: 77, n: 78, o: 79, p: 80,
  q: 81, r: 82, s: 83, t: 84, u: 85, v: 86, w: 87, x: 88,
  y: 89, z: 90,
  // Digits 0-9 (ASCII 48..57)
  '0': 48, '1': 49, '2': 50, '3': 51, '4': 52,
  '5': 53, '6': 54, '7': 55, '8': 56, '9': 57,
  // Whitespace & control keys
  space: 32,
  spacebar: 32,
  escape: 4194305,
  esc: 4194305,
  tab: 4194306,
  backtab: 4194307,
  backspace: 4194308,
  enter: 4194309,
  return: 4194309,
  kpenter: 4194310,
  insert: 4194311,
  ins: 4194311,
  delete: 4194312,
  del: 4194312,
  pause: 4194313,
  home: 4194317,
  end: 4194318,
  left: 4194319,
  arrowleft: 4194319,
  up: 4194320,
  arrowup: 4194320,
  right: 4194321,
  arrowright: 4194321,
  down: 4194322,
  arrowdown: 4194322,
  pageup: 4194323,
  pgup: 4194323,
  pagedown: 4194324,
  pgdn: 4194324,
  shift: 4194325,
  shiftleft: 4194325,
  control: 4194326,
  ctrl: 4194326,
  ctrlleft: 4194326,
  meta: 4194327,
  alt: 4194328,
  altleft: 4194328,
  // Function keys F1-F12
  f1: 4194332,
  f2: 4194333,
  f3: 4194334,
  f4: 4194335,
  f5: 4194336,
  f6: 4194337,
  f7: 4194338,
  f8: 4194339,
  f9: 4194340,
  f10: 4194341,
  f11: 4194342,
  f12: 4194343,
  // Common punctuation
  plus: 43,
  comma: 44,
  minus: 45,
  period: 46,
  slash: 47,
  semicolon: 59,
  equal: 61,
  equals: 61,
  bracketleft: 91,
  backslash: 92,
  bracketright: 93,
  quoteleft: 96,
  grave: 96,
});

function createCodedError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isExistingFile(filePath) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isWithinRoot(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  const cmpTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const cmpRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  if (cmpTarget === cmpRoot) {
    return true;
  }
  const prefix = cmpRoot.endsWith(path.sep) ? cmpRoot : cmpRoot + path.sep;
  return cmpTarget.startsWith(prefix);
}

function normalizeInt(value, fallback, min, max) {
  if (value === undefined || value === null) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.trunc(num);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

function normalizeNumber(value) {
  return Object.is(value, -0) ? 0 : value;
}

function compareKeys(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function requireGodotBinary(overrideBin) {
  const binaryPath = detectGodotBinary(overrideBin);
  if (!binaryPath) {
    throw createCodedError(
      'Godot binary not found. Set GODOT_BIN, install Godot under %USERPROFILE%\\craftera-tools\\godot\\, or add godot to PATH.',
      'GODOT_NOT_FOUND'
    );
  }
  return binaryPath;
}

function resolveTargetScene(godotDir, scenePath) {
  if (typeof scenePath === 'string' && scenePath.trim()) {
    return resolveScenePath(godotDir, scenePath);
  }
  const mainScene = readMainSceneFromProjectGodot(godotDir);
  if (!mainScene) {
    throw createCodedError(
      `No scenePath provided and application/run/main_scene is not set in "${path.join(godotDir, 'project.godot')}".`,
      'MAIN_SCENE_NOT_FOUND'
    );
  }
  return resolveScenePath(godotDir, mainScene);
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function safeRemoveDir(dirPath) {
  if (!dirPath) return;
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup of temp directory.
  }
}

/**
 * Resolves a human-readable key name (e.g. 'Space', 'W', 'Enter', 'Escape')
 * to its Godot 4 Key enum integer, or 0 to let GDScript fall back to
 * OS.find_keycode_from_string().
 */
function resolveKeycode(key) {
  if (typeof key !== 'string') {
    return 0;
  }
  const trimmed = key.trim();
  if (!trimmed) {
    return 0;
  }
  const normalized = trimmed
    .replace(/^KEY_/i, '')
    .replace(/[\s_-]+/g, '')
    .toLowerCase();
  if (Object.hasOwn(GODOT_KEYCODES, normalized)) {
    return GODOT_KEYCODES[normalized];
  }
  return 0;
}

/**
 * Spawns a child process with timeout and captures stdout/stderr.
 */
function runProcess(binary, args, options = {}) {
  const timeoutMs = normalizeInt(options.timeoutMs, DEFAULT_PLAYTEST_TIMEOUT_MS, 500, 600000);
  const start = Date.now();

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let killTimer = null;

    let child;
    try {
      child = spawn(binary, args, {
        cwd: options.cwd,
        env: options.env || process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: options.windowsHide !== false,
      });
    } catch (err) {
      resolve({
        exitCode: null,
        signal: null,
        stdout: '',
        stderr: '',
        timedOut: false,
        durationMs: Date.now() - start,
        spawnError: err,
      });
      return;
    }

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({
        ...payload,
        durationMs: Date.now() - start,
      });
    };

    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill();
      } catch {
        // Ignore kill failures.
      }
      killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore force kill failures.
        }
      }, 1500);
    }, timeoutMs);

    child.on('error', (err) => {
      finish({
        exitCode: null,
        signal: null,
        stdout,
        stderr,
        timedOut,
        spawnError: err,
      });
    });

    child.on('close', (code, signal) => {
      finish({
        exitCode: code,
        signal: signal || null,
        stdout,
        stderr,
        timedOut,
        spawnError: null,
      });
    });
  });
}

/**
 * Validates and normalizes the declarative playtest action array.
 */
function normalizePlaytestActions(rawActions, outputDirInput) {
  if (!Array.isArray(rawActions)) {
    throw createCodedError('actions must be an array of playtest action objects.', 'INVALID_PARAMS');
  }
  if (rawActions.length > MAX_PLAYTEST_ACTIONS) {
    throw createCodedError(
      `actions exceeds maximum length (${MAX_PLAYTEST_ACTIONS}).`,
      'INVALID_PARAMS'
    );
  }

  let hasCapture = false;
  for (let i = 0; i < rawActions.length; i += 1) {
    const item = rawActions[i];
    if (!isPlainObject(item) || typeof item.action !== 'string' || !item.action.trim()) {
      throw createCodedError(
        `actions[${i}] must be a plain object with a non-empty "action" string.`,
        'INVALID_PARAMS'
      );
    }
    if (item.action.trim() === 'capture') {
      hasCapture = true;
    }
  }

  let effectiveOutputDir = null;
  if (typeof outputDirInput === 'string' && outputDirInput.trim()) {
    effectiveOutputDir = path.resolve(outputDirInput.trim());
  } else if (hasCapture) {
    const unique = `${Date.now()}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    effectiveOutputDir = path.join(os.tmpdir(), `craftera-playtest-${unique}`);
  }

  const normalized = [];
  const plannedCaptures = new Map();

  for (let i = 0; i < rawActions.length; i += 1) {
    const item = rawActions[i];
    const action = item.action.trim();

    switch (action) {
      case 'wait_frames': {
        const count = item.count === undefined ? 1 : item.count;
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count > MAX_WAIT_FRAMES) {
          throw createCodedError(
            `actions[${i}].count must be an integer between 0 and ${MAX_WAIT_FRAMES}.`,
            'INVALID_PARAMS'
          );
        }
        normalized.push({ action: 'wait_frames', count });
        break;
      }

      case 'wait_seconds': {
        const seconds = item.seconds === undefined ? 0.1 : item.seconds;
        if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > MAX_WAIT_SECONDS) {
          throw createCodedError(
            `actions[${i}].seconds must be a finite number between 0 and ${MAX_WAIT_SECONDS}.`,
            'INVALID_PARAMS'
          );
        }
        normalized.push({ action: 'wait_seconds', seconds });
        break;
      }

      case 'press_key': {
        if (typeof item.key !== 'string' || !item.key.trim()) {
          throw createCodedError(
            `actions[${i}].key must be a non-empty key name string.`,
            'INVALID_PARAMS'
          );
        }
        const key = item.key.trim();
        const holdFrames = item.holdFrames === undefined ? DEFAULT_HOLD_FRAMES : item.holdFrames;
        if (
          typeof holdFrames !== 'number' ||
          !Number.isSafeInteger(holdFrames) ||
          holdFrames < 0 ||
          holdFrames > 600
        ) {
          throw createCodedError(
            `actions[${i}].holdFrames must be an integer between 0 and 600.`,
            'INVALID_PARAMS'
          );
        }
        normalized.push({
          action: 'press_key',
          key,
          keycode: resolveKeycode(key),
          holdFrames,
          shift: item.shift === true,
          ctrl: item.ctrl === true,
          alt: item.alt === true,
        });
        break;
      }

      case 'click_button': {
        if (typeof item.nodePath !== 'string' || !item.nodePath.trim()) {
          throw createCodedError(
            `actions[${i}].nodePath must be a non-empty NodePath string.`,
            'INVALID_PARAMS'
          );
        }
        normalized.push({
          action: 'click_button',
          nodePath: item.nodePath.trim(),
        });
        break;
      }

      case 'call_method': {
        const nodePath =
          item.nodePath === undefined ? '.' : typeof item.nodePath === 'string' ? item.nodePath.trim() : '';
        if (!nodePath) {
          throw createCodedError(
            `actions[${i}].nodePath must be a non-empty NodePath string.`,
            'INVALID_PARAMS'
          );
        }
        if (typeof item.method !== 'string' || !item.method.trim()) {
          throw createCodedError(
            `actions[${i}].method must be a non-empty method name string.`,
            'INVALID_PARAMS'
          );
        }
        const methodArgs = item.args === undefined ? [] : item.args;
        if (!Array.isArray(methodArgs)) {
          throw createCodedError(
            `actions[${i}].args must be an array when provided.`,
            'INVALID_PARAMS'
          );
        }
        normalized.push({
          action: 'call_method',
          nodePath,
          method: item.method.trim(),
          args: methodArgs,
        });
        break;
      }

      case 'assert_node': {
        if (typeof item.nodePath !== 'string' || !item.nodePath.trim()) {
          throw createCodedError(
            `actions[${i}].nodePath must be a non-empty NodePath string.`,
            'INVALID_PARAMS'
          );
        }
        if (item.exists !== undefined && typeof item.exists !== 'boolean') {
          throw createCodedError(
            `actions[${i}].exists must be a boolean when provided.`,
            'INVALID_PARAMS'
          );
        }
        if (item.property !== undefined && (typeof item.property !== 'string' || !item.property.trim())) {
          throw createCodedError(
            `actions[${i}].property must be a non-empty string when provided.`,
            'INVALID_PARAMS'
          );
        }
        if (item.contains !== undefined && typeof item.contains !== 'string') {
          throw createCodedError(
            `actions[${i}].contains must be a string when provided.`,
            'INVALID_PARAMS'
          );
        }

        const entry = {
          action: 'assert_node',
          nodePath: item.nodePath.trim(),
          exists: item.exists !== false,
        };
        if (item.property !== undefined) {
          entry.property = item.property.trim();
        }
        if (Object.hasOwn(item, 'equals')) {
          entry.equals = item.equals;
        }
        if (Object.hasOwn(item, 'notEquals')) {
          entry.notEquals = item.notEquals;
        }
        if (Object.hasOwn(item, 'contains')) {
          entry.contains = item.contains;
        }
        normalized.push(entry);
        break;
      }

      case 'capture': {
        if (typeof item.name !== 'string' || !item.name.trim()) {
          throw createCodedError(
            `actions[${i}].name must be a non-empty screenshot name.`,
            'INVALID_PARAMS'
          );
        }
        const rawName = item.name.trim();
        if (
          rawName === '.' ||
          rawName === '..' ||
          rawName.includes('..') ||
          !SAFE_CAPTURE_NAME_RE.test(rawName)
        ) {
          throw createCodedError(
            `actions[${i}].name "${rawName}" contains invalid filename characters (allowed: A-Z, a-z, 0-9, ., _, -).`,
            'INVALID_CAPTURE_NAME'
          );
        }
        const fileName = rawName.toLowerCase().endsWith('.png') ? rawName : `${rawName}.png`;
        const absPath = path.resolve(effectiveOutputDir, fileName);
        if (!isWithinRoot(absPath, effectiveOutputDir)) {
          throw createCodedError(
            `actions[${i}].name "${rawName}" escapes outputDir.`,
            'INVALID_CAPTURE_NAME'
          );
        }
        plannedCaptures.set(rawName, absPath);
        normalized.push({
          action: 'capture',
          name: rawName,
          outputPath: absPath.replace(/\\/g, '/'),
        });
        break;
      }

      default:
        throw createCodedError(
          `actions[${i}].action "${action}" is not supported. Supported actions: ${SUPPORTED_PLAYTEST_ACTIONS.join(', ')}.`,
          'INVALID_ACTION'
        );
    }
  }

  return {
    actions: normalized,
    hasCapture,
    outputDir: effectiveOutputDir,
    plannedCaptures,
  };
}

/**
 * Generates the temporary Godot 4 SceneTree runner GDScript for `godot_play_script`.
 */
function buildPlaytestRunnerScript({ planPath, reportPath }) {
  const gdPlanPath = planPath.replace(/\\/g, '/');
  const gdReportPath = reportPath.replace(/\\/g, '/');

  return [
    'extends SceneTree',
    '',
    `const PLAN_PATH: String = ${JSON.stringify(gdPlanPath)}`,
    `const REPORT_PATH: String = ${JSON.stringify(gdReportPath)}`,
    '',
    'func _initialize() -> void:',
    '\t_run()',
    '',
    'func _resolve_node(root: Node, raw_path: String) -> Node:',
    '\tvar cleaned: String = raw_path.strip_edges()',
    '\tif cleaned == "" or cleaned == ".":',
    '\t\treturn root',
    '\twhile cleaned.begins_with("./"):',
    '\t\tcleaned = cleaned.substr(2)',
    '\tif cleaned == "":',
    '\t\treturn root',
    '\treturn root.get_node_or_null(NodePath(cleaned))',
    '',
    'func _has_property(obj: Object, prop_name: String) -> bool:',
    '\tfor prop in obj.get_property_list():',
    '\t\tif str(prop.get("name", "")) == prop_name:',
    '\t\t\treturn true',
    '\treturn false',
    '',
    'func _to_json_safe(val: Variant) -> Variant:',
    '\tvar t: int = typeof(val)',
    '\tif t == TYPE_NIL or t == TYPE_BOOL or t == TYPE_INT or t == TYPE_FLOAT or t == TYPE_STRING:',
    '\t\treturn val',
    '\tif t == TYPE_STRING_NAME or t == TYPE_NODE_PATH:',
    '\t\treturn str(val)',
    '\tif t == TYPE_ARRAY:',
    '\t\tvar out_arr: Array = []',
    '\t\tfor item in val:',
    '\t\t\tout_arr.append(_to_json_safe(item))',
    '\t\treturn out_arr',
    '\tif t == TYPE_DICTIONARY:',
    '\t\tvar out_dict: Dictionary = {}',
    '\t\tfor k in val.keys():',
    '\t\t\tout_dict[str(k)] = _to_json_safe(val[k])',
    '\t\treturn out_dict',
    '\treturn str(val)',
    '',
    'func _values_equal(actual: Variant, expected: Variant) -> bool:',
    '\tvar te: int = typeof(expected)',
    '\tvar ta: int = typeof(actual)',
    '\tif te == TYPE_NIL:',
    '\t\treturn ta == TYPE_NIL',
    '\tif te == TYPE_BOOL:',
    '\t\treturn ta == TYPE_BOOL and bool(actual) == bool(expected)',
    '\tif te == TYPE_INT or te == TYPE_FLOAT:',
    '\t\tif ta != TYPE_INT and ta != TYPE_FLOAT:',
    '\t\t\treturn false',
    '\t\treturn is_equal_approx(float(actual), float(expected))',
    '\tif te == TYPE_STRING:',
    '\t\tif ta == TYPE_STRING or ta == TYPE_STRING_NAME or ta == TYPE_NODE_PATH:',
    '\t\t\treturn str(actual) == str(expected)',
    '\t\treturn false',
    '\tif te == TYPE_ARRAY and ta == TYPE_ARRAY:',
    '\t\tvar a_arr: Array = actual',
    '\t\tvar e_arr: Array = expected',
    '\t\tif a_arr.size() != e_arr.size():',
    '\t\t\treturn false',
    '\t\tfor idx in range(a_arr.size()):',
    '\t\t\tif not _values_equal(a_arr[idx], e_arr[idx]):',
    '\t\t\t\treturn false',
    '\t\treturn true',
    '\tif te == TYPE_DICTIONARY and ta == TYPE_DICTIONARY:',
    '\t\tvar a_dict: Dictionary = actual',
    '\t\tvar e_dict: Dictionary = expected',
    '\t\tif a_dict.size() != e_dict.size():',
    '\t\t\treturn false',
    '\t\tfor k in e_dict.keys():',
    '\t\t\tif not a_dict.has(k):',
    '\t\t\t\treturn false',
    '\t\t\tif not _values_equal(a_dict[k], e_dict[k]):',
    '\t\t\t\treturn false',
    '\t\treturn true',
    '\treturn actual == expected',
    '',
    'func _make_error(step_idx: int, err_type: String, msg: String) -> Dictionary:',
    '\treturn {',
    '\t\t"severity": "error",',
    '\t\t"type": err_type,',
    '\t\t"stepIndex": step_idx,',
    '\t\t"message": msg,',
    '\t\t"location": null,',
    '\t\t"file": null,',
    '\t\t"line": null,',
    '\t\t"source": "playtest",',
    '\t}',
    '',
    'func _write_report(report: Dictionary) -> void:',
    '\tvar report_json: String = JSON.stringify(report)',
    '\tvar out_file: FileAccess = FileAccess.open(REPORT_PATH, FileAccess.WRITE)',
    '\tif out_file != null:',
    '\t\tout_file.store_string(report_json)',
    '\t\tout_file.close()',
    '\tprint("CRAFTERA_PLAYSCRIPT_RESULT " + report_json)',
    '',
    'func _run() -> void:',
    '\tvar assertions: Array = []',
    '\tvar captures: Array = []',
    '\tvar errors: Array = []',
    '\tvar steps_completed: int = 0',
    '\tvar failed: bool = false',
    '',
    '\tvar raw_plan: String = FileAccess.get_file_as_string(PLAN_PATH)',
    '\tvar parsed_plan: Variant = JSON.parse_string(raw_plan)',
    '\tif typeof(parsed_plan) != TYPE_DICTIONARY:',
    '\t\terrors.append(_make_error(-1, "PLAN_LOAD_FAILED", "Failed to load playtest plan JSON."))',
    '\t\t_write_report({"ok": false, "scenePath": "", "stepsCompleted": 0, "stepsTotal": 0, "assertions": assertions, "captures": captures, "errors": errors})',
    '\t\tquit(1)',
    '\t\treturn',
    '',
    '\tvar plan: Dictionary = parsed_plan',
    '\tvar scene_path: String = str(plan.get("scenePath", ""))',
    '\tvar actions: Array = plan.get("actions", [])',
    '',
    '\tvar packed: Resource = load(scene_path)',
    '\tif packed == null or not (packed is PackedScene):',
    '\t\terrors.append(_make_error(-1, "SCENE_LOAD_FAILED", "Failed to load PackedScene: %s" % scene_path))',
    '\t\t_write_report({"ok": false, "scenePath": scene_path, "stepsCompleted": 0, "stepsTotal": actions.size(), "assertions": assertions, "captures": captures, "errors": errors})',
    '\t\tquit(1)',
    '\t\treturn',
    '',
    '\tvar instance: Node = (packed as PackedScene).instantiate()',
    '\tif instance == null:',
    '\t\terrors.append(_make_error(-1, "SCENE_INSTANTIATE_FAILED", "Failed to instantiate PackedScene: %s" % scene_path))',
    '\t\t_write_report({"ok": false, "scenePath": scene_path, "stepsCompleted": 0, "stepsTotal": actions.size(), "assertions": assertions, "captures": captures, "errors": errors})',
    '\t\tquit(1)',
    '\t\treturn',
    '',
    '\tget_root().add_child(instance)',
    '\tcurrent_scene = instance',
    '',
    '\tfor step_idx in range(actions.size()):',
    '\t\tvar step: Dictionary = actions[step_idx]',
    '\t\tvar action_name: String = str(step.get("action", ""))',
    '',
    '\t\tif action_name == "wait_frames":',
    '\t\t\tvar count: int = int(step.get("count", 1))',
    '\t\t\tfor _f in range(count):',
    '\t\t\t\tawait process_frame',
    '',
    '\t\telif action_name == "wait_seconds":',
    '\t\t\tvar secs: float = float(step.get("seconds", 0.1))',
    '\t\t\tif secs > 0.0:',
    '\t\t\t\tawait create_timer(secs).timeout',
    '',
    '\t\telif action_name == "press_key":',
    '\t\t\tvar key_name: String = str(step.get("key", ""))',
    '\t\t\tvar kc: int = int(step.get("keycode", 0))',
    '\t\t\tif kc == 0 and key_name != "":',
    '\t\t\t\tkc = int(OS.find_keycode_from_string(key_name))',
    '\t\t\tif kc == 0:',
    '\t\t\t\terrors.append(_make_error(step_idx, "PRESS_KEY_INVALID", "press_key failed at step %d: unknown key \'%s\'" % [step_idx, key_name]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tvar hold_frames: int = int(step.get("holdFrames", 2))',
    '\t\t\tvar ev_down: InputEventKey = InputEventKey.new()',
    '\t\t\tev_down.keycode = kc',
    '\t\t\tev_down.physical_keycode = kc',
    '\t\t\tev_down.key_label = kc',
    '\t\t\tev_down.pressed = true',
    '\t\t\tev_down.echo = false',
    '\t\t\tif kc >= 32 and kc <= 126:',
    '\t\t\t\tev_down.unicode = kc',
    '\t\t\tev_down.shift_pressed = bool(step.get("shift", false))',
    '\t\t\tev_down.ctrl_pressed = bool(step.get("ctrl", false))',
    '\t\t\tev_down.alt_pressed = bool(step.get("alt", false))',
    '\t\t\tInput.parse_input_event(ev_down)',
    '\t\t\tInput.flush_buffered_events()',
    '\t\t\tfor _h in range(hold_frames):',
    '\t\t\t\tawait process_frame',
    '\t\t\tvar ev_up: InputEventKey = InputEventKey.new()',
    '\t\t\tev_up.keycode = kc',
    '\t\t\tev_up.physical_keycode = kc',
    '\t\t\tev_up.key_label = kc',
    '\t\t\tev_up.pressed = false',
    '\t\t\tev_up.echo = false',
    '\t\t\tev_up.shift_pressed = bool(step.get("shift", false))',
    '\t\t\tev_up.ctrl_pressed = bool(step.get("ctrl", false))',
    '\t\t\tev_up.alt_pressed = bool(step.get("alt", false))',
    '\t\t\tInput.parse_input_event(ev_up)',
    '\t\t\tInput.flush_buffered_events()',
    '',
    '\t\telif action_name == "click_button":',
    '\t\t\tvar btn_path: String = str(step.get("nodePath", ""))',
    '\t\t\tvar btn_node: Node = _resolve_node(instance, btn_path)',
    '\t\t\tif btn_node == null:',
    '\t\t\t\terrors.append(_make_error(step_idx, "BUTTON_NOT_FOUND", "click_button failed at step %d: node not found at \'%s\'" % [step_idx, btn_path]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tif not (btn_node is BaseButton):',
    '\t\t\t\terrors.append(_make_error(step_idx, "NOT_A_BUTTON", "click_button failed at step %d: node \'%s\' is %s, expected BaseButton" % [step_idx, btn_path, btn_node.get_class()]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tvar btn: BaseButton = btn_node as BaseButton',
    '\t\t\tif btn.disabled:',
    '\t\t\t\terrors.append(_make_error(step_idx, "BUTTON_DISABLED", "click_button failed at step %d: button \'%s\' is disabled" % [step_idx, btn_path]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tif btn.toggle_mode:',
    '\t\t\t\tbtn.button_pressed = not btn.button_pressed',
    '\t\t\tbtn.pressed.emit()',
    '',
    '\t\telif action_name == "call_method":',
    '\t\t\tvar call_path: String = str(step.get("nodePath", "."))',
    '\t\t\tvar method_name: String = str(step.get("method", ""))',
    '\t\t\tvar method_args: Array = step.get("args", [])',
    '\t\t\tvar call_node: Node = _resolve_node(instance, call_path)',
    '\t\t\tif call_node == null:',
    '\t\t\t\terrors.append(_make_error(step_idx, "NODE_NOT_FOUND", "call_method failed at step %d: node not found at \'%s\'" % [step_idx, call_path]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tif not call_node.has_method(method_name):',
    '\t\t\t\terrors.append(_make_error(step_idx, "METHOD_NOT_FOUND", "call_method failed at step %d: node \'%s\' (%s) has no method \'%s\'" % [step_idx, call_path, call_node.get_class(), method_name]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tcall_node.callv(StringName(method_name), method_args)',
    '',
    '\t\telif action_name == "assert_node":',
    '\t\t\tvar assert_path: String = str(step.get("nodePath", "."))',
    '\t\t\tvar expect_exists: bool = bool(step.get("exists", true))',
    '\t\t\tvar has_prop: bool = step.has("property") and str(step.get("property", "")) != ""',
    '\t\t\tvar prop_name: String = str(step.get("property", "")) if has_prop else ""',
    '\t\t\tvar has_equals: bool = step.has("equals")',
    '\t\t\tvar has_not_equals: bool = step.has("notEquals")',
    '\t\t\tvar has_contains: bool = step.has("contains")',
    '\t\t\tvar target_node: Node = _resolve_node(instance, assert_path)',
    '\t\t\tvar passed: bool = true',
    '\t\t\tvar actual_val: Variant = null',
    '\t\t\tvar expected_val: Variant = step.get("equals", null) if has_equals else null',
    '\t\t\tvar msg: String = ""',
    '\t\t\tif not expect_exists:',
    '\t\t\t\tpassed = (target_node == null)',
    '\t\t\t\tactual_val = target_node != null',
    '\t\t\t\texpected_val = false',
    '\t\t\t\tif passed:',
    '\t\t\t\t\tmsg = "assert_node passed: node \'%s\' does not exist" % assert_path',
    '\t\t\t\telse:',
    '\t\t\t\t\tmsg = "assert_node failed at step %d: expected node \'%s\' not to exist, but found %s" % [step_idx, assert_path, target_node.get_class()]',
    '\t\t\telif target_node == null:',
    '\t\t\t\tpassed = false',
    '\t\t\t\tmsg = "assert_node failed at step %d: node not found at \'%s\'" % [step_idx, assert_path]',
    '\t\t\telif not has_prop:',
    '\t\t\t\tpassed = true',
    '\t\t\t\tactual_val = target_node.get_class()',
    '\t\t\t\texpected_val = true',
    '\t\t\t\tmsg = "assert_node passed: node \'%s\' exists (%s)" % [assert_path, target_node.get_class()]',
    '\t\t\telif not _has_property(target_node, prop_name):',
    '\t\t\t\tpassed = false',
    '\t\t\t\tmsg = "assert_node failed at step %d: node \'%s\' (%s) has no property \'%s\'" % [step_idx, assert_path, target_node.get_class(), prop_name]',
    '\t\t\telse:',
    '\t\t\t\tactual_val = target_node.get(prop_name)',
    '\t\t\t\tvar failures: Array = []',
    '\t\t\t\tif has_equals:',
    '\t\t\t\t\tif not _values_equal(actual_val, step["equals"]):',
    '\t\t\t\t\t\tfailures.append("expected %s, got %s" % [JSON.stringify(_to_json_safe(step["equals"])), JSON.stringify(_to_json_safe(actual_val))])',
    '\t\t\t\tif has_not_equals:',
    '\t\t\t\t\tif _values_equal(actual_val, step["notEquals"]):',
    '\t\t\t\t\t\tfailures.append("expected value != %s" % JSON.stringify(_to_json_safe(step["notEquals"])))',
    '\t\t\t\tif has_contains:',
    '\t\t\t\t\tvar needle: String = str(step["contains"])',
    '\t\t\t\t\tif not str(actual_val).contains(needle):',
    '\t\t\t\t\t\tfailures.append("expected %s to contain %s" % [JSON.stringify(str(actual_val)), JSON.stringify(needle)])',
    '\t\t\t\tif not has_equals and not has_not_equals and not has_contains:',
    '\t\t\t\t\tif actual_val == null:',
    '\t\t\t\t\t\tfailures.append("expected non-null property value")',
    '\t\t\t\tif failures.size() > 0:',
    '\t\t\t\t\tpassed = false',
    '\t\t\t\t\tmsg = "assert_node failed at step %d: \'%s\'.%s %s" % [step_idx, assert_path, prop_name, "; ".join(failures)]',
    '\t\t\t\telse:',
    '\t\t\t\t\tpassed = true',
    '\t\t\t\t\tmsg = "assert_node passed: \'%s\'.%s == %s" % [assert_path, prop_name, JSON.stringify(_to_json_safe(actual_val))]',
    '\t\t\tassertions.append({',
    '\t\t\t\t"stepIndex": step_idx,',
    '\t\t\t\t"nodePath": assert_path,',
    '\t\t\t\t"property": prop_name if has_prop else null,',
    '\t\t\t\t"expected": _to_json_safe(expected_val),',
    '\t\t\t\t"actual": _to_json_safe(actual_val),',
    '\t\t\t\t"passed": passed,',
    '\t\t\t\t"message": msg,',
    '\t\t\t})',
    '\t\t\tif not passed:',
    '\t\t\t\terrors.append(_make_error(step_idx, "ASSERTION_FAILED", msg))',
    '\t\t\t\tfailed = true',
    '',
    '\t\telif action_name == "capture":',
    '\t\t\tvar cap_name: String = str(step.get("name", ""))',
    '\t\t\tvar out_path: String = str(step.get("outputPath", ""))',
    '\t\t\tawait RenderingServer.frame_post_draw',
    '\t\t\tvar viewport_tex: ViewportTexture = get_root().get_texture()',
    '\t\t\tif viewport_tex == null:',
    '\t\t\t\terrors.append(_make_error(step_idx, "CAPTURE_FAILED", "capture \'%s\' failed at step %d: viewport texture unavailable" % [cap_name, step_idx]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tvar image: Image = viewport_tex.get_image()',
    '\t\t\tif image == null:',
    '\t\t\t\terrors.append(_make_error(step_idx, "CAPTURE_FAILED", "capture \'%s\' failed at step %d: viewport image is null" % [cap_name, step_idx]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tvar save_err: int = image.save_png(out_path)',
    '\t\t\tif save_err != OK:',
    '\t\t\t\terrors.append(_make_error(step_idx, "CAPTURE_FAILED", "capture \'%s\' failed at step %d: save_png error %d" % [cap_name, step_idx, save_err]))',
    '\t\t\t\tfailed = true',
    '\t\t\t\tbreak',
    '\t\t\tcaptures.append({',
    '\t\t\t\t"name": cap_name,',
    '\t\t\t\t"path": out_path,',
    '\t\t\t\t"width": image.get_width(),',
    '\t\t\t\t"height": image.get_height(),',
    '\t\t\t})',
    '',
    '\t\telse:',
    '\t\t\terrors.append(_make_error(step_idx, "UNKNOWN_ACTION", "Unknown playtest action: %s" % action_name))',
    '\t\t\tfailed = true',
    '\t\t\tbreak',
    '',
    '\t\tsteps_completed += 1',
    '',
    '\tvar steps: Array = []',
    '\tfor i in range(actions.size()):',
    '\t\tvar step_errors: Array = []',
    '\t\tfor err_entry in errors:',
    '\t\t\tif int(err_entry.get("stepIndex", -1)) == i:',
    '\t\t\t\tstep_errors.append(str(err_entry.get("message", "")))',
    '\t\tsteps.append({',
    '\t\t\t"index": i,',
    '\t\t\t"action": str(actions[i].get("action", "")),',
    '\t\t\t"ok": i < steps_completed and step_errors.size() == 0,',
    '\t\t\t"errors": step_errors,',
    '\t\t})',
    '',
    '\tvar report: Dictionary = {',
    '\t\t"ok": not failed,',
    '\t\t"steps": steps,',
    '\t\t"scenePath": scene_path,',
    '\t\t"stepsCompleted": steps_completed,',
    '\t\t"stepsTotal": actions.size(),',
    '\t\t"assertions": assertions,',
    '\t\t"captures": captures,',
    '\t\t"errors": errors,',
    '\t}',
    '\t_write_report(report)',
    '\tquit(0 if not failed else 1)',
    '',
  ].join('\n');
}

function readPlaytestReport(reportPath, stdout) {
  // Primary channel: the single final stdout line "CRAFTERA_PLAYSCRIPT_RESULT {json}".
  const lines = String(stdout || '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('CRAFTERA_PLAYSCRIPT_RESULT ')) {
      try {
        return JSON.parse(trimmed.slice('CRAFTERA_PLAYSCRIPT_RESULT '.length));
      } catch {
        return null;
      }
    }
  }
  // Fallback: the runner also mirrors the same report to a temp file.
  if (isExistingFile(reportPath)) {
    try {
      return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Computes deterministic Min / Median / Mean / Max statistics for a non-empty numeric array.
 */
function computeMetricStats(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }
  const numeric = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (numeric.length === 0) {
    return null;
  }
  const sorted = numeric.slice().sort((a, b) => a - b);
  const count = sorted.length;
  const min = sorted[0];
  const max = sorted[count - 1];
  const mid = Math.floor(count / 2);
  const median = count % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    sum += sorted[i];
  }
  const mean = sum / count;
  return {
    count,
    min: normalizeNumber(min),
    median: normalizeNumber(median),
    mean: normalizeNumber(mean),
    max: normalizeNumber(max),
  };
}

function resolveSweepSeeds(args) {
  if (args.seeds !== undefined) {
    if (!Array.isArray(args.seeds) || args.seeds.length === 0) {
      throw createCodedError('seeds must be a non-empty array of safe integers or non-empty strings.', 'INVALID_PARAMS');
    }
    if (args.seeds.length > MAX_SWEEP_SEEDS) {
      throw createCodedError(
        `seeds length (${args.seeds.length}) exceeds maximum (${MAX_SWEEP_SEEDS}).`,
        'INVALID_PARAMS'
      );
    }
    for (let i = 0; i < args.seeds.length; i += 1) {
      const s = args.seeds[i];
      const validInt = typeof s === 'number' && Number.isSafeInteger(s);
      const validStr = typeof s === 'string' && s.length > 0 && s.length <= 1024;
      if (!validInt && !validStr) {
        throw createCodedError(
          `seeds[${i}] must be a safe integer or a non-empty string.`,
          'INVALID_PARAMS'
        );
      }
    }
    return args.seeds.slice();
  }

  const seedCount = args.seedCount === undefined ? DEFAULT_SWEEP_SEED_COUNT : args.seedCount;
  if (
    typeof seedCount !== 'number' ||
    !Number.isSafeInteger(seedCount) ||
    seedCount < 1 ||
    seedCount > MAX_SWEEP_SEEDS
  ) {
    throw createCodedError(
      `seedCount must be a safe integer between 1 and ${MAX_SWEEP_SEEDS}.`,
      'INVALID_PARAMS'
    );
  }

  const startSeed = args.startSeed === undefined ? DEFAULT_SWEEP_START_SEED : args.startSeed;
  if (typeof startSeed !== 'number' || !Number.isSafeInteger(startSeed)) {
    throw createCodedError('startSeed must be a safe integer.', 'INVALID_PARAMS');
  }
  if (!Number.isSafeInteger(startSeed + seedCount - 1)) {
    throw createCodedError('startSeed + seedCount exceeds safe integer range.', 'INVALID_PARAMS');
  }

  const generated = [];
  for (let i = 0; i < seedCount; i += 1) {
    generated.push(startSeed + i);
  }
  return generated;
}

function normalizeCommandArray(raw, fieldName) {
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw createCodedError(`${fieldName} must be an array of { type, payload } kernel commands.`, 'INVALID_PARAMS');
  }
  for (let i = 0; i < raw.length; i += 1) {
    if (!isPlainObject(raw[i]) || typeof raw[i].type !== 'string' || !isPlainObject(raw[i].payload)) {
      throw createCodedError(
        `${fieldName}[${i}] must be a plain object with { type, payload }.`,
        'INVALID_PARAMS'
      );
    }
  }
  return raw;
}

function normalizeScheduledCommands(raw) {
  if (raw === undefined || raw === null) {
    return { scheduledTicks: [], scheduledMap: new Map() };
  }
  if (!Array.isArray(raw)) {
    throw createCodedError('scheduledCommands must be an array of { atTick, commands } entries.', 'INVALID_PARAMS');
  }

  const scheduledMap = new Map();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!isPlainObject(entry)) {
      throw createCodedError(`scheduledCommands[${i}] must be a plain object with { atTick, commands }.`, 'INVALID_PARAMS');
    }
    if (typeof entry.atTick !== 'number' || !Number.isSafeInteger(entry.atTick) || entry.atTick < 0) {
      throw createCodedError(
        `scheduledCommands[${i}].atTick must be a non-negative safe integer.`,
        'INVALID_PARAMS'
      );
    }
    const commands = normalizeCommandArray(entry.commands, `scheduledCommands[${i}].commands`);
    if (!scheduledMap.has(entry.atTick)) {
      scheduledMap.set(entry.atTick, []);
    }
    scheduledMap.get(entry.atTick).push(commands);
  }

  const scheduledTicks = Array.from(scheduledMap.keys()).sort((a, b) => a - b);
  return { scheduledTicks, scheduledMap };
}

function normalizeMetricSpec(rawMetrics) {
  if (rawMetrics === undefined || rawMetrics === null) {
    return {
      include: new Set(DEFAULT_SWEEP_METRICS),
      resourceIds: [],
    };
  }

  if (Array.isArray(rawMetrics)) {
    if (rawMetrics.length === 0) {
      return {
        include: new Set(DEFAULT_SWEEP_METRICS),
        resourceIds: [],
      };
    }
    const include = new Set();
    const resourceIds = new Set();
    for (let i = 0; i < rawMetrics.length; i += 1) {
      const item = rawMetrics[i];
      if (typeof item !== 'string' || !item.trim()) {
        throw createCodedError(`metrics[${i}] must be a non-empty string.`, 'INVALID_PARAMS');
      }
      const trimmed = item.trim();
      if (trimmed.startsWith('resource:')) {
        const resId = trimmed.slice('resource:'.length).trim();
        if (!resId) {
          throw createCodedError(`metrics[${i}] resource selector must include a resource ID.`, 'INVALID_PARAMS');
        }
        include.add('resourceTotals');
        resourceIds.add(resId);
      } else if (SUPPORTED_SWEEP_METRICS.includes(trimmed)) {
        include.add(trimmed);
      } else {
        throw createCodedError(
          `Unsupported metric "${trimmed}". Supported metrics: ${SUPPORTED_SWEEP_METRICS.join(', ')}, or "resource:<id>".`,
          'INVALID_PARAMS'
        );
      }
    }
    return {
      include,
      resourceIds: Array.from(resourceIds).sort(compareKeys),
    };
  }

  if (isPlainObject(rawMetrics)) {
    let include;
    if (rawMetrics.include !== undefined) {
      if (!Array.isArray(rawMetrics.include) || rawMetrics.include.length === 0) {
        throw createCodedError('metrics.include must be a non-empty array of metric names.', 'INVALID_PARAMS');
      }
      include = new Set();
      for (let i = 0; i < rawMetrics.include.length; i += 1) {
        const name = rawMetrics.include[i];
        if (typeof name !== 'string' || !SUPPORTED_SWEEP_METRICS.includes(name.trim())) {
          throw createCodedError(
            `metrics.include[${i}] "${String(name)}" is not supported. Supported metrics: ${SUPPORTED_SWEEP_METRICS.join(', ')}.`,
            'INVALID_PARAMS'
          );
        }
        include.add(name.trim());
      }
    } else {
      include = new Set(DEFAULT_SWEEP_METRICS);
    }

    const resourceIds = new Set();
    if (rawMetrics.resourceIds !== undefined) {
      if (!Array.isArray(rawMetrics.resourceIds)) {
        throw createCodedError('metrics.resourceIds must be an array of non-empty strings.', 'INVALID_PARAMS');
      }
      for (let i = 0; i < rawMetrics.resourceIds.length; i += 1) {
        const resId = rawMetrics.resourceIds[i];
        if (typeof resId !== 'string' || !resId.trim()) {
          throw createCodedError(`metrics.resourceIds[${i}] must be a non-empty string.`, 'INVALID_PARAMS');
        }
        resourceIds.add(resId.trim());
      }
      if (resourceIds.size > 0) {
        include.add('resourceTotals');
      }
    }

    return {
      include,
      resourceIds: Array.from(resourceIds).sort(compareKeys),
    };
  }

  throw createCodedError(
    'metrics must be an array of metric names or a plain object { include?, resourceIds? }.',
    'INVALID_PARAMS'
  );
}

function extractStateMetrics(state, metricSpec) {
  const out = {};

  if (metricSpec.include.has('tick')) {
    out.tick = typeof state.tick === 'number' ? state.tick : 0;
  }

  if (metricSpec.include.has('entityCount')) {
    out.entityCount = state.entities && typeof state.entities === 'object'
      ? Object.keys(state.entities).length
      : 0;
  }

  if (metricSpec.include.has('journalLength')) {
    out.journalLength = Array.isArray(state.journal) ? state.journal.length : 0;
  }

  if (metricSpec.include.has('resourceTotals')) {
    const resourceNames = new Set(metricSpec.resourceIds);
    if (state.resources && typeof state.resources === 'object') {
      for (const name of Object.keys(state.resources)) {
        resourceNames.add(name);
      }
    }
    const inventories = state.inventories && typeof state.inventories === 'object'
      ? state.inventories
      : {};
    for (const entityId of Object.keys(inventories)) {
      const slot = inventories[entityId];
      if (slot && typeof slot === 'object') {
        for (const resName of Object.keys(slot)) {
          resourceNames.add(resName);
        }
      }
    }

    const sortedNames = Array.from(resourceNames).sort(compareKeys);
    const totals = {};
    for (const name of sortedNames) {
      totals[name] = 0;
    }
    for (const entityId of Object.keys(inventories)) {
      const slot = inventories[entityId];
      if (!slot || typeof slot !== 'object') continue;
      for (const resName of Object.keys(slot)) {
        const amount = slot[resName];
        if (typeof amount === 'number' && Number.isFinite(amount)) {
          totals[resName] = (totals[resName] || 0) + amount;
        }
      }
    }
    out.resourceTotals = totals;
  }

  if (metricSpec.include.has('randomDrawCount') || metricSpec.include.has('lastRandomValue')) {
    let drawCount = 0;
    let lastRandom = null;
    const journal = Array.isArray(state.journal) ? state.journal : [];
    for (let i = 0; i < journal.length; i += 1) {
      const ev = journal[i];
      if (ev && ev.type === 'random-drawn' && Array.isArray(ev.values)) {
        drawCount += ev.values.length;
        if (ev.values.length > 0) {
          lastRandom = ev.values[ev.values.length - 1];
        }
      }
    }
    if (metricSpec.include.has('randomDrawCount')) {
      out.randomDrawCount = drawCount;
    }
    if (metricSpec.include.has('lastRandomValue')) {
      out.lastRandomValue = lastRandom;
    }
  }

  if (metricSpec.include.has('healthTotals')) {
    let totalHealth = 0;
    const healthMap = state.health && typeof state.health === 'object' ? state.health : {};
    for (const entityId of Object.keys(healthMap)) {
      const entry = healthMap[entityId];
      if (entry && typeof entry.value === 'number' && Number.isFinite(entry.value)) {
        totalHealth += entry.value;
      }
    }
    out.healthTotals = totalHealth;
  }

  if (metricSpec.include.has('needTotals')) {
    const needMap = state.needs && typeof state.needs === 'object' ? state.needs : {};
    const needNames = new Set();
    for (const entityId of Object.keys(needMap)) {
      const slot = needMap[entityId];
      if (slot && typeof slot === 'object') {
        for (const name of Object.keys(slot)) {
          needNames.add(name);
        }
      }
    }
    const totals = {};
    for (const name of Array.from(needNames).sort(compareKeys)) {
      totals[name] = 0;
    }
    for (const entityId of Object.keys(needMap)) {
      const slot = needMap[entityId];
      if (!slot || typeof slot !== 'object') continue;
      for (const name of Object.keys(slot)) {
        const entry = slot[name];
        if (entry && typeof entry.value === 'number' && Number.isFinite(entry.value)) {
          totals[name] = (totals[name] || 0) + entry.value;
        }
      }
    }
    out.needTotals = totals;
  }

  return out;
}

function aggregateSweepMetrics(runs, metricSpec) {
  const succeeded = runs.filter((r) => r.ok && r.metrics !== null);
  const aggregates = {};

  const scalarMetrics = ['tick', 'entityCount', 'journalLength', 'randomDrawCount', 'lastRandomValue', 'healthTotals'];
  for (const metricName of scalarMetrics) {
    if (!metricSpec.include.has(metricName)) continue;
    const values = succeeded
      .map((r) => r.metrics[metricName])
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    aggregates[metricName] = computeMetricStats(values);
  }

  const mapMetrics = ['resourceTotals', 'needTotals'];
  for (const mapName of mapMetrics) {
    if (!metricSpec.include.has(mapName)) continue;
    const keySet = new Set(mapName === 'resourceTotals' ? metricSpec.resourceIds : []);
    for (const run of succeeded) {
      const subMap = run.metrics[mapName];
      if (subMap && typeof subMap === 'object') {
        for (const k of Object.keys(subMap)) {
          keySet.add(k);
        }
      }
    }
    const sortedKeys = Array.from(keySet).sort(compareKeys);
    const mapAgg = {};
    for (const k of sortedKeys) {
      const values = succeeded.map((r) => {
        const subMap = r.metrics[mapName];
        if (subMap && typeof subMap[k] === 'number' && Number.isFinite(subMap[k])) {
          return subMap[k];
        }
        return 0;
      });
      mapAgg[k] = computeMetricStats(values);
    }
    aggregates[mapName] = mapAgg;
  }

  return aggregates;
}

/**
 * Registers the 2 interactive playtest & multi-seed balancing MCP tools on `registry`.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string} [options.godotBin] Optional explicit Godot executable override.
 * @param {object} [options.kernelModule] Optional Craftera simulation kernel override.
 * @param {Function} [options.createHost] Optional createKernelHost override.
 */
function registerPlaytestTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw createCodedError('registerPlaytestTools requires an McpRegistry instance.', 'INVALID_PARAMS');
  }

  const godotOverride = options.godotBin;
  const kernelModule = options.kernelModule || defaultKernelModule;
  const createHost = options.createHost || defaultCreateKernelHost;

  // 1. godot_play_script
  registry.registerTool({
    name: 'godot_play_script',
    description:
      'Executes a declarative interactive playtest sequence inside real Godot 4 (wait_frames, wait_seconds, press_key, click_button, call_method, assert_node, capture) and returns assertions, verified PNG filmstrip captures, and structured diagnostics.',
    inputSchema: {
      type: 'object',
      required: ['godotDir', 'actions'],
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        scenePath: {
          type: 'string',
          description:
            'Scene path (res://... or relative). Auto-resolved from project.godot run/main_scene if omitted.',
        },
        actions: {
          type: 'array',
          description:
            'Ordered playtest actions: wait_frames, wait_seconds, press_key, click_button, call_method, assert_node, capture.',
          items: {
            type: 'object',
            required: ['action'],
            properties: {
              action: {
                type: 'string',
                enum: Array.from(SUPPORTED_PLAYTEST_ACTIONS),
              },
              count: { type: 'integer', minimum: 0 },
              seconds: { type: 'number', minimum: 0 },
              key: { type: 'string' },
              holdFrames: { type: 'integer', minimum: 0 },
              shift: { type: 'boolean' },
              ctrl: { type: 'boolean' },
              alt: { type: 'boolean' },
              nodePath: { type: 'string' },
              method: { type: 'string' },
              args: { type: 'array' },
              property: { type: 'string' },
              equals: {},
              notEquals: {},
              contains: { type: 'string' },
              exists: { type: 'boolean' },
              name: { type: 'string' },
            },
          },
        },
        outputDir: {
          type: 'string',
          description:
            'Optional directory where capture PNGs are saved. Defaults to a unique directory in os.tmpdir() when capture actions are present.',
        },
        width: {
          type: 'number',
          description: `Viewport width in pixels when running windowed (default: ${DEFAULT_VIEWPORT_WIDTH}).`,
        },
        height: {
          type: 'number',
          description: `Viewport height in pixels when running windowed (default: ${DEFAULT_VIEWPORT_HEIGHT}).`,
        },
        headless: {
          type: 'boolean',
          description:
            'When no capture action is present, run Godot with --headless (default: true). Ignored when any capture action is present (always windowed for real rendering).',
        },
        timeoutMs: {
          type: 'number',
          description: `Execution timeout in milliseconds (default: ${DEFAULT_PLAYTEST_TIMEOUT_MS}).`,
        },
        includeBase64: {
          type: 'boolean',
          description:
            'When true and captures exist, returns MCP content array with text metadata plus base64 image blocks for each captured frame (default: false).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args = {}) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const binaryPath = requireGodotBinary(godotOverride);
      const scene = resolveTargetScene(godotDir, args.scenePath);

      const width = normalizeInt(args.width, DEFAULT_VIEWPORT_WIDTH, 64, 4096);
      const height = normalizeInt(args.height, DEFAULT_VIEWPORT_HEIGHT, 64, 4096);
      const timeoutMs = normalizeInt(args.timeoutMs, DEFAULT_PLAYTEST_TIMEOUT_MS, 1000, 300000);
      const includeBase64 = args.includeBase64 === true;

      const {
        actions,
        hasCapture,
        outputDir: effectiveOutputDir,
        plannedCaptures,
      } = normalizePlaytestActions(args.actions, args.outputDir);

      if (effectiveOutputDir) {
        fs.mkdirSync(effectiveOutputDir, { recursive: true });
      }

      const useHeadless = !hasCapture && args.headless !== false;
      const tempDir = makeTempDir('craftera-godot-playtest-');
      const planPath = path.join(tempDir, 'plan.json');
      const reportPath = path.join(tempDir, 'report.json');
      const tempScriptPath = path.join(tempDir, 'playtest_runner.gd');

      try {
        fs.writeFileSync(
          planPath,
          JSON.stringify({ scenePath: scene.resPath, actions }, null, 2),
          'utf8'
        );
        const gdScript = buildPlaytestRunnerScript({ planPath, reportPath });
        fs.writeFileSync(tempScriptPath, gdScript, 'utf8');

        const cliArgs = [];
        if (useHeadless) {
          cliArgs.push('--headless');
        }
        cliArgs.push('--path', godotDir);
        if (!useHeadless) {
          cliArgs.push('--resolution', `${width}x${height}`);
        }
        cliArgs.push('--script', tempScriptPath);

        const res = await runProcess(binaryPath, cliArgs, { timeoutMs });
        if (res.spawnError) {
          throw createCodedError(
            `Failed to launch Godot "${binaryPath}": ${res.spawnError.message}`,
            'GODOT_SPAWN_ERROR'
          );
        }

        const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);
        const errors = diagnostics.errors.slice();
        const report = readPlaytestReport(reportPath, res.stdout);

        if (res.timedOut) {
          errors.push({
            severity: 'error',
            type: 'TIMEOUT',
            message: `Godot playtest timed out after ${timeoutMs}ms for ${scene.resPath}.`,
            location: null,
            file: null,
            line: null,
            source: 'runner',
            raw: '',
          });
        }

        if (report && Array.isArray(report.errors)) {
          for (const errEntry of report.errors) {
            errors.push(errEntry);
          }
        } else if (!report && !res.timedOut) {
          const detail = (res.stderr || res.stdout || '').trim();
          errors.push({
            severity: 'error',
            type: 'PLAYTEST_NO_REPORT',
            message: `Playtest runner exited (exitCode=${res.exitCode}) without producing a report.${detail ? ` ${detail}` : ''}`,
            location: null,
            file: null,
            line: null,
            source: 'runner',
            raw: detail,
          });
        }

        const assertions = report && Array.isArray(report.assertions) ? report.assertions : [];
        const rawCaptures = report && Array.isArray(report.captures) ? report.captures : [];
        const verifiedCaptures = [];
        const capturedImages = [];

        for (const cap of rawCaptures) {
          const capName = typeof cap.name === 'string' ? cap.name : '';
          const capAbsPath = plannedCaptures.has(capName)
            ? plannedCaptures.get(capName)
            : path.resolve(String(cap.path || ''));

          if (!isExistingFile(capAbsPath)) {
            errors.push({
              severity: 'error',
              type: 'CAPTURE_MISSING',
              message: `Captured frame "${capName}" was not found on disk at "${capAbsPath}".`,
              location: null,
              file: null,
              line: null,
              source: 'runner',
              raw: '',
            });
            continue;
          }

          const pngBuffer = fs.readFileSync(capAbsPath);
          const pngMeta = readPngMetadata(pngBuffer);
          if (!pngMeta.valid) {
            errors.push({
              severity: 'error',
              type: 'INVALID_PNG',
              message: `Captured frame "${capName}" at "${capAbsPath}" is not a valid PNG: ${pngMeta.error}`,
              location: null,
              file: null,
              line: null,
              source: 'runner',
              raw: '',
            });
            continue;
          }

          verifiedCaptures.push({
            name: capName,
            path: capAbsPath,
            bytes: pngMeta.byteSize,
            width: pngMeta.width,
            height: pngMeta.height,
          });

          if (includeBase64) {
            capturedImages.push({
              name: capName,
              base64: pngBuffer.toString('base64'),
            });
          }
        }

        const allAssertionsPassed = assertions.every((a) => a && a.passed === true);
        const ok =
          !res.timedOut &&
          res.exitCode === 0 &&
          report !== null &&
          report.ok === true &&
          allAssertionsPassed &&
          errors.length === 0;

        const payload = {
          ok,
          godotDir,
          scenePath: scene.resPath,
          headless: useHeadless,
          outputDir: effectiveOutputDir,
          exitCode: res.exitCode,
          stepsCompleted:
            report && typeof report.stepsCompleted === 'number' ? report.stepsCompleted : 0,
          assertions,
          steps: report && Array.isArray(report.steps) ? report.steps : [],
          captures: verifiedCaptures,
          errors,
          warnings: diagnostics.warnings,
          stdout: res.stdout,
          stderr: res.stderr,
          durationMs: res.durationMs,
        };

        if (includeBase64 && capturedImages.length > 0) {
          return {
            content: [
              { type: 'text', text: JSON.stringify(payload, null, 2) },
              ...capturedImages.map((img) => ({
                type: 'image',
                data: img.base64,
                mimeType: 'image/png',
              })),
            ],
          };
        }

        return toolTextResult(payload, false);
      } finally {
        safeRemoveDir(tempDir);
      }
    },
  });

  // 2. sim_balance_sweep
  registry.registerTool({
    name: 'sim_balance_sweep',
    description:
      'Runs a generic deterministic multi-seed Monte-Carlo balance sweep on the Craftera simulation kernel and returns Min/Median/Mean/Max aggregates, per-seed stateHashes/metrics, and a deterministic SHA-256 reportDigest.',
    inputSchema: {
      type: 'object',
      required: ['ticksPerRun'],
      properties: {
        seeds: {
          type: 'array',
          maxItems: MAX_SWEEP_SEEDS,
          description: `Explicit list of seeds (safe integers or non-empty strings, max ${MAX_SWEEP_SEEDS}).`,
          items: {
            oneOf: [{ type: 'integer' }, { type: 'string' }],
          },
        },
        seedCount: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_SWEEP_SEEDS,
          description: `Number of sequential seeds when seeds is omitted (default: ${DEFAULT_SWEEP_SEED_COUNT}, max: ${MAX_SWEEP_SEEDS}).`,
        },
        startSeed: {
          type: 'integer',
          description: `Starting integer seed when using seedCount (default: ${DEFAULT_SWEEP_START_SEED}).`,
        },
        ticksPerRun: {
          type: 'integer',
          minimum: 0,
          maximum: MAX_SWEEP_TICKS,
          description: `Total ticks to advance per seed (integer 0..${MAX_SWEEP_TICKS}).`,
        },
        stepSize: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_SWEEP_TICKS,
          description: 'Tick increment per step iteration (default: 1).',
        },
        setupCommands: {
          type: 'array',
          description: 'Optional batch of Craftera kernel commands applied once at tick 0 before stepping.',
          items: {
            type: 'object',
            required: ['type', 'payload'],
            properties: {
              type: { type: 'string' },
              payload: { type: 'object' },
            },
          },
        },
        perStepCommands: {
          type: 'array',
          description: 'Optional batch of Craftera kernel commands applied after each step increment.',
          items: {
            type: 'object',
            required: ['type', 'payload'],
            properties: {
              type: { type: 'string' },
              payload: { type: 'object' },
            },
          },
        },
        scheduledCommands: {
          type: 'array',
          description: 'Optional array of { atTick, commands } batches applied at exact kernel ticks.',
          items: {
            type: 'object',
            required: ['atTick', 'commands'],
            properties: {
              atTick: { type: 'integer', minimum: 0 },
              commands: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['type', 'payload'],
                  properties: {
                    type: { type: 'string' },
                    payload: { type: 'object' },
                  },
                },
              },
            },
          },
        },
        metrics: {
          oneOf: [
            {
              type: 'object',
              properties: {
                include: {
                  type: 'array',
                  items: { type: 'string' },
                },
                resourceIds: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
            {
              type: 'array',
              items: { type: 'string' },
            },
          ],
          description:
            'Optional metric selector (array of metric names or { include?, resourceIds? }). Defaults to tick, entityCount, journalLength, resourceTotals across all inventories.',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const start = Date.now();

      const ticksPerRun = args.ticksPerRun;
      if (
        typeof ticksPerRun !== 'number' ||
        !Number.isSafeInteger(ticksPerRun) ||
        ticksPerRun < 0 ||
        ticksPerRun > MAX_SWEEP_TICKS
      ) {
        throw createCodedError(
          `ticksPerRun must be a safe integer between 0 and ${MAX_SWEEP_TICKS}.`,
          'INVALID_PARAMS'
        );
      }

      const stepSize = args.stepSize === undefined ? 1 : args.stepSize;
      if (
        typeof stepSize !== 'number' ||
        !Number.isSafeInteger(stepSize) ||
        stepSize < 1 ||
        stepSize > MAX_SWEEP_TICKS
      ) {
        throw createCodedError(
          `stepSize must be a safe integer between 1 and ${MAX_SWEEP_TICKS}.`,
          'INVALID_PARAMS'
        );
      }

      const seeds = resolveSweepSeeds(args);
      const setupCommands = normalizeCommandArray(args.setupCommands, 'setupCommands');
      const perStepCommands = normalizeCommandArray(args.perStepCommands, 'perStepCommands');
      const { scheduledTicks, scheduledMap } = normalizeScheduledCommands(args.scheduledCommands);
      const metricSpec = normalizeMetricSpec(args.metrics);

      const setupJson = setupCommands.length > 0 ? JSON.stringify(setupCommands) : null;
      const perStepJson = perStepCommands.length > 0 ? JSON.stringify(perStepCommands) : null;

      const runs = [];
      let succeededCount = 0;
      let failedCount = 0;

      for (let sIdx = 0; sIdx < seeds.length; sIdx += 1) {
        const rawSeed = seeds[sIdx];
        const host = createHost(kernelModule);
        let canonicalSeed = rawSeed;

        try {
          host.create(JSON.stringify({ seed: rawSeed }));
          canonicalSeed = JSON.parse(host.exportStateJson()).seed;

          if (setupJson !== null) {
            host.apply(setupJson);
          }

          let currentTick = host.tick();
          let schedIdx = 0;

          while (schedIdx < scheduledTicks.length && scheduledTicks[schedIdx] <= currentTick) {
            const batches = scheduledMap.get(scheduledTicks[schedIdx]);
            for (const batch of batches) {
              if (batch.length > 0) {
                host.apply(JSON.stringify(batch));
                currentTick = host.tick();
              }
            }
            schedIdx += 1;
          }

          while (currentTick < ticksPerRun) {
            const stepEnd = Math.min(currentTick + stepSize, ticksPerRun);

            while (schedIdx < scheduledTicks.length && scheduledTicks[schedIdx] <= stepEnd) {
              const targetTick = scheduledTicks[schedIdx];
              if (targetTick > currentTick) {
                host.apply(
                  JSON.stringify([{ type: 'advance', payload: { ticks: targetTick - currentTick } }])
                );
                currentTick = host.tick();
              }
              const batches = scheduledMap.get(targetTick);
              for (const batch of batches) {
                if (batch.length > 0) {
                  host.apply(JSON.stringify(batch));
                  currentTick = host.tick();
                }
              }
              schedIdx += 1;
            }

            if (currentTick < stepEnd) {
              host.apply(
                JSON.stringify([{ type: 'advance', payload: { ticks: stepEnd - currentTick } }])
              );
              currentTick = host.tick();
            }

            if (perStepJson !== null) {
              host.apply(perStepJson);
              currentTick = host.tick();
            }
          }

          const finalState = JSON.parse(host.exportStateJson());
          const metrics = extractStateMetrics(finalState, metricSpec);

          runs.push({
            seed: canonicalSeed,
            ok: true,
            tick: host.tick(),
            stateHash: host.stateHash(),
            metrics,
          });
          succeededCount += 1;
        } catch (err) {
          let tick = 0;
          let stateHash = null;
          let metrics = null;
          if (host.hasKernel()) {
            tick = host.tick();
            stateHash = host.stateHash();
            try {
              metrics = extractStateMetrics(JSON.parse(host.exportStateJson()), metricSpec);
            } catch {
              metrics = null;
            }
          }
          runs.push({
            seed: canonicalSeed,
            ok: false,
            tick,
            stateHash,
            metrics,
            error: {
              code: err && typeof err.code === 'string' && err.code ? err.code : 'SWEEP_ERROR',
              message: err && err.message ? err.message : String(err),
            },
          });
          failedCount += 1;
        }
      }

      const aggregates = aggregateSweepMetrics(runs, metricSpec);

      const canonicalSummary = {
        seeds: runs.map((r) => r.seed),
        ticksPerRun,
        stepSize,
        seedCount: runs.length,
        succeededCount,
        failedCount,
        aggregates,
        runs,
      };
      const reportDigest = kernelModule.sha256Hex(kernelModule.canonicalJson(canonicalSummary));

      return {
        ok: failedCount === 0,
        seedCount: runs.length,
        succeededCount,
        failedCount,
        ticksPerRun,
        stepSize,
        aggregates,
        reportDigest,
        runs,
        durationMs: Date.now() - start,
      };
    },
  });

  return registry;
}

module.exports = {
  PLAYTEST_TOOL_NAMES,
  SUPPORTED_PLAYTEST_ACTIONS,
  SUPPORTED_SWEEP_METRICS,
  MAX_SWEEP_SEEDS,
  MAX_SWEEP_TICKS,
  registerPlaytestTools,
  resolveKeycode,
  computeMetricStats,
};
