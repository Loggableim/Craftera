'use strict';

/**
 * Craftera MCP Godot 4 Verify & Visual Feedback Loop Tools (MCP-04).
 *
 * Exposes real Godot 4.7.1 detection, headless project validation with
 * structured error/warning parsing, .tscn scene inspection, real offscreen/windowed
 * viewport PNG screenshot rendering (returned as MCP image content), and
 * SceneTree smoke execution for any external Godot project directory.
 */

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { toolImageResult, toolTextResult } = require('../protocol.js');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_DETECT_TIMEOUT_MS = 10000;
const DEFAULT_VALIDATE_TIMEOUT_MS = 30000;
const DEFAULT_SCREENSHOT_TIMEOUT_MS = 45000;
const DEFAULT_SMOKE_TIMEOUT_MS = 30000;
const DEFAULT_SCREENSHOT_WIDTH = 1280;
const DEFAULT_SCREENSHOT_HEIGHT = 720;
const DEFAULT_WAIT_FRAMES = 4;
const DEFAULT_WAIT_SECONDS = 0.25;
const DEFAULT_SMOKE_FRAMES = 5;

function createCodedError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isExistingFile(filePath) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isExistingDir(dirPath) {
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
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

function normalizeFloat(value, fallback, min, max) {
  if (value === undefined || value === null) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function isExecutableCandidate(candidatePath) {
  if (!candidatePath || typeof candidatePath !== 'string') {
    return false;
  }
  if (!isExistingFile(candidatePath)) {
    return false;
  }
  // On Windows, child_process.spawn without shell can only execute native .exe binaries directly.
  if (process.platform === 'win32' && !candidatePath.toLowerCase().endsWith('.exe')) {
    return false;
  }
  return true;
}

/**
 * Resolves the Godot 4 binary path across:
 *   1. Optional explicit override
 *   2. process.env.GODOT_BIN
 *   3. %USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe
 *   4. %USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64.exe
 *   5. Other Godot binaries in %USERPROFILE%\craftera-tools\godot\
 *   6. PATH fallback (godot4 / godot executables)
 *
 * @param {string} [overrideBin]
 * @returns {string|null} Resolved path to Godot executable, or null if not found.
 */
function detectGodotBinary(overrideBin) {
  if (typeof overrideBin === 'string' && overrideBin.trim()) {
    const trimmed = overrideBin.trim();
    if (isExecutableCandidate(trimmed)) {
      return path.resolve(trimmed);
    }
  }

  const envBin = process.env.GODOT_BIN;
  if (typeof envBin === 'string' && envBin.trim()) {
    const trimmed = envBin.trim();
    if (isExecutableCandidate(trimmed)) {
      return path.resolve(trimmed);
    }
  }

  const home = process.env.USERPROFILE || process.env.HOME || os.homedir() || '';
  if (home) {
    const toolsDir = path.join(home, 'craftera-tools', 'godot');
    const exactCandidates = [
      path.join(toolsDir, 'Godot_v4.7.1-stable_win64_console.exe'),
      path.join(toolsDir, 'Godot_v4.7.1-stable_win64.exe'),
    ];
    for (const candidate of exactCandidates) {
      if (isExecutableCandidate(candidate)) {
        return candidate;
      }
    }

    if (isExistingDir(toolsDir)) {
      try {
        const entries = fs.readdirSync(toolsDir);
        const consoleMatches = entries
          .filter((name) => /^godot.*console.*\.exe$/i.test(name))
          .sort();
        for (const name of consoleMatches) {
          const full = path.join(toolsDir, name);
          if (isExecutableCandidate(full)) {
            return full;
          }
        }
        const generalMatches = entries
          .filter((name) =>
            process.platform === 'win32'
              ? /^godot.*\.exe$/i.test(name)
              : /^godot(?:4)?(?:$|[._-])/i.test(name)
          )
          .sort();
        for (const name of generalMatches) {
          const full = path.join(toolsDir, name);
          if (isExecutableCandidate(full)) {
            return full;
          }
        }
      } catch {
        // Ignore directory listing errors and fall through to PATH scan.
      }
    }
  }

  const pathEnv = process.env.PATH || process.env.Path || '';
  if (pathEnv) {
    const names =
      process.platform === 'win32'
        ? [
            'Godot_v4.7.1-stable_win64_console.exe',
            'Godot_v4.7.1-stable_win64.exe',
            'godot4_console.exe',
            'godot_console.exe',
            'godot4.exe',
            'godot.exe',
          ]
        : ['godot4', 'godot'];

    for (const rawDir of pathEnv.split(path.delimiter)) {
      const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
      if (!dir) continue;
      for (const name of names) {
        const candidate = path.join(dir, name);
        if (isExecutableCandidate(candidate)) {
          return candidate;
        }
      }
    }
  }

  return null;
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

/**
 * Spawns a child process with timeout and captures stdout/stderr.
 */
function runProcess(binary, args, options = {}) {
  const timeoutMs = normalizeInt(options.timeoutMs, DEFAULT_VALIDATE_TIMEOUT_MS, 500, 600000);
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
 * Resolves a Godot project directory containing `project.godot`.
 * If `inputDir` itself has no `project.godot`, checks `path.join(inputDir, 'godot')`.
 */
function resolveGodotDir(inputDir) {
  if (typeof inputDir !== 'string' || !inputDir.trim()) {
    throw createCodedError('godotDir must be a non-empty path string.', 'INVALID_PARAMS');
  }
  const direct = path.resolve(inputDir.trim());
  if (isExistingFile(path.join(direct, 'project.godot'))) {
    return direct;
  }
  const nested = path.join(direct, 'godot');
  if (isExistingFile(path.join(nested, 'project.godot'))) {
    return nested;
  }
  throw createCodedError(
    `project.godot not found in "${direct}" (or "${nested}").`,
    'GODOT_PROJECT_NOT_FOUND'
  );
}

/**
 * Extracts `application/run/main_scene` from `project.godot`.
 */
function readMainSceneFromProjectGodot(godotDir) {
  const projectFile = path.join(godotDir, 'project.godot');
  if (!isExistingFile(projectFile)) {
    return null;
  }
  const text = fs.readFileSync(projectFile, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  let currentSection = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }
    if (currentSection === 'application') {
      const match = /^run\/main_scene\s*=\s*"([^"]+)"/.exec(line);
      if (match) {
        return match[1].trim();
      }
    }
  }
  return null;
}

/**
 * Resolves a Godot scene path (`res://...`, relative path, or in-project absolute path)
 * into `{ resPath, absPath, relativePath }` and validates it stays inside `godotDir`.
 */
function resolveScenePath(godotDir, scenePath) {
  if (typeof scenePath !== 'string' || !scenePath.trim()) {
    throw createCodedError('scenePath must be a non-empty string.', 'INVALID_PARAMS');
  }

  let raw = scenePath.trim();
  let relPosix;

  if (raw.startsWith('res://')) {
    relPosix = raw.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
  } else if (path.isAbsolute(raw)) {
    const absCandidate = path.resolve(raw);
    if (!isWithinRoot(absCandidate, godotDir)) {
      throw createCodedError(
        `Scene path "${scenePath}" escapes Godot project directory "${godotDir}".`,
        'INVALID_SCENE_PATH'
      );
    }
    relPosix = path.relative(godotDir, absCandidate).replace(/\\/g, '/');
  } else {
    relPosix = raw.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
  }

  if (!relPosix) {
    throw createCodedError(`Invalid scenePath: "${scenePath}".`, 'INVALID_SCENE_PATH');
  }

  const absPath = path.resolve(godotDir, relPosix);
  if (!isWithinRoot(absPath, godotDir)) {
    throw createCodedError(
      `Scene path "${scenePath}" escapes Godot project directory "${godotDir}".`,
      'INVALID_SCENE_PATH'
    );
  }
  if (!isExistingFile(absPath)) {
    throw createCodedError(
      `Scene file not found: "res://${relPosix}" (${absPath}).`,
      'SCENE_NOT_FOUND'
    );
  }

  const normalizedRel = path.relative(godotDir, absPath).replace(/\\/g, '/');
  return {
    resPath: `res://${normalizedRel}`,
    absPath,
    relativePath: normalizedRel,
  };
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

/**
 * Parses Godot 4 diagnostic lines from stdout and stderr into structured errors and warnings.
 */
function parseGodotDiagnostics(stdout = '', stderr = '') {
  const errors = [];
  const warnings = [];

  const parseStream = (text, source) => {
    if (!text) return;
    const lines = String(text).split(/\r?\n/);

    for (let i = 0; i < lines.length; i += 1) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      let severity = null;
      let type = null;
      let message = null;

      const errMatch = /^((?:USER\s+)?(?:SCRIPT\s+|SHADER\s+)?ERROR):\s*(.*)$/i.exec(trimmed);
      if (errMatch) {
        severity = 'error';
        type = errMatch[1].replace(/\s+/g, ' ').toUpperCase();
        message = errMatch[2].trim();
      } else {
        const parseErrMatch = /^(Parse Error):\s*(.*)$/i.exec(trimmed);
        if (parseErrMatch) {
          severity = 'error';
          type = 'Parse Error';
          message = parseErrMatch[2].trim();
        } else {
          const warnMatch = /^((?:USER\s+)?WARNING):\s*(.*)$/i.exec(trimmed);
          if (warnMatch) {
            severity = 'warning';
            type = warnMatch[1].replace(/\s+/g, ' ').toUpperCase();
            message = warnMatch[2].trim();
          }
        }
      }

      if (!severity) continue;

      let location = null;
      let file = null;
      let line = null;
      const backtrace = [];
      const rawLines = [rawLine];

      // Consume Godot's indented continuation lines ("   at: ...", GDScript backtrace).
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const atMatch = /^\s+at:\s*(.+)$/.exec(nextLine);
        if (atMatch) {
          location = atMatch[1].trim();
          const locDetail = /\(([^()]+):(\d+)\)\s*$/.exec(location);
          if (locDetail) {
            file = locDetail[1].trim();
            line = Number.parseInt(locDetail[2], 10);
          }
          rawLines.push(nextLine);
          i += 1;
          continue;
        }
        if (/^\s+GDScript backtrace\b/i.test(nextLine)) {
          rawLines.push(nextLine);
          i += 1;
          continue;
        }
        const frameMatch = /^\s+(\[\d+\]\s+.+)$/.exec(nextLine);
        if (frameMatch) {
          backtrace.push(frameMatch[1].trim());
          rawLines.push(nextLine);
          i += 1;
          continue;
        }
        break;
      }

      const entry = {
        severity,
        type,
        message,
        location,
        file,
        line,
        source,
        raw: rawLines.join('\n'),
      };
      if (backtrace.length > 0) {
        entry.backtrace = backtrace;
      }

      if (severity === 'error') {
        errors.push(entry);
      } else {
        warnings.push(entry);
      }
    }
  };

  parseStream(stderr, 'stderr');
  parseStream(stdout, 'stdout');

  return { errors, warnings };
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

function isSingleQuotedString(str) {
  if (str.length < 2 || str[0] !== '"' || str[str.length - 1] !== '"') {
    return false;
  }
  let escaped = false;
  for (let i = 1; i < str.length - 1; i += 1) {
    const ch = str[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      return false;
    }
  }
  return !escaped;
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
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    }
  }

  return !inString && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0;
}

