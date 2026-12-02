'use strict';

/**
 * End-to-end host↔presentation bridge smoke (Node).
 * Proves sidecar HTTP and/or file-bridge export without requiring the Godot editor.
 * Optional headless Godot load is recorded but does not fail the smoke by default.
 * Godot stays presentation-only. Android stubs are untouched.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { createSidecarServer } = require('../sidecar');
const { exportHostSnapshots } = require('../exportSnapshot');
const { writeSeededHostReport } = require('../../../../simulation/harness');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const GODOT_PROJECT = path.join(ROOT, 'games', 'the-last-100', 'godot');

/** Chips that must be positive after Slice A (air/oxygen may already be drained to 0). */
const REQUIRED_POSITIVE_CHIPS = [
  'hud.chip.food',
  'hud.chip.water',
  'hud.chip.power',
  'hud.chip.gold',
];

/** Always present on HUD snapshots; value may be 0 after Slice A oxygen drain. */
const OPTIONAL_NONNEGATIVE_CHIPS = [
  'hud.chip.air',
];

function requestJson(port, method, urlPath, body) {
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
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text.trim() ? JSON.parse(text) : null;
        } catch (err) {
          reject(err);
          return;
        }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function assertNonzeroChips(chips, label) {
  if (!chips || typeof chips !== 'object') {
    throw new Error(`${label}: missing hud.chips`);
  }
  const values = {};
  for (let i = 0; i < REQUIRED_POSITIVE_CHIPS.length; i += 1) {
    const key = REQUIRED_POSITIVE_CHIPS[i];
    const value = chips[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new Error(`${label}: chip ${key} must be a positive number, got ${JSON.stringify(value)}`);
    }
    values[key] = value;
  }
  for (let i = 0; i < OPTIONAL_NONNEGATIVE_CHIPS.length; i += 1) {
    const key = OPTIONAL_NONNEGATIVE_CHIPS[i];
    const value = chips[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`${label}: chip ${key} must be a nonnegative number, got ${JSON.stringify(value)}`);
    }
    values[key] = value;
  }
  return values;
}

function resolveGodotBinary() {
  const env = process.env.GODOT_BIN;
  if (env && fs.existsSync(env) && env.toLowerCase().endsWith('.exe')) {
    return { path: env, source: 'GODOT_BIN' };
  }
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const candidates = [
    path.join(home, 'craftera-tools', 'godot', 'Godot_v4.7.1-stable_win64_console.exe'),
    path.join(home, 'craftera-tools', 'godot', 'Godot_v4.7.1-stable_win64.exe'),
  ];
  for (let i = 0; i < candidates.length; i += 1) {
    if (fs.existsSync(candidates[i])) {
      return { path: candidates[i], source: 'craftera-tools' };
    }
  }
  return null;
}

function runGodotHeadlessSmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const timeoutMs = opts.timeoutMs || 45000;
  const binary = resolveGodotBinary();
  if (!binary) {
    return Promise.resolve({
      attempted: false,
      ok: null,
      skipped: true,
      reason: 'godot-binary-missing',
      note: 'Optional. Node bridge smoke still stands without Godot.',
    });
  }

  const args = [
    '--path',
    GODOT_PROJECT,
    '--headless',
    '--quit-after',
    '2',
  ];
  const startedAt = Date.now();

  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(binary.path, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 8000) stdout = stdout.slice(-8000);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_err) {
        // ignore
      }
      finish({
        attempted: true,
        ok: false,
        skipped: false,
        reason: 'godot-timeout',
        binary: binary.path,
        source: binary.source,
        durationMs: Date.now() - startedAt,
        note: 'Optional Godot headless load timed out. Node bridge smoke is independent.',
      });
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      finish({
        attempted: true,
        ok: false,
        skipped: false,
        reason: 'godot-spawn-error',
        binary: binary.path,
        source: binary.source,
        error: { name: err.name, message: err.message, code: err.code || null },
        durationMs: Date.now() - startedAt,
        note: 'Optional Godot headless load failed to spawn. Node bridge smoke is independent.',
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const ok = code === 0;
      finish({
        attempted: true,
        ok,
        skipped: false,
        reason: ok ? 'godot-quit-ok' : 'godot-nonzero-exit',
        binary: binary.path,
        source: binary.source,
        exitCode: code,
        signal: signal || null,
        durationMs: Date.now() - startedAt,
        stdoutTail: stdout.trim().slice(-1200),
        stderrTail: stderr.trim().slice(-1200),
        note: ok
          ? 'Optional headless project load exited 0. Not a playable UI proof.'
          : 'Optional Godot headless load failed. Node bridge smoke is independent.',
      });
    });
  });
}

