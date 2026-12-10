'use strict';

/**
 * Craftera MCP Safe Hybrid Godot 4 Edit & Lint Tools (MCP-08).
 *
 * Provides safe, atomic, Godot-4.7-compliant editing and linting tools on any
 * external Godot project directory:
 *   1. godot_project_config_set — safe section/key/autoload/[input] edits on project.godot
 *   2. godot_scene_add_node     — safe .tscn format=3 node insertion with ext_resource & load_steps
 *   3. godot_scene_patch        — atomic multi-op .tscn patching with in-memory rollback
 *   4. godot_gdscript_lint      — static GDScript checks (res:// paths, ADR-SIM-001, style) + Godot --check-only
 *
 * Pure Node.js >= 18 CommonJS, zero external npm dependencies.
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const {
  resolveGodotDir,
  resolveScenePath,
  parseTscn,
  detectGodotBinary,
  parseGodotDiagnostics,
} = require('./godotTools.js');
const { actionNameFor, keycodeFor } = require('../../runtime/godot/inputBridge.js');

const DEFAULT_LINT_TIMEOUT_MS = 15000;

const GODOT_EDIT_TOOL_NAMES = Object.freeze([
  'godot_project_config_set',
  'godot_scene_add_node',
  'godot_scene_patch',
  'godot_gdscript_lint',
]);

const SKIP_SCAN_DIRS = new Set(['.godot', '.git', 'node_modules', '.import']);

const GODOT_CONSTRUCTOR_RE =
  /^(?:Packed(?:String|Int32|Int64|Float32|Float64|Byte|Vector2|Vector3|Vector4|Color)Array|Vector(?:2|2i|3|3i|4|4i)|Rect(?:2|2i)|Color|Transform(?:2D|3D)|Basis|Quaternion|Projection|AABB|Plane|NodePath|StringName|Object|ExtResource|SubResource|Resource)\s*\([\s\S]*\)$/;

const EXTRA_KEYCODES = Object.freeze({
  backspace: 4194308,
  delete: 4194312,
  del: 4194312,
  insert: 4194311,
  home: 4194317,
  end: 4194318,
  pageup: 4194323,
  pagedown: 4194324,
  equal: 61,
  plus: 43,
  minus: 45,
  comma: 44,
  period: 46,
  slash: 47,
  semicolon: 59,
  bracketleft: 91,
  bracketright: 93,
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
});

const KEY_ALIASES = Object.freeze({
  spacebar: 'Space',
  return: 'Enter',
  esc: 'Escape',
  ctrl: 'Control',
});

const CANONICAL_BRIDGE_KEYS = Object.freeze([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'Space', 'Enter', 'Escape', 'Tab',
  'Left', 'Right', 'Up', 'Down',
  'Shift', 'Control', 'Alt',
]);

const LOWER_TO_BRIDGE_KEY = new Map(
  CANONICAL_BRIDGE_KEYS.map((key) => [key.toLowerCase(), key])
);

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

function detectEol(text) {
  return String(text || '').includes('\r\n') ? '\r\n' : '\n';
}

function escapeGdString(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function quoteGdString(value) {
  return `"${escapeGdString(value)}"`;
}

function unescapeGdString(content) {
  let out = '';
  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    if (ch === '\\' && i + 1 < content.length) {
      const next = content[i + 1];
      if (next === 'n') {
        out += '\n';
      } else if (next === 'r') {
        out += '\r';
      } else if (next === 't') {
        out += '\t';
      } else if (next === '"') {
        out += '"';
      } else if (next === '\\') {
        out += '\\';
      } else {
        out += next;
      }
      i += 1;
    } else {
      out += ch;
    }
  }
  return out;
}

function isValueBalanced(str) {
  let inString = false;
  let escaped = false;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) return false;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth < 0) return false;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth -= 1;
      if (braceDepth < 0) return false;
    }
  }

  return !inString && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0;
}

function isGodotExpression(str) {
  const trimmed = String(str).trim();
  if (!trimmed) return false;
  return GODOT_CONSTRUCTOR_RE.test(trimmed) && isValueBalanced(trimmed);
}

/**
 * Serializes a JavaScript value into Godot 4 text-resource / ConfigFile syntax.
 */
