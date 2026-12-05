'use strict';

/**
 * Deterministic, zero-dependency single-file bundler for the Craftera
 * simulation kernel (and optional pure-JS game rule packs + JSON content)
 * targeting in-process Godot 4 execution via QuickJS-NG (UB-009 / ADR-SIM-002).
 *
 * Output characteristics:
 * - Single pure ES2020 script with zero Node.js builtins (`require`, `process`,
 *   `Buffer`, `fs`, `crypto`, `path`, `setTimeout`, etc.).
 * - Byte-for-byte deterministic across Windows, Linux, and macOS (LF newlines,
 *   lexicographically sorted modules, no timestamps, no absolute host paths).
 * - Exposes `globalThis.CrafteraKernel`, `globalThis.CrafteraHost` (implementing
 *   `hostContract.js`), and `globalThis.CrafteraBundleMeta`.
 */

const fs = require('node:fs');
const path = require('node:path');

const { sha256Hex } = require('../../kernel/sha256');
const { SCHEMA_VERSION } = require('../../kernel/state');

const BUNDLE_FORMAT = 'craftera-godot-js-bundle';
const BUNDLE_FORMAT_VERSION = 1;
const KERNEL_ENTRY_ID = 'simulation/kernel/index.js';
const HOST_CONTRACT_ID = 'simulation/hosts/godot/hostContract.js';
const GLOBAL_NAME_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const FORBIDDEN_NODE_BUILTINS = Object.freeze([
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'fs',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'querystring',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'test',
  'timers',
  'tls',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib',
]);

const FORBIDDEN_BUILTIN_SET = new Set(FORBIDDEN_NODE_BUILTINS);

function normalizeLineEndings(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function normalizeModuleId(rawId) {
  if (typeof rawId !== 'string' || rawId.trim() === '') {
    throw new TypeError('module id must be a non-empty string');
  }
  const slash = rawId.replace(/\\/g, '/').replace(/^\/+/, '');
  const rawParts = slash.split('/');
  const out = [];
  for (let i = 0; i < rawParts.length; i += 1) {
    const part = rawParts[i];
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) {
        throw new Error(`module id escapes virtual root: ${rawId}`);
      }
      out.pop();
    } else {
      out.push(part);
    }
  }
  if (out.length === 0) {
    throw new TypeError(`module id resolved to empty path: ${rawId}`);
  }
  return out.join('/');
}

/**
 * Removes JS comments while preserving string literals so static require()
 * inspection does not false-positive on comments.
 */
function stripJsComments(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (ch === '\'' || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

function isForbiddenBuiltinSpec(spec) {
  if (typeof spec !== 'string') return false;
  if (spec.startsWith('node:')) return true;
  const base = spec.split('/')[0];
  return FORBIDDEN_BUILTIN_SET.has(base);
}

function assertNoForbiddenRequires(moduleId, source, aliases) {
  const stripped = stripJsComments(source);
  const re = /\brequire\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  let match;
  while ((match = re.exec(stripped)) !== null) {
    const spec = match[2];
    if (aliases && Object.hasOwn(aliases, spec)) {
      continue;
    }
    if (isForbiddenBuiltinSpec(spec)) {
      throw new Error(
        `Craftera bundle refuses Node.js builtin require("${spec}") in module "${moduleId}"`,
      );
    }
  }
}

function walkFilesSorted(rootDir, extensions) {
  const allowed = new Set(extensions);
  const results = [];

  function visit(currentDir, relPrefix) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        visit(fullPath, relPosix);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowed.has(ext)) {
          results.push({ fullPath, relPosix, ext });
        }
      }
    }
  }

  visit(rootDir, '');
  return results;
}

