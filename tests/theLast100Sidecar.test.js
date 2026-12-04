'use strict';

const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const {
  createSidecarSession,
  createSidecarServer,
  SidecarSessionError,
  formatAdvanceDetail,
  formatChipDeltas,
  formatPlayLoopFeedback,
  formatSidecarError,
  readChipValues,
  diffChipValues,
} = require('../games/the-last-100/host/sidecar');

const ROOT = path.resolve(__dirname, '..');
const CLIENT = path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'host_sidecar_client.gd');
const REPORT = path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'host_report_stub.gd');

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

test('live snapshots do not advertise the scripted Slice A network fault', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const initial = session.snapshot();
  assert.ok(initial.hud.chips['hud.chip.power'] > 0);
  assert.deepStrictEqual(initial.hud.alerts ?? [], []);
  assert.deepStrictEqual(initial.overlay, { edges: [], available: false });

  const moved = session.command({ type: 'run-generator', expectedTick: initial.tick });
  const checkpoint = session.saveCheckpoint();
  const restored = createSidecarSession({ seed: 11, writeLiveEvent: false });
  restored.loadCheckpoint(checkpoint, false);
  const reopened = restored.snapshot();
  assert.strictEqual(reopened.stateHash, moved.stateHash);
  assert.strictEqual(restored.saveCheckpoint(), checkpoint);
  assert.deepStrictEqual(reopened.hud.alerts ?? [], []);
  assert.deepStrictEqual(reopened.overlay, initial.overlay);
});

test('desktop work assignment changes the kernel and replays after checkpoint', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const before = session.snapshot();
  const saved = session.saveCheckpoint();
  const assign = { type: 'assign-job', residentId: 'e5', jobId: 'job.circulate-air' };
  const changed = session.command(assign);
  assert.notStrictEqual(changed.stateHash, before.stateHash);
  assert.strictEqual(changed.appliedToKernel, true);
  assert.strictEqual(changed.work.residents.find((row) => row.id === 'e5').jobId, assign.jobId);
  assert.strictEqual(changed.tick, before.tick);
  assert.deepStrictEqual(changed.materials, before.materials);
  assert.match(changed.feedback, /Circulate air/);
  assert.strictEqual(session.command(assign).stateHash, changed.stateHash);
  assert.throws(() => session.command({ ...assign, residentId: 'e6' }), { code: 'post-full' });
  assert.throws(() => session.command({ ...assign, jobId: 'job.store-goods' }), { code: 'room-not-built' });
  assert.strictEqual(session.snapshot().stateHash, changed.stateHash);
  session.loadCheckpoint(saved);
  assert.strictEqual(session.command(assign).stateHash, changed.stateHash);
});

test('desktop classroom construction exposes the teaching post only after the material debit', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const initial = session.snapshot();
  const build = { type: 'expand-spend', roomId: 'room.classroom' };
  assert.deepStrictEqual(initial.classroomBuild, {
    roomId: 'room.classroom', name: 'Classroom', materials: { wood: 8, 'construction-material': 6 }, laborHours: 24,
  });
  assert.ok(!initial.work.jobs.some(({ id }) => id === 'job.teach'));
  assert.throws(() => session.command(build), { code: 'insufficient-materials' });
  assert.strictEqual(session.snapshot().stateHash, initial.stateHash);
  for (let expedition = 0; expedition < 8; expedition += 1) {
    session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  }
  const ready = session.snapshot();
  const completed = session.command(build);
  assert.strictEqual(completed.materials.wood, ready.materials.wood - 8);
  assert.strictEqual(completed.materials['construction-material'], ready.materials['construction-material'] - 6);
  assert.ok(completed.builtRoomIds.includes('room.classroom'));
  assert.ok(completed.work.jobs.some(({ id }) => id === 'job.teach'));
  assert.throws(() => session.command(build), { code: 'already-built' });
  assert.strictEqual(session.snapshot().stateHash, completed.stateHash);
});

