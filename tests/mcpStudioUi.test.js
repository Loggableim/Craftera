'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createStudioBridge } = require('../mcp/studioBridge.js');
const { createProjectSessionStore } = require('../mcp/tools/projectTools.js');
const { createProject } = require('../engine/project.js');
const { createMcpSyncClient } = require('../studio/mcpSync.js');
const { createMcpSyncUi } = require('../studio/mcpSyncUi.js');

function fakeElement() {
  return {
    value: '',
    textContent: '',
    disabled: false,
    handlers: {},
    addEventListener(type, fn) {
      this.handlers[type] = fn;
    },
    click() {
      if (this.handlers.click) this.handlers.click();
    },
    classList: {
      toggle() {},
    },
  };
}

test('MCP-17 Studio UI: connects to the live bridge, shows MCP events, and shares undo', async () => {
  const gameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp17-ui-'));
  const sessionStore = createProjectSessionStore();
  // Seed the shared session the way project_init does, so /command has a project.
  sessionStore.set(gameDir, {
    project: createProject({ name: 'UI Sync Test' }),
    undoStack: [],
    redoStack: [],
    dirty: false,
  });
  const bridge = createStudioBridge({ sessionStore });
  const started = await bridge.start({ port: 0, host: '127.0.0.1' });
  const port = started.port;
  assert.ok(Number.isInteger(port) && port > 0);

  const elements = {
    urlInput: fakeElement(),
    dirInput: fakeElement(),
    connectBtn: fakeElement(),
    disconnectBtn: fakeElement(),
    undoBtn: fakeElement(),
    redoBtn: fakeElement(),
    statusEl: fakeElement(),
  };
  const logs = [];
  const events = [];

  const ui = createMcpSyncUi({
    clientFactory: (options) => createMcpSyncClient(options),
    elements,
    onLog: (message) => logs.push(message),
    onEvent: (event) => events.push(event),
  });

  try {
    elements.urlInput.value = `http://127.0.0.1:${port}`;
    elements.dirInput.value = gameDir;
    elements.connectBtn.click();
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(ui.isConnected(), true, 'UI should be connected after clicking connect');
    assert.equal(elements.disconnectBtn.disabled, false);
    assert.match(elements.statusEl.textContent, /Verbunden/);

    // MCP side mutates the shared session store through the bridge HTTP API.
    const post = (p, body) =>
      fetch(`http://127.0.0.1:${port}${p}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());

    const apply = await post('/command', {
      projectDir: gameDir,
      command: { command: 'CreateScene', name: 'Main' },
      source: 'mcp',
    });
    assert.equal(apply.ok, true, `bridge /command must succeed: ${JSON.stringify(apply).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 400));

    assert.ok(events.length >= 1, 'the UI must receive the live MCP event');
    assert.equal(events[0].type, 'command.applied');
    assert.match(elements.statusEl.textContent, /Rev/);
    assert.ok(logs.some((l) => l.includes('command.applied')));

    // Studio-side undo through the shared history undoes the MCP change.
    const undoResult = await ui.undo();
    assert.equal(undoResult.ok, true);

    const direct = await fetch(
      `http://127.0.0.1:${port}/state?projectDir=${encodeURIComponent(gameDir)}`
    ).then((r) => r.json());
    assert.equal(direct.canUndo, false);

    // Redo restores it.
    const redoResult = await ui.redo();
    assert.equal(redoResult.ok, true);
  } finally {
    ui.destroy();
    await bridge.close();
  }
});
