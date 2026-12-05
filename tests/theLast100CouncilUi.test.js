'use strict';

/**
 * PG-08: council UI smoke against the real Godot project and sidecar.
 * Skips only when no Godot binary is available on the machine.
 */

const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const { godotBinary } = require('../runtime/godot/runtimeSession');

const ROOT = path.resolve(__dirname, '..');
const GODOT_PROJECT = path.join(ROOT, 'games', 'the-last-100', 'godot');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function request(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {},
      timeout: 5000,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, json: text.trim() ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function run(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, options);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => child.kill(), options.timeoutMs || 120000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err.message}` });
    });
  });
}

test('Godot council panel loads, posts trade, and renders the result', async (t) => {
  const godot = godotBinary();
  if (!godot || !fs.existsSync(godot)) {
    t.skip('Godot binary not available');
    return;
  }
  if (!fs.existsSync(path.join(GODOT_PROJECT, '.godot', 'imported'))) {
    await run(godot, ['--headless', '--path', GODOT_PROJECT, '--import'], {
      cwd: ROOT,
      timeoutMs: 180000,
    });
  }

  const port = await freePort();
  const sidecar = spawn(process.execPath, [
    path.join(ROOT, 'scripts', 'last100-sidecar.js'),
    '--port',
    String(port),
  ], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let sidecarLog = '';
  sidecar.stdout.on('data', (chunk) => { sidecarLog += chunk; });
  sidecar.stderr.on('data', (chunk) => { sidecarLog += chunk; });

  try {
    let health = null;
    for (let i = 0; i < 60; i += 1) {
      try {
        const res = await request(port, 'GET', '/health');
        if (res.status === 200 && res.json && res.json.ok === true) {
          health = res.json;
          break;
        }
      } catch (_err) {
        // retry
      }
      await wait(100);
    }
    assert.ok(health, `sidecar did not start: ${sidecarLog.slice(-800)}`);
    assert.strictEqual(health.port, port);

    const result = await run(godot, [
      '--headless',
      '--path',
      GODOT_PROJECT,
      '--script',
      'res://tools/council_smoke.gd',
    ], {
      cwd: ROOT,
      timeoutMs: 60000,
      env: {
        ...process.env,
        LAST100_SIDECAR_URL: `http://127.0.0.1:${port}`,
      },
    });
    assert.strictEqual(result.code, 0, `Godot smoke failed:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /COUNCIL_SMOKE_OK/);
    assert.match(result.stdout, /deal=d1/);
    assert.match(result.stdout, /refugee=denied/);
    assert.match(result.stdout, /integrity=/);
    assert.match(result.stdout, /speed=1/);
    assert.match(result.stdout, /record=run-1/);
    assert.match(result.stdout, /save=true/);
    assert.match(result.stdout, /job=job\.operate-generator/);
    assert.match(result.stdout, /teach=1/);
    assert.doesNotMatch(result.stdout, /COUNCIL_SMOKE_FAIL/);
  } finally {
    try {
      sidecar.kill();
    } catch (_err) {
      // ignore
    }
    await wait(150);
    try {
      fs.rmSync(path.join(GODOT_PROJECT, 'data', 'live', 'sidecar_save_ui.json'), { force: true });
      fs.rmSync(path.join(GODOT_PROJECT, 'data', 'live', 'survival-records.json'), { force: true });
      fs.rmSync(path.join(GODOT_PROJECT, 'data', 'live', 'replays'), { recursive: true, force: true });
      fs.rmSync(path.join(GODOT_PROJECT, 'data', 'live', 'entitlements.json'), { force: true });
    } catch (_err) {
      // ignore cleanup errors
    }
  }
});
