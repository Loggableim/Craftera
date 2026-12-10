'use strict';

/**
 * Craftera MCP Asset, Placeholder & Audio Pipeline Tools (MCP-09).
 *
 * Pure Node.js >= 18 CommonJS, zero external dependencies:
 *   1. asset_catalog_search      - Searches Craftera's shared CC0 asset library
 *                                  (runtime/assets/sprites, runtime/assets/models,
 *                                   runtime/assets/audio, runtime/assets/textures,
 *                                   studio/assets/catalog.json).
 *   2. asset_generate_placeholder - Procedural RGBA PNG (pure-JS CRC32 + node:zlib),
 *                                   SVG icon/card, and Godot 4 UI Theme (.tres).
 *   3. audio_setup_buses         - Generates a Godot 4 AudioBusLayout (.tres) and
 *                                  wires [audio] buses/default_bus_layout in project.godot.
 *   4. asset_hygiene_check       - Scans a Godot project for missing res:// references,
 *                                  unreferenced assets under assets/, oversized files,
 *                                  and license manifest presence.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { resolveGodotDir, parseTscn } = require('./godotTools.js');

const DEFAULT_ENGINE_ROOT = path.resolve(__dirname, '..', '..');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ASSET_TOOL_NAMES = Object.freeze([
  'asset_catalog_search',
  'asset_generate_placeholder',
  'audio_setup_buses',
  'asset_hygiene_check',
]);

const VALID_CATALOG_KINDS = Object.freeze(['sprite', 'model', 'ui', 'audio', 'all']);
const VALID_PLACEHOLDER_KINDS = Object.freeze(['png', 'sprite', 'svg', 'theme']);

const DEFAULT_BUS_PRESET = Object.freeze([
  Object.freeze({ name: 'Master', volumeDb: 0.0, send: 'Master', solo: false, mute: false, bypassFx: false }),
  Object.freeze({ name: 'Music', volumeDb: -4.0, send: 'Master', solo: false, mute: false, bypassFx: false }),
  Object.freeze({ name: 'SFX', volumeDb: 0.0, send: 'Master', solo: false, mute: false, bypassFx: false }),
  Object.freeze({ name: 'UI', volumeDb: -2.0, send: 'Master', solo: false, mute: false, bypassFx: false }),
]);

const DEFAULT_PRIMARY_COLOR = '#1b1e23';
const DEFAULT_ACCENT_COLOR = '#d4af37';

const NAMED_COLORS = Object.freeze({
  charcoal: '#1b1e23',
  gold: '#d4af37',
  amber: '#e09f3e',
  slate: '#334155',
  navy: '#1e293b',
  crimson: '#c0392b',
  emerald: '#2ecc71',
  cyan: '#22d3ee',
  indigo: '#4f46e5',
  white: '#f8fafc',
  black: '#0b0d10',
});

const SPRITE_EXTENSIONS = new Set(['.png', '.svg', '.webp', '.jpg', '.jpeg', '.tres']);
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf', '.fbx', '.obj']);
const AUDIO_EXTENSIONS = new Set(['.wav', '.ogg', '.mp3', '.flac']);
const TEXTURE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const UI_SPRITE_PACK_PREFIXES = [
  'ui/',
  'kenney/ui-pack/',
  'kenney/input-prompts/',
  'oga/owlish-rpg-ui/',
  'oga/buch-ui-pieces/',
];

const HYGIENE_IGNORED_DIRS = new Set(['.godot', '.git', 'node_modules', '.import']);
const HYGIENE_SIDECAR_EXTENSIONS = new Set(['.import', '.uid']);
const HYGIENE_METADATA_FILENAME_RE =
  /^(?:license.*|copying.*|source\.md|asset_index\.md|readme.*|catalog\.md|ship_exclude\.md|manifest\.csv|\.gitkeep|\.ds_store|thumbs\.db)$/i;
const LICENSE_MANIFEST_FILENAME_RE = /^(?:license.*|asset_index\.md|source\.md)$/i;

// IEEE 802.3 CRC32 lookup table for PNG chunk checksums.
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

const catalogCache = new Map();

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

function toPosixPath(filePath) {
  return String(filePath || '').replace(/\\/g, '/');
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

function assertAllowedRoots(resolvedPath, allowedRoots, label) {
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) {
    return;
  }
  const validRoots = allowedRoots
    .filter((root) => typeof root === 'string' && root.trim().length > 0)
    .map((root) => path.resolve(root.trim()));
  if (validRoots.length === 0) {
    return;
  }
  if (!validRoots.some((root) => isWithinRoot(resolvedPath, root))) {
    throw createCodedError(
      `${label} "${resolvedPath}" is outside allowedRoots.`,
      'PATH_NOT_ALLOWED'
    );
  }
}

function normalizeInt(value, fallback, min, max) {
  if (value === undefined || value === null) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw createCodedError(`Expected a finite numeric value, received: ${value}`, 'INVALID_PARAMS');
  }
  const rounded = Math.trunc(num);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

function normalizeNumber(value, fallback, min, max, fieldName) {
  if (value === undefined || value === null) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw createCodedError(`${fieldName} must be a finite number.`, 'INVALID_PARAMS');
  }
  if (num < min || num > max) {
    throw createCodedError(
      `${fieldName} must be between ${min} and ${max}, received ${num}.`,
      'INVALID_PARAMS'
    );
  }
  return num;
}

function validateOutputFilePath(rawPath, allowedRoots, label = 'outputPath') {
  if (typeof rawPath !== 'string' || rawPath.includes('\0') || !rawPath.trim()) {
    throw createCodedError(`${label} must be a non-empty path string.`, 'INVALID_PATH');
  }
  const resolved = path.resolve(rawPath.trim());
  assertAllowedRoots(resolved, allowedRoots, label);
  return resolved;
}

// ---------------------------------------------------------------------------
// Color utilities (hex parsing, blending, luminance, Godot Color formatting)
// ---------------------------------------------------------------------------

function clampByte(val) {
  return Math.max(0, Math.min(255, Math.round(val)));
}

/**
 * Parses a hex color string (#rgb, #rgba, #rrggbb, #rrggbbaa) or common color name.
 * @param {string} input
 * @param {string} fallback
 * @returns {{ r: number, g: number, b: number, a: number, hex: string }}
 */
