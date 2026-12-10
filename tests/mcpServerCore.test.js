'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { MessageReader, encodeMessage, ERROR_CODES } = require('../mcp/protocol.js');
const { createMcpServer, McpRegistry } = require('../mcp/server.js');

const SERVER_PATH = path.resolve(__dirname, '..', 'mcp', 'server.js');

test('MCP-02 protocol: MessageReader handles split NDJSON and Content-Length frames', () => {
  const received = [];
  const errors = [];
  const reader = new MessageReader(
    (msg, framing) => received.push({ msg, framing }),
    (err, framing) => errors.push({ err, framing })
  );

  // Split NDJSON chunk + second message in same chunk
  const nd1 = encodeMessage({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'ndjson');
  const nd2 = encodeMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }, 'ndjson');
  reader.push(nd1.slice(0, 10));
  reader.push(nd1.slice(10) + nd2);

  // Split Content-Length message with UTF-8 multi-byte chars
  const cl = encodeMessage(
    { jsonrpc: '2.0', id: 3, method: 'ping', params: { label: 'Grüße' } },
    'content-length'
  );
  reader.push(Buffer.from(cl, 'utf8').subarray(0, 12));
  reader.push(Buffer.from(cl, 'utf8').subarray(12));

  assert.equal(errors.length, 0);
  assert.equal(received.length, 3);
  assert.equal(received[0].framing, 'ndjson');
  assert.equal(received[0].msg.id, 1);
  assert.equal(received[1].msg.id, 2);
  assert.equal(received[2].framing, 'content-length');
  assert.equal(received[2].msg.params.label, 'Grüße');
});

test('MCP-02 registry: handles tools, structured errors, resources, and prompts', async () => {
  const registry = new McpRegistry();
  registry.registerTool({
    name: 'echo_sum',
    description: 'Adds a and b',
    inputSchema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } },
    handler: ({ a, b }) => ({ sum: a + b }),
  });
  registry.registerTool({
    name: 'always_fail',
    description: 'Throws an error',
    handler: () => {
      const err = new Error('boom');
      err.code = 'E_BOOM';
      throw err;
    },
  });
  registry.registerResource({
    uri: 'craftera://test/doc',
    name: 'Test Doc',
    mimeType: 'text/markdown',
    reader: () => '# Hello MCP',
  });
  registry.registerPrompt({
    name: 'hello_prompt',
    description: 'Says hello',
    arguments: [{ name: 'topic', required: true }],
    handler: ({ topic }) => `Explain ${topic}`,
  });

  const server = createMcpServer({ registry });

  const initRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', clientInfo: { name: 'test', version: '1.0' } },
  });
  assert.equal(initRes.result.protocolVersion, '2025-03-26');
  assert.equal(initRes.result.serverInfo.name, 'craftera-mcp');

  const notifRes = await server.handleMessage({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  assert.equal(notifRes, null);
  assert.equal(server.isInitialized(), true);

  const okTool = await server.handleMessage({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'echo_sum', arguments: { a: 4, b: 6 } },
  });
  assert.equal(okTool.result.isError, undefined);
  assert.deepEqual(JSON.parse(okTool.result.content[0].text), { sum: 10 });

  const errTool = await server.handleMessage({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'always_fail', arguments: {} },
  });
  assert.equal(errTool.result.isError, true);
  assert.equal(JSON.parse(errTool.result.content[0].text).code, 'E_BOOM');

  const unknownTool = await server.handleMessage({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'does_not_exist', arguments: {} },
  });
  assert.equal(unknownTool.error.code, ERROR_CODES.INVALID_PARAMS);

  const resRead = await server.handleMessage({
    jsonrpc: '2.0',
    id: 5,
    method: 'resources/read',
    params: { uri: 'craftera://test/doc' },
  });
  assert.equal(resRead.result.contents[0].text, '# Hello MCP');

  const promptRes = await server.handleMessage({
    jsonrpc: '2.0',
    id: 6,
    method: 'prompts/get',
    params: { name: 'hello_prompt', arguments: { topic: 'Godot' } },
  });
  assert.equal(promptRes.result.messages[0].content.text, 'Explain Godot');
});

test('MCP-02 stdio subprocess: full initialize -> ping -> tools/list -> tools/call handshake', async () => {
  const child = spawn(process.execPath, [SERVER_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let stderr = '';
  const reader = new MessageReader(
    (msg) => responses.push(msg),
    (err) => {
      throw err;
    }
  );
  child.stdout.on('data', (chunk) => reader.push(chunk));
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const waitForCount = (count, timeoutMs = 5000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (responses.length >= count) {
          clearInterval(timer);
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(`Timeout waiting for ${count} responses (got ${responses.length}); stderr=${stderr}`));
        }
      }, 15);
    });

  child.stdin.write(
    encodeMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', clientInfo: { name: 'smoke', version: '0.1' } },
    })
  );
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' }));
  child.stdin.write(
    encodeMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'craftera_server_info', arguments: {} },
    })
  );
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 5, method: 'resources/list' }));
  child.stdin.write(encodeMessage({ jsonrpc: '2.0', id: 6, method: 'prompts/list' }));

  await waitForCount(6);
  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on('close', resolve));

  assert.equal(exitCode, 0, `server should exit cleanly on stdin EOF; stderr=${stderr}`);
  assert.equal(stderr, '', 'stdout/stderr should stay clean during handshake');
  assert.equal(responses[0].result.protocolVersion, '2024-11-05');
  assert.deepEqual(responses[1].result, {});
  assert.ok(responses[2].result.tools.some((t) => t.name === 'craftera_server_info'));

  const infoPayload = JSON.parse(responses[3].result.content[0].text);
  assert.equal(infoPayload.ok, true);
  assert.equal(infoPayload.server.name, 'craftera-mcp');
  assert.ok(infoPayload.counts.tools >= 1);
  assert.ok(Array.isArray(responses[4].result.resources));
  assert.ok(Array.isArray(responses[5].result.prompts));
});