function parseTscnValue(rawValue) {
  const trimmed = String(rawValue).trim();
  if (isSingleQuotedString(trimmed)) {
    return unescapeGdString(trimmed.slice(1, -1));
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(n)) return n;
  }
  if (/^-?\d+\.\d+(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const f = Number.parseFloat(trimmed);
    if (Number.isFinite(f)) return f;
  }
  return trimmed;
}

/**
 * Parses a `.tscn` section header line like:
 *   [node name="room.generator" parent="BunkerShell/Rooms" instance=ExtResource("12_room")]
 */
function parseSectionHeader(line) {
  const trimmed = line.trim();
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
  const attrs = {};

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
    i += 1; // skip '='
    while (i < len && /\s/.test(inner[i])) i += 1;
    if (i >= len) {
      attrs[key] = '';
      break;
    }

    if (inner[i] === '"') {
      i += 1;
      let val = '';
      let escaped = false;
      while (i < len) {
        const ch = inner[i];
        if (escaped) {
          val += '\\' + ch;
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
        val += ch;
        i += 1;
      }
      attrs[key] = unescapeGdString(val);
    } else {
      const valStart = i;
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
      attrs[key] = parseTscnValue(inner.slice(valStart, i));
    }
  }

  return { tag, attrs };
}

/**
 * Parses Godot 4 `.tscn` text format into structured JSON.
 */
