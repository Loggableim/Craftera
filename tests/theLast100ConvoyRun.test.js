'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  GAME_IDS,
  ERROR_CODES,
  convoyRun,
  createGame,
  applyInput,
  finish,
} = require('../games/the-last-100/minigames');
const {
  CONVOY_RUN_TABLE,
  applyMinigameResult,
} = require('../games/the-last-100/host/minigames');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');

function uniformSegments(kind) {
  return Array.from({ length: 6 }, (_, segment) => ({ segment, kind }));
}

test('convoy-run is registered in GAME_IDS and produces deterministic seeded boards', () => {
  assert.ok(GAME_IDS.includes('convoy-run'));
  const a = createGame('convoy-run', 42);
  const b = createGame('convoy-run', 42);
  const c = createGame('convoy-run', 43);
  assert.deepStrictEqual(a.board, b.board);
  assert.notDeepStrictEqual(a.board, c.board);
  assert.strictEqual(a.vehicleId, 'buggy-mk1');
  assert.strictEqual(a.powerCost, 6);
  assert.strictEqual(a.hull, 100);
  assert.strictEqual(a.cargoCap, 6);
});

test('convoy-run vehicles define starter, Gold purchase, and achievement unlock modes with electric power cost', () => {
  assert.deepStrictEqual(convoyRun.VEHICLE_IDS, [
    'buggy-mk1',
    'ash-runner',
    'volt-hauler',
    'iron-vanguard',
  ]);
  assert.strictEqual(convoyRun.VEHICLES['buggy-mk1'].unlockMode, 'starter');
  assert.strictEqual(convoyRun.VEHICLES['ash-runner'].unlockMode, 'gold');
  assert.strictEqual(convoyRun.VEHICLES['ash-runner'].goldCost, 35);
  assert.strictEqual(convoyRun.VEHICLES['volt-hauler'].unlockMode, 'gold');
  assert.strictEqual(convoyRun.VEHICLES['volt-hauler'].goldCost, 60);
  assert.strictEqual(convoyRun.VEHICLES['iron-vanguard'].unlockMode, 'achievement');
  assert.strictEqual(convoyRun.VEHICLES['iron-vanguard'].achievementRuns, 3);
  for (const id of convoyRun.VEHICLE_IDS) {
    assert.ok(convoyRun.VEHICLES[id].powerCost > 0);
    assert.strictEqual(convoyRun.VEHICLES[id].fuelCost, undefined);
  }
});

test('convoy-run scores clean high-cargo runs into top reward tier with deterministic digests', () => {
  let state = createGame('convoy-run', 11, {
    vehicleId: 'iron-vanguard',
    segments: uniformSegments('ash-flats'),
  });
  for (let step = 0; step < 6; step += 1) {
    state = applyInput(state, { type: 'choose', choice: 'push', step });
  }
  const res = finish(state);
  assert.strictEqual(res.gameId, 'convoy-run');
  assert.strictEqual(res.vehicleId, 'iron-vanguard');
  assert.strictEqual(res.summary.cleanFinish, true);
  assert.ok(res.score >= 80, `expected top tier score, got ${res.score}`);
  assert.strictEqual(res.rewards.length, 4);
  assert.deepStrictEqual(
    res.rewards.map((r) => [r.resource, r.amount]),
    [
      ['spare-parts', 2],
      ['metal', 2],
      ['electronics', 2],
      ['construction-material', 1],
    ],
  );
  // Replay yields identical digests
  let replay = createGame('convoy-run', 11, {
    vehicleId: 'iron-vanguard',
    segments: uniformSegments('ash-flats'),
  });
  for (let step = 0; step < 6; step += 1) {
    replay = applyInput(replay, { type: 'choose', choice: 'push', step });
  }
  const res2 = finish(replay);
  assert.strictEqual(res.transcriptDigest, res2.transcriptDigest);
  assert.strictEqual(res.resultDigest, res2.resultDigest);
});

test('convoy-run timeout penalties and wreck cap work deterministically and reject forbidden keys', () => {
  let state = createGame('convoy-run', 7, {
    vehicleId: 'buggy-mk1',
    segments: uniformSegments('raider-ambush'),
  });
  assert.throws(
    () => applyInput(state, { type: 'choose', choice: 'safe', step: 0, realTimeMs: 4200 }),
    (err) => err.code === ERROR_CODES.INVALID_INPUT,
  );
  for (let step = 0; step < 6; step += 1) {
    if (state.wrecked || state.step >= state.timeLimit) break;
    state = applyInput(state, { type: 'timeout', step });
  }
  assert.strictEqual(state.wrecked, true);
  const res = finish(state);
  assert.strictEqual(res.summary.wrecked, true);
  assert.strictEqual(res.summary.cleanFinish, false);
  assert.ok(res.score <= 35);
});

test('host table and sidecar apply minigame.convoy-run rewards and deduct electric power', () => {
  assert.strictEqual(CONVOY_RUN_TABLE.id, 'minigame.convoy-run');
  const hostApplied = applyMinigameResult({
    ledger: { gold: 40 },
    resources: { power: 50 },
    result: { minigameId: 'minigame.convoy-run', score: 85 },
  });
  assert.deepStrictEqual(hostApplied.rewards, {
    'spare-parts': 2,
    metal: 2,
    electronics: 2,
    'construction-material': 1,
  });

  const session = createSidecarSession({ seed: 11 });
  const beforePower = session.snapshot().hud.chips['hud.chip.power'];
  const reply = session.command({
    type: 'minigame-reward',
    minigameId: 'minigame.convoy-run',
    score: 85,
    powerCost: 6,
  });
  assert.strictEqual(reply.command.detail.minigameId, 'minigame.convoy-run');
  assert.strictEqual(reply.command.detail.powerSpent, 6);
  const afterPower = reply.hud.chips['hud.chip.power'];
  assert.strictEqual(afterPower, beforePower - 6);
});
