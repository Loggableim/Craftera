'use strict';

/**
 * Host-agnostic JSON bridge contract for the Godot in-process JS runtime
 * (ADR-SIM-001 / ADR-SIM-002 / UB-009).
 *
 * This module contains zero Node.js builtins and zero game rules. It executes
 * identically inside QuickJS-NG (via the CrafteraJsRuntime GDExtension) and
 * inside Node.js so both hosts obey the exact same JSON contract and produce
 * bit-identical state hashes and save documents.
 */

const CONTRACT_VERSION = 1;
const HOST_ROLE = 'godot-in-process';
const HANDLER_NAME_RE = /^[a-zA-Z0-9._-]{1,64}$/;

const KERNEL_METHODS = Object.freeze([
  'apply',
  'applyEnvelope',
  'create',
  'exportStateJson',
  'info',
  'load',
  'reset',
  'saveJson',
  'snapshotJson',
  'stateHash',
  'tick',
]);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function makeError(KernelError, code, message) {
  if (typeof KernelError === 'function') {
    return new KernelError(code, message);
  }
  const err = new Error(message);
  err.name = 'KernelError';
  err.code = code;
  return err;
}

function parseJsonArg(input, label, KernelError) {
  if (typeof input !== 'string') {
    return input;
  }
  if (input.trim() === '') {
    throw makeError(KernelError, 'invalid-json', `${label} must not be empty`);
  }
  try {
    return JSON.parse(input);
  } catch (err) {
    throw makeError(KernelError, 'invalid-json', `${label} is not valid JSON`);
  }
}

function parseSeedOptions(seedJson, KernelError) {
  if (seedJson === undefined || seedJson === null) {
    return {};
  }
  if (typeof seedJson === 'string') {
    if (seedJson.trim() === '') {
      return {};
    }
    const parsed = parseJsonArg(seedJson, 'seedJson', KernelError);
    if (typeof parsed === 'number' || typeof parsed === 'string') {
      return { seed: parsed };
    }
    return parsed;
  }
  if (typeof seedJson === 'number') {
    return { seed: seedJson };
  }
  return seedJson;
}

/**
 * Wraps the Craftera kernel module into a stateful, JSON-only host surface.
 *
 * Direct methods (`create`, `load`, `apply`, `applyEnvelope`, `stateHash`,
 * `saveJson`, `exportStateJson`, `snapshotJson`, `tick`, `info`, `reset`)
 * throw `KernelError` on invalid input and never leave partial mutations.
 *
 * The C++ GDExtension bridge calls `call(method, argJson)`, which always
 * returns a UTF-8 JSON envelope:
 *   - success: `{"ok":true,"result":...}`
 *   - failure: `{"ok":false,"error":{"code":"...","message":"..."}}`
 *
 * Game packs bundled alongside the kernel may register app-level JSON
 * handlers via `registerHandler(name, fn)` and invoke them through
 * `call("app:" + name, argJson)` without modifying the native GDExtension.
 *
 * @param {object} kernelModule Exports of `simulation/kernel/index.js`.
 */