async function smokeSidecar(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const sidecar = createSidecarServer({
    seed,
    port: 0,
    templateId: opts.templateId,
    difficultyId: opts.difficultyId,
  });
  const info = await sidecar.listen();
  try {
    const health = await requestJson(info.port, 'GET', '/health');
    if (health.status !== 200 || health.json.ok !== true) {
      throw new Error('sidecar /health failed');
    }

    const snap = await requestJson(info.port, 'GET', '/snapshot');
    if (snap.status !== 200 || !snap.json) {
      throw new Error('sidecar /snapshot failed');
    }
    const chips = assertNonzeroChips(snap.json.hud && snap.json.hud.chips, 'sidecar snapshot');
    const tickBefore = snap.json.tick;

    await requestJson(info.port, 'POST', '/command', { type: 'resume' });
    const advanced = await requestJson(info.port, 'POST', '/command', {
      type: 'advance',
      ticks: 1,
    });
    if (advanced.status !== 200 || !advanced.json) {
      throw new Error('sidecar advance failed');
    }
    if (advanced.json.tick !== tickBefore + 1) {
      throw new Error(`sidecar tick did not move: ${tickBefore} -> ${advanced.json.tick}`);
    }
    assertNonzeroChips(advanced.json.hud && advanced.json.hud.chips, 'sidecar after advance');

    const accepted = await requestJson(info.port, 'POST', '/command', {
      type: 'accept-crew',
      templateId: opts.templateId || 'crew.shape.mixed',
    });
    if (accepted.status !== 200 || !accepted.json) {
      throw new Error('sidecar accept-crew failed');
    }
    if (accepted.json.crew && accepted.json.crew.crewSize !== 8) {
      throw new Error(`sidecar accept-crew crewSize expected 8, got ${accepted.json.crew && accepted.json.crew.crewSize}`);
    }

    return {
      ok: true,
      bridge: 'sidecar',
      url: info.url,
      host: info.host,
      port: info.port,
      seed,
      tickBefore,
      tickAfterAdvance: advanced.json.tick,
      stateHash: advanced.json.stateHash,
      chips,
      acceptCrewSize: accepted.json.crew ? accepted.json.crew.crewSize : null,
      playableScope: 'desktop-sidecar',
      androidSidecar: false,
      note: 'Sidecar HTTP snapshot chips are positive; advance moved tick; accept-crew returned mixed crew.',
    };
  } finally {
    await sidecar.close();
  }
}

function smokeFileExport(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const outDir = opts.outDir || path.join(GODOT_PROJECT, 'data', 'live');
  const written = exportHostSnapshots({
    seed,
    outDir,
    templateId: opts.templateId,
    difficultyId: opts.difficultyId,
  });
  const sim = writeSeededHostReport({ seed, outDir });
  const chips = assertNonzeroChips(sim.report.hud && sim.report.hud.chips, 'file sim_accept_report');
  if (sim.report.meets365DaySurvivalGate !== false) {
    throw new Error('file report must keep meets365DaySurvivalGate false');
  }
  if (sim.report.godotCallsNode !== false) {
    throw new Error('file report must keep godotCallsNode false');
  }
  return {
    ok: true,
    bridge: 'file',
    seed,
    outDir,
    simAcceptPath: sim.filePath,
    hostPath: written.hostPath,
    crewPath: written.crewPath,
    tick: sim.report.tick,
    stateHash: sim.report.stateHash,
    chips,
    meets365DaySurvivalGate: false,
    godotCallsNode: false,
    playable: false,
    note: 'File bridge export wrote sim_accept_report.json with positive HUD chips. Godot does not spawn Node.',
  };
}

/**
 * @param {{
 *   seed?: number|string,
 *   templateId?: string,
 *   difficultyId?: string,
 *   outDir?: string,
 *   skipSidecar?: boolean,
 *   skipFile?: boolean,
 *   tryGodot?: boolean,
 *   requireGodot?: boolean,
 *   godotTimeoutMs?: number,
 * }} [options]
 */
async function runBridgeSmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const startedAt = Date.now();
  const steps = [];
  const errors = [];

  let sidecar = null;
  let file = null;
  let godot = null;

  if (!opts.skipSidecar) {
    try {
      sidecar = await smokeSidecar(opts);
      steps.push('sidecar');
    } catch (err) {
      errors.push({ step: 'sidecar', message: err.message, code: err.code || null });
    }
  }

  if (!opts.skipFile) {
    try {
      file = smokeFileExport(opts);
      steps.push('file');
    } catch (err) {
      errors.push({ step: 'file', message: err.message, code: err.code || null });
    }
  }

  if (opts.tryGodot !== false) {
    godot = await runGodotHeadlessSmoke({ timeoutMs: opts.godotTimeoutMs });
    if (godot.attempted && godot.ok) steps.push('godot-headless');
    if (opts.requireGodot && (!godot.attempted || !godot.ok)) {
      errors.push({
        step: 'godot-headless',
        message: godot.reason || 'godot-required-failed',
        code: godot.reason || null,
      });
    }
  } else {
    godot = {
      attempted: false,
      ok: null,
      skipped: true,
      reason: 'godot-disabled',
      note: 'Passed --skip-godot. Node bridge smoke does not need the editor.',
    };
  }

  const bridgeOk = errors.filter((e) => e.step === 'sidecar' || e.step === 'file').length === 0
    && (sidecar || opts.skipSidecar)
    && (file || opts.skipFile);

  const ok = bridgeOk && (!opts.requireGodot || (godot && godot.ok === true));

  return {
    ok,
    smoke: 'last100-bridge',
    playable: false,
    playableScope: sidecar ? 'desktop-sidecar' : 'none',
    completeGame: false,
    androidSidecar: false,
    godotCallsNode: false,
    meets365DaySurvivalGate: false,
    seed: opts.seed === undefined ? 1 : opts.seed,
    steps,
    sidecar,
    file,
    godot,
    errors,
    durationMs: Date.now() - startedAt,
    note: ok
      ? 'Node host↔presentation bridge smoke passed. Playable Godot UI and full e2e editor play remain open.'
      : 'Bridge smoke failed. See errors.',
  };
}

module.exports = {
  REQUIRED_CHIPS: REQUIRED_POSITIVE_CHIPS,
  REQUIRED_POSITIVE_CHIPS,
  OPTIONAL_NONNEGATIVE_CHIPS,
  ROOT,
  GODOT_PROJECT,
  resolveGodotBinary,
  assertNonzeroChips,
  smokeSidecar,
  smokeFileExport,
  runGodotHeadlessSmoke,
  runBridgeSmoke,
};