test('sidecar session advances the kernel and accepts crew / minigame rewards', () => {
  const session = createSidecarSession({ seed: 1 });
  const first = session.snapshot();
  assert.strictEqual(first.playable, true);
  assert.strictEqual(first.playableScope, 'desktop-sidecar');
  assert.strictEqual(first.completeGame, false);
  assert.strictEqual(first.androidSidecar, false);
  assert.strictEqual(first.paused, true);
  assert.ok(first.hud.chips['hud.chip.food'] >= 0);
  assert.strictEqual(first.hud.chips['hud.chip.gold'], first.hud.resources.gold);

  assert.throws(
    () => session.command({ type: 'advance', ticks: 1 }),
    (err) => err instanceof SidecarSessionError && err.code === 'paused',
  );

  const resumed = session.command({ type: 'resume' });
  assert.strictEqual(resumed.paused, false);
  const beforeTick = resumed.tick;
  const advanced = session.command({ type: 'advance', ticks: 1 });
  assert.strictEqual(advanced.tick, beforeTick + 1);
  assert.notStrictEqual(advanced.stateHash, resumed.stateHash);
  assert.strictEqual(advanced.command.type, 'advance');
  assert.ok(advanced.command.detail);
  assert.strictEqual(typeof advanced.feedback, 'string');
  assert.match(advanced.feedback, /tick /);

  const goldBefore = advanced.hud.resources.gold;
  const foodBefore = advanced.hud.resources.food;
  const rewarded = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.scavenge', score: 80 },
  });
  assert.ok(rewarded.lastMinigame);
  assert.strictEqual(rewarded.lastMinigame.minigameId, 'minigame.scavenge');
  assert.strictEqual(rewarded.lastMinigame.appliedToKernel, true);
  assert.strictEqual(rewarded.command.detail.appliedToKernel, true);
  assert.strictEqual(rewarded.appliedToKernel, true);
  assert.ok(rewarded.hud.resources.gold > goldBefore);
  assert.ok(rewarded.hud.resources.food >= foodBefore);
  assert.ok(rewarded.chipDeltas);
  assert.ok(rewarded.chipDeltas.gold > 0);
  assert.match(rewarded.feedback, /minigame-reward/);
  assert.match(rewarded.feedback, /appliedToKernel/);

  const accepted = session.command({ type: 'accept-crew', templateId: 'crew.shape.mixed' });
  assert.strictEqual(accepted.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(accepted.crew.crewSize, 8);
  assert.strictEqual(accepted.paused, true);
  assert.ok(accepted.hud && accepted.hud.chips);
  assert.ok(accepted.hud.chips['hud.chip.food'] >= 0);
  assert.match(accepted.feedback, /accept-crew/);
  assert.match(accepted.feedback, /HUD refreshed/);

  const sealed = session.command({
    type: 'accept-crew',
    templateId: 'crew.shape.mixed',
    residents: [
      { archetype: 'generalist', displayName: 'Ash' },
      { archetype: 'generalist', displayName: 'Rook' },
      { archetype: 'generalist', displayName: 'Mira' },
      { archetype: 'expert', displayName: 'Holt' },
      { archetype: 'generalist', displayName: 'Sable' },
    ],
  });
  assert.strictEqual(sealed.command.detail.fromSelection, true);
  assert.strictEqual(sealed.command.detail.crewSize, 5);
  assert.strictEqual(sealed.crew.crewSize, 5);
  assert.strictEqual(sealed.paused, true);
  assert.match(sealed.feedback, /accept-crew/);
});

