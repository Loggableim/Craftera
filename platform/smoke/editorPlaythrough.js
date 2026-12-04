'use strict';

/**
 * PG-07: full editor playthrough smoke against the real local server.
 *
 * Experience -> project GET -> project PUT with scene/entity/component/asset
 * -> project GET -> publish -> install -> test-as-published (real Godot
 * headless). Uses a temporary data dir and a random localhost port.
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { createProject } = require('../../engine/project.js');
const { createScene } = require('../../engine/scene.js');
const { createEntity } = require('../../engine/entity.js');
const { addComponent } = require('../../engine/component.js');

const ROOT = path.resolve(__dirname, '..', '..');
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function assert(condition, message, details) {
  if (!condition) {
    const error = new Error(message);
    error.name = 'EditorPlaythroughSmokeError';
    error.details = details || {};
    throw error;
  }
}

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

function requestJson(port, method, urlPath, body, timeoutMs) {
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
      timeout: timeoutMs || 30000,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text.trim() ? JSON.parse(text) : null;
        } catch (err) {
          reject(new Error(`${method} ${urlPath} returned invalid JSON: ${err.message}`));
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(Object.assign(new Error(`${method} ${urlPath} -> ${res.statusCode}: ${text.slice(0, 400)}`), {
            status: res.statusCode,
            body: json,
          }));
          return;
        }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error(`timeout ${method} ${urlPath}`)));
    if (payload) req.write(payload);
    req.end();
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(port, child, getLog) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) {
      throw new Error(`server exited early (${child.exitCode}): ${getLog()}`);
    }
    try {
      const res = await requestJson(port, 'GET', '/health', undefined, 1000);
      if (res.json && res.json.status === 'ok') return;
    } catch (_err) {
      // retry until timeout
    }
    await wait(100);
  }
  throw new Error(`server /health never became ready: ${getLog()}`);
}

function buildProject(experienceId) {
  const project = createProject({ experienceId, name: 'Editor Playthrough Smoke' });
  project.inputActions = [{ name: 'move_left', keys: ['A', 'Left'] }];

  const scene = createScene({ name: 'Main' });
  project.scenes.push(scene);

  const player = createEntity({
    sceneId: scene.sceneId,
    name: 'Player',
    transform: { x: 12, y: 24 },
  });
  addComponent(player, { type: 'sprite', props: { color: '#ffcc00' } });
  project.entities.push(player);

  project.assets.push({
    assetId: 'asset_smoke',
    type: 'image',
    name: 'smoke.png',
    data: PNG_1X1,
  });

  return { project, scene, player };
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 2500);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill();
  });
}

/**
 * @param {{keepData?: boolean}} [options]
 */