function parseHexColor(input, fallback = DEFAULT_PRIMARY_COLOR) {
  const raw = input === undefined || input === null || input === '' ? fallback : input;
  if (typeof raw !== 'string') {
    throw createCodedError(`Color must be a hex string, received ${typeof raw}.`, 'INVALID_COLOR');
  }
  let trimmed = raw.trim().toLowerCase();
  if (NAMED_COLORS[trimmed]) {
    trimmed = NAMED_COLORS[trimmed];
  }
  if (trimmed.startsWith('#')) {
    trimmed = trimmed.slice(1);
  }

  let r;
  let g;
  let b;
  let a = 255;

  if (/^[0-9a-f]{3}$/.test(trimmed)) {
    r = Number.parseInt(trimmed[0] + trimmed[0], 16);
    g = Number.parseInt(trimmed[1] + trimmed[1], 16);
    b = Number.parseInt(trimmed[2] + trimmed[2], 16);
  } else if (/^[0-9a-f]{4}$/.test(trimmed)) {
    r = Number.parseInt(trimmed[0] + trimmed[0], 16);
    g = Number.parseInt(trimmed[1] + trimmed[1], 16);
    b = Number.parseInt(trimmed[2] + trimmed[2], 16);
    a = Number.parseInt(trimmed[3] + trimmed[3], 16);
  } else if (/^[0-9a-f]{6}$/.test(trimmed)) {
    r = Number.parseInt(trimmed.slice(0, 2), 16);
    g = Number.parseInt(trimmed.slice(2, 4), 16);
    b = Number.parseInt(trimmed.slice(4, 6), 16);
  } else if (/^[0-9a-f]{8}$/.test(trimmed)) {
    r = Number.parseInt(trimmed.slice(0, 2), 16);
    g = Number.parseInt(trimmed.slice(2, 4), 16);
    b = Number.parseInt(trimmed.slice(4, 6), 16);
    a = Number.parseInt(trimmed.slice(6, 8), 16);
  } else {
    throw createCodedError(
      `Invalid color "${raw}". Use hex notation such as "#1b1e23" or "#d4af37".`,
      'INVALID_COLOR'
    );
  }

  const hex =
    '#' +
    [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('') +
    (a < 255 ? a.toString(16).padStart(2, '0') : '');

  return { r, g, b, a, hex };
}

function mixColors(base, target, amount) {
  const t = Math.max(0, Math.min(1, amount));
  const r = clampByte(base.r + (target.r - base.r) * t);
  const g = clampByte(base.g + (target.g - base.g) * t);
  const b = clampByte(base.b + (target.b - base.b) * t);
  const a = clampByte(base.a + (target.a - base.a) * t);
  const hex = '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
  return { r, g, b, a, hex };
}

function relativeLuminance(rgba) {
  return (0.2126 * rgba.r + 0.7152 * rgba.g + 0.0722 * rgba.b) / 255;
}

function formatGodotChannel(byteVal) {
  const normalized = byteVal / 255;
  if (normalized === 0) return '0';
  if (normalized === 1) return '1';
  return Number(normalized.toFixed(4)).toString();
}

function formatGodotColor(rgba, alphaOverride = null) {
  const aByte = alphaOverride === null ? rgba.a : clampByte(alphaOverride * 255);
  return `Color(${formatGodotChannel(rgba.r)}, ${formatGodotChannel(rgba.g)}, ${formatGodotChannel(rgba.b)}, ${formatGodotChannel(aByte)})`;
}

// ---------------------------------------------------------------------------
// 1. Asset Catalog Indexer & Search (asset_catalog_search)
// ---------------------------------------------------------------------------

function normalizeLicenseLabel(rawLicense) {
  const text = String(rawLicense || '').trim();
  if (!text) return 'CC0';
  if (/cc0|creative commons zero/i.test(text) && !/restricted|no redistribute/i.test(text)) {
    return 'CC0';
  }
  return text;
}

/**
 * Parses `runtime/assets/LICENSE_INDEX.md` into a map from normalized pack path
 * (e.g. `sprites/props/kenney-platformer-boxes`, `models/kenney/factory-kit`)
 * to `{ license, restricted, notes, sourceUrl }`.
 */
function parseLicenseIndex(engineRoot) {
  const indexPath = path.join(engineRoot, 'runtime', 'assets', 'LICENSE_INDEX.md');
  const map = new Map();
  if (!isExistingFile(indexPath)) {
    return map;
  }

  let content;
  try {
    content = fs.readFileSync(indexPath, 'utf8');
  } catch {
    return map;
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 6) continue;
    const packMatch = /^`([^`]+)`/.exec(cells[0]);
    if (!packMatch) continue;

    const packPath = toPosixPath(packMatch[1]).replace(/^\/+|\/+$/g, '');
    const licenseRaw = cells[1];
    const sourceUrl = cells[3];
    const notes = cells[5];
    const restricted =
      /(?:^|\/)restricted(?:\/|$)/i.test(packPath) ||
      /restricted|no redistribute/i.test(licenseRaw) ||
      /\*\*RESTRICTED\*\*/i.test(notes);

    map.set(packPath.toLowerCase(), {
      packPath,
      license: normalizeLicenseLabel(licenseRaw),
      licenseRaw,
      restricted,
      sourceUrl,
      notes,
    });
  }

  return map;
}

function lookupPackMeta(licenseMap, relUnderRuntimeAssets) {
  const normalized = toPosixPath(relUnderRuntimeAssets).toLowerCase();
  const segments = normalized.split('/');
  for (let len = segments.length; len >= 1; len -= 1) {
    const candidate = segments.slice(0, len).join('/');
    if (licenseMap.has(candidate)) {
      return licenseMap.get(candidate);
    }
  }
  return null;
}

function walkFilesSync(rootDir, options = {}) {
  const results = [];
  if (!isExistingDir(rootDir)) {
    return results;
  }
  const skipDirs = options.skipDirs || new Set();
  const allowedExts = options.allowedExts || null;

  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name.toLowerCase())) {
          continue;
        }
        stack.push(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowedExts && !allowedExts.has(ext)) {
          continue;
        }
        results.push(fullPath);
      }
    }
  }

  return results;
}

function derivePackName(relInsideSection) {
  const parts = toPosixPath(relInsideSection).split('/').filter(Boolean);
  if (parts.length >= 3) {
    return `${parts[0]}/${parts[1]}`;
  }
  if (parts.length === 2) {
    return parts[0];
  }
  return parts[0] || 'general';
}

function stripExtension(relPath) {
  const ext = path.extname(relPath);
  return ext ? relPath.slice(0, -ext.length) : relPath;
}

function buildSearchableText(parts) {
  return parts
    .filter((p) => typeof p === 'string' && p.length > 0)
    .join(' ')
    .toLowerCase();
}

/**
 * Indexes Craftera's shared CC0 asset library across:
 *   - studio/assets/catalog.json
 *   - runtime/assets/sprites/
 *   - runtime/assets/models/
 *   - runtime/assets/audio/
 *   - runtime/assets/textures/
 *
 * Restricted (non-CC0) directories are excluded by default to uphold Craftera's CC0 policy.
 */
function scanAssetCatalog(engineRoot = DEFAULT_ENGINE_ROOT, options = {}) {
  const resolvedRoot = path.resolve(engineRoot);
  const useCache = options.useCache !== false;
  if (useCache && catalogCache.has(resolvedRoot)) {
    return catalogCache.get(resolvedRoot);
  }

  const licenseMap = parseLicenseIndex(resolvedRoot);
  const entries = [];
  const seenRelPaths = new Set();

  const pushEntry = (entry) => {
    const key = entry.relativePath.toLowerCase();
    if (seenRelPaths.has(key)) return;
    seenRelPaths.add(key);
    entries.push(entry);
  };

  // 1. studio/assets/catalog.json
  const studioAssetsRoot = path.join(resolvedRoot, 'studio', 'assets');
  const studioCatalogPath = path.join(studioAssetsRoot, 'catalog.json');
  if (isExistingFile(studioCatalogPath)) {
    try {
      const catalog = JSON.parse(fs.readFileSync(studioCatalogPath, 'utf8'));
      const packs = Array.isArray(catalog.packs) ? catalog.packs : [];
      for (const pack of packs) {
        const packLicense = normalizeLicenseLabel(pack.license || 'CC0');
        if (/restricted|no redistribute/i.test(String(pack.license || ''))) {
          continue;
        }
        const sprites = Array.isArray(pack.sprites) ? pack.sprites : [];
        for (const sprite of sprites) {
          if (!sprite || typeof sprite.file !== 'string' || !sprite.file.trim()) continue;
          const filePosix = toPosixPath(sprite.file.trim()).replace(/^\/+/, '');
          const absPath = path.resolve(studioAssetsRoot, filePosix);
          if (!isWithinRoot(absPath, studioAssetsRoot) || !isExistingFile(absPath)) {
            continue;
          }
          const relativePath = `studio/assets/${filePosix}`;
          const category = filePosix.includes('/') ? filePosix.split('/')[0] : 'studio';
          const id = `studio/${stripExtension(filePosix)}`;
          const name =
            typeof sprite.name === 'string' && sprite.name.trim()
              ? sprite.name.trim()
              : path.basename(filePosix, path.extname(filePosix));
          const packName = typeof pack.name === 'string' ? pack.name : category;

          pushEntry({
            id,
            name,
            category,
            kind: 'sprite',
            pack: packName,
            relativePath,
            license: packLicense,
            source: 'studio-catalog',
            exists: true,
            _absPath: absPath,
            _searchText: buildSearchableText([
              id,
              name,
              category,
              'sprite',
              packName,
              pack.author,
              sprite.original,
              relativePath,
              packLicense,
            ]),
          });
        }
      }
    } catch {
      // Ignore malformed studio catalog JSON and continue indexing runtime/assets.
    }
  }

  // 2. runtime/assets/sprites/
  const spritesRoot = path.join(resolvedRoot, 'runtime', 'assets', 'sprites');
  if (isExistingDir(spritesRoot)) {
    const spriteFiles = walkFilesSync(spritesRoot, {
      skipDirs: new Set(['restricted', 'license', 'godot', '.godot', 'node_modules']),
      allowedExts: SPRITE_EXTENSIONS,
    });
    for (const absPath of spriteFiles) {
      const relFromSprites = toPosixPath(path.relative(spritesRoot, absPath));
      const relUnderRuntime = `sprites/${relFromSprites}`;
      const meta = lookupPackMeta(licenseMap, relUnderRuntime);
      if (meta && meta.restricted) {
        continue;
      }

      const firstSegment = relFromSprites.includes('/') ? relFromSprites.split('/')[0] : 'sprites';
      const relLower = relFromSprites.toLowerCase();
      const isUi = UI_SPRITE_PACK_PREFIXES.some((prefix) => relLower.startsWith(prefix));
      const kind = isUi ? 'ui' : 'sprite';
      const category = firstSegment;
      const pack = meta ? meta.packPath.replace(/^sprites\//i, '') : derivePackName(relFromSprites);
      const license = meta ? meta.license : 'CC0';
      const relativePath = `runtime/assets/sprites/${relFromSprites}`;
      const id = `sprites/${stripExtension(relFromSprites)}`;
      const name = path.basename(relFromSprites, path.extname(relFromSprites));

      pushEntry({
        id,
        name,
        category,
        kind,
        pack,
        relativePath,
        license,
        source: 'runtime-sprites',
        exists: true,
        _absPath: absPath,
        _searchText: buildSearchableText([
          id,
          name,
          category,
          kind,
          pack,
          relativePath,
          license,
          meta ? meta.notes : '',
        ]),
      });
    }
  }

  // 3. runtime/assets/models/
  const modelsRoot = path.join(resolvedRoot, 'runtime', 'assets', 'models');
  if (isExistingDir(modelsRoot)) {
    const modelFiles = walkFilesSync(modelsRoot, {
      skipDirs: new Set(['restricted', 'license', '.godot', 'previews', 'textures', 'node_modules']),
      allowedExts: MODEL_EXTENSIONS,
    });
    for (const absPath of modelFiles) {
      const relFromModels = toPosixPath(path.relative(modelsRoot, absPath));
      const relUnderRuntime = `models/${relFromModels}`;
      const meta = lookupPackMeta(licenseMap, relUnderRuntime);
      if (meta && meta.restricted) {
        continue;
      }

      const firstSegment = relFromModels.includes('/') ? relFromModels.split('/')[0] : 'models';
      const pack = meta ? meta.packPath.replace(/^models\//i, '') : derivePackName(relFromModels);
      const license = meta ? meta.license : 'CC0';
      const relativePath = `runtime/assets/models/${relFromModels}`;
      const id = `models/${stripExtension(relFromModels)}`;
      const name = path.basename(relFromModels, path.extname(relFromModels));

      pushEntry({
        id,
        name,
        category: firstSegment,
        kind: 'model',
        pack,
        relativePath,
        license,
        source: 'runtime-models',
        exists: true,
        _absPath: absPath,
        _searchText: buildSearchableText([
          id,
          name,
          firstSegment,
          'model',
          '3d',
          pack,
          relativePath,
          license,
          meta ? meta.notes : '',
        ]),
      });
    }
  }

  // 4. runtime/assets/audio/
  const audioRoot = path.join(resolvedRoot, 'runtime', 'assets', 'audio');
  if (isExistingDir(audioRoot)) {
    const audioFiles = walkFilesSync(audioRoot, {
      skipDirs: new Set(['restricted', 'license', '.godot', 'node_modules']),
      allowedExts: AUDIO_EXTENSIONS,
    });
    for (const absPath of audioFiles) {
      const relFromAudio = toPosixPath(path.relative(audioRoot, absPath));
      const relUnderRuntime = `audio/${relFromAudio}`;
      const meta = lookupPackMeta(licenseMap, relUnderRuntime);
      if (meta && meta.restricted) {
        continue;
      }

      const firstSegment = relFromAudio.includes('/') ? relFromAudio.split('/')[0] : 'audio';
      const pack = meta ? meta.packPath.replace(/^audio\//i, '') : firstSegment;
      const license = meta ? meta.license : 'CC0';
      const relativePath = `runtime/assets/audio/${relFromAudio}`;
      const id = `audio/${stripExtension(relFromAudio)}`;
      const name = path.basename(relFromAudio, path.extname(relFromAudio));

      pushEntry({
        id,
        name,
        category: firstSegment,
        kind: 'audio',
        pack,
        relativePath,
        license,
        source: 'runtime-audio',
        exists: true,
        _absPath: absPath,
        _searchText: buildSearchableText([
          id,
          name,
          firstSegment,
          'audio',
          'sfx',
          'sound',
          pack,
          relativePath,
          license,
          meta ? meta.notes : '',
        ]),
      });
    }
  }

  // 5. runtime/assets/textures/
  const texturesRoot = path.join(resolvedRoot, 'runtime', 'assets', 'textures');
  if (isExistingDir(texturesRoot)) {
    const texFiles = walkFilesSync(texturesRoot, {
      skipDirs: new Set(['restricted', 'license', '.godot', 'node_modules']),
      allowedExts: TEXTURE_EXTENSIONS,
    });
    for (const absPath of texFiles) {
      const relFromTextures = toPosixPath(path.relative(texturesRoot, absPath));
      const relUnderRuntime = `textures/${relFromTextures}`;
      const meta = lookupPackMeta(licenseMap, relUnderRuntime);
      if (meta && meta.restricted) {
        continue;
      }

      const pack = meta ? meta.packPath.replace(/^textures\//i, '') : derivePackName(relFromTextures);
      const license = meta ? meta.license : 'CC0';
      const relativePath = `runtime/assets/textures/${relFromTextures}`;
      const id = `textures/${stripExtension(relFromTextures)}`;
      const name = path.basename(relFromTextures, path.extname(relFromTextures));

      pushEntry({
        id,
        name,
        category: 'textures',
        kind: 'sprite',
        pack,
        relativePath,
        license,
        source: 'runtime-textures',
        exists: true,
        _absPath: absPath,
        _searchText: buildSearchableText([
          id,
          name,
          'textures',
          'pbr',
          'sprite',
          pack,
          relativePath,
          license,
          meta ? meta.notes : '',
        ]),
      });
    }
  }

  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const byKind = { sprite: 0, model: 0, ui: 0, audio: 0 };
  for (const item of entries) {
    if (Object.prototype.hasOwnProperty.call(byKind, item.kind)) {
      byKind[item.kind] += 1;
    }
  }

  const catalogObj = {
    engineRoot: resolvedRoot,
    entries,
    byKind,
  };

  if (useCache) {
    catalogCache.set(resolvedRoot, catalogObj);
  }
  return catalogObj;
}

function scoreCatalogMatch(entry, tokens) {
  if (tokens.length === 0) {
    return 1;
  }
  const nameLower = entry.name.toLowerCase();
  const idLower = entry.id.toLowerCase();
  const categoryLower = entry.category.toLowerCase();
  const packLower = String(entry.pack || '').toLowerCase();
  const relLower = entry.relativePath.toLowerCase();

  let score = 0;
  for (const token of tokens) {
    if (!entry._searchText.includes(token)) {
      return 0;
    }
    if (nameLower === token || idLower === token) {
      score += 100;
    } else if (nameLower.startsWith(token)) {
      score += 50;
    } else if (nameLower.includes(token)) {
      score += 30;
    } else if (categoryLower === token || packLower.includes(token)) {
      score += 18;
    } else if (relLower.includes(token)) {
      score += 12;
    } else {
      score += 5;
    }
  }
  return score;
}

function searchAssetCatalog(args = {}, engineRoot = DEFAULT_ENGINE_ROOT) {
  const rawKind =
    args.kind === undefined || args.kind === null || args.kind === ''
      ? 'all'
      : String(args.kind).trim().toLowerCase();

  if (!VALID_CATALOG_KINDS.includes(rawKind)) {
    throw createCodedError(
      `Invalid kind "${args.kind}". Expected one of: ${VALID_CATALOG_KINDS.join(', ')}.`,
      'INVALID_PARAMS'
    );
  }

  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const category = typeof args.category === 'string' ? args.category.trim() : '';
  const limit = normalizeInt(args.limit, 50, 1, 500);

  const catalog = scanAssetCatalog(engineRoot);
  const categoryLower = category.toLowerCase();
  const tokens = query
    ? query
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  const matched = [];
  for (const entry of catalog.entries) {
    if (rawKind !== 'all' && entry.kind !== rawKind) {
      continue;
    }
    if (categoryLower) {
      const catMatch =
        entry.category.toLowerCase() === categoryLower ||
        entry.category.toLowerCase().includes(categoryLower) ||
        String(entry.pack || '').toLowerCase().includes(categoryLower);
      if (!catMatch) {
        continue;
      }
    }
    const score = scoreCatalogMatch(entry, tokens);
    if (score <= 0) {
      continue;
    }
    matched.push({ entry, score });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.relativePath.localeCompare(b.entry.relativePath);
  });

  const results = [];
  for (const item of matched) {
    if (results.length >= limit) break;
    const e = item.entry;
    if (!isExistingFile(e._absPath)) continue;
    results.push({
      id: e.id,
      name: e.name,
      category: e.category,
      kind: e.kind,
      pack: e.pack,
      relativePath: e.relativePath,
      license: e.license,
      source: e.source,
      exists: true,
    });
  }

  return {
    ok: true,
    query: query || null,
    category: category || null,
    kind: rawKind,
    limit,
    totalMatches: matched.length,
    returnedCount: results.length,
    results,
    catalogSummary: {
      totalIndexed: catalog.entries.length,
      byKind: { ...catalog.byKind },
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Zero-Dependency Procedural Asset Generator (asset_generate_placeholder)
// ---------------------------------------------------------------------------

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC32_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, dataBuf) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);

  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

/**
 * Encodes an RGBA pixel buffer (`width * height * 4` bytes) into a spec-compliant
 * 8-bit Truecolor+Alpha PNG using pure-JS CRC32 and built-in `node:zlib.deflateSync`.
 */
function encodeRgbaPng(width, height, rgbaPixels) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw createCodedError(`Invalid PNG dimensions: ${width}x${height}.`, 'INVALID_PARAMS');
  }
  const expectedBytes = width * height * 4;
  if (!Buffer.isBuffer(rgbaPixels) && !(rgbaPixels instanceof Uint8Array)) {
    throw createCodedError('rgbaPixels must be a Buffer or Uint8Array.', 'INVALID_PARAMS');
  }
  if (rgbaPixels.length !== expectedBytes) {
    throw createCodedError(
      `Expected ${expectedBytes} RGBA bytes for ${width}x${height}, got ${rgbaPixels.length}.`,
      'INVALID_PARAMS'
    );
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth: 8
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: adaptive
  ihdr[12] = 0; // interlace: none

  const stride = width * 4;
  const rawScanlines = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + stride);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    const srcStart = y * stride;
    for (let i = 0; i < stride; i += 1) {
      rawScanlines[rowStart + 1 + i] = rgbaPixels[srcStart + i];
    }
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 6 });

  return Buffer.concat([
    PNG_MAGIC,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Procedurally renders a crisp placeholder RGBA PNG with solid/checker backdrop,
 * accent border, inner trim, and centered geometric diamond emblem.
 */
function generatePlaceholderPngBuffer({
  width = 64,
  height = 64,
  color = DEFAULT_PRIMARY_COLOR,
  accentColor = DEFAULT_ACCENT_COLOR,
} = {}) {
  const w = normalizeInt(width, 64, 8, 2048);
  const h = normalizeInt(height, 64, 8, 2048);
  const primary = parseHexColor(color, DEFAULT_PRIMARY_COLOR);
  const accent = parseHexColor(accentColor, DEFAULT_ACCENT_COLOR);

  const isDark = relativeLuminance(primary) < 0.5;
  const checkerAlt = isDark
    ? mixColors(primary, { r: 255, g: 255, b: 255, a: primary.a }, 0.07)
    : mixColors(primary, { r: 0, g: 0, b: 0, a: primary.a }, 0.07);
  const innerTrim = mixColors(primary, { r: 0, g: 0, b: 0, a: primary.a }, 0.35);
  const emblemCore = mixColors(accent, { r: 255, g: 255, b: 255, a: accent.a }, 0.38);

  const minDim = Math.min(w, h);
  const border = Math.max(1, Math.min(6, Math.round(minDim / 16)));
  const tile = Math.max(4, Math.floor(minDim / 8));
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const outerRadius = Math.max(2, minDim * 0.27);
  const innerRadius = Math.max(1, outerRadius * 0.48);

  const pixels = Buffer.alloc(w * h * 4);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let c;
      const inBorder = x < border || y < border || x >= w - border || y >= h - border;
      const inInnerTrim =
        !inBorder &&
        minDim >= 16 &&
        (x === border || y === border || x === w - border - 1 || y === h - border - 1);

      if (inBorder) {
        c = accent;
      } else if (inInnerTrim) {
        c = innerTrim;
      } else {
        const manhattan = Math.abs(x - cx) + Math.abs(y - cy);
        if (manhattan <= innerRadius) {
          c = emblemCore;
        } else if (manhattan <= outerRadius) {
          c = accent;
        } else {
          const check = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 1;
          c = check ? checkerAlt : primary;
        }
      }

      const idx = (y * w + x) * 4;
      pixels[idx] = c.r;
      pixels[idx + 1] = c.g;
      pixels[idx + 2] = c.b;
      pixels[idx + 3] = c.a;
    }
  }

  return {
    buffer: encodeRgbaPng(w, h, pixels),
    width: w,
    height: h,
    color: primary.hex,
    accentColor: accent.hex,
  };
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a clean standalone SVG icon/card compatible with Godot 4's SVG loader.
 */
function generatePlaceholderSvg({
  width = 128,
  height = 128,
  color = DEFAULT_PRIMARY_COLOR,
  accentColor = DEFAULT_ACCENT_COLOR,
  label = '',
} = {}) {
  const w = normalizeInt(width, 128, 16, 2048);
  const h = normalizeInt(height, 128, 16, 2048);
  const primary = parseHexColor(color, DEFAULT_PRIMARY_COLOR);
  const accent = parseHexColor(accentColor, DEFAULT_ACCENT_COLOR);

  const isDark = relativeLuminance(primary) < 0.5;
  const surfaceInner = isDark
    ? mixColors(primary, { r: 255, g: 255, b: 255, a: 255 }, 0.08)
    : mixColors(primary, { r: 0, g: 0, b: 0, a: 255 }, 0.06);
  const textFill = isDark ? '#f4efe6' : '#16181d';

  const minDim = Math.min(w, h);
  const strokeWidth = Math.max(2, Math.round(minDim / 32));
  const inset = Math.ceil(strokeWidth / 2) + 1;
  const radius = Math.max(4, Math.round(minDim * 0.1));
  const cx = w / 2;
  const cleanLabel = typeof label === 'string' ? label.trim() : '';
  const hasLabel = cleanLabel.length > 0;
  const emblemCy = hasLabel ? h * 0.4 : h * 0.5;
  const emblemR = Math.max(8, minDim * (hasLabel ? 0.2 : 0.28));
  const innerR = emblemR * 0.52;

  const diamondPoints = [
    `${cx},${(emblemCy - emblemR).toFixed(1)}`,
    `${(cx + emblemR).toFixed(1)},${emblemCy.toFixed(1)}`,
    `${cx},${(emblemCy + emblemR).toFixed(1)}`,
    `${(cx - emblemR).toFixed(1)},${emblemCy.toFixed(1)}`,
  ].join(' ');

  const innerPoints = [
    `${cx},${(emblemCy - innerR).toFixed(1)}`,
    `${(cx + innerR).toFixed(1)},${emblemCy.toFixed(1)}`,
    `${cx},${(emblemCy + innerR).toFixed(1)}`,
    `${(cx - innerR).toFixed(1)},${emblemCy.toFixed(1)}`,
  ].join(' ');

  const fontSize = Math.max(
    10,
    Math.min(Math.round(h * 0.16), Math.floor((w * 0.84) / Math.max(4, cleanLabel.length * 0.62)))
  );
  const textY = Math.round(h * 0.8);

  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `  <rect x="${inset}" y="${inset}" width="${w - inset * 2}" height="${h - inset * 2}" rx="${radius}" ry="${radius}" fill="${primary.hex}" stroke="${accent.hex}" stroke-width="${strokeWidth}" />`,
    `  <rect x="${inset + strokeWidth + 3}" y="${inset + strokeWidth + 3}" width="${Math.max(2, w - (inset + strokeWidth + 3) * 2)}" height="${Math.max(2, h - (inset + strokeWidth + 3) * 2)}" rx="${Math.max(2, radius - 3)}" ry="${Math.max(2, radius - 3)}" fill="${surfaceInner.hex}" stroke="none" />`,
    `  <polygon points="${diamondPoints}" fill="none" stroke="${accent.hex}" stroke-width="${Math.max(2, Math.round(strokeWidth * 0.9))}" stroke-linejoin="round" />`,
    `  <polygon points="${innerPoints}" fill="${accent.hex}" />`,
  ];

  if (hasLabel) {
    lines.push(
      `  <text x="${cx}" y="${textY}" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${textFill}">${escapeXml(cleanLabel)}</text>`
    );
  }

  lines.push('</svg>', '');

  return {
    content: lines.join('\n'),
    width: w,
    height: h,
    color: primary.hex,
    accentColor: accent.hex,
    label: hasLabel ? cleanLabel : null,
  };
}