test('play-loop feedback helpers stay crash-safe and surface consume chip deltas', () => {
  assert.strictEqual(formatAdvanceDetail(null), '');
  assert.strictEqual(formatAdvanceDetail(undefined), '');
  assert.strictEqual(formatAdvanceDetail({}), '');
  assert.strictEqual(formatChipDeltas(null), '');
  assert.strictEqual(formatChipDeltas({ food: 0, water: 'nope' }), '');
  assert.strictEqual(
    formatAdvanceDetail({
      advanced: 24,
      daysApplied: 1,
      foodConsumed: 8,
      waterConsumed: 8,
      aged: 8,
      struck: 0,
      shortages: 0,
    }),
    '+24 ticks, 1 day, food -8, water -8, aged 8',
  );
  assert.strictEqual(formatChipDeltas({ food: -8, water: -8, gold: 0 }), 'food -8, water -8');
  assert.strictEqual(
    formatPlayLoopFeedback(
      { type: 'advance', detail: { advanced: 1, daysApplied: 0, chipDeltas: { food: -1 } } },
      { tick: 48, chipDeltas: { food: -1 } },
    ),
    'tick 48 · +1 tick · chips food -1',
  );
  assert.strictEqual(
    formatPlayLoopFeedback(
      {
        type: 'minigame-reward',
        detail: {
          minigameId: 'minigame.scavenge',
          score: 80,
          appliedToKernel: true,
          chipDeltas: { gold: 5, food: 2 },
        },
      },
      { tick: 10, chipDeltas: { gold: 5, food: 2 } },
    ),
    'tick 10 · minigame-reward · minigame.scavenge · score 80 · appliedToKernel · chips food +2, gold +5',
  );
  assert.strictEqual(formatSidecarError({ code: 'paused', message: 'session is paused' }), '[paused] session is paused');
  assert.strictEqual(formatSidecarError(null), 'sidecar error');

  const before = readChipValues({ chips: { 'hud.chip.food': 16, 'hud.chip.water': 16 } });
  const after = readChipValues({ chips: { 'hud.chip.food': 8, 'hud.chip.water': 8 } });
  assert.deepStrictEqual(diffChipValues(before, after), { food: -8, water: -8 });

  const session = createSidecarSession({ seed: 1 });
  session.command({ type: 'resume' });
  const start = session.snapshot().tick;
  const toBoundary = ((24 - (start % 24)) % 24) || 24;
  const dayStep = session.command({ type: 'advance', ticks: toBoundary });
  assert.ok(dayStep.command.detail.daysApplied >= 1);
  assert.ok(dayStep.command.detail.foodConsumed > 0);
  assert.ok(dayStep.chipDeltas);
  assert.ok(dayStep.chipDeltas.food < 0);
  assert.match(dayStep.feedback, /food/);
  assert.match(dayStep.feedback, /chips/);
});

test('sidecar accepts both the expert-heavy preset and a sealed all-expert roster', async () => {
  const baseline = createSidecarSession({ templateId: 'crew.shape.expert-heavy', writeLiveEvent: false });
  const sidecar = createSidecarServer({ port: 0, writeLiveEvent: false });
  const { port } = await sidecar.listen();
  try {
    for (const payload of [
      { templateId: 'crew.shape.expert-heavy' },
      {
        residents: ['Ash', 'Holt', 'Mira', 'Rook'].map((displayName) => ({
          archetype: 'expert',
          displayName,
        })),
      },
    ]) {
      const { status, json } = await requestJson(port, 'POST', '/command', { type: 'accept-crew', ...payload });
      assert.strictEqual(status, 200);
      assert.strictEqual(json.command.detail.fromSelection, Boolean(payload.residents));
      assert.strictEqual(json.crew.crewSize, 4);
      assert.deepStrictEqual(json.crew.members, [{ archetype: 'expert', count: 4, unitCost: 25, cost: 100 }]);
      assert.strictEqual(json.stateHash, baseline.snapshot().stateHash);
    }
  } finally {
    await sidecar.close();
  }
});

