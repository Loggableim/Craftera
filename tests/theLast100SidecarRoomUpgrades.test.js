'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createKernel } = require('../simulation/kernel');
const { createSidecarServer, createSidecarSession } = require('../games/the-last-100/host/sidecar');
const roomUpgrades = require('../games/the-last-100/host/sidecar/roomUpgrades');

const ALL_11_ROOM_IDS = [
  'room.water-treatment',
  'room.hydroponics',
  'room.ventilation',
  'room.generator',
  'room.dormitory',
  'room.storage',
  'room.workshop',
  'room.canteen',
  'room.clinic',
  'room.security',
  'room.classroom',
];

function makeUnitKernel(stocks = {}) {
  const kernel = createKernel({ seed: 7 });
  const commands = [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: 'e1' } },
  ];
  for (const [resource, amount] of Object.entries(stocks)) {
    commands.push({ type: 'define-resource', payload: { name: resource, unit: 'count' } });
    if (amount > 0) {
      commands.push({ type: 'produce', payload: { id: 'e1', resource, amount } });
    }
  }
  kernel.apply(commands);
  return kernel;
}

function stockMaterials(session, targets = {}) {
  const need = {
    wood: targets.wood ?? 0,
    metal: targets.metal ?? 0,
    'construction-material': targets['construction-material'] ?? 0,
  };
  let snap = session.snapshot();
  while (
    (snap.materials.wood ?? 0) < need.wood
    || (snap.materials['construction-material'] ?? 0) < need['construction-material']
  ) {
    snap = session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  }
  while ((snap.materials.metal ?? 0) < need.metal) {
    snap = session.command({ type: 'minigame-reward', minigameId: 'minigame.scavenge', score: 100 });
  }
}

test('roomUpgrades projection exposes all 11 rooms with exact categories, costs, and effects', () => {
  const kernel = makeUnitKernel({ wood: 500, metal: 500, 'construction-material': 500 });
  const view = roomUpgrades.projection(kernel.exportState(), 'e1', ALL_11_ROOM_IDS);
  assert.equal(view.maxLevel, 3);
  assert.deepEqual(view.rooms.map((row) => row.roomId), ALL_11_ROOM_IDS);

  const byCat = { supply: 0, support: 0, dormitory: 0 };
  for (const row of view.rooms) {
    byCat[row.category] += 1;
    assert.equal(row.level, 0);
    assert.equal(row.maxLevel, 3);
    assert.equal(row.built, true);
    assert.equal(row.canUpgrade, true);
    assert.equal(row.nextLevel, 1);
    assert.deepEqual(view.byRoomId[row.roomId], row);
  }
  assert.deepEqual(byCat, { supply: 4, support: 6, dormitory: 1 });

  // Exact tier-1 costs matching run_state.gd / supplyShifts.js
  assert.deepEqual(view.byRoomId['room.water-treatment'].nextCost, { metal: 8, 'construction-material': 4 });
  assert.deepEqual(view.byRoomId['room.hydroponics'].nextCost, { metal: 8, 'construction-material': 4 });
  assert.deepEqual(view.byRoomId['room.ventilation'].nextCost, { wood: 4, metal: 3, 'construction-material': 4 });
  assert.deepEqual(view.byRoomId['room.generator'].nextCost, { wood: 4, metal: 3, 'construction-material': 4 });
  assert.deepEqual(view.byRoomId['room.dormitory'].nextCost, { wood: 4, metal: 2 });
  assert.deepEqual(view.byRoomId['room.storage'].nextCost, { wood: 4, metal: 3, 'construction-material': 4 });

  // Effect metadata across all 3 tiers for dormitory, ventilation, generator, and support rooms
  for (const [roomId, expectedEffects] of [
    ['room.dormitory', [
      { kind: 'dormitory-capacity', capacity: 6, nextCapacity: 10 },
      { kind: 'dormitory-capacity', capacity: 10, nextCapacity: 20 },
      { kind: 'dormitory-capacity', capacity: 20, nextCapacity: null },
    ]],
    ['room.ventilation', [
      { kind: 'supply-output', resource: 'oxygen', multiplierHalf: 3, multiplier: 1.5, nextMultiplier: 2, ratedOutput: 12, dailyBonusAmount: 4, nextDailyBonusAmount: 8 },
      { kind: 'supply-output', resource: 'oxygen', multiplierHalf: 4, multiplier: 2, nextMultiplier: 4, ratedOutput: 16, dailyBonusAmount: 8, nextDailyBonusAmount: 24 },
      { kind: 'supply-output', resource: 'oxygen', multiplierHalf: 8, multiplier: 4, nextMultiplier: null, ratedOutput: 32, dailyBonusAmount: 24, nextDailyBonusAmount: null },
    ]],
    ['room.generator', [
      { kind: 'generator-output', resource: 'power', multiplierHalf: 3, multiplier: 1.5, nextMultiplier: 2, runBonusPower: 1, nextRunBonusPower: 2 },
      { kind: 'generator-output', resource: 'power', multiplierHalf: 4, multiplier: 2, nextMultiplier: 4, runBonusPower: 2, nextRunBonusPower: 3 },
      { kind: 'generator-output', resource: 'power', multiplierHalf: 8, multiplier: 4, nextMultiplier: null, runBonusPower: 3, nextRunBonusPower: null },
    ]],
    ['room.canteen', [
      { kind: 'daily-resource-bonus', resource: 'food', amount: 2, nextAmount: 4 },
      { kind: 'daily-resource-bonus', resource: 'food', amount: 4, nextAmount: 12 },
      { kind: 'daily-resource-bonus', resource: 'food', amount: 12, nextAmount: null },
    ]],
    ['room.clinic', [
      { kind: 'daily-morale-bonus', morale: 0.5, nextMorale: 1 },
      { kind: 'daily-morale-bonus', morale: 1, nextMorale: 3 },
      { kind: 'daily-morale-bonus', morale: 3, nextMorale: null },
    ]],
  ]) {
    const unit = makeUnitKernel({ wood: 500, metal: 500, 'construction-material': 500 });
    for (let tier = 0; tier < 3; tier += 1) {
      const planned = roomUpgrades.planUpgrade(unit.exportState(), 'e1', ALL_11_ROOM_IDS, roomId, tier);
      assert.equal(planned.level, tier + 1);
      assert.deepEqual(planned.effect, expectedEffects[tier]);
      unit.apply(planned.commands);
    }
    const maxed = roomUpgrades.projection(unit.exportState(), 'e1', ALL_11_ROOM_IDS).byRoomId[roomId];
    assert.equal(maxed.level, 3);
    assert.equal(maxed.canUpgrade, false);
    assert.equal(maxed.nextCost, null);
    assert.equal(maxed.nextLevel, null);
    assert.throws(() => roomUpgrades.planUpgrade(unit.exportState(), 'e1', ALL_11_ROOM_IDS, roomId, 3), { code: 'room-max-level' });
  }
});