function collectKernelModules(kernelDir) {
  const entries = fs.readdirSync(kernelDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  if (entries.length === 0) {
    throw new Error(`no kernel .js modules found in ${kernelDir}`);
  }

  return entries.map((entry) => {
    const id = `simulation/kernel/${entry.name}`;
    const source = normalizeLineEndings(fs.readFileSync(path.join(kernelDir, entry.name), 'utf8'));
    return { id, kind: 'js', source };
  });
}

function normalizeAliases(rawAliases) {
  const result = Object.create(null);
  if (!rawAliases) return result;
  if (typeof rawAliases !== 'object' || Array.isArray(rawAliases)) {
    throw new TypeError('aliases must be a plain object');
  }
  const keys = Object.keys(rawAliases).sort();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    result[key] = normalizeModuleId(rawAliases[key]);
  }
  return result;
}

function renderModuleFactory(mod) {
  if (mod.kind === 'json') {
    const parsed = typeof mod.source === 'string' ? JSON.parse(mod.source) : mod.json;
    const serialized = JSON.stringify(JSON.stringify(parsed));
    return `  ${JSON.stringify(mod.id)}: function (require, module) {\n    module.exports = JSON.parse(${serialized});\n  }`;
  }
  const body = normalizeLineEndings(mod.source);
  const trailing = body.endsWith('\n') ? '' : '\n';
  return `  ${JSON.stringify(mod.id)}: function (require, module, exports, __filename, __dirname) {\n${body}${trailing}  }`;
}

/**
 * Builds a single deterministic pure-JS bundle containing:
 * 1. All Craftera kernel modules (`simulation/kernel/*.js`),
 * 2. The Godot JSON host contract (`simulation/hosts/godot/hostContract.js`),
 * 3. Any optional game-specific CommonJS modules and JSON content packs.
 *
 * @param {object} [options]
 * @param {string} [options.kernelDir]
 * @param {string} [options.hostContractPath]
 * @param {Array<{id: string, filePath?: string, source?: string, json?: unknown}>} [options.extraModules]
 * @param {Array<{dir: string, prefix: string, extensions?: string[]}>} [options.extraDirs]
 * @param {Record<string, string>} [options.aliases]
 * @param {string|null} [options.entryModule]
 * @param {string} [options.globalName]
 * @returns {{code: string, sha256: string, byteLength: number, modules: string[], schemaVersion: number, format: string, formatVersion: number}}
 */