function sanitizeThemeTokenName(themeName) {
  const raw = typeof themeName === 'string' && themeName.trim() ? themeName.trim() : 'Craftera';
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '');
  if (!cleaned) return 'Craftera';
  return /^[A-Za-z]/.test(cleaned) ? cleaned : `Theme_${cleaned}`;
}

/**
 * Generates a valid Godot 4 UI Theme `.tres` resource (`[gd_resource type="Theme" format=3]`)
 * with StyleBoxFlat styles for Panel, PanelContainer, Button states, ProgressBar, and
 * dark charcoal/gold (or custom) color tokens.
 */
function generatePlaceholderThemeTres({
  color = DEFAULT_PRIMARY_COLOR,
  accentColor = DEFAULT_ACCENT_COLOR,
  themeName = 'Craftera',
} = {}) {
  const surface = parseHexColor(color, DEFAULT_PRIMARY_COLOR);
  const accent = parseHexColor(accentColor, DEFAULT_ACCENT_COLOR);
  const safeThemeName = sanitizeThemeTokenName(themeName);

  const isDark = relativeLuminance(surface) < 0.5;
  const white = { r: 255, g: 255, b: 255, a: 255 };
  const black = { r: 0, g: 0, b: 0, a: 255 };

  const panelBorder = mixColors(surface, accent, 0.72);
  const btnNormalBg = isDark ? mixColors(surface, white, 0.09) : mixColors(surface, black, 0.08);
  const btnHoverBg = isDark ? mixColors(surface, white, 0.16) : mixColors(surface, black, 0.14);
  const btnPressedBg = isDark ? mixColors(surface, black, 0.2) : mixColors(surface, black, 0.22);
  const btnDisabledBg = isDark ? mixColors(surface, white, 0.03) : mixColors(surface, black, 0.04);
  const btnNormalBorder = mixColors(surface, accent, 0.55);
  const btnDisabledBorder = mixColors(surface, isDark ? white : black, 0.18);

  const fontPrimary = isDark
    ? { r: 238, g: 232, b: 218, a: 255 }
    : { r: 24, g: 27, b: 32, a: 255 };
  const fontMuted = isDark
    ? { r: 150, g: 148, b: 140, a: 255 }
    : { r: 110, g: 114, b: 122, a: 255 };
  const fontHover = isDark ? mixColors(accent, white, 0.25) : mixColors(accent, black, 0.2);
  const fontPressed = mixColors(accent, fontPrimary, 0.4);
  const progressBg = isDark ? mixColors(surface, black, 0.35) : mixColors(surface, black, 0.14);

  const subResources = [
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_panel"]',
      'content_margin_left = 16.0',
      'content_margin_top = 14.0',
      'content_margin_right = 16.0',
      'content_margin_bottom = 14.0',
      `bg_color = ${formatGodotColor(surface, 0.96)}`,
      'border_width_left = 2',
      'border_width_top = 2',
      'border_width_right = 2',
      'border_width_bottom = 2',
      `border_color = ${formatGodotColor(panelBorder)}`,
      'corner_radius_top_left = 6',
      'corner_radius_top_right = 6',
      'corner_radius_bottom_right = 6',
      'corner_radius_bottom_left = 6',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_btn_normal"]',
      'content_margin_left = 14.0',
      'content_margin_top = 8.0',
      'content_margin_right = 14.0',
      'content_margin_bottom = 8.0',
      `bg_color = ${formatGodotColor(btnNormalBg)}`,
      'border_width_left = 2',
      'border_width_top = 2',
      'border_width_right = 2',
      'border_width_bottom = 2',
      `border_color = ${formatGodotColor(btnNormalBorder)}`,
      'corner_radius_top_left = 4',
      'corner_radius_top_right = 4',
      'corner_radius_bottom_right = 4',
      'corner_radius_bottom_left = 4',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_btn_hover"]',
      'content_margin_left = 14.0',
      'content_margin_top = 8.0',
      'content_margin_right = 14.0',
      'content_margin_bottom = 8.0',
      `bg_color = ${formatGodotColor(btnHoverBg)}`,
      'border_width_left = 2',
      'border_width_top = 2',
      'border_width_right = 2',
      'border_width_bottom = 2',
      `border_color = ${formatGodotColor(accent)}`,
      'corner_radius_top_left = 4',
      'corner_radius_top_right = 4',
      'corner_radius_bottom_right = 4',
      'corner_radius_bottom_left = 4',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_btn_pressed"]',
      'content_margin_left = 14.0',
      'content_margin_top = 8.0',
      'content_margin_right = 14.0',
      'content_margin_bottom = 8.0',
      `bg_color = ${formatGodotColor(btnPressedBg)}`,
      'border_width_left = 2',
      'border_width_top = 2',
      'border_width_right = 2',
      'border_width_bottom = 2',
      `border_color = ${formatGodotColor(accent)}`,
      'corner_radius_top_left = 4',
      'corner_radius_top_right = 4',
      'corner_radius_bottom_right = 4',
      'corner_radius_bottom_left = 4',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_btn_disabled"]',
      'content_margin_left = 14.0',
      'content_margin_top = 8.0',
      'content_margin_right = 14.0',
      'content_margin_bottom = 8.0',
      `bg_color = ${formatGodotColor(btnDisabledBg, 0.85)}`,
      'border_width_left = 1',
      'border_width_top = 1',
      'border_width_right = 1',
      'border_width_bottom = 1',
      `border_color = ${formatGodotColor(btnDisabledBorder)}`,
      'corner_radius_top_left = 4',
      'corner_radius_top_right = 4',
      'corner_radius_bottom_right = 4',
      'corner_radius_bottom_left = 4',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_btn_focus"]',
      'draw_center = false',
      'border_width_left = 2',
      'border_width_top = 2',
      'border_width_right = 2',
      'border_width_bottom = 2',
      `border_color = ${formatGodotColor(accent)}`,
      'corner_radius_top_left = 4',
      'corner_radius_top_right = 4',
      'corner_radius_bottom_right = 4',
      'corner_radius_bottom_left = 4',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_progress_bg"]',
      `bg_color = ${formatGodotColor(progressBg)}`,
      'border_width_left = 1',
      'border_width_top = 1',
      'border_width_right = 1',
      'border_width_bottom = 1',
      `border_color = ${formatGodotColor(btnNormalBorder)}`,
      'corner_radius_top_left = 3',
      'corner_radius_top_right = 3',
      'corner_radius_bottom_right = 3',
      'corner_radius_bottom_left = 3',
    ].join('\n'),
    [
      '[sub_resource type="StyleBoxFlat" id="StyleBoxFlat_progress_fill"]',
      `bg_color = ${formatGodotColor(accent)}`,
      'corner_radius_top_left = 3',
      'corner_radius_top_right = 3',
      'corner_radius_bottom_right = 3',
      'corner_radius_bottom_left = 3',
    ].join('\n'),
  ];

  const loadSteps = subResources.length + 1;
  const resourceBody = [
    '[resource]',
    'default_font_size = 16',
    `Button/colors/font_color = ${formatGodotColor(fontPrimary)}`,
    `Button/colors/font_disabled_color = ${formatGodotColor(fontMuted)}`,
    `Button/colors/font_focus_color = ${formatGodotColor(fontHover)}`,
    `Button/colors/font_hover_color = ${formatGodotColor(fontHover)}`,
    `Button/colors/font_pressed_color = ${formatGodotColor(fontPressed)}`,
    'Button/font_sizes/font_size = 16',
    'Button/styles/disabled = SubResource("StyleBoxFlat_btn_disabled")',
    'Button/styles/focus = SubResource("StyleBoxFlat_btn_focus")',
    'Button/styles/hover = SubResource("StyleBoxFlat_btn_hover")',
    'Button/styles/normal = SubResource("StyleBoxFlat_btn_normal")',
    'Button/styles/pressed = SubResource("StyleBoxFlat_btn_pressed")',
    `Label/colors/font_color = ${formatGodotColor(fontPrimary)}`,
    'Label/font_sizes/font_size = 16',
    'Panel/styles/panel = SubResource("StyleBoxFlat_panel")',
    'PanelContainer/styles/panel = SubResource("StyleBoxFlat_panel")',
    'ProgressBar/styles/background = SubResource("StyleBoxFlat_progress_bg")',
    'ProgressBar/styles/fill = SubResource("StyleBoxFlat_progress_fill")',
    `${safeThemeName}/colors/accent = ${formatGodotColor(accent)}`,
    `${safeThemeName}/colors/danger = Color(0.8784, 0.3412, 0.3412, 1)`,
    `${safeThemeName}/colors/success = Color(0.4118, 0.7882, 0.451, 1)`,
    `${safeThemeName}/colors/surface = ${formatGodotColor(surface)}`,
    `${safeThemeName}/colors/text = ${formatGodotColor(fontPrimary)}`,
    `${safeThemeName}/colors/text_muted = ${formatGodotColor(fontMuted)}`,
  ].join('\n');

  const content = [
    `[gd_resource type="Theme" load_steps=${loadSteps} format=3]`,
    '',
    ...subResources.flatMap((block) => [block, '']),
    resourceBody,
    '',
  ].join('\n');

  return {
    content,
    themeName: safeThemeName,
    color: surface.hex,
    accentColor: accent.hex,
    loadSteps,
  };
}