function serializeGodotValue(value, options = {}) {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw createCodedError(`Non-finite number cannot be serialized: ${value}`, 'INVALID_VALUE');
    }
    return String(value);
  }
  if (typeof value === 'string') {
    if (options.raw) {
      const trimmed = value.trim();
      if (!trimmed) {
        throw createCodedError('Raw Godot value cannot be empty.', 'INVALID_VALUE');
      }
      if (!isValueBalanced(trimmed)) {
        throw createCodedError(
          `Raw Godot value has unbalanced quotes or brackets: ${trimmed}`,
          'INVALID_VALUE'
        );
      }
      return trimmed;
    }
    const trimmed = value.trim();
    if (isGodotExpression(trimmed)) {
      return trimmed;
    }
    return quoteGdString(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => serializeGodotValue(item)).join(', ')}]`;
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value).map(
      ([k, v]) => `${quoteGdString(k)}: ${serializeGodotValue(v)}`
    );
    return `{ ${entries.join(', ')} }`;
  }
  throw createCodedError(`Unsupported Godot value type: ${typeof value}`, 'INVALID_VALUE');
}

function runProcess(binary, args, options = {}) {
  const timeoutMs = normalizeInt(options.timeoutMs, DEFAULT_LINT_TIMEOUT_MS, 500, 300000);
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

// ============================================================================
// 1. project.godot Safe Config Editor & InputBridge Action Serializer
// ============================================================================

function validateConfigSection(section) {
  if (typeof section !== 'string' || !section.trim()) {
    throw createCodedError('section must be a non-empty string.', 'INVALID_SECTION');
  }
  if (/[\r\n\0\t \[\]=;"]/.test(section)) {
    throw createCodedError(
      `Invalid project.godot section name "${section}": must contain only letters, digits, underscores, or hyphens.`,
      'INVALID_SECTION'
    );
  }
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(section)) {
    throw createCodedError(
      `Invalid project.godot section name "${section}": must start with a letter and contain only [A-Za-z0-9_-].`,
      'INVALID_SECTION'
    );
  }
  return section;
}

function validateConfigKey(key) {
  if (typeof key !== 'string' || !key) {
    throw createCodedError('key must be a non-empty string.', 'INVALID_KEY');
  }
  if (/[\r\n\0\t \[\]=;"]/.test(key)) {
    throw createCodedError(
      `Invalid project.godot key "${key}": must not contain whitespace, brackets, "=", ";", quotes, or newlines.`,
      'INVALID_KEY'
    );
  }
  if (
    !/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(key) ||
    key.startsWith('/') ||
    key.endsWith('/') ||
    key.includes('//') ||
    key.includes('..')
  ) {
    throw createCodedError(
      `Invalid project.godot key "${key}": expected a valid Godot setting key (e.g. "run/main_scene" or "GameAudio").`,
      'INVALID_KEY'
    );
  }
  return key;
}

function resolvePhysicalKeycode(keyInput) {
  if (typeof keyInput === 'number') {
    if (Number.isInteger(keyInput) && keyInput > 0) {
      return { key: String(keyInput), physicalKeycode: keyInput };
    }
    throw createCodedError(
      `Invalid numeric keycode "${keyInput}": expected a positive integer.`,
      'INVALID_INPUT_KEY'
    );
  }
  if (typeof keyInput !== 'string' || !keyInput.trim()) {
    throw createCodedError(
      'Each inputAction key must be a non-empty key name string or positive integer keycode.',
      'INVALID_INPUT_KEY'
    );
  }

  const raw = keyInput.trim();
  const direct = keycodeFor(raw);
  if (direct > 0) {
    return { key: raw, physicalKeycode: direct };
  }

  const lower = raw.toLowerCase();
  const aliased = KEY_ALIASES[lower];
  if (aliased) {
    const code = keycodeFor(aliased);
    if (code > 0) {
      return { key: aliased, physicalKeycode: code };
    }
  }

  const canonical = LOWER_TO_BRIDGE_KEY.get(lower);
  if (canonical) {
    const code = keycodeFor(canonical);
    if (code > 0) {
      return { key: canonical, physicalKeycode: code };
    }
  }

  if (Object.prototype.hasOwnProperty.call(EXTRA_KEYCODES, lower)) {
    return { key: raw, physicalKeycode: EXTRA_KEYCODES[lower] };
  }

  throw createCodedError(
    `Unknown Godot key name "${keyInput}". Supported keys include A-Z, 0-9, Space, Enter, Escape, Tab, Left, Right, Up, Down, Shift, Control, Alt, Backspace, Delete, F1-F12, or a numeric keycode.`,
    'INVALID_INPUT_KEY'
  );
}

/**
 * Serializes a Godot 4 `[input]` action entry using the InputBridge `InputEventKey` format.
 */
function serializeInputAction(inputAction) {
  if (!isPlainObject(inputAction)) {
    throw createCodedError('inputAction must be a plain object with { name, keys }.', 'INVALID_PARAMS');
  }
  if (typeof inputAction.name !== 'string' || !inputAction.name.trim()) {
    throw createCodedError('inputAction.name must be a non-empty string.', 'INVALID_KEY');
  }
  const rawName = inputAction.name;
  validateConfigKey(rawName);
  const sanitized = actionNameFor(rawName);
  if (sanitized !== rawName && !/^[A-Za-z0-9_.-]+$/.test(rawName)) {
    throw createCodedError(
      `Invalid inputAction.name "${rawName}": use letters, digits, underscores, dots, or hyphens.`,
      'INVALID_KEY'
    );
  }
  if (!Array.isArray(inputAction.keys)) {
    throw createCodedError('inputAction.keys must be an array of Godot key names.', 'INVALID_PARAMS');
  }

  const deadzone =
    inputAction.deadzone === undefined || inputAction.deadzone === null
      ? 0.5
      : Number(inputAction.deadzone);
  if (!Number.isFinite(deadzone) || deadzone < 0 || deadzone > 1) {
    throw createCodedError(
      `inputAction.deadzone must be a finite number between 0 and 1 (got ${inputAction.deadzone}).`,
      'INVALID_VALUE'
    );
  }

  const resolvedKeys = inputAction.keys.map((k) => resolvePhysicalKeycode(k));
  const eventStrings = resolvedKeys.map(
    ({ physicalKeycode }) =>
      `Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":${physicalKeycode},"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)`
  );

  const rawValue = `{\n"deadzone": ${deadzone},\n"events": [${eventStrings.join(', ')}]\n}`;
  return {
    name: rawName,
    deadzone,
    keys: resolvedKeys,
    rawValue,
  };
}

/**
 * Safely edits `project.godot` text while preserving comments, blank lines,
 * line endings, unrelated sections, and multi-line values.
 */
function editProjectGodotText(sourceText, { section, key, rawValue, remove = false }) {
  const cleanSource = String(sourceText || '').replace(/^\uFEFF/, '');
  const eol = detectEol(cleanSource);
  const hadTrailingNewline = cleanSource.endsWith('\n');
  const lines = cleanSource.length === 0 ? [] : cleanSource.split(/\r?\n/);
  if (hadTrailingNewline && lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  // Locate target [section] span: [sectionHeaderIdx, sectionEndExclusive)
  let sectionHeaderIdx = -1;
  let sectionEndIdx = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const match = /^\[([A-Za-z][A-Za-z0-9_/-]*)\]$/.exec(trimmed);
    if (!match) continue;
    const foundSection = match[1];
    if (sectionHeaderIdx !== -1) {
      sectionEndIdx = i;
      break;
    }
    if (foundSection === section) {
      sectionHeaderIdx = i;
    }
  }

  if (sectionHeaderIdx === -1) {
    if (remove) {
      return {
        text: cleanSource,
        action: 'unchanged',
        changed: false,
        previousRawValue: null,
        rawValue: null,
      };
    }

    const newEntryLines = `${key}=${rawValue}`.split('\n');
    const outLines = lines.slice();
    while (outLines.length > 0 && outLines[outLines.length - 1].trim() === '') {
      outLines.pop();
    }
    if (outLines.length > 0) {
      outLines.push('');
    }
    outLines.push(`[${section}]`, '', ...newEntryLines);
    return {
      text: outLines.join(eol) + eol,
      action: 'added',
      changed: true,
      previousRawValue: null,
      rawValue,
    };
  }

  // Scan entries inside the target section, accounting for multi-line balanced values.
  let matchedEntry = null;
  for (let i = sectionHeaderIdx + 1; i < sectionEndIdx; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith(';')) {
      continue;
    }
    const eqIdx = rawLine.indexOf('=');
    if (eqIdx === -1) {
      continue;
    }
    const entryKey = rawLine.slice(0, eqIdx).trim();
    let accVal = rawLine.slice(eqIdx + 1);
    let endIdx = i;
    while (!isValueBalanced(accVal) && endIdx + 1 < sectionEndIdx) {
      endIdx += 1;
      accVal += '\n' + lines[endIdx];
    }
    if (entryKey === key) {
      matchedEntry = {
        startLine: i,
        endLine: endIdx,
        previousRawValue: accVal.trim(),
      };
      break;
    }
    i = endIdx;
  }

  if (remove) {
    if (!matchedEntry) {
      return {
        text: cleanSource,
        action: 'unchanged',
        changed: false,
        previousRawValue: null,
        rawValue: null,
      };
    }
    const outLines = [
      ...lines.slice(0, matchedEntry.startLine),
      ...lines.slice(matchedEntry.endLine + 1),
    ];
    return {
      text: outLines.join(eol) + eol,
      action: 'removed',
      changed: true,
      previousRawValue: matchedEntry.previousRawValue,
      rawValue: null,
    };
  }

  const replacementLines = `${key}=${rawValue}`.split('\n');

  if (matchedEntry) {
    const outLines = [
      ...lines.slice(0, matchedEntry.startLine),
      ...replacementLines,
      ...lines.slice(matchedEntry.endLine + 1),
    ];
    const nextText = outLines.join(eol) + eol;
    return {
      text: nextText,
      action: 'updated',
      changed: nextText !== cleanSource,
      previousRawValue: matchedEntry.previousRawValue,
      rawValue,
    };
  }

  // Insert after the last non-blank line in the section so trailing section spacing stays intact.
  let lastNonBlank = sectionHeaderIdx;
  for (let i = sectionEndIdx - 1; i > sectionHeaderIdx; i -= 1) {
    if (lines[i].trim() !== '') {
      lastNonBlank = i;
      break;
    }
  }

  const outLines = lines.slice();
  if (lastNonBlank === sectionHeaderIdx) {
    // Section currently has no keys/comments; insert one blank line after [section] if absent.
    const hasBlankAfterHeader =
      sectionHeaderIdx + 1 < sectionEndIdx && lines[sectionHeaderIdx + 1].trim() === '';
    if (hasBlankAfterHeader) {
      outLines.splice(sectionHeaderIdx + 2, 0, ...replacementLines);
    } else {
      outLines.splice(sectionHeaderIdx + 1, 0, '', ...replacementLines);
    }
  } else {
    outLines.splice(lastNonBlank + 1, 0, ...replacementLines);
  }

  return {
    text: outLines.join(eol) + eol,
    action: 'added',
    changed: true,
    previousRawValue: null,
    rawValue,
  };
}

// ============================================================================
// 2. Lossless Godot 4 `.tscn` (format=3) Document Parser & Serializer
// ============================================================================

function parseHeaderAttributesOrdered(headerLine) {
  const trimmed = String(headerLine || '').trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return null;
  }
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return null;

  let i = 0;
  const len = inner.length;
  while (i < len && !/\s/.test(inner[i])) {
    i += 1;
  }
  const tag = inner.slice(0, i);
  const attrs = [];
  const attrMap = Object.create(null);

  while (i < len) {
    while (i < len && /\s/.test(inner[i])) i += 1;
    if (i >= len) break;

    const keyStart = i;
    while (i < len && inner[i] !== '=' && !/\s/.test(inner[i])) {
      i += 1;
    }
    const key = inner.slice(keyStart, i).trim();
    while (i < len && /\s/.test(inner[i])) i += 1;
    if (i >= len || inner[i] !== '=') {
      break;
    }
    i += 1; // '='
    while (i < len && /\s/.test(inner[i])) i += 1;
    if (i >= len) {
      attrs.push({ key, rawValue: '', parsedValue: '' });
      attrMap[key] = { key, rawValue: '', parsedValue: '' };
      break;
    }

    const valStart = i;
    let parsedValue;

    if (inner[i] === '"') {
      i += 1;
      let escaped = false;
      while (i < len) {
        const ch = inner[i];
        if (escaped) {
          escaped = false;
          i += 1;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          i += 1;
          continue;
        }
        if (ch === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      const rawValue = inner.slice(valStart, i);
      parsedValue = unescapeGdString(rawValue.slice(1, -1));
      const entry = { key, rawValue, parsedValue };
      attrs.push(entry);
      attrMap[key] = entry;
    } else {
      let inStr = false;
      let esc = false;
      let depth = 0;
      while (i < len) {
        const ch = inner[i];
        if (inStr) {
          if (esc) {
            esc = false;
          } else if (ch === '\\') {
            esc = true;
          } else if (ch === '"') {
            inStr = false;
          }
          i += 1;
          continue;
        }
        if (ch === '"') {
          inStr = true;
        } else if (ch === '(' || ch === '[' || ch === '{') {
          depth += 1;
        } else if (ch === ')' || ch === ']' || ch === '}') {
          depth = Math.max(0, depth - 1);
        } else if (/\s/.test(ch) && depth === 0) {
          break;
        }
        i += 1;
      }
      const rawValue = inner.slice(valStart, i);
      if (/^-?\d+$/.test(rawValue)) {
        parsedValue = Number.parseInt(rawValue, 10);
      } else if (rawValue === 'true') {
        parsedValue = true;
      } else if (rawValue === 'false') {
        parsedValue = false;
      } else {
        parsedValue = rawValue;
      }
      const entry = { key, rawValue, parsedValue };
      attrs.push(entry);
      attrMap[key] = entry;
    }
  }

  return { tag, attrs, attrMap };
}

function parseTscnDocument(sourceText) {
  const cleanText = String(sourceText || '').replace(/^\uFEFF/, '');
  const eol = detectEol(cleanText);
  const lines = cleanText.split(/\r?\n/);

  const doc = {
    eol,
    preambleComments: [],
    header: null,
    extResources: [],
    subResources: [],
    nodes: [],
    connections: [],
    trailingSections: [],
  };

  let currentSection = null;
  let pendingComments = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      continue;
    }

    if (trimmed.startsWith(';')) {
      if (!doc.header) {
        doc.preambleComments.push(rawLine);
      } else if (currentSection && (currentSection.kind === 'sub_resource' || currentSection.kind === 'trailing')) {
        currentSection.bodyLines.push(rawLine);
      } else {
        pendingComments.push(rawLine);
      }
      continue;
    }

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const parsed = parseHeaderAttributesOrdered(trimmed);
      if (!parsed) {
        throw createCodedError(`Invalid .tscn section header at line ${i + 1}: ${trimmed}`, 'INVALID_TSCN');
      }

      const { tag, attrs, attrMap } = parsed;

      if (tag === 'gd_scene') {
        const extraAttrs = attrs.filter(
          (a) => a.key !== 'load_steps' && a.key !== 'format' && a.key !== 'uid'
        );
        doc.header = {
          load_steps:
            attrMap.load_steps !== undefined ? Number(attrMap.load_steps.parsedValue) : null,
          format: attrMap.format !== undefined ? Number(attrMap.format.parsedValue) : null,
          uid: attrMap.uid !== undefined ? String(attrMap.uid.parsedValue) : null,
          extraAttrs,
        };
        currentSection = null;
      } else if (tag === 'ext_resource') {
        const extraAttrs = attrs.filter(
          (a) => a.key !== 'type' && a.key !== 'uid' && a.key !== 'path' && a.key !== 'id'
        );
        doc.extResources.push({
          type: attrMap.type ? String(attrMap.type.parsedValue) : null,
          uid: attrMap.uid ? String(attrMap.uid.parsedValue) : null,
          path: attrMap.path ? String(attrMap.path.parsedValue) : null,
          id: attrMap.id ? String(attrMap.id.parsedValue) : null,
          extraAttrs,
          leadingComments: pendingComments,
        });
        pendingComments = [];
        currentSection = null;
      } else if (tag === 'sub_resource') {
        const sub = {
          kind: 'sub_resource',
          id: attrMap.id ? String(attrMap.id.parsedValue) : null,
          type: attrMap.type ? String(attrMap.type.parsedValue) : null,
          headerLine: trimmed,
          bodyLines: [],
          leadingComments: pendingComments,
        };
        pendingComments = [];
        doc.subResources.push(sub);
        currentSection = sub;
      } else if (tag === 'node') {
        const extraAttrs = attrs.filter(
          (a) => a.key !== 'name' && a.key !== 'type' && a.key !== 'parent' && a.key !== 'instance'
        );
        const node = {
          kind: 'node',
          name: attrMap.name ? String(attrMap.name.parsedValue) : null,
          type: attrMap.type ? String(attrMap.type.parsedValue) : null,
          parent: attrMap.parent ? String(attrMap.parent.parsedValue) : null,
          instance: attrMap.instance ? String(attrMap.instance.rawValue) : null,
          extraAttrs,
          leadingComments: pendingComments,
          items: [],
        };
        pendingComments = [];
        doc.nodes.push(node);
        currentSection = node;
      } else if (tag === 'connection') {
        const extraAttrs = attrs.filter(
          (a) => a.key !== 'signal' && a.key !== 'from' && a.key !== 'to' && a.key !== 'method'
        );
        doc.connections.push({
          signal: attrMap.signal ? String(attrMap.signal.parsedValue) : null,
          from: attrMap.from ? String(attrMap.from.parsedValue) : null,
          to: attrMap.to ? String(attrMap.to.parsedValue) : null,
          method: attrMap.method ? String(attrMap.method.parsedValue) : null,
          extraAttrs,
          leadingComments: pendingComments,
        });
        pendingComments = [];
        currentSection = null;
      } else {
        const trailing = {
          kind: 'trailing',
          headerLine: trimmed,
          bodyLines: [],
          leadingComments: pendingComments,
        };
        pendingComments = [];
        doc.trailingSections.push(trailing);
        currentSection = trailing;
      }
      continue;
    }

    if (currentSection && currentSection.kind === 'node') {
      if (pendingComments.length > 0) {
        for (const comment of pendingComments) {
          currentSection.items.push({ kind: 'comment', line: comment });
        }
        pendingComments = [];
      }
      const eqIdx = rawLine.indexOf('=');
      if (eqIdx === -1) continue;
      const propKey = rawLine.slice(0, eqIdx).trim();
      if (!propKey) continue;
      let propRaw = rawLine.slice(eqIdx + 1).trim();
      while (!isValueBalanced(propRaw) && i + 1 < lines.length) {
        i += 1;
        propRaw += '\n' + lines[i];
      }
      currentSection.items.push({ kind: 'prop', key: propKey, rawValue: propRaw });
    } else if (
      currentSection &&
      (currentSection.kind === 'sub_resource' || currentSection.kind === 'trailing')
    ) {
      currentSection.bodyLines.push(rawLine);
    }
  }

  if (!doc.header) {
    throw createCodedError('Scene file is missing a [gd_scene ...] header.', 'INVALID_TSCN');
  }
  if (doc.header.format !== 3) {
    throw createCodedError(
      `Unsupported .tscn format=${doc.header.format}; only Godot 4 format=3 scenes are supported.`,
      'UNSUPPORTED_TSCN_FORMAT'
    );
  }
  if (doc.nodes.length === 0) {
    throw createCodedError('Scene file contains no root [node ...] section.', 'INVALID_TSCN');
  }

  return doc;
}

function recalculateLoadSteps(doc) {
  return 1 + doc.extResources.length + doc.subResources.length;
}

function serializeTscnDocument(doc) {
  const eol = doc.eol || '\n';
  const loadSteps = recalculateLoadSteps(doc);
  doc.header.load_steps = loadSteps;

  const blocks = [];

  // 1. Header (+ preamble comments)
  const headerAttrs = [`load_steps=${loadSteps}`, `format=${doc.header.format || 3}`];
  if (doc.header.uid) {
    headerAttrs.push(`uid=${quoteGdString(doc.header.uid)}`);
  }
  for (const attr of doc.header.extraAttrs || []) {
    headerAttrs.push(`${attr.key}=${attr.rawValue}`);
  }
  const headerLines = [...(doc.preambleComments || []), `[gd_scene ${headerAttrs.join(' ')}]`];
  blocks.push(headerLines.join('\n'));

  // 2. External resources (grouped in one block, Godot 4 standard)
  if (doc.extResources.length > 0) {
    const extLines = [];
    for (const ext of doc.extResources) {
      if (ext.leadingComments && ext.leadingComments.length > 0) {
        extLines.push(...ext.leadingComments);
      }
      const attrs = [];
      if (ext.type !== null && ext.type !== undefined) {
        attrs.push(`type=${quoteGdString(ext.type)}`);
      }
      if (ext.uid) {
        attrs.push(`uid=${quoteGdString(ext.uid)}`);
      }
      if (ext.path !== null && ext.path !== undefined) {
        attrs.push(`path=${quoteGdString(ext.path)}`);
      }
      if (ext.id !== null && ext.id !== undefined) {
        attrs.push(`id=${quoteGdString(ext.id)}`);
      }
      for (const extra of ext.extraAttrs || []) {
        attrs.push(`${extra.key}=${extra.rawValue}`);
      }
      extLines.push(`[ext_resource ${attrs.join(' ')}]`);
    }
    blocks.push(extLines.join('\n'));
  }

  // 3. Sub-resources
  for (const sub of doc.subResources) {
    const subLines = [];
    if (sub.leadingComments && sub.leadingComments.length > 0) {
      subLines.push(...sub.leadingComments);
    }
    subLines.push(sub.headerLine);
    if (sub.bodyLines && sub.bodyLines.length > 0) {
      subLines.push(...sub.bodyLines);
    }
    blocks.push(subLines.join('\n'));
  }

  // 4. Nodes
  for (const node of doc.nodes) {
    const nodeLines = [];
    if (node.leadingComments && node.leadingComments.length > 0) {
      nodeLines.push(...node.leadingComments);
    }
    const attrs = [];
    attrs.push(`name=${quoteGdString(node.name)}`);
    if (node.type !== null && node.type !== undefined) {
      attrs.push(`type=${quoteGdString(node.type)}`);
    }
    if (node.parent !== null && node.parent !== undefined) {
      attrs.push(`parent=${quoteGdString(node.parent)}`);
    }
    if (node.instance !== null && node.instance !== undefined) {
      attrs.push(`instance=${node.instance}`);
    }
    for (const extra of node.extraAttrs || []) {
      attrs.push(`${extra.key}=${extra.rawValue}`);
    }
    nodeLines.push(`[node ${attrs.join(' ')}]`);
    for (const item of node.items || []) {
      if (item.kind === 'comment') {
        nodeLines.push(item.line);
      } else if (item.kind === 'prop') {
        nodeLines.push(`${item.key} = ${item.rawValue}`);
      }
    }
    blocks.push(nodeLines.join('\n'));
  }

  // 5. Connections
  if (doc.connections.length > 0) {
    const connLines = [];
    for (const conn of doc.connections) {
      if (conn.leadingComments && conn.leadingComments.length > 0) {
        connLines.push(...conn.leadingComments);
      }
      const attrs = [
        `signal=${quoteGdString(conn.signal)}`,
        `from=${quoteGdString(conn.from)}`,
        `to=${quoteGdString(conn.to)}`,
        `method=${quoteGdString(conn.method)}`,
      ];
      for (const extra of conn.extraAttrs || []) {
        attrs.push(`${extra.key}=${extra.rawValue}`);
      }
      connLines.push(`[connection ${attrs.join(' ')}]`);
    }
    blocks.push(connLines.join('\n'));
  }

  // 6. Any trailing sections (e.g. [editable path="..."])
  for (const section of doc.trailingSections || []) {
    const secLines = [];
    if (section.leadingComments && section.leadingComments.length > 0) {
      secLines.push(...section.leadingComments);
    }
    secLines.push(section.headerLine);
    if (section.bodyLines && section.bodyLines.length > 0) {
      secLines.push(...section.bodyLines);
    }
    blocks.push(secLines.join('\n'));
  }

  const joined = blocks.join('\n\n') + '\n';
  return eol === '\r\n' ? joined.replace(/\n/g, '\r\n') : joined;
}

function getNodeFullPath(node) {
  if (node.parent === null || node.parent === undefined) {
    return '.';
  }
  if (node.parent === '.') {
    return node.name;
  }
  return `${node.parent}/${node.name}`;
}

function normalizeNodePath(rawPath, { allowEmptyAsRoot = false, fieldName = 'nodePath' } = {}) {
  if (rawPath === undefined || rawPath === null || rawPath === '') {
    if (allowEmptyAsRoot) {
      return '.';
    }
    throw createCodedError(`${fieldName} must be a non-empty string (use "." for scene root).`, 'INVALID_PARAMS');
  }
  if (typeof rawPath !== 'string') {
    throw createCodedError(`${fieldName} must be a string.`, 'INVALID_PARAMS');
  }
  let trimmed = rawPath.trim().replace(/\\/g, '/');
  if (!trimmed || trimmed === '.' || trimmed === './') {
    return '.';
  }
  trimmed = trimmed.replace(/^(?:\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!trimmed || trimmed === '.') {
    return '.';
  }
  if (trimmed.split('/').some((seg) => !seg || seg === '.' || seg === '..')) {
    throw createCodedError(`Invalid ${fieldName} "${rawPath}".`, 'INVALID_NODE_PATH');
  }
  return trimmed;
}

function validateNodeName(name) {
  if (typeof name !== 'string' || !name.trim()) {
    throw createCodedError('Node name must be a non-empty string.', 'INVALID_NODE_NAME');
  }
  if (name !== name.trim() || /[.:@/"%\r\n\0]/.test(name)) {
    throw createCodedError(
      `Invalid Godot node name "${name}": must not contain leading/trailing whitespace or any of . : @ / " %`,
      'INVALID_NODE_NAME'
    );
  }
  return name;
}

