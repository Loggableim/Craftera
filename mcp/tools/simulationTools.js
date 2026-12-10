'use strict';

/**
 * Craftera MCP Simulation-Kernel & QuickJS-Bundle Tools (MCP-05).
 *
 * Exposes Craftera's deterministic simulation kernel (via the Godot-parity
 * JSON host contract in `simulation/hosts/godot/hostContract.js`) and the
 * deterministic QuickJS bundler (`simulation/hosts/godot/bundleKernel.js`) as
 * generic, game-agnostic MCP tools.
 *
 * Pure Node.js >= 18 CommonJS, zero external dependencies.
 */

const fs = require('node:fs');
const path = require('node:path');

const defaultKernelModule = require('../../simulation/kernel/index.js');
const { createKernelHost: defaultCreateKernelHost } = require('../../simulation/hosts/godot/hostContract.js');
const defaultBundleKernelModule = require('../../simulation/hosts/godot/bundleKernel.js');

const MAX_STEP_TICKS = 10000;

const SIMULATION_TOOL_NAMES = Object.freeze([
  'sim_session_create',
  'sim_dispatch',
  'sim_step',
  'sim_snapshot',
  'sim_save',
  'sim_load',
  'sim_verify_replay',
  'sim_bundle_quickjs',
]);

function toolError(code, message) {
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

function assertNonEmptyString(value, fieldName, code) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw toolError(code, `${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

function cloneJsonData(value) {
  return JSON.parse(JSON.stringify(value));
}

function createSimulationSessionStore() {
  const sessions = new Map();
  let nextSeq = 1;

  function nextId() {
    while (sessions.has(`sim_${nextSeq}`)) {
      nextSeq += 1;
    }
    const id = `sim_${nextSeq}`;
    nextSeq += 1;
    return id;
  }

  function has(sessionId) {
    return sessions.has(sessionId);
  }

  function get(sessionId) {
    return sessions.get(sessionId);
  }

  function requireSession(sessionId) {
    const id = assertNonEmptyString(sessionId, 'sessionId', 'INVALID_SESSION_ID');
    const session = sessions.get(id);
    if (!session) {
      throw toolError('SESSION_NOT_FOUND', `Simulation session "${id}" does not exist`);
    }
    return session;
  }

  function set(sessionId, entry) {
    sessions.set(sessionId, entry);
    return entry;
  }

  function remove(sessionId) {
    return sessions.delete(sessionId);
  }

  function list() {
    return Array.from(sessions.keys());
  }

  function clear() {
    sessions.clear();
    nextSeq = 1;
  }

  return {
    nextId,
    has,
    get,
    require: requireSession,
    set,
    delete: remove,
    list,
    clear,
    get size() {
      return sessions.size;
    },
  };
}

function normalizeExtraDirs(rawExtraDirs, baseDir) {
  if (rawExtraDirs === undefined || rawExtraDirs === null) {
    return [];
  }
  if (!Array.isArray(rawExtraDirs)) {
    throw toolError('INVALID_EXTRA_DIRS', 'extraDirs must be an array of { prefix, dir } objects');
  }
  return rawExtraDirs.map((spec, index) => {
    if (!isPlainObject(spec)) {
      throw toolError('INVALID_EXTRA_DIRS', `extraDirs[${index}] must be a plain object with { prefix, dir }`);
    }
    const prefix = assertNonEmptyString(spec.prefix, `extraDirs[${index}].prefix`, 'INVALID_EXTRA_DIRS');
    const dirRaw = assertNonEmptyString(spec.dir, `extraDirs[${index}].dir`, 'INVALID_EXTRA_DIRS');
    const resolvedDir = path.resolve(baseDir, dirRaw);
    if (!fs.existsSync(resolvedDir)) {
      throw toolError('EXTRA_DIR_NOT_FOUND', `extraDirs[${index}].dir does not exist: ${resolvedDir}`);
    }
    const stat = fs.statSync(resolvedDir);
    if (!stat.isDirectory()) {
      throw toolError('INVALID_EXTRA_DIRS', `extraDirs[${index}].dir is not a directory: ${resolvedDir}`);
    }
    const entry = { prefix, dir: resolvedDir };
    if (spec.extensions !== undefined) {
      if (
        !Array.isArray(spec.extensions) ||
        spec.extensions.some((ext) => typeof ext !== 'string' || ext.trim().length === 0)
      ) {
        throw toolError(
          'INVALID_EXTRA_DIRS',
          `extraDirs[${index}].extensions must be an array of non-empty extension strings`
        );
      }
      entry.extensions = spec.extensions.slice();
    }
    return entry;
  });
}

function normalizeAliases(rawAliases) {
  if (rawAliases === undefined || rawAliases === null) {
    return {};
  }
  const aliasMap = {};
  if (Array.isArray(rawAliases)) {
    for (let i = 0; i < rawAliases.length; i += 1) {
      const item = rawAliases[i];
      if (!isPlainObject(item)) {
        throw toolError('INVALID_ALIASES', `aliases[${i}] must be a plain object with { from, to }`);
      }
      const from = assertNonEmptyString(item.from, `aliases[${i}].from`, 'INVALID_ALIASES');
      const to = assertNonEmptyString(item.to, `aliases[${i}].to`, 'INVALID_ALIASES');
      aliasMap[from] = to;
    }
    return aliasMap;
  }
  if (isPlainObject(rawAliases)) {
    const keys = Object.keys(rawAliases);
    for (let i = 0; i < keys.length; i += 1) {
      const from = assertNonEmptyString(keys[i], `aliases key[${i}]`, 'INVALID_ALIASES');
      const to = assertNonEmptyString(rawAliases[keys[i]], `aliases["${from}"]`, 'INVALID_ALIASES');
      aliasMap[from] = to;
    }
    return aliasMap;
  }
  throw toolError('INVALID_ALIASES', 'aliases must be an array of { from, to } entries or a plain object map');
}

function assertCommandBatches(batches) {
  if (!Array.isArray(batches)) {
    throw toolError('INVALID_REPLAY', 'commandBatches must be an array of command arrays');
  }
  for (let i = 0; i < batches.length; i += 1) {
    if (!Array.isArray(batches[i])) {
      throw toolError('INVALID_REPLAY', `commandBatches[${i}] must be an array of kernel commands`);
    }
  }
}

function replayBatchesOnHost(host, batches) {
  for (let i = 0; i < batches.length; i += 1) {
    host.apply(JSON.stringify(batches[i]));
  }
  return {
    tick: host.tick(),
    stateHash: host.stateHash(),
  };
}

function registerSimulationTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw new TypeError('registerSimulationTools requires an McpRegistry instance');
  }

  const kernelModule = options.kernelModule || defaultKernelModule;
  const createHost = options.createHost || defaultCreateKernelHost;
  const bundleModule = options.bundleKernelModule || defaultBundleKernelModule;
  const store = options.sessionStore || createSimulationSessionStore();
  const baseDir = options.baseDir ? path.resolve(options.baseDir) : process.cwd();

  const supportedCommands = Array.from(kernelModule.COMMAND_TYPES || []);

  // 1. sim_session_create
  registry.registerTool({
    name: 'sim_session_create',
    description:
      'Create a new deterministic Craftera simulation kernel session backed by the Godot-parity JSON host contract.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: 'Optional session identifier. Auto-generated (e.g. "sim_1") if omitted.',
        },
        seed: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Deterministic RNG seed (safe integer or non-empty string). Defaults to 0.',
        },
        idStrategy: {
          type: 'string',
          description: `Entity ID allocation strategy. Craftera kernel supports "${kernelModule.ID_STRATEGY}".`,
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      let sessionId;
      if (args.sessionId !== undefined) {
        sessionId = assertNonEmptyString(args.sessionId, 'sessionId', 'INVALID_SESSION_ID');
        if (store.has(sessionId)) {
          throw toolError('SESSION_EXISTS', `Simulation session "${sessionId}" already exists`);
        }
      }

      if (args.idStrategy !== undefined) {
        if (typeof args.idStrategy !== 'string' || args.idStrategy !== kernelModule.ID_STRATEGY) {
          throw toolError(
            'INVALID_ID_STRATEGY',
            `Unsupported idStrategy "${String(args.idStrategy)}"; Craftera kernel supports "${kernelModule.ID_STRATEGY}"`
          );
        }
      }

      const host = createHost(kernelModule);
      const createPayload = args.seed === undefined ? {} : { seed: args.seed };
      const created = JSON.parse(host.create(JSON.stringify(createPayload)));
      const canonicalSeed = JSON.parse(host.exportStateJson()).seed;

      if (!sessionId) {
        sessionId = store.nextId();
      }

      store.set(sessionId, {
        sessionId,
        host,
        seed: canonicalSeed,
        initialSaveJson: null,
        commandLog: [],
      });

      return {
        ok: true,
        sessionId,
        seed: canonicalSeed,
        tick: created.tick,
        stateHash: created.stateHash,
        idStrategy: created.idStrategy,
        schemaVersion: created.schemaVersion,
        supportedCommands: supportedCommands.slice(),
      };
    },
  });

  // 2. sim_dispatch
  registry.registerTool({
    name: 'sim_dispatch',
    description:
      'Atomically apply an ordered array of Craftera kernel commands ({ type, payload }) to a simulation session and record the batch in its replay log.',
    inputSchema: {
      type: 'object',
      required: ['sessionId', 'commands'],
      properties: {
        sessionId: {
          type: 'string',
          description: 'Target simulation session identifier.',
        },
        commands: {
          type: 'array',
          description:
            'Ordered batch of kernel commands, each shaped as { type: "<command-type>", payload: { ... } } (for example: create-entity, define-resource, open-inventory, produce, draw-random, advance).',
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
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const session = store.require(args.sessionId);
      if (!Array.isArray(args.commands)) {
        throw toolError('INVALID_COMMANDS', 'commands must be an array of { type, payload } command objects');
      }

      const batchJson = JSON.stringify(args.commands);
      const applied = JSON.parse(session.host.apply(batchJson));
      session.commandLog.push(JSON.parse(batchJson));

      return {
        ok: true,
        sessionId: session.sessionId,
        tick: applied.tick,
        stateHash: applied.stateHash,
        events: applied.events,
      };
    },
  });

  // 3. sim_step
  registry.registerTool({
    name: 'sim_step',
    description:
      'Advance a simulation session by a positive number of ticks (default 1, max 10000) via the kernel "advance" command so the session command log stays replay-accurate.',
    inputSchema: {
      type: 'object',
      required: ['sessionId'],
      properties: {
        sessionId: {
          type: 'string',
          description: 'Target simulation session identifier.',
        },
        ticks: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_STEP_TICKS,
          description: `Number of ticks to advance (default 1, integer 1..${MAX_STEP_TICKS}).`,
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const session = store.require(args.sessionId);
      const ticks = args.ticks === undefined ? 1 : args.ticks;
      if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > MAX_STEP_TICKS) {
        throw toolError(
          'INVALID_TICKS',
          `ticks must be a positive safe integer between 1 and ${MAX_STEP_TICKS}`
        );
      }

      const batch = [{ type: 'advance', payload: { ticks } }];
      const applied = JSON.parse(session.host.apply(JSON.stringify(batch)));
      session.commandLog.push(cloneJsonData(batch));

      return {
        ok: true,
        sessionId: session.sessionId,
        ticksAdvanced: ticks,
        tick: applied.tick,
        stateHash: applied.stateHash,
      };
    },
  });

  // 4. sim_snapshot
  registry.registerTool({
    name: 'sim_snapshot',
    description:
      'Inspect a simulation session state snapshot (parsed snapshotJson(), or canonical exportStateJson() when includeFullState is true).',
    inputSchema: {
      type: 'object',
      required: ['sessionId'],
      properties: {
        sessionId: {
          type: 'string',
          description: 'Target simulation session identifier.',
        },
        includeFullState: {
          type: 'boolean',
          description: 'When true, returns parsed exportStateJson() instead of snapshotJson(). Defaults to false.',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const session = store.require(args.sessionId);
      if (args.includeFullState !== undefined && typeof args.includeFullState !== 'boolean') {
        throw toolError('INVALID_ARGUMENT', 'includeFullState must be a boolean');
      }

      const includeFullState = args.includeFullState === true;
      const snapshot = includeFullState
        ? JSON.parse(session.host.exportStateJson())
        : JSON.parse(session.host.snapshotJson());

      return {
        ok: true,
        sessionId: session.sessionId,
        tick: session.host.tick(),
        stateHash: session.host.stateHash(),
        snapshot,
      };
    },
  });

  // 5. sim_save
  registry.registerTool({
    name: 'sim_save',
    description:
      'Produce a canonical versioned saveJson document for a simulation session and optionally write it to disk.',
    inputSchema: {
      type: 'object',
      required: ['sessionId'],
      properties: {
        sessionId: {
          type: 'string',
          description: 'Target simulation session identifier.',
        },
        savePath: {
          type: 'string',
          description: 'Optional filesystem path to write saveJson (creates parent directories as needed).',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const session = store.require(args.sessionId);
      let resolvedSavePath = null;
      if (args.savePath !== undefined && args.savePath !== null) {
        const rawPath = assertNonEmptyString(args.savePath, 'savePath', 'INVALID_PATH');
        resolvedSavePath = path.resolve(baseDir, rawPath);
      }

      const saveJson = session.host.saveJson();
      if (resolvedSavePath !== null) {
        fs.mkdirSync(path.dirname(resolvedSavePath), { recursive: true });
        fs.writeFileSync(resolvedSavePath, saveJson, 'utf8');
      }

      return {
        ok: true,
        sessionId: session.sessionId,
        tick: session.host.tick(),
        stateHash: session.host.stateHash(),
        savePath: resolvedSavePath,
        saveJson,
        commandBatches: session.commandLog.length,
      };
    },
  });

  // 6. sim_load
  registry.registerTool({
    name: 'sim_load',
    description:
      'Load a canonical Craftera save document from saveJson or savePath into a new or existing simulation session.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: 'Optional session identifier (replaces state if existing, or creates a new session with this ID). Auto-generated if omitted.',
        },
        saveJson: {
          oneOf: [{ type: 'string' }, { type: 'object' }],
          description: 'Canonical save JSON string (or save document object).',
        },
        savePath: {
          type: 'string',
          description: 'Filesystem path to a saved JSON file.',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const hasSaveJson = args.saveJson !== undefined && args.saveJson !== null;
      const hasSavePath = args.savePath !== undefined && args.savePath !== null;

      if (!hasSaveJson && !hasSavePath) {
        throw toolError('INVALID_SAVE', 'sim_load requires either saveJson or savePath');
      }
      if (hasSaveJson && hasSavePath) {
        throw toolError('INVALID_SAVE', 'Provide either saveJson or savePath, not both');
      }

      let targetSessionId = null;
      if (args.sessionId !== undefined) {
        targetSessionId = assertNonEmptyString(args.sessionId, 'sessionId', 'INVALID_SESSION_ID');
      }

      let rawSaveJson;
      if (hasSavePath) {
        const rawPath = assertNonEmptyString(args.savePath, 'savePath', 'INVALID_PATH');
        const resolvedPath = path.resolve(baseDir, rawPath);
        if (!fs.existsSync(resolvedPath)) {
          throw toolError('SAVE_FILE_NOT_FOUND', `Save file not found: ${resolvedPath}`);
        }
        rawSaveJson = fs.readFileSync(resolvedPath, 'utf8');
      } else if (typeof args.saveJson === 'string') {
        rawSaveJson = args.saveJson;
      } else if (isPlainObject(args.saveJson)) {
        rawSaveJson = JSON.stringify(args.saveJson);
      } else {
        throw toolError('INVALID_SAVE', 'saveJson must be a JSON string or plain save document object');
      }

      const existing = targetSessionId ? store.get(targetSessionId) : null;
      const host = existing ? existing.host : createHost(kernelModule);
      const loaded = JSON.parse(host.load(rawSaveJson));
      const canonicalSeed = JSON.parse(host.exportStateJson()).seed;
      const canonicalSave = host.saveJson();

      const finalSessionId = targetSessionId || store.nextId();
      if (existing) {
        existing.seed = canonicalSeed;
        existing.initialSaveJson = canonicalSave;
        existing.commandLog = [];
      } else {
        store.set(finalSessionId, {
          sessionId: finalSessionId,
          host,
          seed: canonicalSeed,
          initialSaveJson: canonicalSave,
          commandLog: [],
        });
      }

      return {
        ok: true,
        sessionId: finalSessionId,
        tick: loaded.tick,
        stateHash: loaded.stateHash,
        schemaVersion: loaded.schemaVersion,
      };
    },
  });

  // 7. sim_verify_replay
  registry.registerTool({
    name: 'sim_verify_replay',
    description:
      'Deterministically replay a command sequence on a fresh kernel instance (either from explicit { seed, commandBatches, expectedStateHash? } or by self-verifying an active { sessionId }) and compare state hashes.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: 'Active session identifier to self-verify from its initial seed/checkpoint and recorded command log.',
        },
        seed: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description: 'Initial RNG seed for standalone replay verification.',
        },
        commandBatches: {
          type: 'array',
          description: 'Array of command batches (each an array of { type, payload } kernel commands) to replay from scratch.',
          items: {
            type: 'array',
            items: { type: 'object' },
          },
        },
        expectedStateHash: {
          type: 'string',
          description: 'Optional expected SHA-256 state hash to compare against the replayed stateHash.',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      if (args.expectedStateHash !== undefined) {
        assertNonEmptyString(args.expectedStateHash, 'expectedStateHash', 'INVALID_ARGUMENT');
      }

      const hasSessionId = args.sessionId !== undefined;
      const hasSeed = args.seed !== undefined;
      const hasBatches = args.commandBatches !== undefined;

      if (hasSessionId) {
        if (hasSeed || hasBatches) {
          throw toolError(
            'INVALID_REPLAY',
            'Specify either { sessionId } or { seed, commandBatches }, not both'
          );
        }
        const session = store.require(args.sessionId);
        const replayHost = createHost(kernelModule);
        if (session.initialSaveJson !== null) {
          replayHost.load(session.initialSaveJson);
        } else {
          replayHost.create(JSON.stringify({ seed: session.seed }));
        }
        const replayed = replayBatchesOnHost(replayHost, session.commandLog);
        const expectedStateHash =
          args.expectedStateHash !== undefined ? args.expectedStateHash : session.host.stateHash();
        const deterministic = replayed.stateHash === expectedStateHash;

        return {
          ok: true,
          deterministic,
          expectedStateHash,
          replayedStateHash: replayed.stateHash,
          tick: replayed.tick,
          batchesReplayed: session.commandLog.length,
        };
      }

      if (!hasSeed || !hasBatches) {
        throw toolError(
          'INVALID_REPLAY',
          'sim_verify_replay requires either { sessionId } or { seed, commandBatches }'
        );
      }

      assertCommandBatches(args.commandBatches);

      const replayHost = createHost(kernelModule);
      replayHost.create(JSON.stringify({ seed: args.seed }));
      const replayed = replayBatchesOnHost(replayHost, args.commandBatches);

      let expectedStateHash;
      if (args.expectedStateHash !== undefined) {
        expectedStateHash = args.expectedStateHash;
      } else {
        const verificationHost = createHost(kernelModule);
        verificationHost.create(JSON.stringify({ seed: args.seed }));
        expectedStateHash = replayBatchesOnHost(verificationHost, args.commandBatches).stateHash;
      }

      const deterministic = replayed.stateHash === expectedStateHash;

      return {
        ok: true,
        deterministic,
        expectedStateHash,
        replayedStateHash: replayed.stateHash,
        tick: replayed.tick,
        batchesReplayed: args.commandBatches.length,
      };
    },
  });

  // 8. sim_bundle_quickjs
  registry.registerTool({
    name: 'sim_bundle_quickjs',
    description:
      'Build a deterministic, zero-Node-builtin single-file ES2020 QuickJS bundle containing the Craftera simulation kernel, hostContract (globalThis.CrafteraHost), and optional external game rule/content directories.',
    inputSchema: {
      type: 'object',
      required: ['outFile'],
      properties: {
        outFile: {
          type: 'string',
          description: 'Destination file path for the generated QuickJS bundle.',
        },
        extraDirs: {
          type: 'array',
          description: 'Optional external game directories to bundle alongside the Craftera kernel.',
          items: {
            type: 'object',
            required: ['prefix', 'dir'],
            properties: {
              prefix: {
                type: 'string',
                description: 'Virtual module prefix inside the bundle (e.g. "rules", "content").',
              },
              dir: {
                type: 'string',
                description: 'Host filesystem directory containing pure-JS (.js) and/or JSON (.json) files.',
              },
              extensions: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optional file extensions to include (defaults to [".js", ".json"]).',
              },
            },
          },
        },
        aliases: {
          oneOf: [
            {
              type: 'array',
              items: {
                type: 'object',
                required: ['from', 'to'],
                properties: {
                  from: { type: 'string' },
                  to: { type: 'string' },
                },
              },
            },
            {
              type: 'object',
              additionalProperties: { type: 'string' },
            },
          ],
          description:
            'Optional module require() specifier aliases, either as [{ from, to }] or { [from]: to }.',
        },
        entry: {
          type: 'string',
          description: 'Optional virtual module ID to execute automatically after mounting globalThis.CrafteraHost.',
        },
        minify: {
          type: 'boolean',
          description:
            'Optional minify flag. Note: Craftera bundleKernel.js emits deterministic unminified ES2020 output.',
        },
      },
      additionalProperties: false,
    },
    handler: (args = {}) => {
      const rawOutFile = assertNonEmptyString(args.outFile, 'outFile', 'INVALID_OUT_FILE');
      const resolvedOutFile = path.resolve(baseDir, rawOutFile);
      const extraDirs = normalizeExtraDirs(args.extraDirs, baseDir);
      const aliases = normalizeAliases(args.aliases);

      let entryModule = null;
      if (args.entry !== undefined && args.entry !== null) {
        entryModule = assertNonEmptyString(args.entry, 'entry', 'INVALID_ENTRY');
      }

      if (args.minify !== undefined && typeof args.minify !== 'boolean') {
        throw toolError('INVALID_ARGUMENT', 'minify must be a boolean');
      }

      const written = bundleModule.writeBundle(resolvedOutFile, {
        extraDirs,
        aliases,
        entryModule,
      });

      const response = {
        ok: true,
        outFile: written.outputPath,
        bytes: written.byteLength,
        sha256: written.sha256,
        moduleCount: written.modules.length,
        modules: written.modules,
        format: written.format,
        formatVersion: written.formatVersion,
        schemaVersion: written.schemaVersion,
        entry: entryModule,
        minified: false,
      };

      if (args.minify === true) {
        response.note =
          'bundleKernel.js emits deterministic unminified ES2020 output; bundle was written without minification.';
      }

      return response;
    },
  });

  return {
    store,
    tools: SIMULATION_TOOL_NAMES.slice(),
  };
}

module.exports = {
  MAX_STEP_TICKS,
  SIMULATION_TOOL_NAMES,
  createSimulationSessionStore,
  registerSimulationTools,
};