function createKernelHost(kernelModule) {
  if (!kernelModule || typeof kernelModule.createKernel !== 'function' || typeof kernelModule.loadKernel !== 'function') {
    throw new TypeError('createKernelHost requires the Craftera simulation kernel module');
  }

  const {
    KernelError,
    SCHEMA_VERSION,
    ID_STRATEGY,
    canonicalJson,
    createKernel,
    loadKernel,
  } = kernelModule;

  let activeKernel = null;
  const appHandlers = Object.create(null);

  function requireKernel() {
    if (!activeKernel) {
      throw makeError(KernelError, 'no-kernel', 'no active kernel; call create() or load() first');
    }
    return activeKernel;
  }

  function hasKernel() {
    return activeKernel !== null;
  }

  function createResult(seedJson) {
    const options = parseSeedOptions(seedJson, KernelError);
    const nextKernel = createKernel(options);
    activeKernel = nextKernel;
    return {
      idStrategy: activeKernel.idStrategy,
      schemaVersion: activeKernel.schemaVersion,
      stateHash: activeKernel.stateHash(),
      tick: activeKernel.tick,
    };
  }

  function create(seedJson) {
    return canonicalJson(createResult(seedJson));
  }

  function loadResult(saveJson) {
    if (saveJson === undefined || saveJson === null || (typeof saveJson === 'string' && saveJson.trim() === '')) {
      throw makeError(KernelError, 'invalid-save', 'saveJson must be a JSON save document');
    }
    const nextKernel = loadKernel(saveJson);
    activeKernel = nextKernel;
    return {
      idStrategy: activeKernel.idStrategy,
      schemaVersion: activeKernel.schemaVersion,
      stateHash: activeKernel.stateHash(),
      tick: activeKernel.tick,
    };
  }

  function load(saveJson) {
    return canonicalJson(loadResult(saveJson));
  }

  function applyResult(commandsJson) {
    const kernel = requireKernel();
    const commands = parseJsonArg(commandsJson, 'commandsJson', KernelError);
    const events = kernel.apply(commands);
    return {
      events,
      stateHash: kernel.stateHash(),
      tick: kernel.tick,
    };
  }

  function apply(commandsJson) {
    return canonicalJson(applyResult(commandsJson));
  }

  function applyEnvelopeResult(envelopeJson) {
    const kernel = requireKernel();
    const envelope = parseJsonArg(envelopeJson, 'envelopeJson', KernelError);
    const events = kernel.applyEnvelope(envelope);
    return {
      events,
      stateHash: kernel.stateHash(),
      tick: kernel.tick,
    };
  }

  function applyEnvelope(envelopeJson) {
    return canonicalJson(applyEnvelopeResult(envelopeJson));
  }

  function stateHash() {
    return requireKernel().stateHash();
  }

  function saveJson() {
    return requireKernel().saveJson();
  }

  function exportStateJson() {
    return canonicalJson(requireKernel().exportState());
  }

  function snapshotJson() {
    return canonicalJson(requireKernel().snapshot());
  }

  function tick() {
    return requireKernel().tick;
  }

  function infoResult() {
    return {
      contractVersion: CONTRACT_VERSION,
      handlers: Object.keys(appHandlers).sort(),
      hasKernel: activeKernel !== null,
      hostRole: HOST_ROLE,
      idStrategy: ID_STRATEGY,
      methods: KERNEL_METHODS.slice(),
      schemaVersion: SCHEMA_VERSION,
      tick: activeKernel ? activeKernel.tick : null,
    };
  }

  function info() {
    return canonicalJson(infoResult());
  }

  function reset() {
    activeKernel = null;
    return '{"ok":true}';
  }

  function registerHandler(name, fn) {
    if (typeof name !== 'string' || !HANDLER_NAME_RE.test(name)) {
      throw makeError(KernelError, 'invalid-handler', 'handler name must match /^[a-zA-Z0-9._-]{1,64}$/');
    }
    if (typeof fn !== 'function') {
      throw makeError(KernelError, 'invalid-handler', `handler "${name}" must be a function`);
    }
    appHandlers[name] = fn;
  }

  function registerApp(handlers) {
    if (!isPlainObject(handlers)) {
      throw makeError(KernelError, 'invalid-handler', 'registerApp requires a plain object of handler functions');
    }
    const keys = Object.keys(handlers).sort();
    for (let i = 0; i < keys.length; i += 1) {
      registerHandler(keys[i], handlers[keys[i]]);
    }
  }

  function call(method, argJson) {
    try {
      if (typeof method !== 'string' || method.length === 0) {
        throw makeError(KernelError, 'invalid-method', 'method must be a non-empty string');
      }

      let result;
      switch (method) {
        case 'create':
          result = createResult(argJson);
          break;
        case 'load':
          result = loadResult(argJson);
          break;
        case 'apply':
          result = applyResult(argJson);
          break;
        case 'applyEnvelope':
          result = applyEnvelopeResult(argJson);
          break;
        case 'stateHash':
          result = stateHash();
          break;
        case 'saveJson':
          result = saveJson();
          break;
        case 'exportStateJson':
          result = exportStateJson();
          break;
        case 'snapshotJson':
          result = snapshotJson();
          break;
        case 'tick':
          result = tick();
          break;
        case 'info':
          result = infoResult();
          break;
        case 'reset':
          activeKernel = null;
          result = { reset: true };
          break;
        default: {
          if (method.startsWith('app:')) {
            const handlerName = method.slice(4);
            if (!Object.hasOwn(appHandlers, handlerName)) {
              throw makeError(KernelError, 'unknown-handler', `unknown app handler "${handlerName}"`);
            }
            result = appHandlers[handlerName](argJson === undefined ? '' : argJson, {
              host,
              kernelModule,
            });
            break;
          }
          throw makeError(KernelError, 'unknown-method', `unknown host method "${method}"`);
        }
      }

      return JSON.stringify({ ok: true, result: result === undefined ? null : result });
    } catch (err) {
      const code = err && typeof err.code === 'string' && err.code.length > 0
        ? err.code
        : 'host-error';
      const message = err && typeof err.message === 'string'
        ? err.message
        : String(err);
      return JSON.stringify({
        ok: false,
        error: { code, message },
      });
    }
  }

  const host = Object.freeze({
    contractVersion: CONTRACT_VERSION,
    hostRole: HOST_ROLE,
    hasKernel,
    create,
    load,
    apply,
    applyEnvelope,
    stateHash,
    saveJson,
    exportStateJson,
    snapshotJson,
    tick,
    info,
    reset,
    registerHandler,
    registerApp,
    call,
  });

  return host;
}

module.exports = {
  CONTRACT_VERSION,
  HOST_ROLE,
  KERNEL_METHODS,
  createKernelHost,
};