test('roomUpgrades unit planUpgrade validates errors and planDayBonuses skips level-0 and unbuilt rooms', () => {
  const kernel = makeUnitKernel({ wood: 2, metal: 1, 'construction-material': 1 });
  const state = kernel.exportState();
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ALL_11_ROOM_IDS, 'room.unknown'), { code: 'unknown-room' });
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ALL_11_ROOM_IDS, 'room.water-treatment'), { code: 'use-supply-delegation' });
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ['room.generator'], 'room.storage'), { code: 'room-not-built' });
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ALL_11_ROOM_IDS, 'room.dormitory', 1), { code: 'stale-room-level' });
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ALL_11_ROOM_IDS, 'room.dormitory', '0'), { code: 'stale-room-level' });
  assert.throws(() => roomUpgrades.planUpgrade(state, 'e1', ALL_11_ROOM_IDS, 'room.dormitory', 0), { code: 'insufficient-materials' });

  // Baseline level-0 emits zero day commands.
  assert.deepEqual(roomUpgrades.planDayBonuses(state, 'e1', ALL_11_ROOM_IDS), {
    commands: [],
    bonuses: [],
    moraleBonus: 0,
  });

  // Corrupt component is rejected.
  const corrupt = structuredClone(state);
  corrupt.entities.e1.components.roomUpgrades = { 'room.dormitory': 9 };
  assert.throws(() => roomUpgrades.readLevels(corrupt, 'e1'), { code: 'invalid-room-upgrades' });
});