function validateNodeType(type) {
  if (typeof type !== 'string' || !type.trim()) {
    throw createCodedError('Node type must be a non-empty string.', 'INVALID_NODE_TYPE');
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(type)) {
    throw createCodedError(
      `Invalid Godot node type "${type}": expected a valid class identifier (e.g. "Button", "Node2D").`,
      'INVALID_NODE_TYPE'
    );
  }
  return type;
}

function validatePropertyKey(key) {
  if (typeof key !== 'string' || !key) {
    throw createCodedError('Property key must be a non-empty string.', 'INVALID_PROPERTY_KEY');
  }
  if (/[\r\n\0\t \[\]=;"]/.test(key)) {
    throw createCodedError(
      `Invalid Godot property key "${key}": must not contain whitespace, "=", brackets, quotes, or newlines.`,
      'INVALID_PROPERTY_KEY'
    );
  }
  if (
    !/^[A-Za-z_][A-Za-z0-9_/:.-]*$/.test(key) ||
    key.startsWith('/') ||
    key.endsWith('/') ||
    key.includes('//')
  ) {
    throw createCodedError(`Invalid Godot property key "${key}".`, 'INVALID_PROPERTY_KEY');
  }
  return key;
}

function validateIdentifier(value, fieldName) {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw createCodedError(
      `${fieldName} "${value}" must be a valid GDScript identifier.`,
      'INVALID_PARAMS'
    );
  }
  return value;
}