// ---------------------------------------------------------------------------
// 3. Godot 4 Audio Bus Layout Generator & project.godot Wiring (audio_setup_buses)
// ---------------------------------------------------------------------------

function formatGodotFloat(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.0';
  const rounded = Math.round(num * 1000) / 1000;
  return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
}

function escapeGdStringName(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function normalizeBusList(rawBuses) {
  if (rawBuses === undefined || rawBuses === null) {
    return DEFAULT_BUS_PRESET.map((b) => ({ ...b }));
  }
  if (!Array.isArray(rawBuses) || rawBuses.length === 0) {
    throw createCodedError('buses must be a non-empty array when provided.', 'INVALID_PARAMS');
  }

  const parsed = [];
  for (let i = 0; i < rawBuses.length; i += 1) {
    const item = rawBuses[i];
    if (typeof item === 'string') {
      const name = item.trim();
      if (!name) {
        throw createCodedError(`buses[${i}] must be a non-empty bus name.`, 'INVALID_PARAMS');
      }
      parsed.push({
        name,
        volumeDb: 0.0,
        send: 'Master',
        solo: false,
        mute: false,
        bypassFx: false,
      });
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name) {
        throw createCodedError(`buses[${i}].name must be a non-empty string.`, 'INVALID_PARAMS');
      }
      const rawDb = item.volumeDb !== undefined ? item.volumeDb : item.volume_db;
      const volumeDb = normalizeNumber(rawDb, 0.0, -80, 24, `buses[${i}].volumeDb`);
      const send =
        typeof item.send === 'string' && item.send.trim() ? item.send.trim() : 'Master';
      const bypassFx =
        item.bypassFx !== undefined ? Boolean(item.bypassFx) : Boolean(item.bypass_fx);

      parsed.push({
        name,
        volumeDb,
        send,
        solo: Boolean(item.solo),
        mute: Boolean(item.mute),
        bypassFx,
      });
    } else {
      throw createCodedError(
        `buses[${i}] must be a bus name string or bus configuration object.`,
        'INVALID_PARAMS'
      );
    }
  }

  const masterIndex = parsed.findIndex((b) => b.name === 'Master');
  if (masterIndex === -1) {
    parsed.unshift({
      name: 'Master',
      volumeDb: 0.0,
      send: 'Master',
      solo: false,
      mute: false,
      bypassFx: false,
    });
  } else if (masterIndex > 0) {
    throw createCodedError(
      'Master bus must be the first entry (index 0) when explicitly listed in buses.',
      'INVALID_BUS_CONFIG'
    );
  }
  parsed[0].send = 'Master';

  const seenNames = new Set();
  for (const bus of parsed) {
    if (seenNames.has(bus.name)) {
      throw createCodedError(`Duplicate audio bus name: "${bus.name}".`, 'INVALID_BUS_CONFIG');
    }
    seenNames.add(bus.name);
  }

  for (let i = 1; i < parsed.length; i += 1) {
    const bus = parsed[i];
    if (!seenNames.has(bus.send)) {
      throw createCodedError(
        `Audio bus "${bus.name}" sends to unknown bus "${bus.send}".`,
        'INVALID_BUS_CONFIG'
      );
    }
    if (bus.send === bus.name) {
      throw createCodedError(
        `Audio bus "${bus.name}" cannot send to itself.`,
        'INVALID_BUS_CONFIG'
      );
    }
  }

  return parsed;
}

