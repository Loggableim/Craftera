'use strict';

/**
 * Craftera MCP <-> Web Studio Live Sync Bridge (MCP-17).
 *
 * Zero-dependency HTTP + Server-Sent Events (SSE) server, bound to the
 * loopback interface, that operates on the SAME in-memory project session
 * store (`createProjectSessionStore` in mcp/tools/projectTools.js) the MCP
 * project tools use. The Studio and MCP clients therefore share one project
 * state and one snapshot-based undo/redo history per project.
 *
 * HTTP endpoints:
 *   GET  /health                -> { ok: true, clients, activeProjects, projects }
 *   GET  /events[?projectDir=]  -> text/event-stream (broadcast, optionally filtered)
 *   GET  /state?projectDir=...  -> { ok, projectDir, project, canUndo, canRedo, revision, ... }
 *   POST /command               -> { projectDir, command, source?, autoSave? }
 *   POST /undo                  -> { projectDir, source?, autoSave? }
 *   POST /redo                  -> { projectDir, source?, autoSave? }
 *   POST /save                  -> { projectDir, source? }
 *
 * SSE payload: { id, type, projectDir, revision, command?, summary, timestamp }
 * with `type` being one of EVENT_TYPES: "command.applied", "command.undone",
 * "command.redone", "project.saved". Mutations bump the per-project
 * `revision`; "project.saved" reuses the current revision because the
 * in-memory state did not change.
 *
 * Broadcasting MCP-side mutations (hook for mcp/server.js):
 *   Every request handled by this bridge broadcasts on its own. Mutations made
 *   by the MCP tools themselves (`command_apply`, `command_batch`,
 *   `command_undo`, `command_redo`, `project_save`) are broadcast by calling
 *   `bridge.notify(event)` once the tool has finished, e.g. after
 *   `await registry.callTool(name, args)` resolved in the `tools/call`
 *   dispatcher:
 *
 *     bridge.notify({
 *       type: 'command.applied',       // see EVENT_TYPES
 *       projectDir: args.projectDir,
 *       command: args.command,         // optional
 *       source: 'mcp',
 *     });
 *
 *   `notify` only validates, bumps the revision, records the event in
 *   `recentEvents` and pushes it to all connected SSE clients; it never
 *   changes project state itself. Always pass the sessionStore that
 *   `registerProjectTools` uses, otherwise both sides drift apart.
 */

const http = require('node:http');
const path = require('node:path');

const {
  createProjectSessionStore,
  normalizeProjectDir,
} = require('./tools/projectTools.js');
const { saveProject } = require('../engine/serialization.js');
const { executeJsonCommand, registerAllCommands } = require('../engine/commands/commandApi.js');

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 0;
const DEFAULT_MAX_RECENT_EVENTS = 100;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const SSE_HEARTBEAT_MS = 25000;

/** SSE event types broadcast on /events whenever either side mutates a project. */
const EVENT_TYPES = Object.freeze({
  APPLIED: 'command.applied',
  UNDONE: 'command.undone',
  REDONE: 'command.redone',
  SAVED: 'project.saved',
});

const ROUTES = Object.freeze({
  '/health': ['GET'],
  '/events': ['GET'],
  '/state': ['GET'],
  '/command': ['POST'],
  '/undo': ['POST'],
  '/redo': ['POST'],
  '/save': ['POST'],
});

const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Last-Event-ID',
  'Access-Control-Max-Age': '600',
});

let commandsRegistered = false;

function ensureCommandsRegistered() {
  if (!commandsRegistered) {
    registerAllCommands();
    commandsRegistered = true;
  }
}

function createError(message, code, status = 500) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

/** Same case-folding the session store applies to its keys on Windows. */
function sessionKeyFor(resolvedDir) {
  return process.platform === 'win32' ? resolvedDir.toLowerCase() : resolvedDir;
}

/** JSON round-trip that never throws; returns undefined for non-serializable input. */
function toJsonSafe(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return undefined;
  }
}

