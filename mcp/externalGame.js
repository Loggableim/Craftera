'use strict';

/**
 * Craftera External-Game Manifest Contract & SDK Loader (MCP-10 / MCP-11).
 *
 * Defines the `craftera.json` manifest schema and engine resolution contract so
 * external game repositories (e.g. `Loggableim/codename-black`,
 * `Loggableim/the-last-100`) consume Craftera's simulation kernel, QuickJS
 * bundler, GameProject API, and Godot 4 tools with ZERO copied engine code.
 *
 * Pure Node.js >= 18 CommonJS, zero external dependencies.
 */

const fs = require('node:fs');
const path = require('node:path');

const MANIFEST_FILENAME = 'craftera.json';
const MANIFEST_SCHEMA_VERSION = 1;
const GAME_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ENGINE_REQUIRED_FILES = Object.freeze([
  'simulation/kernel/index.js',
  'mcp/server.js',
]);

const INSTALLED_ENGINE_ROOT = path.resolve(__dirname, '..');

function createCodedError(message, code, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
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

function isExistingDir(dirPath) {
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function normalizeOptionalString(value, fallback = null) {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== 'string') {
    return value;
  }
  return value.trim();
}

function validateOptionalPathField(manifest, fieldName, errors, options = {}) {
  const value = manifest[fieldName];
  if (value === undefined || value === null) {
    return;
  }
  if (typeof value !== 'string') {
    errors.push(`${fieldName} must be a non-empty string or null`);
    return;
  }
  if (value.includes('\0')) {
    errors.push(`${fieldName} must not contain null bytes`);
    return;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    errors.push(`${fieldName} must be a non-empty string or null`);
    return;
  }
  if (options.mustBeRelative && path.isAbsolute(trimmed)) {
    errors.push(`${fieldName} must be a relative path inside the game repository`);
  }
}

/**
 * Creates a canonical External Game Manifest (`craftera.json`) object.
 *
 * @param {object} input
 * @param {string} input.id - Stable lowercase game slug (e.g. "codename-black").
 * @param {string} input.name - Human-readable game title.
 * @param {string|null} [input.enginePath] - Optional relative or absolute path to Craftera engine root.
 * @param {string} [input.projectDir='.'] - Relative path to Craftera GameProject directory.
 * @param {string} [input.godotDir='godot'] - Relative path to Godot 4 project directory.
 * @param {string} [input.rulesDir='rules'] - Relative path to pure ES2020 CommonJS rule packs.
 * @param {string} [input.contentDir='content'] - Relative path to versioned JSON content packs.
 * @param {string|null} [input.entry=null] - Optional QuickJS bundle entry module ID (e.g. "rules/godotEntry.js").
 * @returns {object} Canonical manifest ready for `writeExternalGameManifest()`.
 */
function createExternalGameManifest(input = {}) {
  if (!isPlainObject(input)) {
    throw createCodedError('Manifest input must be a plain object.', 'INVALID_MANIFEST');
  }

  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    id: normalizeOptionalString(input.id, ''),
    name: normalizeOptionalString(input.name, ''),
    enginePath: normalizeOptionalString(input.enginePath, null),
    projectDir: normalizeOptionalString(input.projectDir, '.'),
    godotDir: normalizeOptionalString(input.godotDir, 'godot'),
    rulesDir: normalizeOptionalString(input.rulesDir, 'rules'),
    contentDir: normalizeOptionalString(input.contentDir, 'content'),
    entry: normalizeOptionalString(input.entry, null),
  };

  const validation = validateExternalGameManifest(manifest);
  if (!validation.valid) {
    throw createCodedError(
      `Invalid external game manifest: ${validation.errors.join('; ')}`,
      'INVALID_MANIFEST',
      { errors: validation.errors }
    );
  }

  return manifest;
}