function generateAudioBusLayoutTres(buses) {
  const normalized = normalizeBusList(buses);
  const lines = ['[gd_resource type="AudioBusLayout" format=3]', '', '[resource]'];

  for (let i = 0; i < normalized.length; i += 1) {
    const bus = normalized[i];
    lines.push(
      `bus/${i}/name = &"${escapeGdStringName(bus.name)}"`,
      `bus/${i}/solo = ${bus.solo ? 'true' : 'false'}`,
      `bus/${i}/mute = ${bus.mute ? 'true' : 'false'}`,
      `bus/${i}/bypass_fx = ${bus.bypassFx ? 'true' : 'false'}`,
      `bus/${i}/volume_db = ${formatGodotFloat(bus.volumeDb)}`,
      `bus/${i}/send = &"${escapeGdStringName(bus.send)}"`
    );
  }

  lines.push('');
  return {
    content: lines.join('\n'),
    buses: normalized,
  };
}

function resolveProjectOutputPath(godotDir, rawOutputPath, defaultResPath) {
  const input =
    typeof rawOutputPath === 'string' && rawOutputPath.trim()
      ? rawOutputPath.trim()
      : defaultResPath;

  if (input.includes('\0')) {
    throw createCodedError('outputPath must not contain null bytes.', 'INVALID_OUTPUT_PATH');
  }

  let absPath;
  if (input.startsWith('res://')) {
    const rel = input.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel) {
      throw createCodedError(`Invalid outputPath: "${input}".`, 'INVALID_OUTPUT_PATH');
    }
    absPath = path.resolve(godotDir, rel);
  } else if (path.isAbsolute(input)) {
    absPath = path.resolve(input);
  } else {
    const rel = input.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
    if (!rel) {
      throw createCodedError(`Invalid outputPath: "${input}".`, 'INVALID_OUTPUT_PATH');
    }
    absPath = path.resolve(godotDir, rel);
  }

  if (!isWithinRoot(absPath, godotDir)) {
    throw createCodedError(
      `outputPath "${input}" escapes Godot project directory "${godotDir}".`,
      'INVALID_OUTPUT_PATH'
    );
  }

  const relativePath = toPosixPath(path.relative(godotDir, absPath));
  return {
    absPath,
    relativePath,
    resPath: `res://${relativePath}`,
  };
}

