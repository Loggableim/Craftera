'use strict';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');

const { createMcpServer } = require('../mcp/server.js');
const { McpRegistry } = require('../mcp/registry.js');
const {
  createProjectSessionStore,
  registerProjectTools,
} = require('../mcp/tools/projectTools.js');
const {
  createStudioBridge,
  registerStudioBridgeTools,
  EVENT_TYPES,
} = require('../mcp/studioBridge.js');
const { createMcpSyncClient, extractSseEvents } = require('../studio/mcpSync.js');

const EVENT_TIMEOUT_MS = 5000;

function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp17-'));
  if (t) {
    t.after(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
  }
  return dir;
}

async function waitUntil(predicate, message, timeoutMs = EVENT_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Timed out: ${message}`);
}

/** Minimal real SSE client over node:http with its own frame parser. */
function connectSseClient(baseUrl, { projectDir, lastEventId } = {}) {
  const url = new URL('/events', baseUrl);
  if (projectDir) {
    url.searchParams.set('projectDir', projectDir);
  }
  const headers = {};
  if (lastEventId !== undefined) {
    headers['Last-Event-ID'] = String(lastEventId);
  }

  return new Promise((resolve, reject) => {
    const events = [];
    const waiters = [];

    const deliver = (event) => {
      events.push(event);
      for (const waiter of waiters.splice(0)) {
        if (waiter.predicate(event)) {
          clearTimeout(waiter.timer);
          waiter.resolve(event);
        } else {
          waiters.push(waiter);
        }
      }
    };

    const req = http.get(url, { headers }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`SSE connect failed: HTTP ${res.statusCode}`));
        return;
      }
      res.setEncoding('utf8');
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk;
        let end = buffer.indexOf('\n\n');
        while (end !== -1) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .join('\n');
          if (data) {
            deliver(JSON.parse(data));
          }
          end = buffer.indexOf('\n\n');
        }
      });
      res.on('error', () => {});

      resolve({
        events,
        /** Resolves with the first event of `type` received after `afterIndex` events. */
        waitFor(type, afterIndex = 0) {
          return new Promise((resolveWait, rejectWait) => {
            const predicate = (event) => event.type === type;
            const existing = events.slice(afterIndex).find(predicate);
            if (existing) {
              resolveWait(existing);
              return;
            }
            const waiter = {
              predicate,
              resolve: resolveWait,
              timer: setTimeout(() => {
                const index = waiters.indexOf(waiter);
                if (index !== -1) {
                  waiters.splice(index, 1);
                }
                rejectWait(new Error(`Timed out waiting for SSE event "${type}"`));
              }, EVENT_TIMEOUT_MS),
            };
            waiters.push(waiter);
          });
        },
        close() {
          res.destroy();
          req.destroy();
        },
      });
    });
    req.on('error', reject);
  });
}

function toolPayload(result) {
  assert.ok(result && Array.isArray(result.content), 'tool call should return MCP content');
  return JSON.parse(result.content[0].text);
}

describe('MCP-17 Live Studio Sync Bridge', () => {
  let baseDir;
  let projectDir;
  let sceneId;
  let sessionStore;
  let server;
  let bridge;
  let baseUrl;
  let sse;
  const tempCleanups = [];

  async function callTool(name, args) {
    const response = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    assert.ok(response && response.result, `tools/call(${name}) should return a result`);
    return { isError: Boolean(response.result.isError), payload: toolPayload(response.result) };
  }

  async function callJson(method, route, body, headers = {}) {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
  }

  const stateRoute = () => `/state?projectDir=${encodeURIComponent(projectDir)}`;

  async function entityNames() {
    const inspected = await callTool('project_inspect', { projectDir });
    assert.equal(inspected.isError, false);
    return inspected.payload.entities.map((entity) => entity.name).sort();
  }

  before(async () => {
    baseDir = makeTempDir();
    tempCleanups.push(baseDir);
    projectDir = path.join(baseDir, 'my-game');

    // One session store for the MCP project tools AND the bridge.
    sessionStore = createProjectSessionStore();
    server = createMcpServer({ sessionStore });
    assert.equal(sessionStore.list().length, 0);

    const initialized = await callTool('project_init', {
      projectDir,
      name: 'Bridge Game',
      initialSceneName: 'Main',
    });
    assert.equal(initialized.isError, false);
    sceneId = initialized.payload.initialScene.sceneId;

    bridge = createStudioBridge({ sessionStore, host: '127.0.0.1', port: 0 });
    baseUrl = (await bridge.start()).url;

    sse = await connectSseClient(baseUrl, { projectDir });
    await waitUntil(
      async () => (await callJson('GET', '/health')).json.clients === 1,
      'SSE client should be counted by /health'
    );
  });

  after(async () => {
    if (sse) {
      sse.close();
    }
    if (bridge) {
      await bridge.close();
    }
    for (const dir of tempCleanups) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('starts on an ephemeral loopback port and reports health with the SSE client connected', async () => {
    const status = bridge.status();
    assert.equal(status.running, true);
    assert.equal(status.host, '127.0.0.1');
    assert.ok(Number.isInteger(status.port) && status.port > 0, 'port should be assigned dynamically');
    assert.equal(status.url, `http://127.0.0.1:${status.port}`);
    assert.equal(status.eventsUrl, `${status.url}/events`);

    const health = await callJson('GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.clients, 1);
    assert.equal(health.json.activeProjects, 1);
    assert.deepEqual(health.json.projects, [projectDir]);
  });

  test('POST /command from the Studio mutates the session store that project_inspect reads', async () => {
    const before = await callJson('GET', stateRoute());
    assert.equal(before.json.ok, true);
    assert.equal(before.json.project.name, 'Bridge Game');
    assert.equal(before.json.revision, 0);
    assert.equal(before.json.canUndo, false);
    assert.equal(before.json.canRedo, false);

    const mark = sse.events.length;
    const response = await callJson('POST', '/command', {
      projectDir,
      command: { command: 'CreateEntity', sceneId, name: 'StudioPlayer' },
      source: 'studio',
    });
    assert.equal(response.status, 200);
    assert.equal(response.json.ok, true);
    assert.equal(response.json.command, 'CreateEntity');
    assert.equal(response.json.revision, 1);
    assert.equal(response.json.canUndo, true);
    assert.equal(response.json.canRedo, false);
    assert.equal(response.json.saved, true);

    const event = await sse.waitFor(EVENT_TYPES.APPLIED, mark);
    assert.equal(event.type, 'command.applied');
    assert.equal(event.projectDir, projectDir);
    assert.equal(event.revision, 1);
    assert.equal(event.source, 'studio');
    assert.equal(event.command.name, 'StudioPlayer');
    assert.equal(event.summary.entityCount, 1);
    assert.equal(event.canUndo, true);
    assert.ok(Number.isFinite(Date.parse(event.timestamp)), 'timestamp should be ISO date');

    // The change is visible through the MCP tool, not only through the bridge.
    const inspected = await callTool('project_inspect', { projectDir });
    assert.equal(inspected.payload.summary.entityCount, 1);
    assert.equal(inspected.payload.entities[0].name, 'StudioPlayer');
    assert.equal(inspected.payload.canUndo, true);
    assert.equal(inspected.payload.undoDepth, 1);
    assert.equal(inspected.payload.dirty, false, 'bridge autosaves like command_apply');
  });

  test('MCP command_apply plus bridge.notify shares one state and undo history with the Studio', async () => {
    const mark = sse.events.length;
    const command = { command: 'CreateEntity', sceneId, name: 'McpPlayer' };

    const applied = await callTool('command_apply', { projectDir, command });
    assert.equal(applied.isError, false);
    assert.equal(applied.payload.ok, true);
    assert.equal(applied.payload.undoDepth, 2, 'MCP appends to the same undo stack');

    const notified = bridge.notify({
      type: EVENT_TYPES.APPLIED,
      projectDir,
      command,
      source: 'mcp',
    });
    assert.equal(notified.revision, 2);
    assert.equal(notified.canUndo, true);
    assert.equal(notified.undoDepth, 2);

    const event = await sse.waitFor(EVENT_TYPES.APPLIED, mark);
    assert.equal(event.id, notified.id);
    assert.equal(event.type, 'command.applied');
    assert.equal(event.source, 'mcp');
    assert.equal(event.revision, 2);
    assert.equal(event.command.name, 'McpPlayer');
    assert.equal(event.summary.entityCount, 2);

    const state = await callJson('GET', stateRoute());
    assert.equal(state.json.revision, 2);
    assert.equal(state.json.undoDepth, 2);
    assert.deepEqual(
      state.json.project.entities.map((entity) => entity.name).sort(),
      ['McpPlayer', 'StudioPlayer']
    );
    assert.equal(bridge.getRevision(projectDir), 2);
  });

  test('POST /undo and /redo from the Studio traverse the shared stack regardless of which side changed it', async () => {
    const initialRevision = bridge.getRevision(projectDir);

    // 1. Studio undo reverts the change the MCP side made.
    let mark = sse.events.length;
    let response = await callJson('POST', '/undo', { projectDir, source: 'studio' });
    assert.equal(response.json.ok, true);
    assert.equal(response.json.undone, true);
    assert.equal(response.json.revision, initialRevision + 1);
    assert.equal(response.json.canUndo, true);
    assert.equal(response.json.canRedo, true);
    let event = await sse.waitFor(EVENT_TYPES.UNDONE, mark);
    assert.equal(event.revision, initialRevision + 1);
    assert.equal(event.command.name, 'McpPlayer');
    assert.deepEqual(await entityNames(), ['StudioPlayer']);

    // 2. Studio redo restores it.
    mark = sse.events.length;
    response = await callJson('POST', '/redo', { projectDir });
    assert.equal(response.json.redone, true);
    assert.equal(response.json.canRedo, false);
    event = await sse.waitFor(EVENT_TYPES.REDONE, mark);
    assert.equal(event.command.name, 'McpPlayer');
    assert.deepEqual(await entityNames(), ['McpPlayer', 'StudioPlayer']);

    // 3. The MCP undo tool pops the same stack; notify() broadcasts it.
    mark = sse.events.length;
    const undone = await callTool('command_undo', { projectDir });
    assert.equal(undone.payload.undone, true);
    assert.equal(undone.payload.redoDepth, 1);
    const undoRevision = bridge.getRevision(projectDir) + 1;
    bridge.notify({ type: EVENT_TYPES.UNDONE, projectDir, source: 'mcp' });
    event = await sse.waitFor(EVENT_TYPES.UNDONE, mark);
    assert.equal(event.source, 'mcp');
    assert.equal(event.revision, undoRevision);
    assert.deepEqual(await entityNames(), ['StudioPlayer']);

    // 4. A Studio undo now reverts the Studio's own earlier change.
    mark = sse.events.length;
    response = await callJson('POST', '/undo', { projectDir });
    assert.equal(response.json.undone, true);
    assert.equal(response.json.canUndo, false, 'shared stack is exhausted');
    event = await sse.waitFor(EVENT_TYPES.UNDONE, mark);
    assert.equal(event.revision, undoRevision + 1);
    assert.deepEqual(await entityNames(), []);

    // 5. Nothing left to undo: no revision bump, no event.
    response = await callJson('POST', '/undo', { projectDir });
    assert.equal(response.json.undone, false);
    assert.equal(response.json.revision, undoRevision + 1);
    const inspected = await callTool('project_inspect', { projectDir });
    assert.equal(inspected.payload.canUndo, false);
    assert.equal(inspected.payload.canRedo, true);
  });

  test('POST /save broadcasts project.saved without changing the revision', async () => {
    const mark = sse.events.length;
    const revision = bridge.getRevision(projectDir);

    const response = await callJson('POST', '/save', { projectDir, source: 'studio' });
    assert.equal(response.json.ok, true);
    assert.equal(response.json.saved, true);
    assert.equal(response.json.revision, revision);

    const event = await sse.waitFor(EVENT_TYPES.SAVED, mark);
    assert.equal(event.type, 'project.saved');
    assert.equal(event.revision, revision);
    assert.equal(event.dirty, false);
    assert.equal(bridge.getRevision(projectDir), revision);
  });

  test('rejects invalid requests without touching project state', async () => {
    // Give the shared stack one entry so a later undo is observable.
    const appliedMark = sse.events.length;
    const applied = await callJson('POST', '/command', {
      projectDir,
      command: { command: 'CreateScene', name: 'Scratch' },
    });
    assert.equal(applied.json.ok, true);
    await sse.waitFor(EVENT_TYPES.APPLIED, appliedMark);
    const revision = applied.json.revision;
    const mark = sse.events.length;

    const missing = await callJson('POST', '/command', {
      projectDir: path.join(baseDir, 'does-not-exist'),
      command: { command: 'CreateScene', name: 'Nope' },
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.json.ok, false);
    assert.equal(missing.json.code, 'PROJECT_NOT_FOUND');

    const unknownCommand = await callJson('POST', '/command', {
      projectDir,
      command: { command: 'NotACommand' },
    });
    assert.equal(unknownCommand.status, 400);
    assert.equal(unknownCommand.json.ok, false);
    assert.equal(unknownCommand.json.code, 'COMMAND_FAILED');

    const noProject = await callJson('POST', '/command', {
      command: { command: 'CreateScene', name: 'Nope' },
    });
    assert.equal(noProject.status, 400);
    assert.equal(noProject.json.code, 'INVALID_PATH');

    const notJson = await fetch(`${baseUrl}/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    assert.equal(notJson.status, 400);
    assert.equal((await notJson.json()).code, 'INVALID_JSON');

    const wrongMethod = await callJson('DELETE', '/health');
    assert.equal(wrongMethod.status, 405);
    const unknownRoute = await callJson('GET', '/nope');
    assert.equal(unknownRoute.status, 404);
    assert.equal(unknownRoute.json.code, 'NOT_FOUND');

    // None of the rejected requests changed state or broadcast anything.
    assert.equal(sse.events.length, mark);
    assert.equal(bridge.getRevision(projectDir), revision);
    const inspected = await callTool('project_inspect', { projectDir });
    assert.equal(inspected.payload.summary.sceneCount, 2);
    assert.equal(inspected.payload.undoDepth, 1);

    // Unknown body fields are ignored; the request itself stays valid.
    const lenient = await callJson('POST', '/undo', { projectDir, unexpected: true });
    assert.equal(lenient.json.undone, true);
    const event = await sse.waitFor(EVENT_TYPES.UNDONE, mark);
    assert.equal(event.revision, revision + 1);
    assert.deepEqual(
      sse.events.slice(mark).map((entry) => entry.type),
      [EVENT_TYPES.UNDONE],
      'only the valid undo was broadcast'
    );
    assert.equal((await callTool('project_inspect', { projectDir })).payload.summary.sceneCount, 1);
  });

  test('replays missed events after Last-Event-ID and releases disconnected clients', async () => {
    const firstEvent = sse.events[0];
    const late = await connectSseClient(baseUrl, {
      projectDir,
      lastEventId: firstEvent.id,
    });
    const expected = sse.events.filter((event) => event.id > firstEvent.id).map((event) => event.id);
    await waitUntil(
      () => late.events.length >= expected.length,
      'late SSE client should receive the replayed events'
    );
    assert.deepEqual(
      late.events.map((event) => event.id),
      expected
    );

    const health = await callJson('GET', '/health');
    assert.equal(health.json.clients, 2);

    late.close();
    await waitUntil(async () => (await callJson('GET', '/health')).json.clients === 1, 'disconnected client is removed');
  });

  test('only answers requests that target this machine', async () => {
    const blocked = await callJson('GET', '/health', undefined, { Origin: 'https://evil.example' });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.ok, false);

    const revision = bridge.getRevision(projectDir);
    const blockedWrite = await callJson('POST', '/undo', { projectDir }, { Origin: 'https://evil.example' });
    assert.equal(blockedWrite.status, 403);
    assert.equal(bridge.getRevision(projectDir), revision, 'blocked writes never reach the project');

    const studioOrigin = 'http://localhost:3000';
    const allowed = await callJson('GET', '/health', undefined, { Origin: studioOrigin });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), studioOrigin);

    const preflight = await callJson('OPTIONS', '/command', undefined, {
      Origin: studioOrigin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), studioOrigin);
    assert.match(preflight.headers.get('access-control-allow-headers'), /content-type/i);

    const reboundHost = await new Promise((resolve, reject) => {
      http
        .get(`${baseUrl}/health`, { headers: { Host: 'evil.example' } }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        })
        .on('error', reject);
    });
    assert.equal(reboundHost, 403);
  });

  test('createMcpSyncClient syncs with the live bridge over a streaming fetch connection', async () => {
    const received = [];
    const errors = [];
    // Force the fetch fallback so this transport is tested on every Node version.
    const nativeEventSource = globalThis.EventSource;
    globalThis.EventSource = undefined;
    try {
      const client = createMcpSyncClient({
        baseUrl,
        projectDir,
        onEvent: (event) => received.push(event),
        onError: (err) => errors.push(err),
      });
      assert.equal(client.isConnected(), false);
      const connected = await client.connect();
      assert.equal(connected.transport, 'fetch-stream');
      assert.equal(client.isConnected(), true);
      assert.equal(connected.eventsUrl, `${baseUrl}/events?projectDir=${encodeURIComponent(projectDir)}`);

      const health = await client.health();
      assert.equal(health.ok, true);
      assert.equal(health.clients, 2, 'raw SSE client plus the sync client');

      const state = await client.getState();
      assert.equal(state.projectDir, projectDir);
      assert.equal(state.project.entities.length, 0);
      assert.equal(client.getLastState(), state);

      const sent = await client.sendCommand({ command: 'CreateEntity', sceneId, name: 'SyncPlayer' });
      assert.equal(sent.ok, true);
      assert.equal(sent.source, 'studio');
      await waitUntil(
        () => received.some((event) => event.type === EVENT_TYPES.APPLIED && event.command.name === 'SyncPlayer'),
        'client should receive its own command.applied event'
      );
      assert.equal(client.getLastEvent().type, EVENT_TYPES.APPLIED);
      assert.deepEqual(await entityNames(), ['SyncPlayer']);

      const undone = await client.undo();
      assert.equal(undone.undone, true);
      await waitUntil(() => received.some((event) => event.type === EVENT_TYPES.UNDONE), 'client receives command.undone');
      assert.deepEqual(await entityNames(), []);

      const redone = await client.redo();
      assert.equal(redone.redone, true);
      await waitUntil(() => received.some((event) => event.type === EVENT_TYPES.REDONE), 'client receives command.redone');
      assert.deepEqual(await entityNames(), ['SyncPlayer']);

      // A change made on the MCP side reaches the Studio client as well.
      bridge.notify({ type: EVENT_TYPES.SAVED, projectDir, source: 'mcp' });
      await waitUntil(
        () => received.some((event) => event.type === EVENT_TYPES.SAVED && event.source === 'mcp'),
        'client receives MCP-side events'
      );
      assert.deepEqual(errors, []);

      client.disconnect();
      assert.equal(client.isConnected(), false);
      await waitUntil(async () => (await callJson('GET', '/health')).json.clients === 1, 'client disconnect closes /events');
    } finally {
      globalThis.EventSource = nativeEventSource;
    }
  });

  test('createMcpSyncClient supports an injected EventSourceImpl and reports bridge errors', async () => {
    class HttpEventSource {
      constructor(url) {
        this.handlers = new Map();
        this.req = http.get(url, (res) => {
          res.setEncoding('utf8');
          let buffer = '';
          res.on('data', (chunk) => {
            buffer += chunk;
            const parsed = extractSseEvents(buffer);
            buffer = parsed.remainder;
            for (const data of parsed.events) {
              this.emit('message', { data });
            }
          });
          res.on('error', () => {});
          this.emit('open');
        });
        this.req.on('error', (err) => this.emit('error', err));
      }

      addEventListener(name, handler) {
        if (!this.handlers.has(name)) {
          this.handlers.set(name, []);
        }
        this.handlers.get(name).push(handler);
      }

      emit(name, payload) {
        for (const handler of this.handlers.get(name) || []) {
          handler(payload);
        }
      }

      close() {
        this.req.destroy();
      }
    }

    const received = [];
    const client = createMcpSyncClient({
      baseUrl,
      projectDir,
      onEvent: (event) => received.push(event),
      EventSourceImpl: HttpEventSource,
    });
    const connected = await client.connect();
    assert.equal(connected.transport, 'eventsource');

    const result = await client.sendCommand({ command: 'CreateScene', name: 'FromEventSource' });
    assert.equal(result.ok, true);
    await waitUntil(
      () => received.some((event) => event.type === EVENT_TYPES.APPLIED && event.command.name === 'FromEventSource'),
      'EventSource transport delivers events'
    );

    const missing = createMcpSyncClient({
      baseUrl,
      projectDir: path.join(baseDir, 'does-not-exist'),
      fetchImpl: (url, init) => fetch(url, init),
    });
    await assert.rejects(missing.getState(), (err) => err.status === 404 && err.code === 'PROJECT_NOT_FOUND');
    assert.throws(() => createMcpSyncClient({ projectDir }), /baseUrl is required/);

    client.disconnect();
    assert.equal(client.isConnected(), false);
    await waitUntil(async () => (await callJson('GET', '/health')).json.clients === 1, 'EventSource disconnect closes /events');
  });

  test('mcpSync.js loads as a browser script without Node globals', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'studio', 'mcpSync.js'), 'utf8');
    const sandbox = { window: {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);

    assert.equal(typeof sandbox.window.craftera.mcpSync.createMcpSyncClient, 'function');
    assert.equal(typeof sandbox.window.craftera.createMcpSyncClient, 'function');
    assert.equal(sandbox.module, undefined);
    assert.equal(sandbox.require, undefined);

    assert.deepEqual(extractSseEvents(': connected\n\nid: 1\ndata: {"a":1}\n\ndata: line one\ndata: line two\n\n{"partial'), {
      events: ['{"a":1}', 'line one\nline two'],
      remainder: '{"partial',
    });
    assert.deepEqual(extractSseEvents('data: crlf\r\n\r\ndata: next'), { events: ['crlf'], remainder: 'data: next' });
    const split = extractSseEvents('data: split\r');
    assert.deepEqual(split, { events: [], remainder: 'data: split\r' });
    assert.deepEqual(extractSseEvents(split.remainder + '\n\r\n'), { events: ['split'], remainder: '' });
    assert.deepEqual(extractSseEvents('data: lone cr\r\rdata: b'), { events: ['lone cr'], remainder: 'data: b' });
  });

  test('close() ends SSE connections and releases the server so the process can exit', async () => {
    const statusBefore = bridge.status();
    assert.equal(statusBefore.clients, 1);

    const closed = await bridge.close();
    assert.deepEqual(closed, { ok: true, closed: true });
    assert.equal(bridge.isRunning(), false);
    assert.equal(bridge.status().running, false);
    assert.equal(bridge.status().url, null);
    assert.equal(bridge.status().clients, 0);

    sse.close();
    await assert.rejects(fetch(`${baseUrl}/health`));

    assert.deepEqual(await bridge.close(), { ok: true, closed: false }, 'close() is idempotent');

    // Client-side connections are torn down asynchronously; nothing may linger.
    await waitUntil(
      () => !process.getActiveResourcesInfo().includes('TCPSocketWrap'),
      'bridge and client TCP sockets should all be closed'
    );
  });
});

// The bridge must not keep the event loop alive once everything is closed.
after(() => {
  const finishedAt = Date.now();
  process.on('exit', () => {
    const lingeredMs = Date.now() - finishedAt;
    if (lingeredMs > 2000) {
      process.exitCode = 1;
      console.error(`MCP-17 test process lingered ${lingeredMs}ms after the last test; a handle is still open.`);
    }
  });
});

describe('MCP-17 studio_bridge_start / studio_bridge_status tools', () => {
  test('registers both tools, starts idempotently and shares the store with project_inspect', async (t) => {
    const baseDir = makeTempDir(t);
    const projectDir = path.join(baseDir, 'tooled-game');
    const sessionStore = createProjectSessionStore();
    const registry = new McpRegistry();
    registerProjectTools(registry, { sessionStore });

    const registration = registerStudioBridgeTools(registry, { sessionStore, host: '127.0.0.1', port: 0 });
    const { bridge } = registration;
    t.after(() => bridge.close());
    assert.deepEqual(registration.tools, ['studio_bridge_start', 'studio_bridge_status']);
    assert.equal(registry.hasTool('studio_bridge_start'), true);
    assert.equal(registry.hasTool('studio_bridge_status'), true);
    assert.equal(bridge.sessionStore, sessionStore);

    assert.equal(toolPayload(await registry.callTool('studio_bridge_status', {})).running, false);

    const started = toolPayload(await registry.callTool('studio_bridge_start', {}));
    assert.equal(started.ok, true);
    assert.equal(started.running, true);
    assert.equal(started.alreadyRunning, false);
    assert.equal(started.host, '127.0.0.1');
    assert.ok(Number.isInteger(started.port) && started.port > 0);
    assert.equal(started.url, `http://127.0.0.1:${started.port}`);
    assert.equal(started.eventsUrl, `${started.url}/events`);

    const again = toolPayload(await registry.callTool('studio_bridge_start', { port: started.port + 7 }));
    assert.equal(again.alreadyRunning, true);
    assert.equal(again.port, started.port, 'a running bridge is not restarted on another port');

    const initialized = toolPayload(
      await registry.callTool('project_init', { projectDir, name: 'Tooled Game', initialSceneName: 'Main' })
    );
    const response = await fetch(`${started.url}/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectDir,
        command: { command: 'CreateEntity', sceneId: initialized.initialScene.sceneId, name: 'ViaHttp' },
      }),
    });
    assert.equal((await response.json()).ok, true);

    const inspected = toolPayload(await registry.callTool('project_inspect', { projectDir }));
    assert.equal(inspected.summary.entityCount, 1);
    assert.equal(inspected.entities[0].name, 'ViaHttp');
    assert.equal(inspected.canUndo, true);

    const status = toolPayload(await registry.callTool('studio_bridge_status', {}));
    assert.equal(status.running, true);
    assert.equal(status.url, started.url);
    assert.equal(status.port, started.port);
    assert.equal(status.clients, 0);
    assert.equal(status.activeProjects, 1);
    assert.equal(status.recentEvents.length, 1);
    assert.equal(status.recentEvents[0].type, EVENT_TYPES.APPLIED);
    assert.equal(status.recentEvents[0].command.name, 'ViaHttp');

    const invalidPort = await registry.callTool('studio_bridge_start', { port: 70000 });
    assert.equal(invalidPort.isError, true);

    await bridge.close();
    const stopped = toolPayload(await registry.callTool('studio_bridge_status', {}));
    assert.equal(stopped.running, false);
    assert.equal(stopped.url, null);
  });
});