function normalizeProjectResourcePath(godotDir, rawPath, fieldName) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw createCodedError(`${fieldName} must be a non-empty string.`, 'INVALID_RESOURCE_PATH');
  }
  if (rawPath.includes('\0') || /[\r\n]/.test(rawPath)) {
    throw createCodedError(`${fieldName} contains invalid control characters.`, 'INVALID_RESOURCE_PATH');
  }

  const trimmed = rawPath.trim();
  let relPosix;
  if (trimmed.startsWith('res://')) {
    relPosix = trimmed.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
  } else if (path.isAbsolute(trimmed)) {
    const absCandidate = path.resolve(trimmed);
    if (!isWithinRoot(absCandidate, godotDir)) {
      throw createCodedError(
        `${fieldName} "${rawPath}" escapes Godot project directory "${godotDir}".`,
        'INVALID_RESOURCE_PATH'
      );
    }
    relPosix = path.relative(godotDir, absCandidate).replace(/\\/g, '/');
  } else {
    relPosix = trimmed.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
  }

  if (!relPosix) {
    throw createCodedError(`Invalid ${fieldName}: "${rawPath}".`, 'INVALID_RESOURCE_PATH');
  }

  const absPath = path.resolve(godotDir, relPosix);
  if (!isWithinRoot(absPath, godotDir)) {
    throw createCodedError(
      `${fieldName} "${rawPath}" escapes Godot project directory "${godotDir}".`,
      'INVALID_RESOURCE_PATH'
    );
  }

  const normalizedRel = path.relative(godotDir, absPath).replace(/\\/g, '/');
  return {
    resPath: `res://${normalizedRel}`,
    absPath,
    relativePath: normalizedRel,
    exists: isExistingFile(absPath),
  };
}

function ensureExtResource(doc, { type, resPath }) {
  const existing = doc.extResources.find(
    (ext) => ext.path === resPath && (!ext.type || ext.type === type)
  );
  if (existing && existing.id) {
    return { extResource: existing, reused: true };
  }

  const usedIds = new Set(doc.extResources.map((ext) => String(ext.id || '')));
  let nextNum = doc.extResources.length + 1;
  for (const id of usedIds) {
    const m = /^(\d+)/.exec(id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n >= nextNum) {
        nextNum = n + 1;
      }
    }
  }

  const baseName = path.posix.basename(resPath, path.posix.extname(resPath));
  const slug = baseName.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24) || 'res';

  let candidateId = `${nextNum}_${slug}`;
  while (usedIds.has(candidateId)) {
    nextNum += 1;
    candidateId = `${nextNum}_${slug}`;
  }

  const created = {
    type,
    uid: null,
    path: resPath,
    id: candidateId,
    extraAttrs: [],
    leadingComments: [],
  };
  doc.extResources.push(created);
  return { extResource: created, reused: false };
}

function setNodePropertyRaw(node, key, rawValue) {
  const existing = node.items.find((item) => item.kind === 'prop' && item.key === key);
  if (existing) {
    const previousRawValue = existing.rawValue;
    existing.rawValue = rawValue;
    return { action: 'updated', previousRawValue };
  }
  node.items.push({ kind: 'prop', key, rawValue });
  return { action: 'added', previousRawValue: null };
}

function removeNodeProperty(node, key) {
  const idx = node.items.findIndex((item) => item.kind === 'prop' && item.key === key);
  if (idx === -1) {
    return { removed: false, previousRawValue: null };
  }
  const [removed] = node.items.splice(idx, 1);
  return { removed: true, previousRawValue: removed.rawValue };
}

function findNodeIndexByPath(doc, targetPath) {
  return doc.nodes.findIndex((node) => getNodeFullPath(node) === targetPath);
}

function findInsertIndexForParent(doc, parentPath) {
  if (parentPath === '.') {
    return doc.nodes.length;
  }
  const parentIdx = findNodeIndexByPath(doc, parentPath);
  if (parentIdx === -1) {
    return -1;
  }
  const prefix = `${parentPath}/`;
  let insertIdx = parentIdx + 1;
  for (let i = parentIdx + 1; i < doc.nodes.length; i += 1) {
    const p = getNodeFullPath(doc.nodes[i]);
    if (p.startsWith(prefix)) {
      insertIdx = i + 1;
    }
  }
  return insertIdx;
}

// ============================================================================
// 3. Static GDScript Linter & Scanner
// ============================================================================