function parseTscn(sourceText) {
  const cleanText = String(sourceText || '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/);

  const header = {
    load_steps: null,
    format: null,
    uid: null,
  };
  const extResources = [];
  const subResources = [];
  const nodes = [];
  const connections = [];

  let currentNode = null;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith(';')) {
      continue;
    }

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const section = parseSectionHeader(trimmed);
      if (!section) continue;

      currentNode = null;
      const { tag, attrs } = section;

      if (tag === 'gd_scene') {
        header.load_steps =
          attrs.load_steps !== undefined && attrs.load_steps !== null
            ? Number(attrs.load_steps)
            : null;
        header.format =
          attrs.format !== undefined && attrs.format !== null ? Number(attrs.format) : null;
        header.uid = attrs.uid !== undefined && attrs.uid !== null ? String(attrs.uid) : null;
      } else if (tag === 'ext_resource') {
        extResources.push({
          id: attrs.id !== undefined && attrs.id !== null ? String(attrs.id) : null,
          type: attrs.type !== undefined && attrs.type !== null ? String(attrs.type) : null,
          path: attrs.path !== undefined && attrs.path !== null ? String(attrs.path) : null,
          uid: attrs.uid !== undefined && attrs.uid !== null ? String(attrs.uid) : null,
        });
      } else if (tag === 'sub_resource') {
        subResources.push({
          id: attrs.id !== undefined && attrs.id !== null ? String(attrs.id) : null,
          type: attrs.type !== undefined && attrs.type !== null ? String(attrs.type) : null,
        });
      } else if (tag === 'node') {
        const nodeObj = {
          name: attrs.name !== undefined && attrs.name !== null ? String(attrs.name) : null,
          type: attrs.type !== undefined && attrs.type !== null ? String(attrs.type) : null,
          parent: attrs.parent !== undefined && attrs.parent !== null ? String(attrs.parent) : null,
          instance:
            attrs.instance !== undefined && attrs.instance !== null ? String(attrs.instance) : null,
          properties: {},
        };
        nodes.push(nodeObj);
        currentNode = nodeObj;
      } else if (tag === 'connection') {
        connections.push({
          signal: attrs.signal !== undefined && attrs.signal !== null ? String(attrs.signal) : null,
          from: attrs.from !== undefined && attrs.from !== null ? String(attrs.from) : null,
          to: attrs.to !== undefined && attrs.to !== null ? String(attrs.to) : null,
          method: attrs.method !== undefined && attrs.method !== null ? String(attrs.method) : null,
        });
      }
      continue;
    }

    if (currentNode) {
      const eqIdx = rawLine.indexOf('=');
      if (eqIdx === -1) continue;
      const propName = rawLine.slice(0, eqIdx).trim();
      if (!propName) continue;
      let propRaw = rawLine.slice(eqIdx + 1).trim();
      while (!isValueBalanced(propRaw) && i + 1 < lines.length) {
        i += 1;
        propRaw += '\n' + lines[i];
      }
      currentNode.properties[propName] = parseTscnValue(propRaw);
    }
  }

  return {
    header,
    extResources,
    subResources,
    nodes,
    connections,
  };
}