test('upgrade-room delegates water-treatment and hydroponics to upgrade-supply with full consistency', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  stockMaterials(session, { metal: 40, 'construction-material': 20 });
  const before = session.snapshot();

  assert.equal(before.roomUpgrades.byRoomId['room.water-treatment'].level, 0);
  assert.equal(before.roomUpgrades.byRoomId['room.water-treatment'].delegatedTo, 'upgrade-supply');
  assert.equal(before.roomUpgrades.byRoomId['room.water-treatment'].effect.slots, 1);

  // Stale / invalid expectedLevel fails without modifying state.
  assert.throws(
    () => session.command({ type: 'upgrade-room', roomId: 'room.water-treatment', expectedLevel: 1 }),
    { code: 'stale-supply-level' },
  );
  assert.throws(
    () => session.command({ type: 'upgrade-room', roomId: 'room.water-treatment', expectedLevel: null }),
    { code: 'stale-supply-level' },
  );
  assert.equal(session.snapshot().stateHash, before.stateHash);

  // Upgrade water-treatment via upgrade-room with expectedLevel 0.
  const upWater = session.command({ type: 'upgrade-room', roomId: 'room.water-treatment', expectedLevel: 0 });
  assert.equal(upWater.appliedToKernel, true);
  assert.equal(upWater.command.detail.roomId, 'room.water-treatment');
  assert.equal(upWater.command.detail.level, 1);
  assert.equal(upWater.command.detail.supplyLevel, 2);
  assert.equal(upWater.command.detail.delegatedTo, 'upgrade-supply');
  assert.deepEqual(upWater.command.detail.cost, { metal: 8, 'construction-material': 4 });
  assert.equal(upWater.materials.metal, before.materials.metal - 8);
  assert.equal(upWater.materials['construction-material'], before.materials['construction-material'] - 4);
  assert.equal(upWater.supplies.stations.find((s) => s.roomId === 'room.water-treatment').level, 2);
  assert.equal(upWater.supplies.stations.find((s) => s.roomId === 'room.water-treatment').slots, 3);
  assert.equal(upWater.roomUpgrades.byRoomId['room.water-treatment'].level, 1);
  assert.equal(upWater.roomUpgrades.byRoomId['room.water-treatment'].effect.slots, 3);

  // Upgrade hydroponics via legacy upgrade-supply and confirm roomUpgrades reflects it immediately.
  const upHydro = session.command({ type: 'upgrade-supply', roomId: 'room.hydroponics', expectedLevel: 1 });
  assert.equal(upHydro.supplies.stations.find((s) => s.roomId === 'room.hydroponics').level, 2);
  assert.equal(upHydro.roomUpgrades.byRoomId['room.hydroponics'].level, 1);
  assert.equal(upHydro.roomUpgrades.byRoomId['room.hydroponics'].effect.slots, 3);

  // Upgrade water-treatment again via upgrade-room WITHOUT expectedLevel (optional field).
  const upWater2 = session.command({ type: 'upgrade-room', roomId: 'room.water-treatment' });
  assert.equal(upWater2.command.detail.level, 2);
  assert.equal(upWater2.command.detail.supplyLevel, 3);
  assert.equal(upWater2.supplies.stations.find((s) => s.roomId === 'room.water-treatment').slots, 6);
  assert.equal(upWater2.roomUpgrades.byRoomId['room.water-treatment'].level, 2);
});