function summarizeProject(project) {
  if (!project || typeof project !== 'object') {
    return { sceneCount: 0, entityCount: 0, componentCount: 0, assetCount: 0 };
  }
  const entities = Array.isArray(project.entities) ? project.entities : [];
  const components = Array.isArray(project.components) ? project.components : [];
  const entityComponentCount = entities.reduce(
    (total, entity) => total + (Array.isArray(entity && entity.components) ? entity.components.length : 0),
    0
  );
  return {
    projectId: project.projectId || '',
    name: project.name || '',
    sceneCount: Array.isArray(project.scenes) ? project.scenes.length : 0,
    entityCount: entities.length,
    componentCount: entityComponentCount + components.length,
    assetCount: Array.isArray(project.assets) ? project.assets.length : 0,
  };
}

function parseCommandInput(rawCommand) {
  let command = rawCommand;
  if (typeof rawCommand === 'string') {
    try {
      command = JSON.parse(rawCommand);
    } catch (err) {
      throw createError(`Invalid command JSON: ${err.message}`, 'INVALID_COMMAND', 400);
    }
  }
  if (!command || typeof command !== 'object' || Array.isArray(command)) {
    throw createError('command must be a JSON object with a "command" field', 'INVALID_COMMAND', 400);
  }
  if (typeof command.command !== 'string' || !command.command.trim()) {
    throw createError('command.command must be a non-empty string', 'INVALID_COMMAND', 400);
  }
  return command;
}

function normalizeSource(rawSource, fallback) {
  return typeof rawSource === 'string' && rawSource.trim() ? rawSource.trim() : fallback;
}

function isValidPort(value) {
  return Number.isInteger(value) && value >= 0 && value <= 65535;
}

function hostnameOf(value) {
  try {
    return new URL(String(value)).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isLoopbackHostname(hostname) {
  const value = String(hostname || '').toLowerCase();
  return (
    value === 'localhost' ||
    value.endsWith('.localhost') ||
    value === '[::1]' ||
    value === '::1' ||
    /^127(\.\d{1,3}){3}$/.test(value)
  );
}

function urlHostFor(host) {
  const value = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  return value.includes(':') ? `[${value}]` : value;
}

function statusForError(err) {
  if (err && Number.isInteger(err.status)) {
    return err.status;
  }
  switch (err && err.code) {
    case 'INVALID_PATH':
    case 'INVALID_COMMAND':
    case 'INVALID_JSON':
    case 'INVALID_PARAMS':
    case 'COMMAND_FAILED':
      return 400;
    case 'PATH_NOT_ALLOWED':
      return 403;
    case 'PROJECT_NOT_FOUND':
      return 404;
    default:
      return 500;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(createError('Request body too large', 'PAYLOAD_TOO_LARGE', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', (err) => {
      reject(createError(err && err.message ? err.message : 'Request stream error', 'BAD_REQUEST', 400));
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('body must be a JSON object');
        }
        resolve(parsed);
      } catch (err) {
        reject(createError(`Invalid JSON body: ${err.message}`, 'INVALID_JSON', 400));
      }
    });
  });
}

/**
 * Creates a Live Studio Sync Bridge on top of a shared project session store.
 *
 * @param {object} [options]
 * @param {object} [options.sessionStore] - Store from createProjectSessionStore(); must be the
 *   same instance registerProjectTools() uses so both sides share state and undo history.
 * @param {string} [options.host='127.0.0.1'] - Bind host. Loopback hosts are protected against
 *   cross-site requests (see isAccessAllowed); other hosts are served without that protection.
 * @param {number} [options.port=0] - Bind port; 0 picks an ephemeral free port.
 * @param {string[]} [options.allowedRoots] - Optional whitelist of project root directories.
 * @param {number} [options.maxRecentEvents=100] - Size of the recentEvents ring buffer.
 * @returns {{sessionStore: object, start: Function, close: Function, status: Function,
 *   notify: Function, applyCommand: Function, undo: Function, redo: Function,
 *   save: Function, getState: Function, getRevision: Function, subscribe: Function}}
 */