function bundleKernel(options = {}) {
  const kernelDir = options.kernelDir
    ? path.resolve(options.kernelDir)
    : path.resolve(__dirname, '../../kernel');
  const hostContractPath = options.hostContractPath
    ? path.resolve(options.hostContractPath)
    : path.resolve(__dirname, 'hostContract.js');
  const globalName = options.globalName || 'CrafteraHost';
  if (typeof globalName !== 'string' || !GLOBAL_NAME_RE.test(globalName)) {
    throw new TypeError(`invalid globalName: ${globalName}`);
  }

  const aliases = normalizeAliases(options.aliases);
  const moduleMap = new Map();

  function addModule(entry) {
    const id = normalizeModuleId(entry.id);
    if (moduleMap.has(id)) {
      throw new Error(`duplicate bundled module id: ${id}`);
    }
    if (entry.kind === 'js') {
      assertNoForbiddenRequires(id, entry.source, aliases);
    }
    moduleMap.set(id, { ...entry, id });
  }

  // 1. Core Craftera kernel modules
  const kernelModules = collectKernelModules(kernelDir);
  for (let i = 0; i < kernelModules.length; i += 1) {
    addModule(kernelModules[i]);
  }
  if (!moduleMap.has(KERNEL_ENTRY_ID)) {
    throw new Error(`kernel entry module missing: ${KERNEL_ENTRY_ID}`);
  }

  // 2. Host JSON bridge contract
  const contractSource = normalizeLineEndings(fs.readFileSync(hostContractPath, 'utf8'));
  addModule({ id: HOST_CONTRACT_ID, kind: 'js', source: contractSource });

  // 3. Optional extra directories (e.g., game rules/*.js and content/*.json)
  if (Array.isArray(options.extraDirs)) {
    for (let i = 0; i < options.extraDirs.length; i += 1) {
      const spec = options.extraDirs[i];
      if (!spec || typeof spec.dir !== 'string' || typeof spec.prefix !== 'string') {
        throw new TypeError('extraDirs entries require { dir, prefix }');
      }
      const rootDir = path.resolve(spec.dir);
      const prefix = normalizeModuleId(spec.prefix);
      const extensions = Array.isArray(spec.extensions) ? spec.extensions : ['.js', '.json'];
      const files = walkFilesSorted(rootDir, extensions);
      for (let j = 0; j < files.length; j += 1) {
        const file = files[j];
        const id = `${prefix}/${file.relPosix}`;
        const raw = normalizeLineEndings(fs.readFileSync(file.fullPath, 'utf8'));
        addModule({
          id,
          kind: file.ext === '.json' ? 'json' : 'js',
          source: raw,
        });
      }
    }
  }

  // 4. Optional explicit extra modules (in-memory or file-backed)
  if (Array.isArray(options.extraModules)) {
    for (let i = 0; i < options.extraModules.length; i += 1) {
      const spec = options.extraModules[i];
      if (!spec || typeof spec.id !== 'string') {
        throw new TypeError('extraModules entries require { id }');
      }
      const id = normalizeModuleId(spec.id);
      if (Object.hasOwn(spec, 'json')) {
        addModule({ id, kind: 'json', json: spec.json });
      } else if (typeof spec.source === 'string') {
        const kind = id.endsWith('.json') ? 'json' : 'js';
        addModule({ id, kind, source: normalizeLineEndings(spec.source) });
      } else if (typeof spec.filePath === 'string') {
        const raw = normalizeLineEndings(fs.readFileSync(path.resolve(spec.filePath), 'utf8'));
        const kind = id.endsWith('.json') ? 'json' : 'js';
        addModule({ id, kind, source: raw });
      } else {
        throw new TypeError(`extraModules[${i}] ("${id}") must provide source, json, or filePath`);
      }
    }
  }

  const entryModule = options.entryModule ? normalizeModuleId(options.entryModule) : null;
  if (entryModule && !moduleMap.has(entryModule)) {
    throw new Error(`entryModule "${entryModule}" is not present in bundle`);
  }

  const sortedIds = Array.from(moduleMap.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const renderedFactories = sortedIds.map((id) => renderModuleFactory(moduleMap.get(id))).join(',\n');

  const serializedAliases = JSON.stringify(aliases);
  const serializedModulesList = JSON.stringify(sortedIds);
  const serializedEntry = JSON.stringify(entryModule);
  const serializedGlobalName = JSON.stringify(globalName);

  const code = [
    '/* Craftera Godot In-Process JS Bundle (UB-009 / ADR-SIM-002) */',
    '/* Generated deterministically by simulation/hosts/godot/bundleKernel.js */',
    '(function (root) {',
    '  \'use strict\';',
    '',
    '  var MODULES = {',
    renderedFactories,
    '  };',
    '',
    `  var ALIASES = ${serializedAliases};`,
    '  var CACHE = Object.create(null);',
    '',
    '  function posixDirname(id) {',
    '    var idx = id.lastIndexOf(\'/\');',
    '    return idx === -1 ? \'\' : id.slice(0, idx);',
    '  }',
    '',
    '  function normalizePosix(rawPath) {',
    '    var parts = rawPath.split(\'/\');',
    '    var out = [];',
    '    for (var i = 0; i < parts.length; i += 1) {',
    '      var part = parts[i];',
    '      if (part === \'\' || part === \'.\') continue;',
    '      if (part === \'..\') {',
    '        if (out.length === 0) return null;',
    '        out.pop();',
    '      } else {',
    '        out.push(part);',
    '      }',
    '    }',
    '    return out.join(\'/\');',
    '  }',
    '',
    '  function lookupCandidate(base) {',
    '    if (base === null || base === \'\') return null;',
    '    if (Object.hasOwn(MODULES, base)) return base;',
    '    if (Object.hasOwn(MODULES, base + \'.js\')) return base + \'.js\';',
    '    if (Object.hasOwn(MODULES, base + \'.json\')) return base + \'.json\';',
    '    if (Object.hasOwn(MODULES, base + \'/index.js\')) return base + \'/index.js\';',
    '    return null;',
    '  }',
    '',
    '  function resolveModule(fromId, spec) {',
    '    if (typeof spec !== \'string\' || spec.length === 0) {',
    '      throw new Error(\'Craftera bundle: invalid require specifier from "\' + fromId + \'"\');',
    '    }',
    '    if (Object.hasOwn(ALIASES, spec)) {',
    '      var aliased = lookupCandidate(ALIASES[spec]);',
    '      if (aliased !== null) return aliased;',
    '    }',
    '    var candidate = null;',
    '    if (spec.startsWith(\'./\') || spec.startsWith(\'../\')) {',
    '      var dir = posixDirname(fromId);',
    '      var joined = dir ? dir + \'/\' + spec : spec;',
    '      candidate = lookupCandidate(normalizePosix(joined));',
    '    } else {',
    '      candidate = lookupCandidate(normalizePosix(spec));',
    '    }',
    '    if (candidate === null) {',
    '      throw new Error(\'Craftera bundle: cannot resolve module "\' + spec + \'" from "\' + fromId + \'"\');',
    '    }',
    '    return candidate;',
    '  }',
    '',
    '  function loadModule(id) {',
    '    if (Object.hasOwn(CACHE, id)) {',
    '      return CACHE[id].exports;',
    '    }',
    '    if (!Object.hasOwn(MODULES, id)) {',
    '      throw new Error(\'Craftera bundle: unknown module "\' + id + \'"\');',
    '    }',
    '    var mod = { exports: {} };',
    '    CACHE[id] = mod;',
    '    function localRequire(spec) {',
    '      return loadModule(resolveModule(id, spec));',
    '    }',
    '    MODULES[id](localRequire, mod, mod.exports, id, posixDirname(id));',
    '    return mod.exports;',
    '  }',
    '',
    `  var kernelModule = Object.freeze(loadModule(${JSON.stringify(KERNEL_ENTRY_ID)}));`,
    `  var hostContract = loadModule(${JSON.stringify(HOST_CONTRACT_ID)});`,
    '  var hostInstance = hostContract.createKernelHost(kernelModule);',
    '',
    '  root.CrafteraKernel = kernelModule;',
    `  root[${serializedGlobalName}] = hostInstance;`,
    '  root.CrafteraRequire = function (spec) { return loadModule(resolveModule(\'\', spec)); };',
    '  root.CrafteraBundleMeta = Object.freeze({',
    `    format: ${JSON.stringify(BUNDLE_FORMAT)},`,
    `    formatVersion: ${BUNDLE_FORMAT_VERSION},`,
    '    contractVersion: hostContract.CONTRACT_VERSION,',
    '    hostRole: hostContract.HOST_ROLE,',
    '    schemaVersion: kernelModule.SCHEMA_VERSION,',
    `    moduleCount: ${sortedIds.length},`,
    `    modules: Object.freeze(${serializedModulesList}),`,
    `    entryModule: ${serializedEntry},`,
    '  });',
    '',
    `  var entryId = ${serializedEntry};`,
    '  if (entryId !== null) {',
    '    loadModule(entryId);',
    '  }',
    '',
    '  return hostInstance;',
    '})(typeof globalThis !== \'undefined\' ? globalThis : this);',
    '',
  ].join('\n');

  return {
    code,
    sha256: sha256Hex(code),
    byteLength: Buffer.byteLength(code, 'utf8'),
    modules: sortedIds,
    schemaVersion: SCHEMA_VERSION,
    format: BUNDLE_FORMAT,
    formatVersion: BUNDLE_FORMAT_VERSION,
  };
}

function writeBundle(outputPath, options = {}) {
  const bundle = bundleKernel(options);
  const resolvedOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, bundle.code, 'utf8');
  return {
    ...bundle,
    outputPath: resolvedOut,
  };
}