test('upgrade-room enforces built rooms, bunkerId, atomicity, and drives generator + daily bonuses', () => {
  const session = createSidecarSession({ seed: 11, eventDrawChance: 0, writeLiveEvent: false });
  const initial = session.snapshot();

  // Unbuilt support rooms cannot be upgraded and leave kernel untouched.
  assert.equal(initial.roomUpgrades.byRoomId['room.storage'].built, false);
  assert.throws(() => session.command({ type: 'upgrade-room', roomId: 'room.storage' }), { code: 'room-not-built' });
  assert.throws(() => session.command({ type: 'upgrade-room', roomId: 'room.nope' }), { code: 'unknown-room' });
  assert.throws(
    () => session.command({ type: 'upgrade-room', roomId: 'room.dormitory', expectedBunkerId: 'wrong-bunker' }),
    { code: 'upgrade-bunker-mismatch' },
  );
  // Underfunded startingPresent room leaves stateHash untouched.
  assert.throws(
    () => session.command({ type: 'upgrade-room', roomId: 'room.dormitory', expectedLevel: 0 }),
    { code: 'insufficient-materials' },
  );
  assert.equal(session.snapshot().stateHash, initial.stateHash);
  assert.equal(session.snapshot().commandCount, initial.commandCount);

  // Stock materials to build support rooms (wood:22, metal:28, cm:34) + 7 L1 upgrades (wood:28, metal:20, cm:24).
  stockMaterials(session, { wood: 60, metal: 60, 'construction-material': 70 });

  // Build storage, workshop, canteen, clinic.
  for (const roomId of ['room.storage', 'room.workshop', 'room.canteen', 'room.clinic']) {
    session.command({ type: 'expand-spend', roomId });
  }

  // Upgrade generator to L1 and verify run-generator produces 2 power instead of 1.
  const beforeGen = session.snapshot();
  const upGen = session.command({ type: 'upgrade-room', roomId: 'room.generator', expectedLevel: 0 });
  assert.equal(upGen.command.detail.level, 1);
  assert.equal(upGen.materials.wood, beforeGen.materials.wood - 4);
  assert.equal(upGen.materials.metal, beforeGen.materials.metal - 3);
  assert.equal(upGen.materials['construction-material'], beforeGen.materials['construction-material'] - 4);
  assert.equal(upGen.generator.output, 2);

  const ranGen = session.command({ type: 'run-generator', expectedTick: upGen.tick });
  assert.equal(ranGen.command.detail.powerProduced, 2);
  assert.equal(ranGen.chipDeltas.power, 2);

  // Upgrade ventilation, dormitory, storage, workshop, canteen, clinic to L1.
  for (const roomId of ['room.ventilation', 'room.dormitory', 'room.storage', 'room.workshop', 'room.canteen', 'room.clinic']) {
    const res = session.command({ type: 'upgrade-room', roomId, expectedLevel: 0 });
    assert.equal(res.command.detail.level, 1);
    assert.equal(res.roomUpgrades.byRoomId[roomId].level, 1);
  }
  assert.equal(session.snapshot().roomUpgrades.byRoomId['room.dormitory'].effect.capacity, 6);

  // Advance across a day boundary and verify daily bonuses hit kernel stocks + morale!
  session.command({ type: 'resume' });
  const preDay = session.snapshot();
  const toBoundary = 24 - (preDay.tick % 24);
  const afterDay = session.command({ type: 'advance', ticks: toBoundary, drawEvent: false });
  assert.equal(afterDay.command.detail.daysApplied, 1);
  assert.deepEqual(afterDay.command.detail.roomUpgradeBonuses, [
    { roomId: 'room.ventilation', resource: 'oxygen', amount: 4 },
    { roomId: 'room.storage', resource: 'construction-material', amount: 1 },
    { roomId: 'room.workshop', resource: 'spare-parts', amount: 1 },
    { roomId: 'room.canteen', resource: 'food', amount: 2 },
    { roomId: 'room.clinic', morale: 0.5 },
  ]);
  assert.equal(afterDay.hud.resources.oxygen, preDay.hud.resources.oxygen + 4);
  assert.equal(afterDay.materials['construction-material'], preDay.materials['construction-material'] + 1);
  assert.equal(afterDay.materials['spare-parts'], preDay.materials['spare-parts'] + 1);
  assert.equal(afterDay.materials.food, preDay.materials.food + 2 - afterDay.command.detail.foodConsumed);
  assert.equal(
    afterDay.eventJournal.morale,
    Math.min(100, Math.round((preDay.eventJournal.morale + 0.5) * 10) / 10),
  );
});