test('sidecar HTTP binds localhost and serves snapshot plus commands', async () => {
  const sidecar = createSidecarServer({ seed: 1, port: 0 });
  const info = await sidecar.listen();
  try {
    assert.strictEqual(info.host, '127.0.0.1');
    const health = await requestJson(info.port, 'GET', '/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.json.ok, true);
    assert.strictEqual(health.json.androidSidecar, false);

    const snap = await requestJson(info.port, 'GET', '/snapshot');
    assert.strictEqual(snap.status, 200);
    assert.strictEqual(snap.json.bridge, 'sidecar');
    assert.ok(snap.json.hud.chips['hud.chip.power'] >= 0);

    const posted = await requestJson(info.port, 'POST', '/snapshot', {});
    assert.strictEqual(posted.status, 200);
    assert.strictEqual(posted.json.tick, snap.json.tick);

    await requestJson(info.port, 'POST', '/command', { type: 'resume' });
    const advanced = await requestJson(info.port, 'POST', '/command', { type: 'advance', ticks: 2 });
    assert.strictEqual(advanced.status, 200);
    assert.strictEqual(advanced.json.tick, snap.json.tick + 2);

    const missing = await requestJson(info.port, 'POST', '/command', { type: 'nope' });
    assert.strictEqual(missing.status, 400);
    assert.strictEqual(missing.json.ok, false);
  } finally {
    await sidecar.close();
  }
});

test('godot desktop client is honest about android and localhost', () => {
  const source = fs.readFileSync(CLIENT, 'utf8');
  const report = fs.readFileSync(REPORT, 'utf8');
  const bunker = fs.readFileSync(path.join(ROOT, 'games', 'the-last-100', 'godot', 'scenes', 'bunker_cutaway.tscn'), 'utf8');
  const crew = fs.readFileSync(path.join(ROOT, 'games', 'the-last-100', 'godot', 'scenes', 'crew_builder.tscn'), 'utf8');
  assert.match(source, /127\.0\.0\.1:8765/);
  assert.match(source, /Android cannot run the desktop sidecar/);
  assert.match(source, /advance_tick/);
  assert.match(source, /accept_crew/);
  assert.match(source, /apply_minigame_reward/);
  assert.match(source, /minigame-reward/);
  assert.match(source, /LAST100_SIDECAR_URL/);
  assert.doesNotMatch(source, /simulation\/kernel/);
  assert.match(report, /Desktop sidecar/);
  assert.match(report, /Android cannot run the sidecar/);
  assert.match(report, /_on_advance_pressed|_on_accept_pressed/);
  assert.match(report, /_sidecar_bridge_detail|_format_chip_deltas|_format_advance_detail/);
  assert.match(report, /HUD refreshed/);
  assert.match(source, /\[%s\] %s/);
  assert.match(bunker, /AdvanceButton/);
  assert.match(bunker, /AcceptCrewButton/);
  assert.match(crew, /AcceptCrewButton/);

  const play = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'scavenge_sweep_play.gd'),
    'utf8',
  );
  const demoState = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'scavenge_demo_state.gd'),
    'utf8',
  );
  assert.match(play, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(play, /Last100HostSidecarClient/);
  assert.match(play, /mark_kernel_applied|last_applied_to_kernel/);
  assert.match(demoState, /HOST_SCAVENGE_ID|minigame\.scavenge/);
  assert.match(demoState, /HOST_RAID_ID|minigame\.raid/);
  assert.match(demoState, /mark_kernel_applied/);
  assert.match(demoState, /last_applied_to_kernel/);
});

test('sidecar rejects legacy raid rewards', () => {
  const session = createSidecarSession({ seed: 1, writeLiveEvent: false });
  const before = session.snapshot();
  assert.throws(() => session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.raid', score: 70 },
  }), {code: 'raid-authoritative'});
  assert.strictEqual(session.snapshot().stateHash, before.stateHash);

  const raidPlay = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'raid_hold_play.gd'),
    'utf8',
  );
  const demoState = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'scavenge_demo_state.gd'),
    'utf8',
  );
  assert.match(raidPlay, /apply_minigame_reward|_try_post_kernel_reward/);
  assert.match(raidPlay, /Last100HostSidecarClient/);
  assert.match(raidPlay, /mark_kernel_applied|last_applied_to_kernel/);
  assert.match(demoState, /raid-hold.*HOST_RAID_ID|HOST_RAID_ID|minigame\.raid/);
});