/**
 * Validates an external game manifest object without throwing.
 *
 * @param {unknown} manifest
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateExternalGameManifest(manifest) {
  const errors = [];

  if (!isPlainObject(manifest)) {
    return {
      valid: false,
      errors: ['Manifest must be a plain JSON object'],
    };
  }

  if (manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion must be ${MANIFEST_SCHEMA_VERSION} (received ${JSON.stringify(manifest.schemaVersion)})`
    );
  }

  if (typeof manifest.id !== 'string' || !GAME_ID_RE.test(manifest.id.trim())) {
    errors.push(
      'id must be a non-empty lowercase identifier matching /^[a-z0-9][a-z0-9._-]{0,63}$/'
    );
  }

  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    errors.push('name must be a non-empty string');
  } else if (manifest.name.trim().length > 120) {
    errors.push('name must be 120 characters or fewer');
  }

  // enginePath may be relative (e.g. "../Craftera") or absolute.
  validateOptionalPathField(manifest, 'enginePath', errors, { mustBeRelative: false });
  validateOptionalPathField(manifest, 'projectDir', errors, { mustBeRelative: false });
  validateOptionalPathField(manifest, 'godotDir', errors, { mustBeRelative: false });
  validateOptionalPathField(manifest, 'rulesDir', errors, { mustBeRelative: false });
  validateOptionalPathField(manifest, 'contentDir', errors, { mustBeRelative: false });
  validateOptionalPathField(manifest, 'entry', errors, { mustBeRelative: false });

  return {
    valid: errors.length === 0,
    errors,
  };
}

function resolveManifestFilePath(gameDir) {
  if (typeof gameDir !== 'string' || !gameDir.trim()) {
    throw createCodedError('gameDir must be a non-empty directory path.', 'INVALID_PATH');
  }
  const resolved = path.resolve(gameDir.trim());
  if (path.basename(resolved) === MANIFEST_FILENAME && isExistingFile(resolved)) {
    return resolved;
  }
  return path.join(resolved, MANIFEST_FILENAME);
}

/**
 * Validates and writes `craftera.json` to `gameDir`.
 *
 * @param {string} gameDir
 * @param {object} manifest
 * @returns {string} Absolute path to the written `craftera.json`.
 */
function writeExternalGameManifest(gameDir, manifest) {
  const validation = validateExternalGameManifest(manifest);
  if (!validation.valid) {
    throw createCodedError(
      `Cannot write invalid ${MANIFEST_FILENAME}: ${validation.errors.join('; ')}`,
      'INVALID_MANIFEST',
      { errors: validation.errors }
    );
  }

  const manifestPath = resolveManifestFilePath(gameDir);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifestPath;
}

/**
 * Reads and validates `craftera.json` from `gameDir`.
 * Returns `null` if no `craftera.json` exists in `gameDir`.
 * Throws with `code: 'INVALID_MANIFEST'` if the file exists but is malformed or invalid.
 *
 * @param {string} gameDir
 * @returns {object|null}
 */
function readExternalGameManifest(gameDir) {
  const manifestPath = resolveManifestFilePath(gameDir);
  if (!isExistingFile(manifestPath)) {
    return null;
  }

  let parsed;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
    parsed = JSON.parse(raw);
  } catch (err) {
    throw createCodedError(
      `Failed to parse ${manifestPath}: ${err && err.message ? err.message : String(err)}`,
      'INVALID_MANIFEST'
    );
  }

  const validation = validateExternalGameManifest(parsed);
  if (!validation.valid) {
    throw createCodedError(
      `Invalid ${manifestPath}: ${validation.errors.join('; ')}`,
      'INVALID_MANIFEST',
      { errors: validation.errors }
    );
  }

  return parsed;
}

/**
 * Checks whether a candidate directory is a valid Craftera engine root containing
 * both `simulation/kernel/index.js` and `mcp/server.js`.
 *
 * @param {string} candidateDir
 * @returns {{ valid: boolean, engineRoot: string, missing: string[] }}
 */
function verifyCrafteraEngineRoot(candidateDir) {
  const engineRoot = path.resolve(candidateDir);
  if (!isExistingDir(engineRoot)) {
    return {
      valid: false,
      engineRoot,
      missing: ENGINE_REQUIRED_FILES.slice(),
    };
  }

  const missing = [];
  for (const relPath of ENGINE_REQUIRED_FILES) {
    const full = path.join(engineRoot, relPath);
    if (!isExistingFile(full)) {
      missing.push(relPath);
    }
  }

  return {
    valid: missing.length === 0,
    engineRoot,
    missing,
  };
}

/**
 * Resolves the Craftera engine root with provenance details.
 *
 * Priority order:
 *   1. `process.env.CRAFTERA_ENGINE_DIR`
 *   2. `manifest.enginePath` (relative to `gameDir` or absolute)
 *   3. Sibling `../Craftera` relative to `gameDir`
 *   4. Installed Craftera module root (`path.resolve(__dirname, '..')`)
 *
 * @param {string} [gameDir]
 * @param {object|null} [manifest]
 * @returns {{ engineRoot: string, source: 'env'|'manifest'|'sibling'|'module', checkedPaths: Array<{ source: string, path: string, missing: string[] }> }}
 */