test('room upgrades persist across checkpoint restart, save/load, HTTP, and replay hash parity', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-room-upgrades-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const recordsDir = path.join(directory, 'records');

  const server = createSidecarServer({ seed: 11, checkpointPath, port: 0, writeLiveEvent: false });
  const { url } = await server.listen();
  const post = async (body) => {
    const res = await fetch(`${url}/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };

  let midpoint;
  let checkpointBeforeAdvance;
  try {
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await post({ type: 'minigame-reward', minigameId: 'minigame.scavenge', score: 100 })).status, 200);
      assert.equal((await post({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 })).status, 200);
    }
    const bunkerId = server.session.snapshot().bunkerId;

    // HTTP error check leaves checkpoint untouched.
    const fileBeforeFail = fs.readFileSync(checkpointPath, 'utf8');
    const bad = await post({ type: 'upgrade-room', roomId: 'room.classroom', expectedBunkerId: bunkerId });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.error.code, 'room-not-built');
    assert.equal(fs.readFileSync(checkpointPath, 'utf8'), fileBeforeFail);

    // Upgrade dormitory (L1), ventilation (L1), and water-treatment (L1 via delegation) over HTTP.
    for (const roomId of ['room.dormitory', 'room.ventilation', 'room.water-treatment']) {
      const ok = await post({ type: 'upgrade-room', roomId, expectedLevel: 0, expectedBunkerId: bunkerId });
      assert.equal(ok.status, 200, `${roomId}: ${JSON.stringify(ok.data.error)}`);
      assert.equal(ok.data.roomUpgrades.byRoomId[roomId].level, 1);
    }

    midpoint = server.session.snapshot();
    checkpointBeforeAdvance = server.session.saveCheckpoint();
  } finally {
    await server.close();
  }

  // Restart sidecar from disk checkpoint and verify identical snapshot & replay hash.
  const restarted = createSidecarSession({ seed: 99, checkpointPath, recordsDir, writeLiveEvent: false });
  const restoredSnap = restarted.snapshot();
  assert.equal(restoredSnap.stateHash, midpoint.stateHash);
  assert.deepEqual(restoredSnap.roomUpgrades, midpoint.roomUpgrades);
  assert.equal(restoredSnap.roomUpgrades.byRoomId['room.dormitory'].level, 1);
  assert.equal(restoredSnap.roomUpgrades.byRoomId['room.ventilation'].level, 1);
  assert.equal(restoredSnap.roomUpgrades.byRoomId['room.water-treatment'].level, 1);

  // Replay parity from checkpoint across a full day advance.
  restarted.command({ type: 'resume' });
  const toBoundary = 24 - (restoredSnap.tick % 24);
  const advanced1 = restarted.command({ type: 'advance', ticks: toBoundary, drawEvent: false });
  const peer = createSidecarSession({ seed: 11, recordsDir, writeLiveEvent: false });
  peer.loadCheckpoint(checkpointBeforeAdvance);
  peer.command({ type: 'resume' });
  const advanced2 = peer.command({ type: 'advance', ticks: toBoundary, drawEvent: false });
  assert.equal(advanced1.stateHash, advanced2.stateHash);
  assert.deepEqual(advanced1.roomUpgrades, advanced2.roomUpgrades);

  // Verify save / load preserves all upgrades and stateHash.
  const slot = `room-upgrades-${Date.now()}`;
  const saved = restarted.command({ type: 'save', slot });
  t.after(() => fs.rmSync(saved.command.detail.path, { force: true }));
  const fresh = createSidecarSession({ seed: 1, writeLiveEvent: false });
  const loaded = fresh.command({ type: 'load', slot });
  assert.equal(loaded.stateHash, advanced1.stateHash);
  assert.deepEqual(loaded.roomUpgrades, advanced1.roomUpgrades);

  // Verify corrupt roomUpgrades component inside a checkpoint is rejected cleanly.
  const corruptDoc = JSON.parse(checkpointBeforeAdvance);
  const { sha256Hex } = require('../simulation/kernel');
  corruptDoc.state.kernel.state.entities[corruptDoc.state.scenario.stockId].components.roomUpgrades = { 'room.dormitory': 99 };
  corruptDoc.digest = sha256Hex(JSON.stringify(corruptDoc.state));
  const beforeCorruptHash = fresh.snapshot().stateHash;
  assert.throws(() => fresh.loadCheckpoint(JSON.stringify(corruptDoc)), { code: 'invalid-checkpoint' });
  assert.equal(fresh.snapshot().stateHash, beforeCorruptHash);

  // Verify full kernel replay hash parity via record-run + verify-record.
  const recordedSession = createSidecarSession({ seed: 11, recordsDir, writeLiveEvent: false });
  stockMaterials(recordedSession, { wood: 12, metal: 20, 'construction-material': 12 });
  recordedSession.command({ type: 'upgrade-room', roomId: 'room.dormitory', expectedLevel: 0 });
  recordedSession.command({ type: 'upgrade-room', roomId: 'room.generator', expectedLevel: 0 });
  recordedSession.command({ type: 'upgrade-room', roomId: 'room.water-treatment', expectedLevel: 0 });
  const rec = recordedSession.command({ type: 'record-run' });
  const verified = recordedSession.command({ type: 'verify-record', recordId: rec.command.detail.recordId });
  assert.equal(verified.command.detail.verified, true);
  assert.equal(verified.command.detail.actualStateHash, rec.stateHash);
});