test('sidecar snapshot materials bag reflects minigame kernel grants for inventory sync', () => {
  const session = createSidecarSession({ seed: 1, writeLiveEvent: false });
  const before = session.snapshot();
  assert.ok(before.materials);
  assert.strictEqual(typeof before.materials, 'object');
  assert.ok(Object.prototype.hasOwnProperty.call(before.materials, 'spare-parts'));
  assert.ok(Object.prototype.hasOwnProperty.call(before.materials, 'metal'));
  assert.ok(Object.prototype.hasOwnProperty.call(before.materials, 'medicine'));

  const pipe = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.pipe-patch', score: 100 },
  });
  assert.strictEqual(pipe.appliedToKernel, true);
  assert.strictEqual(pipe.materials['spare-parts'], 2);
  assert.strictEqual(pipe.materials.metal, 1);
  assert.ok(pipe.materials.food >= 0);

  const loot = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'loot_inventory.gd'),
    'utf8',
  );
  const runState = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'run_state.gd'),
    'utf8',
  );
  assert.match(loot, /sync_materials_from_host|_try_sync_kernel_bag/);
  assert.match(loot, /Last100HostSidecarClient/);
  assert.match(runState, /sync_materials_from_host/);
  assert.match(runState, /kernel_materials_synced/);
});

test('sidecar minigame-reward for pipe/power/ruin/cache produces into the kernel', () => {
  const session = createSidecarSession({ seed: 1, writeLiveEvent: false });

  const pipe = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.pipe-patch', score: 100 },
  });
  assert.strictEqual(pipe.command.detail.minigameId, 'minigame.pipe-patch');
  assert.strictEqual(pipe.appliedToKernel, true);
  assert.strictEqual(pipe.command.detail.rewards['spare-parts'], 2);
  assert.strictEqual(pipe.command.detail.rewards.metal, 1);

  const power = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.power-balance', score: 7 },
  });
  assert.strictEqual(power.command.detail.minigameId, 'minigame.power-balance');
  assert.strictEqual(power.appliedToKernel, true);
  assert.strictEqual(power.command.detail.rewards.fuel, 2);

  const ruin = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.ruin-crawl', score: 55 },
  });
  assert.strictEqual(ruin.command.detail.minigameId, 'minigame.ruin-crawl');
  assert.strictEqual(ruin.appliedToKernel, true);
  assert.strictEqual(ruin.command.detail.rewards['construction-material'], 1);
  assert.strictEqual(ruin.command.detail.rewards.metal, 1);
  assert.strictEqual(ruin.command.detail.rewards.wood, 1);

  const cache = session.command({
    type: 'minigame-reward',
    result: { minigameId: 'minigame.cache-crack', score: 80 },
  });
  assert.strictEqual(cache.command.detail.minigameId, 'minigame.cache-crack');
  assert.strictEqual(cache.appliedToKernel, true);
  assert.strictEqual(cache.command.detail.rewards['spare-parts'], 2);
  assert.strictEqual(cache.command.detail.rewards.electronics, 2);
  assert.strictEqual(cache.command.detail.rewards.gold, 1);

  const demoState = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'scavenge_demo_state.gd'),
    'utf8',
  );
  assert.match(demoState, /HOST_PIPE_ID|minigame\.pipe-patch/);
  assert.match(demoState, /HOST_POWER_ID|minigame\.power-balance/);
  assert.match(demoState, /HOST_RUIN_ID|minigame\.ruin-crawl/);
  assert.match(demoState, /HOST_CACHE_ID|minigame\.cache-crack/);

  for (const name of [
    'pipe_patch_play.gd',
    'power_balance_play.gd',
    'ruin_crawl_play.gd',
    'cache_crack_play.gd',
  ]) {
    const play = fs.readFileSync(
      path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', name),
      'utf8',
    );
    assert.match(play, /apply_minigame_reward|_try_post_kernel_reward/);
    assert.match(play, /Last100HostSidecarClient/);
    assert.match(play, /mark_kernel_applied|last_applied_to_kernel/);
  }
});