/**
 * Verifies PNG magic bytes and reads width, height, and byteSize from a PNG buffer.
 */
function readPngMetadata(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    return { valid: false, error: 'PNG file is empty or truncated (< 24 bytes).' };
  }
  if (!buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return { valid: false, error: 'File does not start with valid PNG magic bytes.' };
  }
  const ihdrTag = buffer.subarray(12, 16).toString('ascii');
  if (ihdrTag !== 'IHDR') {
    return { valid: false, error: `Expected PNG IHDR chunk, found "${ihdrTag}".` };
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width <= 0 || height <= 0) {
    return { valid: false, error: `Invalid PNG dimensions: ${width}x${height}.` };
  }
  return {
    valid: true,
    width,
    height,
    byteSize: buffer.length,
  };
}

function makeTempScriptDir(prefix) {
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

function buildScreenshotScript({ sceneResPath, outAbsPath, waitFrames, waitSeconds }) {
  const normalizedOut = outAbsPath.replace(/\\/g, '/');
  return [
    'extends SceneTree',
    '',
    'func _initialize() -> void:',
    '\t_run()',
    '',
    'func _run() -> void:',
    `\tvar scene_path: String = ${JSON.stringify(sceneResPath)}`,
    `\tvar out_path: String = ${JSON.stringify(normalizedOut)}`,
    `\tvar wait_frames: int = ${waitFrames}`,
    `\tvar wait_seconds: float = ${waitSeconds}`,
    '\tvar packed: Resource = load(scene_path)',
    '\tif packed == null or not (packed is PackedScene):',
    '\t\tprinterr("ERROR: CRAFTERA_CAPTURE_FAIL load %s" % scene_path)',
    '\t\tquit(1)',
    '\t\treturn',
    '\tvar instance: Node = (packed as PackedScene).instantiate()',
    '\tif instance == null:',
    '\t\tprinterr("ERROR: CRAFTERA_CAPTURE_FAIL instantiate %s" % scene_path)',
    '\t\tquit(1)',
    '\t\treturn',
    '\tget_root().add_child(instance)',
    '\tcurrent_scene = instance',
    '\tfor _i in range(wait_frames):',
    '\t\tawait process_frame',
    '\tif wait_seconds > 0.0:',
    '\t\tawait create_timer(wait_seconds).timeout',
    '\tawait RenderingServer.frame_post_draw',
    '\tvar viewport_tex := get_root().get_texture()',
    '\tif viewport_tex == null:',
    '\t\tprinterr("ERROR: CRAFTERA_CAPTURE_FAIL viewport texture unavailable")',
    '\t\tquit(1)',
    '\t\treturn',
    '\tvar image := viewport_tex.get_image()',
    '\tif image == null:',
    '\t\tprinterr("ERROR: CRAFTERA_CAPTURE_FAIL null image")',
    '\t\tquit(1)',
    '\t\treturn',
    '\tvar err := image.save_png(out_path)',
    '\tif err != OK:',
    '\t\tprinterr("ERROR: CRAFTERA_CAPTURE_FAIL save_png code=%d path=%s" % [err, out_path])',
    '\t\tquit(1)',
    '\t\treturn',
    '\tprint("CRAFTERA_CAPTURE_OK %dx%d" % [image.get_width(), image.get_height()])',
    '\tquit(0)',
    '',
  ].join('\n');
}

function buildSmokeScript({ sceneResPath, frames }) {
  return [
    'extends SceneTree',
    '',
    'func _initialize() -> void:',
    '\t_run()',
    '',
    'func _count_nodes(node: Node) -> int:',
    '\tvar total: int = 1',
    '\tfor child in node.get_children():',
    '\t\ttotal += _count_nodes(child)',
    '\treturn total',
    '',
    'func _collect_direct_children(node: Node) -> Array:',
    '\tvar items: Array = []',
    '\tfor child in node.get_children():',
    '\t\titems.append({',
    '\t\t\t"name": String(child.name),',
    '\t\t\t"class": child.get_class(),',
    '\t\t})',
    '\treturn items',
    '',
    'func _run() -> void:',
    `\tvar scene_path: String = ${JSON.stringify(sceneResPath)}`,
    `\tvar frames_to_step: int = ${frames}`,
    '\tvar packed: Resource = load(scene_path)',
    '\tif packed == null or not (packed is PackedScene):',
    '\t\tprinterr("ERROR: CRAFTERA_SMOKE_FAIL load %s" % scene_path)',
    '\t\tquit(1)',
    '\t\treturn',
    '\tvar instance: Node = (packed as PackedScene).instantiate()',
    '\tif instance == null:',
    '\t\tprinterr("ERROR: CRAFTERA_SMOKE_FAIL instantiate %s" % scene_path)',
    '\t\tquit(1)',
    '\t\treturn',
    '\tget_root().add_child(instance)',
    '\tcurrent_scene = instance',
    '\tvar frames_completed: int = 0',
    '\tfor _i in range(frames_to_step):',
    '\t\tawait process_frame',
    '\t\tframes_completed += 1',
    '\tvar report := {',
    '\t\t"scenePath": scene_path,',
    '\t\t"rootName": String(instance.name),',
    '\t\t"rootClass": instance.get_class(),',
    '\t\t"nodeCount": _count_nodes(instance),',
    '\t\t"directChildren": _collect_direct_children(instance),',
    '\t\t"framesCompleted": frames_completed,',
    '\t}',
    '\tprint("CRAFTERA_SMOKE_JSON " + JSON.stringify(report))',
    '\tquit(0)',
    '',
  ].join('\n');
}

/**
 * Registers all 5 Godot verification & visual feedback MCP tools on `registry`.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string} [options.godotBin] Optional explicit Godot executable override.
 */
function registerGodotTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw createCodedError('registerGodotTools requires an McpRegistry instance.', 'INVALID_PARAMS');
  }

  const godotOverride = options.godotBin;

  // 1. godot_detect
  registry.registerTool({
    name: 'godot_detect',
    description:
      'Detects the installed Godot 4 binary (GODOT_BIN, %USERPROFILE%\\craftera-tools\\godot, or PATH) and runs --version.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: async () => {
      const binaryPath = detectGodotBinary(godotOverride);
      if (!binaryPath) {
        return { found: false, binaryPath: null, version: null };
      }

      const res = await runProcess(binaryPath, ['--version'], {
        timeoutMs: DEFAULT_DETECT_TIMEOUT_MS,
      });

      if (res.spawnError || res.timedOut || res.exitCode !== 0) {
        return { found: false, binaryPath: null, version: null };
      }

      const rawVersion = (res.stdout || res.stderr || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);

      if (!rawVersion) {
        return { found: false, binaryPath: null, version: null };
      }

      return {
        found: true,
        binaryPath,
        version: rawVersion,
      };
    },
  });

  // 2. godot_validate
  registry.registerTool({
    name: 'godot_validate',
    description:
      'Runs headless Godot validation (--headless --path <godotDir> --quit) and parses structured errors and warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        timeoutMs: {
          type: 'number',
          description: 'Execution timeout in milliseconds (default: 30000).',
        },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const binaryPath = requireGodotBinary(godotOverride);
      const timeoutMs = normalizeInt(args.timeoutMs, DEFAULT_VALIDATE_TIMEOUT_MS, 1000, 300000);

      const res = await runProcess(binaryPath, ['--headless', '--path', godotDir, '--quit'], {
        timeoutMs,
      });

      if (res.spawnError) {
        throw createCodedError(
          `Failed to launch Godot "${binaryPath}": ${res.spawnError.message}`,
          'GODOT_SPAWN_ERROR'
        );
      }

      const { errors, warnings } = parseGodotDiagnostics(res.stdout, res.stderr);
      if (res.timedOut) {
        errors.push({
          severity: 'error',
          type: 'TIMEOUT',
          message: `Godot validation timed out after ${timeoutMs}ms.`,
          location: null,
          file: null,
          line: null,
          source: 'runner',
          raw: '',
        });
      }

      const ok = !res.timedOut && res.exitCode === 0 && errors.length === 0;
      return {
        ok,
        godotDir,
        exitCode: res.exitCode,
        errors,
        warnings,
        stdout: res.stdout,
        stderr: res.stderr,
        durationMs: res.durationMs,
      };
    },
  });

  // 3. godot_inspect_scene
  registry.registerTool({
    name: 'godot_inspect_scene',
    description:
      'Parses a Godot .tscn scene file into structured JSON (header, extResources, subResources, nodes, connections, missingExtResources).',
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
          description: 'Scene path (e.g. res://scenes/main_menu.tscn or scenes/main_menu.tscn).',
        },
      },
      required: ['godotDir', 'scenePath'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const scene = resolveScenePath(godotDir, args.scenePath);
      const content = fs.readFileSync(scene.absPath, 'utf8');
      const parsed = parseTscn(content);

      const missingExtResources = [];
      const seenMissing = new Set();

      for (const ext of parsed.extResources) {
        if (!ext.path || !ext.path.startsWith('res://')) continue;
        const rel = ext.path.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
        const targetAbs = path.resolve(godotDir, rel);
        const exists = isWithinRoot(targetAbs, godotDir) && isExistingFile(targetAbs);
        if (!exists && !seenMissing.has(ext.path)) {
          seenMissing.add(ext.path);
          missingExtResources.push(ext.path);
        }
      }

      return {
        ok: true,
        godotDir,
        scenePath: scene.resPath,
        filePath: scene.absPath,
        header: parsed.header,
        extResources: parsed.extResources,
        subResources: parsed.subResources,
        nodes: parsed.nodes,
        connections: parsed.connections,
        missingExtResources,
      };
    },
  });

  // 4. godot_render_screenshot
  registry.registerTool({
    name: 'godot_render_screenshot',
    description:
      'Renders a real PNG screenshot of a Godot scene using the Godot 4 renderer and returns MCP image content plus metadata.',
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
          description:
            'Scene path (res://... or relative). Auto-resolved from project.godot run/main_scene if omitted.',
        },
        outputPath: {
          type: 'string',
          description:
            'Optional filesystem path for the output PNG. Defaults to a unique PNG in os.tmpdir().',
        },
        width: {
          type: 'number',
          description: 'Viewport width in pixels (default: 1280).',
        },
        height: {
          type: 'number',
          description: 'Viewport height in pixels (default: 720).',
        },
        waitFrames: {
          type: 'number',
          description: 'Number of process frames to wait before capture (default: 4).',
        },
        waitSeconds: {
          type: 'number',
          description: 'Extra seconds to wait after waitFrames before capture (default: 0.25).',
        },
        includeBase64: {
          type: 'boolean',
          description:
            'When true (default), returns MCP image content (base64 PNG) alongside JSON metadata; when false, returns text metadata only.',
        },
        timeoutMs: {
          type: 'number',
          description: 'Execution timeout in milliseconds (default: 45000).',
        },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const binaryPath = requireGodotBinary(godotOverride);
      const scene = resolveTargetScene(godotDir, args.scenePath);

      const width = normalizeInt(args.width, DEFAULT_SCREENSHOT_WIDTH, 64, 4096);
      const height = normalizeInt(args.height, DEFAULT_SCREENSHOT_HEIGHT, 64, 4096);
      const waitFrames = normalizeInt(args.waitFrames, DEFAULT_WAIT_FRAMES, 0, 600);
      const waitSeconds = normalizeFloat(args.waitSeconds, DEFAULT_WAIT_SECONDS, 0, 60);
      const includeBase64 = args.includeBase64 !== false;
      const timeoutMs = normalizeInt(args.timeoutMs, DEFAULT_SCREENSHOT_TIMEOUT_MS, 2000, 300000);

      let outAbsPath;
      if (typeof args.outputPath === 'string' && args.outputPath.trim()) {
        outAbsPath = path.resolve(args.outputPath.trim());
        fs.mkdirSync(path.dirname(outAbsPath), { recursive: true });
      } else {
        const unique = `${Date.now()}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
        outAbsPath = path.join(os.tmpdir(), `craftera-screenshot-${unique}.png`);
      }

      const tempDir = makeTempScriptDir('craftera-godot-capture-');
      const tempScriptPath = path.join(tempDir, 'capture.gd');

      try {
        const gdScript = buildScreenshotScript({
          sceneResPath: scene.resPath,
          outAbsPath,
          waitFrames,
          waitSeconds,
        });
        fs.writeFileSync(tempScriptPath, gdScript, 'utf8');

        const res = await runProcess(
          binaryPath,
          ['--path', godotDir, '--resolution', `${width}x${height}`, '--script', tempScriptPath],
          { timeoutMs }
        );

        if (res.spawnError) {
          throw createCodedError(
            `Failed to launch Godot "${binaryPath}": ${res.spawnError.message}`,
            'GODOT_SPAWN_ERROR'
          );
        }

        const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);

        if (res.timedOut) {
          throw createCodedError(
            `Godot screenshot capture timed out after ${timeoutMs}ms for ${scene.resPath}.`,
            'GODOT_TIMEOUT'
          );
        }

        if (res.exitCode !== 0 || !isExistingFile(outAbsPath)) {
          const detail = (res.stderr || res.stdout || '').trim();
          throw createCodedError(
            `Godot screenshot capture failed (exitCode=${res.exitCode}) for ${scene.resPath}: ${detail}`,
            'GODOT_SCREENSHOT_FAILED'
          );
        }

        const pngBuffer = fs.readFileSync(outAbsPath);
        const pngMeta = readPngMetadata(pngBuffer);
        if (!pngMeta.valid) {
          throw createCodedError(
            `Rendered file at "${outAbsPath}" is not a valid PNG: ${pngMeta.error}`,
            'INVALID_PNG'
          );
        }

        const metadata = {
          ok: true,
          godotDir,
          scenePath: scene.resPath,
          outputPath: outAbsPath,
          width: pngMeta.width,
          height: pngMeta.height,
          byteSize: pngMeta.byteSize,
          mimeType: 'image/png',
          durationMs: res.durationMs,
          errors: diagnostics.errors,
          warnings: diagnostics.warnings,
          stdout: res.stdout,
          stderr: res.stderr,
        };

        if (!includeBase64) {
          return toolTextResult(metadata, false);
        }

        return toolImageResult(pngBuffer.toString('base64'), 'image/png', metadata);
      } finally {
        safeRemoveDir(tempDir);
      }
    },
  });

  // 5. godot_run_smoke
  registry.registerTool({
    name: 'godot_run_smoke',
    description:
      'Loads a Godot scene in a temporary SceneTree runner, steps N frames, checks runtime/script errors, and returns scene root info and node count.',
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
          description:
            'Scene path (res://... or relative). Auto-resolved from project.godot run/main_scene if omitted.',
        },
        frames: {
          type: 'number',
          description: 'Number of process frames to step (default: 5).',
        },
        headless: {
          type: 'boolean',
          description: 'Run Godot with --headless (default: true).',
        },
        timeoutMs: {
          type: 'number',
          description: 'Execution timeout in milliseconds (default: 30000).',
        },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      const binaryPath = requireGodotBinary(godotOverride);
      const scene = resolveTargetScene(godotDir, args.scenePath);

      const frames = normalizeInt(args.frames, DEFAULT_SMOKE_FRAMES, 1, 600);
      const headless = args.headless !== false;
      const timeoutMs = normalizeInt(args.timeoutMs, DEFAULT_SMOKE_TIMEOUT_MS, 1000, 300000);

      const tempDir = makeTempScriptDir('craftera-godot-smoke-');
      const tempScriptPath = path.join(tempDir, 'smoke.gd');

      try {
        const gdScript = buildSmokeScript({
          sceneResPath: scene.resPath,
          frames,
        });
        fs.writeFileSync(tempScriptPath, gdScript, 'utf8');

        const cliArgs = [];
        if (headless) {
          cliArgs.push('--headless');
        }
        cliArgs.push('--path', godotDir, '--script', tempScriptPath);

        const res = await runProcess(binaryPath, cliArgs, { timeoutMs });
        if (res.spawnError) {
          throw createCodedError(
            `Failed to launch Godot "${binaryPath}": ${res.spawnError.message}`,
            'GODOT_SPAWN_ERROR'
          );
        }

        const diagnostics = parseGodotDiagnostics(res.stdout, res.stderr);
        if (res.timedOut) {
          diagnostics.errors.push({
            severity: 'error',
            type: 'TIMEOUT',
            message: `Godot smoke run timed out after ${timeoutMs}ms.`,
            location: null,
            file: null,
            line: null,
            source: 'runner',
            raw: '',
          });
        }

        let report = null;
        for (const line of String(res.stdout || '').split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed.startsWith('CRAFTERA_SMOKE_JSON ')) {
            try {
              report = JSON.parse(trimmed.slice('CRAFTERA_SMOKE_JSON '.length));
            } catch {
              report = null;
            }
          }
        }

        const ok =
          !res.timedOut &&
          res.exitCode === 0 &&
          report !== null &&
          diagnostics.errors.length === 0;

        return {
          ok,
          godotDir,
          scenePath: scene.resPath,
          headless,
          framesRequested: frames,
          framesCompleted: report ? report.framesCompleted : 0,
          root: report
            ? {
                name: report.rootName,
                class: report.rootClass,
                directChildren: Array.isArray(report.directChildren)
                  ? report.directChildren
                  : [],
              }
            : null,
          nodeCount: report && typeof report.nodeCount === 'number' ? report.nodeCount : 0,
          exitCode: res.exitCode,
          errors: diagnostics.errors,
          warnings: diagnostics.warnings,
          stdout: res.stdout,
          stderr: res.stderr,
          durationMs: res.durationMs,
        };
      } finally {
        safeRemoveDir(tempDir);
      }
    },
  });

  return registry;
}

module.exports = {
  registerGodotTools,
  detectGodotBinary,
  resolveGodotDir,
  resolveScenePath,
  readMainSceneFromProjectGodot,
  parseGodotDiagnostics,
  parseTscn,
  readPngMetadata,
};