function parseCliArgs(argv) {
  const opts = {
    out: null,
    entryModule: null,
    globalName: 'CrafteraHost',
    extraDirs: [],
    aliases: {},
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--out' || arg === '-o') {
      opts.out = argv[++i];
    } else if (arg === '--entry') {
      opts.entryModule = argv[++i];
    } else if (arg === '--global') {
      opts.globalName = argv[++i];
    } else if (arg === '--extra-dir') {
      const pair = argv[++i] || '';
      const eq = pair.indexOf('=');
      if (eq <= 0) {
        throw new Error('--extra-dir expects <prefix>=<directory>');
      }
      opts.extraDirs.push({ prefix: pair.slice(0, eq), dir: pair.slice(eq + 1) });
    } else if (arg === '--alias') {
      const pair = argv[++i] || '';
      const eq = pair.indexOf('=');
      if (eq <= 0) {
        throw new Error('--alias expects <specifier>=<targetModuleId>');
      }
      opts.aliases[pair.slice(0, eq)] = pair.slice(eq + 1);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return opts;
}

if (require.main === module) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    process.stdout.write(
      [
        'Usage: node simulation/hosts/godot/bundleKernel.js [options]',
        '',
        'Options:',
        '  --out, -o <path>            Write bundle to file (otherwise prints bundle or metadata)',
        '  --entry <moduleId>          Optional entry module to run after mounting CrafteraHost',
        '  --extra-dir <prefix>=<dir>  Bundle additional .js/.json files under <prefix>/',
        '  --alias <spec>=<targetId>   Map require(<spec>) to <targetId>',
        '  --global <name>             Global host variable name (default: CrafteraHost)',
        '  --json                      Print JSON build summary to stdout',
        '',
      ].join('\n'),
    );
    process.exit(0);
  }

  const bundleOptions = {
    entryModule: cli.entryModule,
    globalName: cli.globalName,
    extraDirs: cli.extraDirs,
    aliases: cli.aliases,
  };

  if (cli.out) {
    const written = writeBundle(cli.out, bundleOptions);
    if (cli.json) {
      process.stdout.write(
        `${JSON.stringify({
          format: written.format,
          formatVersion: written.formatVersion,
          schemaVersion: written.schemaVersion,
          moduleCount: written.modules.length,
          byteLength: written.byteLength,
          sha256: written.sha256,
          outputPath: written.outputPath,
        }, null, 2)}\n`,
      );
    } else {
      process.stdout.write(
        `Wrote ${written.outputPath} (${written.modules.length} modules, ${written.byteLength} bytes, sha256=${written.sha256})\n`,
      );
    }
  } else {
    const built = bundleKernel(bundleOptions);
    if (cli.json) {
      process.stdout.write(
        `${JSON.stringify({
          format: built.format,
          formatVersion: built.formatVersion,
          schemaVersion: built.schemaVersion,
          moduleCount: built.modules.length,
          byteLength: built.byteLength,
          sha256: built.sha256,
          modules: built.modules,
        }, null, 2)}\n`,
      );
    } else {
      process.stdout.write(built.code);
    }
  }
}

module.exports = {
  BUNDLE_FORMAT,
  BUNDLE_FORMAT_VERSION,
  KERNEL_ENTRY_ID,
  HOST_CONTRACT_ID,
  FORBIDDEN_NODE_BUILTINS,
  bundleKernel,
  writeBundle,
  normalizeModuleId,
  stripJsComments,
};