test('sidecar expand-spend consumes materials and marks builtRooms', () => {
  const session = createSidecarSession({ seed: 1, writeLiveEvent: false });
  const buildStorage = { type: 'expand-spend', roomId: 'room.storage' };
  for (let i = 0; i < 6; i += 1) {
    session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  }
  const underfunded = session.snapshot();
  assert.strictEqual(underfunded.materials.metal, 6);
  assert.strictEqual(underfunded.materials['construction-material'], 12);
  assert.strictEqual(underfunded.materials.wood, 6);
  assert.throws(
    () => session.command({ type: 'expand-spend', roomId: 'room.canteen' }),
    (err) => err instanceof SidecarSessionError
      && err.code === 'insufficient-materials'
      && err.message.includes('wood'),
  );
  assert.deepStrictEqual(session.snapshot(), underfunded);

  for (let i = 0; i < 2; i += 1) {
    session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  }
  const before = session.snapshot();
  assert.ok(Array.isArray(before.builtRoomIds));
  assert.ok(before.builtRoomIds.includes('room.hydroponics'));
  assert.ok(!before.builtRoomIds.includes('room.storage'));

  const expanded = session.command(buildStorage);
  assert.strictEqual(expanded.command.type, 'expand-spend');
  assert.strictEqual(expanded.command.detail.appliedToKernel, true);
  assert.strictEqual(expanded.appliedToKernel, true);
  assert.strictEqual(expanded.command.detail.roomId, 'room.storage');
  assert.deepStrictEqual(expanded.command.detail.spent, { wood: 8, 'construction-material': 8 });
  assert.deepStrictEqual(expanded.materials, {
    ...before.materials,
    wood: before.materials.wood - 8,
    'construction-material': before.materials['construction-material'] - 8,
  });
  assert.deepStrictEqual(expanded.builtRoomIds, [...before.builtRoomIds, 'room.storage']);
  assert.ok(expanded.lastExpand);
  assert.strictEqual(expanded.lastExpand.appliedToKernel, true);
  assert.match(expanded.feedback, /expand-spend/);
  assert.match(expanded.feedback, /appliedToKernel/);

  const after = session.snapshot();
  assert.throws(
    () => session.command(buildStorage),
    (err) => err instanceof SidecarSessionError && err.code === 'already-built',
  );
  assert.throws(
    () => session.command({ type: 'expand-spend', roomId: 'room.generator' }),
    (err) => err instanceof SidecarSessionError && err.code === 'room-not-expandable',
  );
  assert.deepStrictEqual(session.snapshot(), after);

  const source = fs.readFileSync(CLIENT, 'utf8');
  const expand = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'expand_bay.gd'),
    'utf8',
  );
  assert.match(source, /expand_spend|expand-spend/);
  assert.match(expand, /expand_spend|_try_post_expand_spend/);
  assert.match(expand, /appliedToKernel true|last_applied_to_kernel/);
});

test('play-loop feedback formats expand-spend and event-choose kernel markers', () => {
  assert.strictEqual(
    formatPlayLoopFeedback(
      {
        type: 'expand-spend',
        detail: { roomId: 'room.storage', appliedToKernel: true },
      },
      { tick: 41 },
    ),
    'tick 41 · expand-spend · room.storage · appliedToKernel',
  );
  assert.strictEqual(
    formatPlayLoopFeedback(
      {
        type: 'event-choose',
        detail: { choiceId: 'bribe', pendingConsequences: [{}], appliedToKernel: true },
      },
      { tick: 41, chipDeltas: { gold: -1 } },
    ),
    'tick 41 · event-choose · bribe · queued 1 · appliedToKernel · chips gold -1',
  );
});
