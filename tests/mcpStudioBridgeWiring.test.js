'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createMcpServer } = require('../mcp/server.js');

function parse(result) {
  return JSON.parse(result.content[0].text);
}

test('MCP-17 wiring: project changes made through MCP tools reach the Studio bridge', async () => {
  const server = createMcpServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp17-wiring-'));
  const events = [];
  server.registry.studioBridge.subscribe((event) => events.push(event));

  try {
    const started = parse(
      await server.registry.callTool('studio_bridge_start', { port: 0 })
    );
    assert.equal(started.ok, true);

    const rpc = (id, name, args) =>
      server.handleMessage({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

    const init = await rpc(1, 'project_init', {
      projectDir: dir,
      name: 'Wiring Test',
      initialSceneName: 'Main',
    });
    assert.notEqual(init.result.isError, true);

    const inspect = parse(
      (await rpc(2, 'project_inspect', { projectDir: dir })).result
    );
    const sceneId = inspect.scenes[0].sceneId;

    const applied = await rpc(3, 'command_apply', {
      projectDir: dir,
      command: { command: 'CreateEntity', sceneId, name: 'Player' },
    });
    assert.notEqual(applied.result.isError, true);

    const undone = await rpc(4, 'command_undo', { projectDir: dir });
    assert.notEqual(undone.result.isError, true);

    const types = events.map((e) => e.type);
    assert.deepEqual(types, ['project.saved', 'command.applied', 'command.undone']);
    assert.ok(
      events.every((e) => e.source === 'mcp' && path.resolve(e.projectDir) === path.resolve(dir))
    );
    assert.equal(events[1].command.command, 'CreateEntity');
  } finally {
    await server.registry.studioBridge.close();
  }
});