async function runEditorPlaythroughSmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const startedAt = Date.now();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-editor-smoke-'));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'src', 'index.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      CRAFTERA_DATA_DIR: dataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (chunk) => { log += chunk; });
  child.stderr.on('data', (chunk) => { log += chunk; });

  const steps = [];
  try {
    await waitForHealth(port, child, () => log.slice(-2000));
    steps.push({ name: 'server-health', port, dataDir });

    const created = await requestJson(port, 'POST', '/api/experiences', {
      name: 'Editor Playthrough Smoke',
      description: 'Headless smoke for the full creator loop.',
      tags: ['smoke'],
    });
    assert(created.json && created.json.experienceId, 'experience was not created');
    const experienceId = created.json.experienceId;
    steps.push({ name: 'experience-create', experienceId, status: created.status });

    const fresh = await requestJson(port, 'GET', `/api/experiences/${experienceId}/project`);
    assert(fresh.json && Array.isArray(fresh.json.scenes), 'fresh project is malformed');
    steps.push({ name: 'project-get-empty', scenes: fresh.json.scenes.length });

    const built = buildProject(experienceId);
    const saved = await requestJson(port, 'PUT', `/api/experiences/${experienceId}/project`, built.project);
    assert(saved.json && saved.json.experienceId === experienceId, 'project PUT did not return the project');
    assert(saved.json.entities.length === 1, 'project PUT lost the entity');
    assert(saved.json.scenes.length === 1, 'project PUT lost the scene');
    steps.push({
      name: 'project-save',
      sceneId: built.scene.sceneId,
      entityId: built.player.entityId,
      componentCount: saved.json.entities[0].components.length,
    });

    const reloaded = await requestJson(port, 'GET', `/api/experiences/${experienceId}/project`);
    assert(reloaded.json.scenes[0].sceneId === built.scene.sceneId, 'reloaded scene id changed');
    assert(reloaded.json.entities[0].entityId === built.player.entityId, 'reloaded entity id changed');
    assert(reloaded.json.entities[0].components[0].type === 'sprite', 'reloaded component changed');
    assert(reloaded.json.assets[0].assetId === 'asset_smoke', 'reloaded asset changed');
    steps.push({ name: 'project-reload', sceneId: reloaded.json.scenes[0].sceneId });

    const published = await requestJson(port, 'POST', `/api/experiences/${experienceId}/publish`);
    assert(published.json && published.json.status === 'published', 'publish did not mark the experience published');
    const packageRoot = path.join(dataDir, 'packages', experienceId);
    assert(fs.existsSync(packageRoot), 'publish did not create the package root');
    const packageEntries = fs.readdirSync(packageRoot);
    assert(packageEntries.length > 0, 'publish created an empty package root');
    const packageDir = path.join(packageRoot, packageEntries[0]);
    assert(fs.existsSync(path.join(packageDir, 'manifest.json')), 'package manifest missing');
    assert(fs.existsSync(path.join(packageDir, 'game', 'game.project.json')), 'package project missing');
    steps.push({
      name: 'publish',
      packageDir,
      versionId: published.json.versionId,
      status: published.json.status,
    });

    const installed = await requestJson(port, 'POST', `/api/experiences/${experienceId}/install`);
    assert(installed.json && installed.json.installed === true, 'install did not report installed true');
    assert(
      fs.existsSync(path.join(dataDir, 'installed', experienceId, 'manifest.json')),
      'installed manifest missing',
    );
    steps.push({ name: 'install', status: installed.status, installed: installed.json.installed });

    const tested = await requestJson(
      port,
      'POST',
      `/api/experiences/${experienceId}/test-published`,
      {},
      90000,
    );
    assert(tested.json && tested.json.exitCode === 0, 'test-as-published did not exit 0');
    assert(fs.existsSync(path.join(tested.json.outputDir, 'project.godot')), 'built project.godot missing');
    assert(
      fs.existsSync(path.join(tested.json.outputDir, 'scenes', `${built.scene.sceneId}.tscn`)),
      'built scene missing',
    );
    assert(
      fs.existsSync(path.join(tested.json.packageDir, 'game', 'game.project.json')),
      'published package project missing after test',
    );
    steps.push({
      name: 'test-as-published',
      exitCode: tested.json.exitCode,
      mainScene: tested.json.mainScene,
      outputDir: tested.json.outputDir,
      packageDir: tested.json.packageDir,
    });

    const listed = await requestJson(port, 'GET', '/api/experiences');
    assert(Array.isArray(listed.json), 'experience list is not an array');
    assert(listed.json.some((row) => row.experienceId === experienceId), 'created experience missing from list');
    steps.push({ name: 'experience-list', count: listed.json.length });

    return {
      ok: true,
      smoke: 'editor-playthrough',
      experienceId,
      steps,
      durationMs: Date.now() - startedAt,
      dataDir: opts.keepData === true ? dataDir : null,
    };
  } finally {
    await stopChild(child);
    if (opts.keepData !== true) {
      try {
        fs.rmSync(dataDir, { recursive: true, force: true });
      } catch (_err) {
        // Cleanup is best-effort.
      }
    }
  }
}

function main() {
  runEditorPlaythroughSmoke()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      console.error(`FAIL: ${err.message}`);
      if (err.details) console.error(JSON.stringify(err.details, null, 2));
      process.exit(1);
    });
}

if (require.main === module) main();

module.exports = {
  PNG_1X1,
  runEditorPlaythroughSmoke,
};