function scanGdScriptFiles(godotDir) {
  const collected = [];

  function walk(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_SCAN_DIRS.has(entry.name)) continue;
        walk(path.join(currentDir, entry.name));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.gd')) {
        const absPath = path.join(currentDir, entry.name);
        const relPosix = path.relative(godotDir, absPath).replace(/\\/g, '/');
        collected.push({
          resPath: `res://${relPosix}`,
          absPath,
          relativePath: relPosix,
        });
      }
    }
  }

  walk(godotDir);
  collected.sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));
  return collected;
}

function resolveScriptTargets(godotDir, scriptPaths) {
  if (scriptPaths === undefined || scriptPaths === null) {
    return scanGdScriptFiles(godotDir);
  }
  if (!Array.isArray(scriptPaths)) {
    throw createCodedError('scriptPaths must be an array of .gd file paths.', 'INVALID_PARAMS');
  }

  const targets = [];
  const seen = new Set();

  for (const rawPath of scriptPaths) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      throw createCodedError('Each scriptPath must be a non-empty string.', 'INVALID_SCRIPT_PATH');
    }
    const resolved = normalizeProjectResourcePath(godotDir, rawPath, 'scriptPath');
    if (!resolved.exists) {
      throw createCodedError(
        `GDScript file not found: "${resolved.resPath}" (${resolved.absPath}).`,
        'SCRIPT_NOT_FOUND'
      );
    }
    if (!seen.has(resolved.resPath)) {
      seen.add(resolved.resPath);
      targets.push({
        resPath: resolved.resPath,
        absPath: resolved.absPath,
        relativePath: resolved.relativePath,
      });
    }
  }

  return targets;
}

/**
 * Tokenizes GDScript lines so comments and multiline strings are separated cleanly
 * from executable code and string literals.
 */
function analyzeGdLines(sourceText) {
  const cleanText = String(sourceText || '').replace(/^\uFEFF/, '');
  const rawLines = cleanText.split(/\r?\n/);
  const analyzed = [];

  let multilineDelimiter = null; // '"""' or "'''"

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const rawLine = rawLines[idx];
    const lineNumber = idx + 1;
    const startedInMultiline = multilineDelimiter !== null;

    let codeWithoutComment = '';
    const stringLiterals = [];

    let i = 0;
    const len = rawLine.length;

    while (i < len) {
      if (multilineDelimiter !== null) {
        const closeIdx = rawLine.indexOf(multilineDelimiter, i);
        if (closeIdx === -1) {
          i = len;
          break;
        }
        i = closeIdx + 3;
        multilineDelimiter = null;
        continue;
      }

      const ch = rawLine[i];

      // Comment to end of line
      if (ch === '#') {
        break;
      }

      // Triple-quoted strings
      if (
        (ch === '"' && rawLine.slice(i, i + 3) === '"""') ||
        (ch === "'" && rawLine.slice(i, i + 3) === "'''")
      ) {
        const delim = rawLine.slice(i, i + 3);
        const start = i + 3;
        const closeIdx = rawLine.indexOf(delim, start);
        if (closeIdx === -1) {
          multilineDelimiter = delim;
          codeWithoutComment += delim;
          break;
        }
        const literalVal = rawLine.slice(start, closeIdx);
        stringLiterals.push({ value: literalVal, quote: delim });
        codeWithoutComment += rawLine.slice(i, closeIdx + 3);
        i = closeIdx + 3;
        continue;
      }

      // Single or double quoted string literal (also catches r"..." / &"...")
      if (ch === '"' || ch === "'") {
        const quote = ch;
        const isRaw = i > 0 && rawLine[i - 1] === 'r' && (i === 1 || !/[A-Za-z0-9_]/.test(rawLine[i - 2]));
        const start = i;
        i += 1;
        let val = '';
        let escaped = false;
        while (i < len) {
          const c = rawLine[i];
          if (escaped) {
            val += c;
            escaped = false;
            i += 1;
            continue;
          }
          if (!isRaw && c === '\\') {
            escaped = true;
            i += 1;
            continue;
          }
          if (c === quote) {
            i += 1;
            break;
          }
          val += c;
          i += 1;
        }
        stringLiterals.push({ value: val, quote });
        codeWithoutComment += rawLine.slice(start, i);
        continue;
      }

      codeWithoutComment += ch;
      i += 1;
    }

    analyzed.push({
      lineNumber,
      rawLine,
      codeWithoutComment,
      stringLiterals,
      startedInMultiline,
    });
  }

  return analyzed;
}

function isConcreteResPathLiteral(value) {
  if (typeof value !== 'string' || !value.startsWith('res://')) {
    return false;
  }
  const rest = value.slice('res://'.length);
  if (!rest || rest.endsWith('/')) {
    return false;
  }
  // Ignore format templates or glob-like patterns (e.g. "res://scenes/%s.tscn", "res://%s", "res://{id}.tres")
  if (/[%{}*?]/.test(rest)) {
    return false;
  }
  return true;
}

/**
 * Runs static lint checks on a single GDScript source string.
 */