function createStudioBridge(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('createStudioBridge: options must be an object');
  }
  const sessionStore = options.sessionStore || createProjectSessionStore();
  if (
    typeof sessionStore !== 'object' ||
    typeof sessionStore.loadOrGet !== 'function' ||
    typeof sessionStore.pushUndo !== 'function'
  ) {
    throw new TypeError('createStudioBridge: sessionStore must come from createProjectSessionStore()');
  }

  const allowedRoots = Array.isArray(options.allowedRoots) ? options.allowedRoots : null;
  const maxRecentEvents =
    Number.isInteger(options.maxRecentEvents) && options.maxRecentEvents > 0
      ? options.maxRecentEvents
      : DEFAULT_MAX_RECENT_EVENTS;
  const configuredHost =
    typeof options.host === 'string' && options.host.trim()
      ? options.host.trim().toLowerCase()
      : DEFAULT_HOST;
  const configuredPort = isValidPort(options.port) ? options.port : DEFAULT_PORT;

  const sseClients = new Set();
  const sockets = new Set();
  const listeners = new Set();
  const revisions = new Map();
  const queues = new Map();
  const recentEvents = [];

  let server = null;
  let boundHost = null;
  let boundPort = null;
  let heartbeatTimer = null;
  let nextEventId = 1;

  function getRevision(projectDir) {
    return revisions.get(sessionKeyFor(path.resolve(projectDir))) || 0;
  }

  function bumpRevision(projectDir) {
    const key = sessionKeyFor(path.resolve(projectDir));
    const next = (revisions.get(key) || 0) + 1;
    revisions.set(key, next);
    return next;
  }

  /** Serializes bridge-originated operations per project so revisions stay in step with state. */
  function runExclusive(resolvedDir, fn) {
    const key = sessionKeyFor(resolvedDir);
    const previous = queues.get(key) || Promise.resolve();
    const run = previous.then(fn, fn);
    const tracked = run
      .catch(() => {})
      .finally(() => {
        if (queues.get(key) === tracked) {
          queues.delete(key);
        }
      });
    queues.set(key, tracked);
    return run;
  }

  function historyFlags(session) {
    const canUndo = session.undoStack.length > 0;
    const canRedo = session.redoStack.length > 0;
    return {
      dirty: Boolean(session.dirty),
      canUndo,
      canRedo,
      undoDepth: session.undoStack.length,
      redoDepth: session.redoStack.length,
    };
  }

  function formatSseFrame(event) {
    return `id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`;
  }

  function broadcast(event) {
    const frame = formatSseFrame(event);
    const eventKey = event.projectDir ? sessionKeyFor(event.projectDir) : null;
    for (const client of Array.from(sseClients)) {
      // A client that subscribed with ?projectDir= only receives that project's events.
      if (client.projectKey && eventKey !== client.projectKey) {
        continue;
      }
      try {
        if (!client.res.destroyed && !client.res.writableEnded) {
          client.res.write(frame);
        }
      } catch {
        sseClients.delete(client);
      }
    }
  }

  /**
   * Broadcasts a mutation that happened outside the HTTP layer (typically an
   * MCP tool call) to all connected SSE clients and records it in recentEvents.
   *
   * @param {object} event
   * @param {string} event.type - One of EVENT_TYPES (custom types are allowed).
   * @param {string} [event.projectDir] - Project the event belongs to.
   * @param {object} [event.command] - JSON command responsible for the change.
   * @param {string} [event.source] - Origin of the change, e.g. "mcp" or "studio".
   * @param {object} [event.summary] - Overrides the summary derived from the session.
   * @returns {object} The broadcast event (also the shape sent over SSE).
   */
  function notify(event) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw createError('notify: event must be an object', 'INVALID_EVENT');
    }
    const type = typeof event.type === 'string' ? event.type.trim() : '';
    if (!type) {
      throw createError('notify: event.type must be a non-empty string', 'INVALID_EVENT');
    }
    let projectDir = null;
    if (event.projectDir !== undefined && event.projectDir !== null) {
      if (typeof event.projectDir !== 'string' || !event.projectDir.trim()) {
        throw createError('notify: event.projectDir must be a non-empty string', 'INVALID_EVENT');
      }
      projectDir = path.resolve(event.projectDir.trim());
    }

    const session = projectDir ? sessionStore.get(projectDir) : null;
    const revision = projectDir
      ? type === EVENT_TYPES.SAVED
        ? getRevision(projectDir)
        : bumpRevision(projectDir)
      : 0;

    const payload = {
      id: nextEventId++,
      type,
      projectDir,
      revision,
      timestamp: new Date().toISOString(),
    };
    if (event.source !== undefined && event.source !== null) {
      payload.source = String(event.source);
    }
    if (event.command !== undefined) {
      payload.command = toJsonSafe(event.command);
    }
    payload.summary =
      event.summary !== undefined
        ? toJsonSafe(event.summary)
        : session
          ? summarizeProject(session.project)
          : null;
    if (session) {
      Object.assign(payload, historyFlags(session));
    }

    recentEvents.push(payload);
    while (recentEvents.length > maxRecentEvents) {
      recentEvents.shift();
    }

    broadcast(payload);
    for (const listener of Array.from(listeners)) {
      try {
        listener(payload);
      } catch {
        // Subscriber failures must not affect the broadcast.
      }
    }
    return payload;
  }

  function applyCommand(params = {}) {
    const resolvedDir = normalizeProjectDir(params.projectDir, allowedRoots);
    const command = parseCommandInput(params.command);
    const source = normalizeSource(params.source, 'studio');
    const shouldSave = params.autoSave !== false;

    return runExclusive(resolvedDir, async () => {
      const session = await sessionStore.loadOrGet(resolvedDir);
      ensureCommandsRegistered();

      // Same bookkeeping as the MCP `command_apply` tool: snapshot, push undo, drop redo.
      const beforeSnapshot = structuredClone(session.project);
      const workingProject = structuredClone(session.project);
      let rawResult;
      try {
        rawResult = executeJsonCommand(workingProject, command);
      } catch (err) {
        throw createError(err && err.message ? err.message : String(err), err && err.code ? err.code : 'COMMAND_FAILED', 400);
      }

      sessionStore.pushUndo(session, {
        snapshot: beforeSnapshot,
        label: command.command,
        commands: [structuredClone(command)],
        timestamp: new Date().toISOString(),
      });
      session.redoStack = [];
      session.project = workingProject;
      session.dirty = true;

      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      const event = notify({
        type: EVENT_TYPES.APPLIED,
        projectDir: resolvedDir,
        command,
        source,
      });
      return {
        ok: true,
        projectDir: resolvedDir,
        source,
        command: command.command,
        result: toJsonSafe(rawResult),
        saved: shouldSave,
        revision: event.revision,
        ...historyFlags(session),
      };
    });
  }

  function undo(params = {}) {
    const resolvedDir = normalizeProjectDir(params.projectDir, allowedRoots);
    const source = normalizeSource(params.source, 'studio');
    const shouldSave = params.autoSave !== false;

    return runExclusive(resolvedDir, async () => {
      const session = await sessionStore.loadOrGet(resolvedDir);
      if (session.undoStack.length === 0) {
        return {
          ok: true,
          undone: false,
          message: 'Nothing to undo',
          projectDir: resolvedDir,
          source,
          revision: getRevision(resolvedDir),
          ...historyFlags(session),
        };
      }

      // Same bookkeeping as the MCP `command_undo` tool.
      const entry = session.undoStack.pop();
      session.redoStack.push({
        snapshot: structuredClone(session.project),
        label: entry.label,
        commands: entry.commands,
        timestamp: new Date().toISOString(),
      });
      session.project = structuredClone(entry.snapshot);
      session.dirty = true;

      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      const event = notify({
        type: EVENT_TYPES.UNDONE,
        projectDir: resolvedDir,
        command: Array.isArray(entry.commands) && entry.commands.length === 1 ? entry.commands[0] : undefined,
        source,
      });
      return {
        ok: true,
        undone: true,
        label: entry.label,
        projectDir: resolvedDir,
        source,
        saved: shouldSave,
        revision: event.revision,
        ...historyFlags(session),
      };
    });
  }

  function redo(params = {}) {
    const resolvedDir = normalizeProjectDir(params.projectDir, allowedRoots);
    const source = normalizeSource(params.source, 'studio');
    const shouldSave = params.autoSave !== false;

    return runExclusive(resolvedDir, async () => {
      const session = await sessionStore.loadOrGet(resolvedDir);
      if (session.redoStack.length === 0) {
        return {
          ok: true,
          redone: false,
          message: 'Nothing to redo',
          projectDir: resolvedDir,
          source,
          revision: getRevision(resolvedDir),
          ...historyFlags(session),
        };
      }

      // Same bookkeeping as the MCP `command_redo` tool.
      const entry = session.redoStack.pop();
      sessionStore.pushUndo(session, {
        snapshot: structuredClone(session.project),
        label: entry.label,
        commands: entry.commands,
        timestamp: new Date().toISOString(),
      });
      session.project = structuredClone(entry.snapshot);
      session.dirty = true;

      if (shouldSave) {
        await saveProject(resolvedDir, session.project);
        session.dirty = false;
      }

      const event = notify({
        type: EVENT_TYPES.REDONE,
        projectDir: resolvedDir,
        command: Array.isArray(entry.commands) && entry.commands.length === 1 ? entry.commands[0] : undefined,
        source,
      });
      return {
        ok: true,
        redone: true,
        label: entry.label,
        projectDir: resolvedDir,
        source,
        saved: shouldSave,
        revision: event.revision,
        ...historyFlags(session),
      };
    });
  }

  function save(params = {}) {
    const resolvedDir = normalizeProjectDir(params.projectDir, allowedRoots);
    const source = normalizeSource(params.source, 'studio');

    return runExclusive(resolvedDir, async () => {
      const session = await sessionStore.loadOrGet(resolvedDir);
      const projectFile = await saveProject(resolvedDir, session.project);
      session.dirty = false;

      const event = notify({ type: EVENT_TYPES.SAVED, projectDir: resolvedDir, source });
      return {
        ok: true,
        projectDir: resolvedDir,
        projectFile,
        source,
        saved: true,
        revision: event.revision,
        ...historyFlags(session),
      };
    });
  }

  async function getState(rawProjectDir) {
    const resolvedDir = normalizeProjectDir(rawProjectDir, allowedRoots);
    const session = await sessionStore.loadOrGet(resolvedDir);
    return {
      ok: true,
      projectDir: resolvedDir,
      project: structuredClone(session.project),
      revision: getRevision(resolvedDir),
      ...historyFlags(session),
    };
  }

  function publicStatus() {
    const running = Boolean(server && server.listening);
    const url = running ? `http://${urlHostFor(boundHost)}:${boundPort}` : null;
    return {
      running,
      host: running ? boundHost : null,
      port: running ? boundPort : null,
      url,
      eventsUrl: running ? `${url}/events` : null,
      clients: sseClients.size,
    };
  }

  function status() {
    const projects = sessionStore.list();
    return {
      ok: true,
      ...publicStatus(),
      activeProjects: projects.length,
      projects,
      recentEvents: recentEvents.map((event) => ({ ...event })),
    };
  }

  function isLoopbackBound() {
    return isLoopbackHostname(boundHost || configuredHost);
  }

  /**
   * A loopback-bound bridge reads and writes project files without
   * authentication, so it only answers requests that target this machine:
   * the Host header must be loopback (blocks DNS rebinding) and, for browser
   * requests, the Origin must be loopback too (blocks cross-site requests
   * from arbitrary web pages). Non-browser clients send no Origin header.
   */
  function isAccessAllowed(req) {
    if (!isLoopbackBound()) {
      return true;
    }
    const hostHeader = req.headers.host || '';
    if (!hostHeader || !isLoopbackHostname(hostnameOf(`http://${hostHeader}`))) {
      return false;
    }
    const origin = req.headers.origin;
    return origin === undefined || isLoopbackHostname(hostnameOf(origin));
  }

  function sendJson(res, statusCode, payload, corsOrigin) {
    const body = JSON.stringify(payload);
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body, 'utf8'),
      Vary: 'Origin',
      ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, ...CORS_HEADERS } : {}),
    };
    res.writeHead(statusCode, headers);
    res.end(body);
  }

  function handleEvents(req, res, url, corsOrigin) {
    let projectKey = null;
    const rawFilter = url.searchParams.get('projectDir');
    if (rawFilter) {
      projectKey = sessionKeyFor(normalizeProjectDir(rawFilter, allowedRoots));
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      Vary: 'Origin',
      ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, ...CORS_HEADERS } : {}),
    });
    res.flushHeaders();
    res.write(': connected\n\n');

    const client = { res, projectKey };
    sseClients.add(client);

    // EventSource reconnects with Last-Event-ID: replay what the client missed.
    const lastEventId = Number.parseInt(req.headers['last-event-id'], 10);
    if (Number.isInteger(lastEventId) && lastEventId >= 0) {
      for (const event of recentEvents) {
        if (event.id > lastEventId && (!projectKey || !event.projectDir || sessionKeyFor(event.projectDir) === projectKey)) {
          res.write(formatSseFrame(event));
        }
      }
    }

    const cleanup = () => {
      sseClients.delete(client);
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  async function handleRequest(req, res) {
    let corsOrigin = null;
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (!isAccessAllowed(req)) {
        sendJson(res, 403, {
          ok: false,
          code: 'FORBIDDEN',
          error: 'Requests to the loopback-bound Studio bridge must originate from this machine',
        });
        return;
      }
      corsOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : null;

      if (req.method === 'OPTIONS') {
        res.writeHead(204, { Vary: 'Origin', ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, ...CORS_HEADERS } : {}) });
        res.end();
        return;
      }

      const allowedMethods = ROUTES[url.pathname];
      if (!allowedMethods) {
        sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: `Route not found: ${req.method} ${url.pathname}` }, corsOrigin);
        return;
      }
      if (!allowedMethods.includes(req.method)) {
        res.writeHead(405, {
          Allow: allowedMethods.join(', '),
          Vary: 'Origin',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        });
        res.end();
        return;
      }

      switch (url.pathname) {
        case '/health': {
          const projects = sessionStore.list();
          sendJson(
            res,
            200,
            { ok: true, clients: sseClients.size, activeProjects: projects.length, projects },
            corsOrigin
          );
          return;
        }
        case '/events':
          handleEvents(req, res, url, corsOrigin);
          return;
        case '/state':
          sendJson(res, 200, await getState(url.searchParams.get('projectDir')), corsOrigin);
          return;
        case '/command':
          sendJson(res, 200, await applyCommand(await readJsonBody(req)), corsOrigin);
          return;
        case '/undo':
          sendJson(res, 200, await undo(await readJsonBody(req)), corsOrigin);
          return;
        case '/redo':
          sendJson(res, 200, await redo(await readJsonBody(req)), corsOrigin);
          return;
        case '/save':
          sendJson(res, 200, await save(await readJsonBody(req)), corsOrigin);
          return;
        default:
          sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: `Route not found: ${req.method} ${url.pathname}` }, corsOrigin);
      }
    } catch (err) {
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(
        res,
        statusForError(err),
        {
          ok: false,
          code: err && err.code ? err.code : 'INTERNAL_ERROR',
          error: err && err.message ? err.message : String(err),
        },
        corsOrigin
      );
    }
  }

  /**
   * Starts the HTTP/SSE server. Idempotent: a running bridge is returned as-is
   * and the requested host/port is ignored.
   *
   * @param {object} [override]
   * @param {string} [override.host] - Bind host; defaults to the configured host.
   * @param {number} [override.port] - Bind port; defaults to the configured port.
   * @returns {Promise<{ok: boolean, running: boolean, alreadyRunning: boolean, host: string,
   *   port: number, url: string, eventsUrl: string, clients: number}>}
   */
  async function start(override = {}) {
    if (server && server.listening) {
      return { ok: true, running: true, alreadyRunning: true, ...publicStatus() };
    }

    const host =
      typeof override.host === 'string' && override.host.trim()
        ? override.host.trim().toLowerCase()
        : configuredHost;
    if (override.port !== undefined && override.port !== null && !isValidPort(override.port)) {
      throw createError('port must be an integer between 0 and 65535', 'INVALID_PARAMS', 400);
    }
    const port = override.port !== undefined && override.port !== null ? override.port : configuredPort;

    const httpServer = http.createServer((req, res) => {
      // Sockets can disappear at any time; stream errors are handled per request.
      req.on('error', () => {});
      res.on('error', () => {});
      handleRequest(req, res);
    });
    httpServer.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => {
        sockets.delete(socket);
      });
    });

    await new Promise((resolve, reject) => {
      const onError = (err) => {
        httpServer.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        resolve();
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(port, host);
    });

    server = httpServer;
    boundHost = host;
    boundPort = httpServer.address().port;

    heartbeatTimer = setInterval(() => {
      for (const client of Array.from(sseClients)) {
        try {
          if (!client.res.destroyed && !client.res.writableEnded) {
            client.res.write(': ping\n\n');
          }
        } catch {
          sseClients.delete(client);
        }
      }
    }, SSE_HEARTBEAT_MS);
    heartbeatTimer.unref();

    return { ok: true, running: true, alreadyRunning: false, ...publicStatus() };
  }

  /**
   * Ends all SSE connections, destroys open sockets and closes the server so
   * the process can exit without hanging handles. Idempotent; the bridge can
   * be started again afterwards.
   *
   * @returns {Promise<{ok: boolean, closed: boolean}>}
   */
  async function close() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const client of Array.from(sseClients)) {
      sseClients.delete(client);
      try {
        client.res.end();
      } catch {
        // The socket may already be gone.
      }
    }

    const activeServer = server;
    server = null;
    boundHost = null;
    boundPort = null;
    if (!activeServer) {
      return { ok: true, closed: false };
    }

    if (typeof activeServer.closeAllConnections === 'function') {
      activeServer.closeAllConnections();
    }
    for (const socket of Array.from(sockets)) {
      sockets.delete(socket);
      if (!socket.destroyed) {
        socket.destroy();
      }
    }
    await new Promise((resolve) => {
      activeServer.close(() => resolve());
    });
    return { ok: true, closed: true };
  }

  return {
    sessionStore,
    start,
    close,
    stop: close,
    status,
    isRunning: () => Boolean(server && server.listening),
    notify,
    applyCommand,
    undo,
    redo,
    save,
    getState,
    getRevision,
    subscribe(listener) {
      if (typeof listener !== 'function') {
        throw new TypeError('subscribe: listener must be a function');
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Registers the MCP-17 bridge tools on an McpRegistry:
 * `studio_bridge_start` (idempotent) and `studio_bridge_status`.
 *
 * @param {import('./registry.js').McpRegistry} registry
 * @param {object} [options]
 * @param {object} [options.bridge] - Existing bridge from createStudioBridge().
 * @param {object} [options.sessionStore] - Shared store from createProjectSessionStore().
 * @param {string} [options.host] - Default bind host for studio_bridge_start.
 * @param {number} [options.port] - Default bind port for studio_bridge_start.
 * @param {string[]} [options.allowedRoots] - Optional whitelist of allowed project roots.
 * @returns {{bridge: object, tools: string[]}}
 */
function registerStudioBridgeTools(registry, options = {}) {
  if (!registry || typeof registry.registerTool !== 'function') {
    throw new Error('registerStudioBridgeTools: a valid McpRegistry is required');
  }
  const opts = options && typeof options === 'object' ? options : {};
  const bridge =
    opts.bridge ||
    createStudioBridge({
      sessionStore: opts.sessionStore,
      host: opts.host,
      port: opts.port,
      allowedRoots: opts.allowedRoots,
      maxRecentEvents: opts.maxRecentEvents,
    });

  const tools = [];

  registry.registerTool({
    name: 'studio_bridge_start',
    description:
      'Starts the Craftera Live Studio Sync bridge (loopback HTTP + Server-Sent Events) that lets the Craftera Web Studio share the MCP project session and undo/redo history. Idempotent: returns the running bridge if one is already started.',
    inputSchema: {
      type: 'object',
      properties: {
        port: {
          type: 'integer',
          minimum: 0,
          maximum: 65535,
          description: 'Optional TCP port to bind (default: 0 selects an ephemeral free port).',
        },
        host: {
          type: 'string',
          description: 'Optional bind host (default: 127.0.0.1).',
        },
      },
      additionalProperties: false,
    },
    handler: async (args = {}) => {
      if (
        args.port !== undefined &&
        args.port !== null &&
        (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535)
      ) {
        throw createError('port must be an integer between 0 and 65535', 'INVALID_PARAMS', 400);
      }
      if (args.host !== undefined && args.host !== null && (typeof args.host !== 'string' || !args.host.trim())) {
        throw createError('host must be a non-empty string', 'INVALID_PARAMS', 400);
      }
      return bridge.start({ host: args.host, port: args.port });
    },
  });
  tools.push('studio_bridge_start');

  registry.registerTool({
    name: 'studio_bridge_status',
    description:
      'Returns the status of the Craftera Live Studio Sync bridge: running state, base URL, port, connected SSE clients, active projects and the most recent broadcast events.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: async () => bridge.status(),
  });
  tools.push('studio_bridge_status');

  return { bridge, tools };
}

module.exports = {
  createStudioBridge,
  registerStudioBridgeTools,
  EVENT_TYPES,
  DEFAULT_HOST,
  DEFAULT_PORT,
};