function resolveCrafteraEngineDetailed(gameDir, manifest) {
  const resolvedGameDir =
    typeof gameDir === 'string' && gameDir.trim() ? path.resolve(gameDir.trim()) : process.cwd();

  const effectiveManifest =
    manifest !== undefined
      ? manifest
      : typeof gameDir === 'string' && gameDir.trim()
        ? readExternalGameManifest(resolvedGameDir)
        : null;

  const checkedPaths = [];

  // 1. Explicit environment variable override.
  const envDir = process.env.CRAFTERA_ENGINE_DIR;
  if (typeof envDir === 'string' && envDir.trim()) {
    const check = verifyCrafteraEngineRoot(envDir.trim());
    checkedPaths.push({ source: 'env', path: check.engineRoot, missing: check.missing });
    if (check.valid) {
      return { engineRoot: check.engineRoot, source: 'env', checkedPaths };
    }
    throw createCodedError(
      `CRAFTERA_ENGINE_DIR "${check.engineRoot}" is not a valid Craftera engine root (missing: ${check.missing.join(', ')}).`,
      'INVALID_ENGINE_DIR',
      { checkedPaths }
    );
  }

  // 2. Manifest enginePath (relative to gameDir or absolute).
  if (
    effectiveManifest &&
    typeof effectiveManifest.enginePath === 'string' &&
    effectiveManifest.enginePath.trim()
  ) {
    const candidate = path.resolve(resolvedGameDir, effectiveManifest.enginePath.trim());
    const check = verifyCrafteraEngineRoot(candidate);
    checkedPaths.push({ source: 'manifest', path: check.engineRoot, missing: check.missing });
    if (check.valid) {
      return { engineRoot: check.engineRoot, source: 'manifest', checkedPaths };
    }
  }

  // 3. Sibling ../Craftera directory relative to gameDir.
  const siblingCandidates = [path.resolve(resolvedGameDir, '..', 'Craftera')];
  if (process.platform !== 'win32') {
    siblingCandidates.push(path.resolve(resolvedGameDir, '..', 'craftera'));
  }
  for (const sibling of siblingCandidates) {
    const check = verifyCrafteraEngineRoot(sibling);
    checkedPaths.push({ source: 'sibling', path: check.engineRoot, missing: check.missing });
    if (check.valid) {
      return { engineRoot: check.engineRoot, source: 'sibling', checkedPaths };
    }
  }

  // 4. Installed Craftera module root (`path.resolve(__dirname, '..')`).
  const moduleCheck = verifyCrafteraEngineRoot(INSTALLED_ENGINE_ROOT);
  checkedPaths.push({ source: 'module', path: moduleCheck.engineRoot, missing: moduleCheck.missing });
  if (moduleCheck.valid) {
    return { engineRoot: moduleCheck.engineRoot, source: 'module', checkedPaths };
  }

  const summary = checkedPaths
    .map((entry) => `${entry.source}:${entry.path} (missing: ${entry.missing.join(', ')})`)
    .join('; ');
  throw createCodedError(
    `Unable to resolve a valid Craftera engine root. Checked: ${summary}`,
    'ENGINE_NOT_FOUND',
    { checkedPaths }
  );
}

/**
 * Resolves and verifies the Craftera engine root path.
 *
 * @param {string} [gameDir]
 * @param {object|null} [manifest]
 * @returns {string} Absolute path to the verified Craftera engine root.
 */
function resolveCrafteraEngine(gameDir, manifest) {
  return resolveCrafteraEngineDetailed(gameDir, manifest).engineRoot;
}

/**
 * Resolves external game directories defined by `craftera.json` relative to `gameDir`.
 *
 * @param {string} gameDir
 * @param {object|null} [manifest]
 */
function resolveExternalGamePaths(gameDir, manifest) {
  const resolvedGameDir = path.resolve(gameDir);
  const effectiveManifest =
    manifest !== undefined ? manifest : readExternalGameManifest(resolvedGameDir);

  const resolveField = (field, fallback) => {
    const raw =
      effectiveManifest && typeof effectiveManifest[field] === 'string' && effectiveManifest[field].trim()
        ? effectiveManifest[field].trim()
        : fallback;
    return raw ? path.resolve(resolvedGameDir, raw) : null;
  };

  return {
    gameDir: resolvedGameDir,
    manifestPath: path.join(resolvedGameDir, MANIFEST_FILENAME),
    projectDir: resolveField('projectDir', '.'),
    godotDir: resolveField('godotDir', 'godot'),
    rulesDir: resolveField('rulesDir', 'rules'),
    contentDir: resolveField('contentDir', 'content'),
    entry:
      effectiveManifest && typeof effectiveManifest.entry === 'string' && effectiveManifest.entry.trim()
        ? effectiveManifest.entry.trim()
        : null,
  };
}