function lintGdscriptSource(sourceText, { godotDir, resPath, enforcePresentationRules = true }) {
  const errors = [];
  const warnings = [];
  const analyzedLines = analyzeGdLines(sourceText);

  let hasExtends = false;
  let hasClassName = false;
  let isToolScript = false;
  let firstIndentKind = null; // 'tabs' | 'spaces'
  let reportedCrossLineIndent = false;
  let hasNonEmptyCode = false;

  for (const info of analyzedLines) {
    const { lineNumber, rawLine, codeWithoutComment, stringLiterals, startedInMultiline } = info;
    const trimmedCode = codeWithoutComment.trim();

    if (startedInMultiline) {
      continue;
    }

    if (trimmedCode.length > 0) {
      hasNonEmptyCode = true;
    }

    // Track @tool, extends, class_name
    if (/^@tool\b/.test(trimmedCode)) {
      isToolScript = true;
    }
    if (/^extends\s+[A-Za-z_"']/.test(trimmedCode)) {
      hasExtends = true;
    }
    if (/^class_name\s+[A-Za-z_]/.test(trimmedCode)) {
      hasClassName = true;
    }

    // 1. Indentation mixing check (tabs vs spaces)
    if (trimmedCode.length > 0) {
      const leadingMatch = /^([ \t]+)/.exec(rawLine);
      if (leadingMatch) {
        const leading = leadingMatch[1];
        const hasTabs = leading.includes('\t');
        const hasSpaces = leading.includes(' ');
        if (hasTabs && hasSpaces) {
          warnings.push({
            severity: 'warning',
            rule: 'indentation-mixed',
            category: 'style',
            file: resPath,
            line: lineNumber,
            message: 'Mixed tabs and spaces in leading indentation on the same line.',
          });
        } else {
          const lineKind = hasTabs ? 'tabs' : 'spaces';
          if (firstIndentKind === null) {
            firstIndentKind = lineKind;
          } else if (lineKind !== firstIndentKind && !reportedCrossLineIndent) {
            reportedCrossLineIndent = true;
            warnings.push({
              severity: 'warning',
              rule: 'indentation-mixed',
              category: 'style',
              file: resPath,
              line: lineNumber,
              message: `Mixed indentation in file: line uses ${lineKind}, but earlier lines use ${firstIndentKind}.`,
            });
          }
        }
      }
    }

    // 2. Verify every concrete `res://...` string literal exists on disk
    for (const lit of stringLiterals) {
      if (!isConcreteResPathLiteral(lit.value)) continue;
      const relPart = lit.value.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
      const targetAbs = path.resolve(godotDir, relPart);
      if (!isWithinRoot(targetAbs, godotDir)) {
        errors.push({
          severity: 'error',
          rule: 'invalid-res-path',
          category: 'path',
          file: resPath,
          line: lineNumber,
          resPath: lit.value,
          message: `Resource path "${lit.value}" escapes the Godot project directory.`,
        });
      } else if (!fs.existsSync(targetAbs)) {
        errors.push({
          severity: 'error',
          rule: 'missing-res-path',
          category: 'path',
          file: resPath,
          line: lineNumber,
          resPath: lit.value,
          message: `Referenced resource path "${lit.value}" does not exist on disk.`,
        });
      }
    }

    // 3. Presentation-only architecture rules (ADR-SIM-001)
    if (enforcePresentationRules && trimmedCode.length > 0) {
      const osExecMatch = /\bOS\s*\.\s*(execute|create_process|create_instance)\s*\(/.exec(
        codeWithoutComment
      );
      if (osExecMatch) {
        const method = osExecMatch[1];
        const invokesNode =
          stringLiterals.some((lit) =>
            /^(?:node(?:\.exe)?|npm(?:\.cmd)?|npx(?:\.cmd)?)$/i.test(path.basename(lit.value.trim())) ||
            /\.m?cjs$|\.js$/i.test(lit.value.trim())
          ) || /\b(?:node|npm|npx)\b/i.test(codeWithoutComment.slice(osExecMatch.index));

        if (invokesNode) {
          warnings.push({
            severity: 'warning',
            rule: 'adr-sim-001/no-node-subprocess',
            category: 'architecture',
            file: resPath,
            line: lineNumber,
            message: `ADR-SIM-001 violation: Godot presentation script calls OS.${method}() referencing Node/JS. Do not spawn Node.js from Godot; run authoritative JS rules via CrafteraJsRuntime (QuickJS-NG) or host contract.`,
          });
        } else if (!isToolScript) {
          warnings.push({
            severity: 'warning',
            rule: 'adr-sim-001/os-execute',
            category: 'architecture',
            file: resPath,
            line: lineNumber,
            message: `ADR-SIM-001 warning: Presentation script calls OS.${method}(). Keep Godot scripts presentation-only.`,
          });
        }
      }
    }
  }

  // 4. Missing `extends` on non-class scripts
  if (hasNonEmptyCode && !hasExtends && !hasClassName) {
    warnings.push({
      severity: 'warning',
      rule: 'missing-extends',
      category: 'style',
      file: resPath,
      line: 1,
      message:
        'Script is missing an explicit `extends` declaration (and has no `class_name`). Declare e.g. `extends Node` or `extends Control`.',
    });
  }

  return { errors, warnings };
}

// ============================================================================
// Tool Registration
// ============================================================================

/**
 * Registers all 4 safe hybrid Godot edit & lint MCP tools on `registry`.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string} [options.godotBin] Optional explicit Godot executable override.
 */
function registerGodotEditTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw createCodedError(
      'registerGodotEditTools requires an McpRegistry instance.',
      'INVALID_PARAMS'
    );
  }

  const godotOverride = options.godotBin;

  // 1. godot_project_config_set
  registry.registerTool({
    name: 'godot_project_config_set',
    description:
      'Safely sets or removes a key in project.godot while preserving sections, comments, and formatting. Supports any [section] key=value (e.g. display/viewport, application/run/main_scene, autoload singletons like "*res://scripts/audio.gd") or adding/updating [input] actions via inputAction { name, keys } using InputBridge InputEventKey serialization.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        section: {
          type: 'string',
          description:
            'Target INI section name in project.godot (e.g. "application", "display", "autoload", "input"). Defaults to "input" when inputAction is provided.',
        },
        key: {
          type: 'string',
          description:
            'Setting key within the section (e.g. "run/main_scene", "window/size/viewport_width", "GameAudio"). Optional when inputAction is provided.',
        },
        value: {
          description:
            'Value to assign (string, number, boolean, null, array, or object). Godot constructor expressions like PackedStringArray("4.7") or Color(...) are serialized verbatim.',
        },
        raw: {
          type: 'boolean',
          description: 'When true, writes a string value verbatim as a raw Godot expression.',
        },
        inputAction: {
          type: 'object',
          description:
            'Adds or updates a Godot [input] InputMap action using InputBridge InputEventKey serialization.',
          properties: {
            name: {
              type: 'string',
              description: 'Godot input action name (e.g. "move_up", "jump").',
            },
            keys: {
              type: 'array',
              description: 'List of Godot key names (e.g. ["W", "Up", "Space"]) or physical keycodes.',
              items: {
                oneOf: [{ type: 'string' }, { type: 'number' }],
              },
            },
            deadzone: {
              type: 'number',
              description: 'Optional action deadzone in [0, 1] (default: 0.5).',
            },
          },
          required: ['name', 'keys'],
          additionalProperties: false,
        },
        remove: {
          type: 'boolean',
          description: 'When true, removes the specified key from the section.',
        },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const projectFile = path.join(godotDir, 'project.godot');
      const remove = args.remove === true;

      let targetSection;
      let targetKey;
      let rawValue = null;
      let inputActionMeta = null;

      if (args.inputAction !== undefined && args.inputAction !== null) {
        if (remove) {
          throw createCodedError(
            'Cannot combine remove: true with inputAction; pass section: "input", key: "<action>", remove: true instead.',
            'INVALID_PARAMS'
          );
        }
        if (args.section !== undefined && args.section !== null) {
          const validatedSec = validateConfigSection(args.section);
          if (validatedSec !== 'input') {
            throw createCodedError(
              `inputAction can only be written to section "input" (got "${validatedSec}").`,
              'INVALID_PARAMS'
            );
          }
          targetSection = 'input';
        } else {
          targetSection = 'input';
        }

        const serializedAction = serializeInputAction(args.inputAction);
        if (args.key !== undefined && args.key !== null) {
          const validatedKey = validateConfigKey(args.key);
          if (validatedKey !== serializedAction.name) {
            throw createCodedError(
              `key "${validatedKey}" does not match inputAction.name "${serializedAction.name}".`,
              'INVALID_PARAMS'
            );
          }
        }
        targetKey = serializedAction.name;
        rawValue = serializedAction.rawValue;
        inputActionMeta = {
          name: serializedAction.name,
          deadzone: serializedAction.deadzone,
          keys: serializedAction.keys,
        };
      } else {
        targetSection = validateConfigSection(args.section);
        targetKey = validateConfigKey(args.key);
        if (!remove) {
          if (args.value === undefined) {
            throw createCodedError(
              'Either value, inputAction, or remove: true must be provided.',
              'INVALID_PARAMS'
            );
          }
          rawValue = serializeGodotValue(args.value, { raw: args.raw === true });
        }
      }

      const originalText = fs.readFileSync(projectFile, 'utf8');
      const edited = editProjectGodotText(originalText, {
        section: targetSection,
        key: targetKey,
        rawValue,
        remove,
      });

      if (edited.changed) {
        fs.writeFileSync(projectFile, edited.text, 'utf8');
      }

      const result = {
        ok: true,
        godotDir,
        projectFile,
        section: targetSection,
        key: targetKey,
        action: edited.action,
        changed: edited.changed,
        previousRawValue: edited.previousRawValue,
        rawValue: edited.rawValue,
      };
      if (inputActionMeta) {
        result.inputAction = inputActionMeta;
      }
      return result;
    },
  });

  // 2. godot_scene_add_node
  registry.registerTool({
    name: 'godot_scene_add_node',
    description:
      'Safely adds a node to an existing Godot 4 .tscn (format=3) scene. Validates parent existence and sibling name uniqueness (unless overwrite: true), wires [ext_resource] entries for scriptPath or instanceScenePath, and automatically recalculates load_steps.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        scenePath: {
          type: 'string',
          description: 'Target .tscn scene path (res://... or relative to godotDir).',
        },
        name: {
          type: 'string',
          description: 'Godot node name (must not contain . : @ / " %).',
        },
        type: {
          type: 'string',
          description:
            'Godot node class name (e.g. "Button", "Node2D", "Label"). Required unless instanceScenePath is provided.',
        },
        parent: {
          type: 'string',
          description: 'Parent node path relative to scene root (default "." for direct child of root).',
        },
        properties: {
          type: 'object',
          description: 'Optional dictionary of node properties to set.',
          additionalProperties: true,
        },
        scriptPath: {
          type: 'string',
          description: 'Optional GDScript path (e.g. "res://scripts/btn.gd") to attach via ExtResource.',
        },
        instanceScenePath: {
          type: 'string',
          description: 'Optional PackedScene path (e.g. "res://scenes/hud.tscn") to instance via ExtResource.',
        },
        overwrite: {
          type: 'boolean',
          description:
            'When true, replaces an existing sibling node with the same name instead of failing with DUPLICATE_NODE.',
        },
      },
      required: ['godotDir', 'scenePath', 'name'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const scene = resolveScenePath(godotDir, args.scenePath);
      const nodeName = validateNodeName(args.name);
      const parentPath = normalizeNodePath(args.parent, {
        allowEmptyAsRoot: true,
        fieldName: 'parent',
      });
      const overwrite = args.overwrite === true;

      const hasInstance =
        typeof args.instanceScenePath === 'string' && args.instanceScenePath.trim().length > 0;
      const hasScript =
        typeof args.scriptPath === 'string' && args.scriptPath.trim().length > 0;

      let nodeType = null;
      if (args.type !== undefined && args.type !== null && args.type !== '') {
        nodeType = validateNodeType(args.type);
      } else if (!hasInstance) {
        throw createCodedError(
          'type is required unless instanceScenePath is provided.',
          'INVALID_PARAMS'
        );
      }

      if (args.properties !== undefined && args.properties !== null && !isPlainObject(args.properties)) {
        throw createCodedError('properties must be a plain key/value object.', 'INVALID_PARAMS');
      }

      const sourceText = fs.readFileSync(scene.absPath, 'utf8');
      const doc = parseTscnDocument(sourceText);
      const previousLoadSteps = doc.header.load_steps;

      // Validate parent exists
      const parentIdx = findNodeIndexByPath(doc, parentPath);
      if (parentIdx === -1) {
        throw createCodedError(
          `Parent node "${parentPath}" does not exist in "${scene.resPath}".`,
          'PARENT_NOT_FOUND'
        );
      }

      const fullNodePath = parentPath === '.' ? nodeName : `${parentPath}/${nodeName}`;
      const existingIdx = findNodeIndexByPath(doc, fullNodePath);
      if (existingIdx !== -1 && !overwrite) {
        throw createCodedError(
          `Sibling node "${fullNodePath}" already exists in "${scene.resPath}" (pass overwrite: true to replace).`,
          'DUPLICATE_NODE'
        );
      }

      const warnings = [];
      const extResourcesAdded = [];
      const extResourcesReused = [];

      let instanceExpr = null;
      if (hasInstance) {
        const resInfo = normalizeProjectResourcePath(
          godotDir,
          args.instanceScenePath,
          'instanceScenePath'
        );
        if (!resInfo.exists) {
          warnings.push(`Instanced scene "${resInfo.resPath}" does not currently exist on disk.`);
        }
        const { extResource, reused } = ensureExtResource(doc, {
          type: 'PackedScene',
          resPath: resInfo.resPath,
        });
        instanceExpr = `ExtResource(${quoteGdString(extResource.id)})`;
        if (reused) {
          extResourcesReused.push({ id: extResource.id, type: extResource.type, path: extResource.path });
        } else {
          extResourcesAdded.push({ id: extResource.id, type: extResource.type, path: extResource.path });
        }
      }

      let scriptExpr = null;
      if (hasScript) {
        const resInfo = normalizeProjectResourcePath(godotDir, args.scriptPath, 'scriptPath');
        if (!resInfo.exists) {
          warnings.push(`Attached script "${resInfo.resPath}" does not currently exist on disk.`);
        }
        const { extResource, reused } = ensureExtResource(doc, {
          type: 'Script',
          resPath: resInfo.resPath,
        });
        scriptExpr = `ExtResource(${quoteGdString(extResource.id)})`;
        if (reused) {
          extResourcesReused.push({ id: extResource.id, type: extResource.type, path: extResource.path });
        } else {
          extResourcesAdded.push({ id: extResource.id, type: extResource.type, path: extResource.path });
        }
      }

      // Prepare property items
      const propItems = [];
      if (args.properties) {
        for (const [propKey, propVal] of Object.entries(args.properties)) {
          validatePropertyKey(propKey);
          if (propVal === undefined) continue;
          const rawVal = serializeGodotValue(propVal);
          propItems.push({ kind: 'prop', key: propKey, rawValue: rawVal });
        }
      }
      if (scriptExpr) {
        const existingScriptIdx = propItems.findIndex((p) => p.key === 'script');
        if (existingScriptIdx !== -1) {
          propItems[existingScriptIdx].rawValue = scriptExpr;
        } else {
          propItems.unshift({ kind: 'prop', key: 'script', rawValue: scriptExpr });
        }
      }

      const newNode = {
        kind: 'node',
        name: nodeName,
        type: nodeType,
        parent: parentPath,
        instance: instanceExpr,
        extraAttrs: [],
        leadingComments: [],
        items: propItems,
      };

      let overwritten = false;
      if (existingIdx !== -1) {
        newNode.leadingComments = doc.nodes[existingIdx].leadingComments || [];
        doc.nodes[existingIdx] = newNode;
        overwritten = true;
      } else {
        const insertIdx = findInsertIndexForParent(doc, parentPath);
        doc.nodes.splice(insertIdx, 0, newNode);
      }

      const serialized = serializeTscnDocument(doc);
      // Verify clean parse round-trip with godotTools.parseTscn before writing.
      const parsedVerify = parseTscn(serialized);
      fs.writeFileSync(scene.absPath, serialized, 'utf8');

      const addedParsedNode = parsedVerify.nodes.find((n) => {
        const p = n.parent === null ? '.' : n.parent === '.' ? n.name : `${n.parent}/${n.name}`;
        return p === fullNodePath;
      });

      return {
        ok: true,
        godotDir,
        scenePath: scene.resPath,
        filePath: scene.absPath,
        nodePath: fullNodePath,
        overwritten,
        loadSteps: parsedVerify.header.load_steps,
        previousLoadSteps,
        extResourcesAdded,
        extResourcesReused,
        node: addedParsedNode || {
          name: nodeName,
          type: nodeType,
          parent: parentPath,
          instance: instanceExpr,
          properties: {},
        },
        warnings,
      };
    },
  });

  // 3. godot_scene_patch
  registry.registerTool({
    name: 'godot_scene_patch',
    description:
      'Applies an atomic batch of operations (set_property, remove_property, remove_node, add_connection) to a Godot 4 .tscn file. Rolls back completely in memory if any operation fails before writing, and recalculates load_steps cleanly.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        scenePath: {
          type: 'string',
          description: 'Target .tscn scene path (res://... or relative to godotDir).',
        },
        operations: {
          type: 'array',
          description: 'Ordered list of atomic patch operations.',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              op: {
                type: 'string',
                enum: ['set_property', 'remove_property', 'remove_node', 'add_connection'],
              },
              nodePath: {
                type: 'string',
                description: 'Target node path relative to scene root ("." for root).',
              },
              key: {
                type: 'string',
                description: 'Property name for set_property / remove_property.',
              },
              value: {
                description: 'Property value for set_property.',
              },
              raw: {
                type: 'boolean',
                description: 'When true on set_property, writes string value verbatim as a Godot expression.',
              },
              signal: {
                type: 'string',
                description: 'Signal name for add_connection.',
              },
              from: {
                type: 'string',
                description: 'Source node path for add_connection.',
              },
              to: {
                type: 'string',
                description: 'Target node path for add_connection.',
              },
              method: {
                type: 'string',
                description: 'Receiver method name for add_connection.',
              },
              flags: {
                type: 'number',
                description: 'Optional integer connection flags for add_connection.',
              },
            },
            required: ['op'],
            additionalProperties: false,
          },
        },
      },
      required: ['godotDir', 'scenePath', 'operations'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const scene = resolveScenePath(godotDir, args.scenePath);

      if (!Array.isArray(args.operations) || args.operations.length === 0) {
        throw createCodedError('operations must be a non-empty array.', 'INVALID_PARAMS');
      }

      const sourceText = fs.readFileSync(scene.absPath, 'utf8');
      const doc = parseTscnDocument(sourceText);
      const previousLoadSteps = doc.header.load_steps;

      const results = [];

      // Apply all operations to the in-memory document first.
      // Any thrown error aborts before writing to disk (atomic rollback).
      for (let i = 0; i < args.operations.length; i += 1) {
        const opSpec = args.operations[i];
        if (!isPlainObject(opSpec) || typeof opSpec.op !== 'string') {
          throw createCodedError(
            `Operation #${i} must be an object with a string "op" field.`,
            'INVALID_OPERATION'
          );
        }

        const opName = opSpec.op;

        if (opName === 'set_property') {
          const targetPath = normalizeNodePath(opSpec.nodePath, { fieldName: 'nodePath' });
          const nodeIdx = findNodeIndexByPath(doc, targetPath);
          if (nodeIdx === -1) {
            throw createCodedError(
              `Operation #${i} (set_property): Node "${targetPath}" not found in "${scene.resPath}".`,
              'NODE_NOT_FOUND'
            );
          }
          const key = validatePropertyKey(opSpec.key);
          if (opSpec.value === undefined) {
            throw createCodedError(
              `Operation #${i} (set_property): value is required for property "${key}".`,
              'INVALID_PARAMS'
            );
          }
          const rawValue = serializeGodotValue(opSpec.value, { raw: opSpec.raw === true });
          const res = setNodePropertyRaw(doc.nodes[nodeIdx], key, rawValue);
          results.push({
            index: i,
            op: opName,
            nodePath: targetPath,
            key,
            action: res.action,
            rawValue,
          });
        } else if (opName === 'remove_property') {
          const targetPath = normalizeNodePath(opSpec.nodePath, { fieldName: 'nodePath' });
          const nodeIdx = findNodeIndexByPath(doc, targetPath);
          if (nodeIdx === -1) {
            throw createCodedError(
              `Operation #${i} (remove_property): Node "${targetPath}" not found in "${scene.resPath}".`,
              'NODE_NOT_FOUND'
            );
          }
          const key = validatePropertyKey(opSpec.key);
          const res = removeNodeProperty(doc.nodes[nodeIdx], key);
          results.push({
            index: i,
            op: opName,
            nodePath: targetPath,
            key,
            removed: res.removed,
          });
        } else if (opName === 'remove_node') {
          const targetPath = normalizeNodePath(opSpec.nodePath, { fieldName: 'nodePath' });
          if (targetPath === '.') {
            throw createCodedError(
              `Operation #${i} (remove_node): Cannot remove scene root node ".".`,
              'CANNOT_REMOVE_ROOT'
            );
          }
          const nodeIdx = findNodeIndexByPath(doc, targetPath);
          if (nodeIdx === -1) {
            throw createCodedError(
              `Operation #${i} (remove_node): Node "${targetPath}" not found in "${scene.resPath}".`,
              'NODE_NOT_FOUND'
            );
          }
          const prefix = `${targetPath}/`;
          const removedSet = new Set();
          const remainingNodes = [];
          for (const node of doc.nodes) {
            const p = getNodeFullPath(node);
            if (p === targetPath || p.startsWith(prefix)) {
              removedSet.add(p);
            } else {
              remainingNodes.push(node);
            }
          }
          doc.nodes = remainingNodes;

          // Clean up any dangling connections referencing removed nodes.
          const beforeConnCount = doc.connections.length;
          doc.connections = doc.connections.filter(
            (conn) => !removedSet.has(conn.from) && !removedSet.has(conn.to)
          );
          const removedConnections = beforeConnCount - doc.connections.length;

          results.push({
            index: i,
            op: opName,
            nodePath: targetPath,
            removedNodes: Array.from(removedSet),
            removedConnections,
          });
        } else if (opName === 'add_connection') {
          const signal = validateIdentifier(opSpec.signal, 'signal');
          const method = validateIdentifier(opSpec.method, 'method');
          const from = normalizeNodePath(opSpec.from, { fieldName: 'from' });
          const to = normalizeNodePath(opSpec.to, { fieldName: 'to' });

          if (findNodeIndexByPath(doc, from) === -1) {
            throw createCodedError(
              `Operation #${i} (add_connection): Source node "${from}" not found in "${scene.resPath}".`,
              'NODE_NOT_FOUND'
            );
          }
          if (findNodeIndexByPath(doc, to) === -1) {
            throw createCodedError(
              `Operation #${i} (add_connection): Target node "${to}" not found in "${scene.resPath}".`,
              'NODE_NOT_FOUND'
            );
          }

          const extraAttrs = [];
          if (opSpec.flags !== undefined && opSpec.flags !== null) {
            if (!Number.isInteger(opSpec.flags) || opSpec.flags < 0) {
              throw createCodedError(
                `Operation #${i} (add_connection): flags must be a non-negative integer.`,
                'INVALID_PARAMS'
              );
            }
            extraAttrs.push({ key: 'flags', rawValue: String(opSpec.flags), parsedValue: opSpec.flags });
          }

          const duplicate = doc.connections.find(
            (c) =>
              c.signal === signal &&
              c.from === from &&
              c.to === to &&
              c.method === method
          );

          if (duplicate) {
            results.push({
              index: i,
              op: opName,
              signal,
              from,
              to,
              method,
              added: false,
              alreadyExists: true,
            });
          } else {
            doc.connections.push({
              signal,
              from,
              to,
              method,
              extraAttrs,
              leadingComments: [],
            });
            results.push({
              index: i,
              op: opName,
              signal,
              from,
              to,
              method,
              added: true,
              alreadyExists: false,
            });
          }
        } else {
          throw createCodedError(
            `Operation #${i}: Unknown patch operation "${opName}". Supported ops: set_property, remove_property, remove_node, add_connection.`,
            'UNKNOWN_OPERATION'
          );
        }
      }

      const serialized = serializeTscnDocument(doc);
      const parsedVerify = parseTscn(serialized);
      fs.writeFileSync(scene.absPath, serialized, 'utf8');

      return {
        ok: true,
        godotDir,
        scenePath: scene.resPath,
        filePath: scene.absPath,
        appliedCount: results.length,
        results,
        loadSteps: parsedVerify.header.load_steps,
        previousLoadSteps,
        nodeCount: parsedVerify.nodes.length,
        connectionCount: parsedVerify.connections.length,
      };
    },
  });

  // 4. godot_gdscript_lint
  registry.registerTool({
    name: 'godot_gdscript_lint',
    description:
      'Lints GDScript (.gd) files in a Godot 4 project: checks that all res:// path literals exist on disk, enforces ADR-SIM-001 presentation-only rules (e.g. flags OS.execute("node", ...)), detects mixed tabs/spaces indentation and missing extends, and runs Godot --headless --check-only --script for real syntax diagnostics.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        scriptPaths: {
          type: 'array',
          description:
            'Optional list of .gd paths (res://... or relative to godotDir) to lint. Defaults to all .gd files in godotDir excluding .godot/.',
          items: { type: 'string' },
        },
        enforcePresentationRules: {
          type: 'boolean',
          description:
            'When true (default), flags ADR-SIM-001 presentation-only violations such as spawning Node from Godot via OS.execute.',
        },
        runGodotCheck: {
          type: 'boolean',
          description:
            'When true (default) and Godot binary is installed, runs Godot --headless --check-only --script for real syntax/parse diagnostics.',
        },
        timeoutMs: {
          type: 'number',
          description: 'Per-script Godot check timeout in milliseconds (default: 15000).',
        },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const enforcePresentationRules = args.enforcePresentationRules !== false;
      const runGodotCheck = args.runGodotCheck !== false;
      const timeoutMs = normalizeInt(args.timeoutMs, DEFAULT_LINT_TIMEOUT_MS, 1000, 120000);

      const targets = resolveScriptTargets(godotDir, args.scriptPaths);
      const godotBinary = runGodotCheck ? detectGodotBinary(godotOverride) : null;
      const canRunGodot = Boolean(runGodotCheck && godotBinary);

      const allErrors = [];
      const allWarnings = [];
      const scriptReports = [];

      for (const script of targets) {
        const sourceText = fs.readFileSync(script.absPath, 'utf8');
        const staticRes = lintGdscriptSource(sourceText, {
          godotDir,
          resPath: script.resPath,
          enforcePresentationRules,
        });

        const scriptErrors = [...staticRes.errors];
        const scriptWarnings = [...staticRes.warnings];
        let godotCheck = {
          ran: false,
          ok: null,
          exitCode: null,
          errors: [],
          warnings: [],
          reason: runGodotCheck ? 'Godot binary not found.' : 'Disabled via runGodotCheck=false.',
        };

        if (canRunGodot) {
          const proc = await runProcess(
            godotBinary,
            ['--headless', '--path', godotDir, '--check-only', '--script', script.resPath],
            { timeoutMs }
          );

          if (proc.spawnError) {
            const spawnErr = {
              severity: 'error',
              rule: 'godot-spawn-error',
              category: 'syntax',
              file: script.resPath,
              line: null,
              message: `Failed to launch Godot "${godotBinary}": ${proc.spawnError.message}`,
            };
            scriptErrors.push(spawnErr);
            godotCheck = {
              ran: false,
              ok: false,
              exitCode: null,
              errors: [spawnErr],
              warnings: [],
              reason: proc.spawnError.message,
            };
          } else {
            const diag = parseGodotDiagnostics(proc.stdout, proc.stderr);
            const gErrors = diag.errors.map((e) => ({
              severity: 'error',
              rule: 'godot-syntax',
              category: 'syntax',
              type: e.type,
              file: e.file || script.resPath,
              line: e.line,
              location: e.location,
              message: e.message,
            }));
            const gWarnings = diag.warnings.map((w) => ({
              severity: 'warning',
              rule: 'godot-warning',
              category: 'syntax',
              type: w.type,
              file: w.file || script.resPath,
              line: w.line,
              location: w.location,
              message: w.message,
            }));

            if (proc.timedOut) {
              gErrors.push({
                severity: 'error',
                rule: 'godot-timeout',
                category: 'syntax',
                type: 'TIMEOUT',
                file: script.resPath,
                line: null,
                location: null,
                message: `Godot --check-only timed out after ${timeoutMs}ms for "${script.resPath}".`,
              });
            } else if (proc.exitCode !== 0 && gErrors.length === 0) {
              gErrors.push({
                severity: 'error',
                rule: 'godot-syntax',
                category: 'syntax',
                type: 'EXIT_ERROR',
                file: script.resPath,
                line: null,
                location: null,
                message:
                  (proc.stderr || proc.stdout || '').trim() ||
                  `Godot --check-only exited with code ${proc.exitCode}.`,
              });
            }

            scriptErrors.push(...gErrors);
            scriptWarnings.push(...gWarnings);

            godotCheck = {
              ran: true,
              ok: !proc.timedOut && proc.exitCode === 0 && gErrors.length === 0,
              exitCode: proc.exitCode,
              durationMs: proc.durationMs,
              errors: gErrors,
              warnings: gWarnings,
            };
          }
        }

        allErrors.push(...scriptErrors);
        allWarnings.push(...scriptWarnings);

        scriptReports.push({
          resPath: script.resPath,
          filePath: script.absPath,
          ok: scriptErrors.length === 0,
          errorCount: scriptErrors.length,
          warningCount: scriptWarnings.length,
          errors: scriptErrors,
          warnings: scriptWarnings,
          godotCheck,
        });
      }

      const issues = [...allErrors, ...allWarnings];
      const presentationViolations = issues.filter((issue) => issue.category === 'architecture');

      return {
        ok: allErrors.length === 0,
        godotDir,
        enforcePresentationRules,
        godotCheckRan: canRunGodot && targets.length > 0,
        godotBinary,
        scriptsChecked: targets.length,
        errorCount: allErrors.length,
        warningCount: allWarnings.length,
        presentationViolationCount: presentationViolations.length,
        errors: allErrors,
        warnings: allWarnings,
        presentationViolations,
        issues,
        scripts: scriptReports,
      };
    },
  });

  return registry;
}

module.exports = {
  registerGodotEditTools,
  GODOT_EDIT_TOOL_NAMES,
  serializeGodotValue,
  serializeInputAction,
  editProjectGodotText,
  parseTscnDocument,
  serializeTscnDocument,
  recalculateLoadSteps,
  lintGdscriptSource,
};