/**
 * Updates or inserts `[audio] buses/default_bus_layout="res://..."` inside `project.godot`
 * text while preserving existing sections, comments, and line endings.
 */
function wireBusLayoutInProjectGodot(projectText, busLayoutResPath) {
  const eol = projectText.includes('\r\n') ? '\r\n' : '\n';
  const normalized = String(projectText || '').replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);
  const assignmentLine = `buses/default_bus_layout=${JSON.stringify(busLayoutResPath)}`;

  let audioSectionStart = -1;
  let audioSectionEnd = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const secMatch = /^\[([^\]]+)\]$/.exec(trimmed);
    if (!secMatch) continue;
    const secName = secMatch[1].trim();
    if (audioSectionStart === -1) {
      if (secName === 'audio') {
        audioSectionStart = i;
      }
    } else {
      audioSectionEnd = i;
      break;
    }
  }

  if (audioSectionStart !== -1) {
    for (let i = audioSectionStart + 1; i < audioSectionEnd; i += 1) {
      if (/^\s*buses\/default_bus_layout\s*=/.test(lines[i])) {
        lines[i] = assignmentLine;
        return lines.join(eol);
      }
    }

    // Insert at the end of the [audio] section (before trailing blank lines preceding next section).
    let insertAt = audioSectionEnd;
    while (insertAt > audioSectionStart + 1 && lines[insertAt - 1].trim() === '') {
      insertAt -= 1;
    }
    lines.splice(insertAt, 0, assignmentLine);
    return lines.join(eol);
  }

  // No [audio] section present yet: append cleanly.
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  lines.push('', '[audio]', '', assignmentLine, '');
  return lines.join(eol);
}