/**
 * Loads Craftera's core SDK modules directly from the resolved Craftera engine
 * root so external game repos never copy engine source files.
 *
 * @param {string} [gameDir]
 * @param {object} [options]
 * @param {object|null} [options.manifest]
 * @returns {{ engineRoot: string, manifest: object|null, kernel: object, hostContract: object, bundleKernel: object, projectApi: object, godotTools: object }}
 */
function loadCrafteraSdk(gameDir, options = {}) {
  const resolvedGameDir =
    typeof gameDir === 'string' && gameDir.trim() ? path.resolve(gameDir.trim()) : process.cwd();
  const manifest =
    options && Object.hasOwn(options, 'manifest')
      ? options.manifest
      : readExternalGameManifest(resolvedGameDir);

  const engineRoot = resolveCrafteraEngine(resolvedGameDir, manifest);

  const kernel = require(path.join(engineRoot, 'simulation', 'kernel', 'index.js'));
  const hostContract = require(path.join(engineRoot, 'simulation', 'hosts', 'godot', 'hostContract.js'));
  const bundleKernel = require(path.join(engineRoot, 'simulation', 'hosts', 'godot', 'bundleKernel.js'));
  const simulationContract = require(path.join(engineRoot, 'simulation', 'contract.js'));
  const simulationHarness = require(path.join(engineRoot, 'simulation', 'harness', 'index.js'));
  const entitlements = require(path.join(engineRoot, 'platform', 'entitlements', 'localEntitlements.js'));
  const records = require(path.join(engineRoot, 'platform', 'records', 'localSurvivalRecords.js'));
  const godotTools = require(path.join(engineRoot, 'mcp', 'tools', 'godotTools.js'));
  const godotEditTools = require(path.join(engineRoot, 'mcp', 'tools', 'godotEditTools.js'));
  const assetTools = require(path.join(engineRoot, 'mcp', 'tools', 'assetTools.js'));

  const engineProject = require(path.join(engineRoot, 'engine', 'project.js'));
  const engineSerialization = require(path.join(engineRoot, 'engine', 'serialization.js'));
  const commandApi = require(path.join(engineRoot, 'engine', 'commands', 'commandApi.js'));
  const projectToolsModule = require(path.join(engineRoot, 'mcp', 'tools', 'projectTools.js'));
  const projectBuilderModule = require(path.join(engineRoot, 'runtime', 'godot', 'projectBuilder.js'));

  const projectApi = Object.freeze({
    FORMAT_VERSION: engineProject.FORMAT_VERSION,
    PROJECT_FILENAME: engineSerialization.PROJECT_FILENAME,
    AVAILABLE_COMMANDS: projectToolsModule.AVAILABLE_COMMANDS,
    createProject: engineProject.createProject,
    saveProject: engineSerialization.saveProject,
    saveProjectIf: engineSerialization.saveProjectIf,
    loadProject: engineSerialization.loadProject,
    serializeProject: engineSerialization.serializeProject,
    deserializeProject: engineSerialization.deserializeProject,
    executeJsonCommand: commandApi.executeJsonCommand,
    registerAllCommands: commandApi.registerAllCommands,
    ProjectBuilder: projectBuilderModule.ProjectBuilder,
    registerProjectTools: projectToolsModule.registerProjectTools,
    createProjectSessionStore: projectToolsModule.createProjectSessionStore,
  });

  return {
    engineRoot,
    manifest,
    kernel,
    hostContract,
    bundleKernel,
    simulationContract,
    simulationHarness,
    entitlements,
    records,
    projectApi,
    godotTools,
    godotEditTools,
    assetTools,
  };
}

module.exports = {
  MANIFEST_FILENAME,
  MANIFEST_SCHEMA_VERSION,
  ENGINE_REQUIRED_FILES,
  createExternalGameManifest,
  validateExternalGameManifest,
  writeExternalGameManifest,
  readExternalGameManifest,
  verifyCrafteraEngineRoot,
  resolveCrafteraEngineDetailed,
  resolveCrafteraEngine,
  resolveExternalGamePaths,
  loadCrafteraSdk,
};
