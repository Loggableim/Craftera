#!/usr/bin/env node
/**
 * End-to-end presentation/host gameflow smoke (no Godot GUI).
 * Path: export host → sidecar health → accept-crew → advance →
 * event-draw/choose/advance-day → minigame finish digests → attraction hint.
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.LAST100_SIDECAR_PORT || 8765);
const HOST = '127.0.0.1';

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exitCode = 1;
}

function ok(msg) {
  console.log(`OK: ${msg}`);
}

function request(method, urlPath, body) {
  const payload = body === undefined ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: HOST,
        port: PORT,
        path: urlPath,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
        timeout: 8000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch (err) {
            reject(new Error(`${method} ${urlPath} bad JSON: ${err.message}; body=${raw.slice(0, 200)}`));
            return;
          }
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`timeout ${method} ${urlPath}`));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitHealth(attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await request('GET', '/health');
      if (res.status === 200) return res.json;
    } catch (_) {
      /* retry */
    }
    await sleep(150);
  }
  throw new Error('sidecar /health never became ready');
}

function runNode(scriptRel, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, scriptRel), ...args], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => {
      out += d;
    });
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`${scriptRel} exit ${code}\n${err || out}`));
        return;
      }
      resolve({ out, err });
    });
  });
}

async function main() {
  console.log('=== Last 100 gameflow smoke ===');

  // 1) Structure asserts for continuous loop scenes
  const godot = path.join(ROOT, 'games', 'the-last-100', 'godot');
  const mustExist = [
    'scenes/main_menu.tscn',
    'scenes/intro.tscn',
    'scenes/crew_builder.tscn',
    'scenes/bunker_cutaway.tscn',
    'scenes/expand_bay.tscn',
    'scenes/loot_inventory.tscn',
    'scenes/event_decision.tscn',
    'scenes/council_panel.tscn',
    'scripts/council_panel.gd',
    'scenes/attack_interstitial.tscn',
    'scenes/raid_hold.tscn',
    'scenes/victory.tscn',
    'scenes/game_over.tscn',
    'scripts/run_state.gd',
    'scripts/presentation_root.gd',
  ];
  for (const rel of mustExist) {
    const p = path.join(godot, rel);
    if (!fs.existsSync(p)) {
      fail(`missing ${rel}`);
    }
  }
  ok(`godot scene graph (${mustExist.length} nodes)`);

  const launch = fs.readFileSync(path.join(godot, 'scripts', 'scavenge_demo_launch.gd'), 'utf8');
  // Button caption is Inventory (node stays LootButton; scene is loot_inventory).
  if (!/EXPAND_LABEL := "Expand"/.test(launch)) fail('Expand button missing');
  if (!/INCIDENT_LABEL := "Incident"/.test(launch)) fail('Incident button missing');
  if (!/LOOT_LABEL := "Inventory"/.test(launch)) fail('Inventory button missing');
  if (/LOOT_LABEL := "Loot"/.test(launch)) fail('LOOT_LABEL must be Inventory, not Loot');
  if (!/COUNCIL_LABEL := "Council"/.test(launch)) fail('Council button missing');
  ok('bunker column: Expand / Incident / Inventory / Council');

  // 2) Export host snapshot
  await runNode('scripts/export-last100-host.js');
  ok('export-last100-host');

  // 3) Sidecar lifecycle
  const sidecar = spawn(process.execPath, [path.join(ROOT, 'scripts', 'last100-sidecar.js'), '--port', String(PORT)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LAST100_SIDECAR_PORT: String(PORT) },
  });
  let sidecarLog = '';
  sidecar.stdout.on('data', (d) => {
    sidecarLog += d;
  });
  sidecar.stderr.on('data', (d) => {
    sidecarLog += d;
  });

  const shutdown = () => {
    try {
      sidecar.kill('SIGTERM');
    } catch (_) {
      /* ignore */
    }
  };
  process.on('exit', shutdown);
  process.on('SIGINT', () => {
    shutdown();
    process.exit(130);
  });

  try {
    await waitHealth();
    ok('sidecar /health');

    const snap0 = await request('GET', '/snapshot');
    if (snap0.status !== 200 || !snap0.json) fail('snapshot missing');
    ok('GET /snapshot');

    // accept-crew if exposed
    try {
      const crew = await request('POST', '/command', { type: 'accept-crew', payload: {} });
      if (crew.status >= 400) {
        console.log(`NOTE: accept-crew status ${crew.status}`);
      } else {
        ok('accept-crew');
      }
    } catch (err) {
      console.log(`NOTE: accept-crew ${err.message}`);
    }

    const resumed = await request('POST', '/command', { type: 'resume' });
    if (resumed.status !== 200 || !Number.isInteger(resumed.json?.tick)) {
      throw new Error(`resume failed ${resumed.status} ${resumed.raw}`);
    }
    const adv = await request('POST', '/command', { type: 'advance', ticks: 1 });
    if (adv.status !== 200 || adv.json?.tick !== resumed.json.tick + 1) {
      throw new Error(`advance failed to move one tick ${adv.status} ${adv.raw}`);
    }
    ok(`advance tick ${resumed.json.tick} → ${adv.json.tick}`);

    const draw = await request('POST', '/command', { type: 'event-draw', payload: {} });
    if (draw.status >= 400) fail(`event-draw failed ${draw.status} ${draw.raw}`);
    ok('event-draw');

    const pending = await request('GET', '/event');
    const eventBody = pending.json || draw.json || {};
    const event =
      eventBody.pendingEvent ||
      eventBody.event ||
      eventBody ||
      {};
    const eventId = event.eventId || event.id || eventBody.eventId;
    const occurrenceId = event.occurrenceId || eventBody.occurrenceId;
    const choice =
      (Array.isArray(event.choices) && event.choices[0] && (event.choices[0].id || event.choices[0].choiceId)) ||
      'choice.a';

    if (eventId || occurrenceId) {
      const choose = await request('POST', '/command', {
        type: 'event-choose',
        payload: {
          ...(occurrenceId ? { occurrenceId } : {}),
          ...(eventId ? { eventId } : {}),
          choiceId: choice,
        },
      });
      if (choose.status >= 400) {
        console.log(`NOTE: event-choose ${choose.status} ${choose.raw.slice(0, 180)}`);
      } else {
        ok(`event-choose (${choice})`);
      }
    } else {
      console.log('NOTE: no pending event id after draw — skipping choose');
    }

    const day = await request('POST', '/command', { type: 'event-advance-day', payload: { days: 1 } });
    if (day.status >= 400) {
      console.log(`NOTE: event-advance-day ${day.status}`);
    } else {
      ok('event-advance-day');
    }

    const snap1 = await request('GET', '/snapshot');
    const journal = snap1.json && (snap1.json.eventJournal || snap1.json.journal);
    if (journal) ok('snapshot carries event journal');
    else console.log('NOTE: snapshot has no eventJournal field');

    // 3b) Desktop kernel-authoritative scavenge grant (sidecar minigame-reward)
    const goldBefore = snap1.json && snap1.json.hud && snap1.json.hud.resources
      ? snap1.json.hud.resources.gold
      : null;
    const reward = await request('POST', '/command', {
      type: 'minigame-reward',
      result: { minigameId: 'minigame.scavenge', score: 80 },
    });
    if (reward.status >= 400) {
      fail(`minigame-reward failed ${reward.status} ${reward.raw}`);
    } else if (!reward.json || reward.json.command?.detail?.appliedToKernel !== true) {
      fail('minigame-reward missing appliedToKernel true');
    } else {
      const goldAfter = reward.json.hud && reward.json.hud.resources
        ? reward.json.hud.resources.gold
        : null;
      if (goldBefore != null && goldAfter != null && goldAfter <= goldBefore) {
        fail(`minigame-reward did not raise gold (${goldBefore} → ${goldAfter})`);
      } else {
        ok('minigame-reward appliedToKernel (scavenge host tiers)');
      }
    }

    // 4) Minigame digests (JS authority path)
    const { createGame, applyInput, finish } = require(path.join(
      ROOT,
      'games',
      'the-last-100',
      'minigames',
      'index.js'
    ));
    const inputBuilders = {
      'scavenge-sweep': ({ spawns }) => spawns.map(({ lane }, step) => ({ type: 'sweep', lane, step })),
      'ruin-crawl': ({ sites }) => sites.map(({ site }, step) => ({ type: 'enter', site, step })),
      'cache-crack': ({ code }) => code.map((value, step) => ({ type: 'set', dial: step, value, step })),
      'raid-hold': ({ waves }) => waves.map(({ wave }, step) => ({ type: 'reinforce', wave, step })),
    };
    for (const [gameId, buildInputs] of Object.entries(inputBuilders)) {
      const state = createGame(gameId, `smoke-${gameId}`);
      const inputs = buildInputs(state.board);
      const result = finish(inputs.reduce(applyInput, state));
      if (result.gameId !== gameId || result.inputCount !== state.timeLimit || !result.resultDigest) {
        throw new Error(`incomplete result for ${gameId}`);
      }
      ok(`minigame finish ${gameId} score=${result.score}`);
    }

    // 5) Attraction pressure module if present
    try {
      const attraction = require(path.join(
        ROOT,
        'games',
        'the-last-100',
        'rules',
        'dynamic-difficulty',
        'index.js'
      ));
      if (typeof attraction.computeAttraction === 'function') {
        const a = attraction.computeAttraction({ population: 12, builtRoomCount: 5 });
        ok(`attraction compute → ${a}`);
      } else {
        ok('dynamic-difficulty module loaded');
      }
    } catch (err) {
      console.log(`NOTE: attraction ${err.message}`);
    }

    console.log('=== gameflow smoke complete ===');
  } finally {
    shutdown();
    await sleep(100);
    if (sidecarLog && process.env.LAST100_SMOKE_VERBOSE) {
      console.log(sidecarLog.slice(-500));
    }
  }

  if (process.exitCode) {
    process.exit(process.exitCode);
  }
}

main().catch((err) => {
  fail(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