// ---------------------------------------------------------------------------
// 4. Godot Project Asset Hygiene Check (asset_hygiene_check)
// ---------------------------------------------------------------------------

function normalizeResReference(rawRef) {
  if (typeof rawRef !== 'string') return null;
  let cleaned = rawRef.trim();
  if (cleaned.startsWith('*res://')) {
    cleaned = cleaned.slice(1);
  }
  if (!cleaned.startsWith('res://')) {
    return null;
  }
  // Strip Godot sub-resource suffix (e.g. res://scenes/a.tscn::SubResource_1)
  const subIdx = cleaned.indexOf('::');
  if (subIdx !== -1) {
    cleaned = cleaned.slice(0, subIdx);
  }
  // Ignore dynamic format/template patterns that are not static file paths
  if (/[%{}$*]/.test(cleaned)) {
    return null;
  }
  const rest = cleaned.slice('res://'.length).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!rest) {
    return null;
  }
  return `res://${rest}`;
}

function extractResReferencesFromText(sourceText, ext) {
  const refs = new Set();
  const clean = String(sourceText || '').replace(/^\uFEFF/, '');

  if (ext === '.tscn') {
    const parsed = parseTscn(clean);
    for (const extRes of parsed.extResources) {
      const normalized = normalizeResReference(extRes.path);
      if (normalized) refs.add(normalized);
    }
  }

  const lines = clean.split(/\r?\n/);
  const quotedResRegex = /(["'])(\*?res:\/\/[^"'\\\r\n]+)\1/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (ext === '.gd' && trimmed.startsWith('#')) continue;
    if ((ext === '.tres' || ext === '.tscn' || ext === '.godot') && trimmed.startsWith(';')) {
      continue;
    }

    // For GDScript, strip inline comment outside quotes before scanning.
    let scanLine = rawLine;
    if (ext === '.gd' && rawLine.includes('#')) {
      let inQuote = null;
      let escaped = false;
      for (let i = 0; i < rawLine.length; i += 1) {
        const ch = rawLine[i];
        if (inQuote) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === inQuote) {
            inQuote = null;
          }
        } else if (ch === '"' || ch === "'") {
          inQuote = ch;
        } else if (ch === '#') {
          scanLine = rawLine.slice(0, i);
          break;
        }
      }
    }

    quotedResRegex.lastIndex = 0;
    let match;
    while ((match = quotedResRegex.exec(scanLine)) !== null) {
      const normalized = normalizeResReference(match[2]);
      if (normalized) {
        refs.add(normalized);
      }
    }
  }

  return Array.from(refs);
}

function checkProjectAssetHygiene(godotDir, options = {}) {
  const resolvedGodotDir = resolveGodotDir(godotDir);
  const maxFileSizeMB = normalizeNumber(options.maxFileSizeMB, 25, 0.0001, 10240, 'maxFileSizeMB');
  const maxFileSizeBytes = Math.floor(maxFileSizeMB * 1024 * 1024);

  const allFiles = [];
  const stack = [resolvedGodotDir];

  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (HYGIENE_IGNORED_DIRS.has(entry.name.toLowerCase())) {
          continue;
        }
        stack.push(fullPath);
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(fullPath).size;
        } catch {
          size = 0;
        }
        const relativePath = toPosixPath(path.relative(resolvedGodotDir, fullPath));
        allFiles.push({
          absPath: fullPath,
          relativePath,
          resPath: `res://${relativePath}`,
          name: entry.name,
          ext: path.extname(entry.name).toLowerCase(),
          bytes: size,
        });
      }
    }
  }

  allFiles.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  // Map resPath -> Set of source relativePaths that reference it
  const referencesByTarget = new Map();
  let scannedReferenceSources = 0;
  let totalReferences = 0;

  for (const file of allFiles) {
    const isReferenceSource =
      file.relativePath === 'project.godot' ||
      file.ext === '.tscn' ||
      file.ext === '.tres' ||
      file.ext === '.gd';
    if (!isReferenceSource) continue;

    scannedReferenceSources += 1;
    let content;
    try {
      content = fs.readFileSync(file.absPath, 'utf8');
    } catch {
      continue;
    }

    const refs = extractResReferencesFromText(content, file.ext);
    for (const ref of refs) {
      totalReferences += 1;
      if (!referencesByTarget.has(ref)) {
        referencesByTarget.set(ref, new Set());
      }
      referencesByTarget.get(ref).add(file.relativePath);
    }
  }

  // 1. Missing references
  const missingReferences = [];
  for (const [resPath, sources] of referencesByTarget.entries()) {
    const rel = resPath.slice('res://'.length);
    const isDirRef = rel.endsWith('/');
    const targetRel = isDirRef ? rel.replace(/\/+$/, '') : rel;
    const targetAbs = path.resolve(resolvedGodotDir, targetRel);
    const exists =
      isWithinRoot(targetAbs, resolvedGodotDir) &&
      (isDirRef ? isExistingDir(targetAbs) : isExistingFile(targetAbs));

    if (!exists) {
      missingReferences.push({
        resPath,
        referencedBy: Array.from(sources).sort(),
      });
    }
  }
  missingReferences.sort((a, b) => a.resPath.localeCompare(b.resPath));

  // 2. Unreferenced assets + license manifest detection under assets/
  const unreferencedAssets = [];
  const licenseManifestFiles = [];
  let totalAssets = 0;

  for (const file of allFiles) {
    if (!file.relativePath.startsWith('assets/')) continue;

    if (LICENSE_MANIFEST_FILENAME_RE.test(file.name)) {
      licenseManifestFiles.push(file.relativePath);
    }

    if (
      HYGIENE_SIDECAR_EXTENSIONS.has(file.ext) ||
      HYGIENE_METADATA_FILENAME_RE.test(file.name)
    ) {
      continue;
    }

    totalAssets += 1;
    if (!referencesByTarget.has(file.resPath)) {
      unreferencedAssets.push({
        resPath: file.resPath,
        relativePath: file.relativePath,
        bytes: file.bytes,
      });
    }
  }
  licenseManifestFiles.sort();
  unreferencedAssets.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  // 3. Oversized files across project (ignoring .godot/ and sidecars)
  const oversizedFiles = [];
  for (const file of allFiles) {
    if (file.bytes > maxFileSizeBytes) {
      oversizedFiles.push({
        resPath: file.resPath,
        relativePath: file.relativePath,
        bytes: file.bytes,
        sizeMB: Number((file.bytes / (1024 * 1024)).toFixed(3)),
      });
    }
  }
  oversizedFiles.sort(
    (a, b) => b.bytes - a.bytes || a.relativePath.localeCompare(b.relativePath)
  );

  const hasLicenseManifest = licenseManifestFiles.length > 0;
  const healthy = missingReferences.length === 0 && oversizedFiles.length === 0;

  return {
    ok: true,
    healthy,
    godotDir: resolvedGodotDir,
    maxFileSizeMB,
    missingReferences,
    unreferencedAssets,
    oversizedFiles,
    hasLicenseManifest,
    licenseManifestFiles,
    summary: {
      scannedFiles: allFiles.length,
      scannedReferenceSources,
      totalReferences,
      uniqueReferences: referencesByTarget.size,
      totalAssets,
      missingCount: missingReferences.length,
      unreferencedCount: unreferencedAssets.length,
      oversizedCount: oversizedFiles.length,
      hasLicenseManifest,
    },
  };
}

// ---------------------------------------------------------------------------
// MCP Tool Registration
// ---------------------------------------------------------------------------

/**
 * Registers all 4 MCP-09 Asset, Placeholder & Audio Pipeline tools on `registry`.
 *
 * @param {import('../registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {string} [options.engineRoot] Optional Craftera engine root directory override.
 * @param {string[]} [options.allowedRoots] Optional allowed filesystem roots for file writes.
 */
function registerAssetTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw createCodedError('registerAssetTools requires an McpRegistry instance.', 'INVALID_PARAMS');
  }

  const engineRoot =
    typeof options.engineRoot === 'string' && options.engineRoot.trim()
      ? path.resolve(options.engineRoot.trim())
      : DEFAULT_ENGINE_ROOT;
  const allowedRoots = Array.isArray(options.allowedRoots) ? options.allowedRoots : null;

  // 1. asset_catalog_search
  registry.registerTool({
    name: 'asset_catalog_search',
    description:
      "Searches Craftera's shared CC0 asset library (runtime/assets/sprites/, runtime/assets/models/, runtime/assets/audio/, runtime/assets/textures/, studio/assets/catalog.json) by keyword, category, and kind.",
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional keyword search across asset names, IDs, packs, and notes.',
        },
        category: {
          type: 'string',
          description:
            'Optional category filter (e.g. characters, props, tiles, ui, effects, kenney, quaternius, kaykit, platformer, cartography).',
        },
        kind: {
          type: 'string',
          enum: ['sprite', 'model', 'ui', 'audio', 'all'],
          description: 'Optional asset kind filter: sprite, model, ui, audio, or all (default: all).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 500,
          description: 'Maximum number of matching assets to return (default: 50).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => searchAssetCatalog(args || {}, engineRoot),
  });

  // 2. asset_generate_placeholder
  registry.registerTool({
    name: 'asset_generate_placeholder',
    description:
      'Zero-dependency procedural placeholder asset generator: writes a valid RGBA PNG (pure-JS CRC32 + zlib), clean SVG icon/card, or Godot 4 UI Theme (.tres) with charcoal/gold or custom color tokens.',
    inputSchema: {
      type: 'object',
      required: ['outputPath', 'kind'],
      properties: {
        outputPath: {
          type: 'string',
          description: 'Target filesystem path where the generated asset will be written.',
        },
        kind: {
          type: 'string',
          enum: ['png', 'sprite', 'svg', 'theme'],
          description:
            'Asset type to generate: "png" / "sprite" (RGBA PNG), "svg" (vector icon/card), or "theme" (Godot 4 .tres Theme).',
        },
        width: {
          type: 'integer',
          minimum: 8,
          maximum: 2048,
          description: 'Optional width in pixels for png/sprite (default: 64) or svg (default: 128).',
        },
        height: {
          type: 'integer',
          minimum: 8,
          maximum: 2048,
          description: 'Optional height in pixels for png/sprite (default: 64) or svg (default: 128).',
        },
        color: {
          type: 'string',
          description: 'Optional primary hex color (default: "#1b1e23" charcoal).',
        },
        accentColor: {
          type: 'string',
          description: 'Optional accent hex color (default: "#d4af37" gold).',
        },
        label: {
          type: 'string',
          description: 'Optional text label rendered on SVG placeholders.',
        },
        themeName: {
          type: 'string',
          description: 'Optional custom token namespace for generated Godot Theme .tres (default: "Craftera").',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const absOutputPath = validateOutputFilePath(args.outputPath, allowedRoots, 'outputPath');
      const rawKind = typeof args.kind === 'string' ? args.kind.trim().toLowerCase() : '';
      if (!VALID_PLACEHOLDER_KINDS.includes(rawKind)) {
        throw createCodedError(
          `Invalid placeholder kind "${args.kind}". Expected one of: ${VALID_PLACEHOLDER_KINDS.join(', ')}.`,
          'INVALID_PARAMS'
        );
      }

      fs.mkdirSync(path.dirname(absOutputPath), { recursive: true });

      if (rawKind === 'png' || rawKind === 'sprite') {
        const rendered = generatePlaceholderPngBuffer({
          width: args.width,
          height: args.height,
          color: args.color,
          accentColor: args.accentColor,
        });
        fs.writeFileSync(absOutputPath, rendered.buffer);
        return {
          ok: true,
          outputPath: absOutputPath,
          kind: rawKind,
          format: 'png',
          bytes: rendered.buffer.length,
          dimensions: {
            width: rendered.width,
            height: rendered.height,
          },
          color: rendered.color,
          accentColor: rendered.accentColor,
        };
      }

      if (rawKind === 'svg') {
        const rendered = generatePlaceholderSvg({
          width: args.width,
          height: args.height,
          color: args.color,
          accentColor: args.accentColor,
          label: args.label,
        });
        const buf = Buffer.from(rendered.content, 'utf8');
        fs.writeFileSync(absOutputPath, buf);
        return {
          ok: true,
          outputPath: absOutputPath,
          kind: 'svg',
          format: 'svg',
          bytes: buf.length,
          dimensions: {
            width: rendered.width,
            height: rendered.height,
          },
          color: rendered.color,
          accentColor: rendered.accentColor,
          label: rendered.label,
        };
      }

      const rendered = generatePlaceholderThemeTres({
        color: args.color,
        accentColor: args.accentColor,
        themeName: args.themeName,
      });
      const buf = Buffer.from(rendered.content, 'utf8');
      fs.writeFileSync(absOutputPath, buf);
      return {
        ok: true,
        outputPath: absOutputPath,
        kind: 'theme',
        format: 'tres',
        bytes: buf.length,
        themeName: rendered.themeName,
        loadSteps: rendered.loadSteps,
        color: rendered.color,
        accentColor: rendered.accentColor,
      };
    },
  });

  // 3. audio_setup_buses
  registry.registerTool({
    name: 'audio_setup_buses',
    description:
      'Generates a valid Godot 4 AudioBusLayout .tres file (Master, Music, SFX, UI or custom buses) and optionally wires [audio] buses/default_bus_layout in project.godot.',
    inputSchema: {
      type: 'object',
      required: ['godotDir'],
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        outputPath: {
          type: 'string',
          description:
            'Optional destination inside godotDir (res://..., relative, or absolute). Defaults to "res://audio/default_bus_layout.tres".',
        },
        buses: {
          type: 'array',
          description:
            'Optional custom bus definitions (strings or { name, volumeDb?, send?, solo?, mute?, bypassFx? }). Defaults to Master (0 dB), Music (-4 dB), SFX (0 dB), UI (-2 dB).',
          items: {
            oneOf: [{ type: 'string' }, { type: 'object' }],
          },
        },
        wireProjectGodot: {
          type: 'boolean',
          description:
            'When true (default), updates [audio] buses/default_bus_layout in project.godot to point to the generated .tres file.',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const godotDir = resolveGodotDir(args.godotDir);
      assertAllowedRoots(godotDir, allowedRoots, 'godotDir');

      const dest = resolveProjectOutputPath(
        godotDir,
        args.outputPath,
        'res://audio/default_bus_layout.tres'
      );
      const generated = generateAudioBusLayoutTres(args.buses);

      fs.mkdirSync(path.dirname(dest.absPath), { recursive: true });
      const buf = Buffer.from(generated.content, 'utf8');
      fs.writeFileSync(dest.absPath, buf);

      const shouldWire = args.wireProjectGodot !== false;
      const projectGodotPath = path.join(godotDir, 'project.godot');
      if (shouldWire) {
        const existing = fs.readFileSync(projectGodotPath, 'utf8');
        const updated = wireBusLayoutInProjectGodot(existing, dest.resPath);
        fs.writeFileSync(projectGodotPath, updated, 'utf8');
      }

      return {
        ok: true,
        godotDir,
        outputPath: dest.absPath,
        resPath: dest.resPath,
        bytes: buf.length,
        buses: generated.buses,
        wiredProjectGodot: shouldWire,
        projectGodotPath,
      };
    },
  });

  // 4. asset_hygiene_check
  registry.registerTool({
    name: 'asset_hygiene_check',
    description:
      'Scans a Godot project for broken res:// references across .tscn/.tres/.gd/project.godot, unreferenced files under assets/, oversized files, and license manifest presence.',
    inputSchema: {
      type: 'object',
      required: ['godotDir'],
      properties: {
        godotDir: {
          type: 'string',
          description:
            'Path to the Godot project directory containing project.godot (or its parent directory containing godot/project.godot).',
        },
        maxFileSizeMB: {
          type: 'number',
          exclusiveMinimum: 0,
          description: 'Maximum file size threshold in megabytes before flagging oversizedFiles (default: 25).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args) =>
      checkProjectAssetHygiene(args.godotDir, {
        maxFileSizeMB: args.maxFileSizeMB,
      }),
  });

  return {
    tools: Array.from(ASSET_TOOL_NAMES),
  };
}

module.exports = {
  ASSET_TOOL_NAMES,
  registerAssetTools,
  scanAssetCatalog,
  searchAssetCatalog,
  parseHexColor,
  encodeRgbaPng,
  generatePlaceholderPngBuffer,
  generatePlaceholderSvg,
  generatePlaceholderThemeTres,
  generateAudioBusLayoutTres,
  wireBusLayoutInProjectGodot,
  checkProjectAssetHygiene,
};
