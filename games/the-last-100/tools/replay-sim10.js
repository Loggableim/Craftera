'use strict';

// Run from any directory: node games/the-last-100/tools/replay-sim10.js
// Exercises real HTTP commands and played minigame inputs on an isolated host.
// Incidents are explicitly scheduled through the public host command for
// reproducibility. This is a host contract, not a human or rendered playthrough.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSidecarServer } = require('../host/sidecar');
const { createGame, applyInput, finish } = require('../minigames');

const seed = 11;
const slot = 'sim10-midpoint';
const classroom = 'room.classroom';

async function request(url, command) {
  const response = await fetch(url + (command ? '/command' : '/snapshot'), command && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify({ command, error: result.error }));
  if (command) assert.equal(result.command.type, command.type);
  return result;
}

function playRuin() {
  let game = createGame('ruin-crawl', '11');
  while (game.step < game.timeLimit) {
    const { step, board } = game;
    const type = step === 3 ? 'skip' : 'enter';
    game = applyInput(game, { type, site: board.sites[step].site, step });
  }
  return finish(game);
}

async function prepare(send) {
  const crew = await send({ type: 'accept-crew', templateId: 'crew.shape.mixed' });
  assert.equal(crew.command.detail.accepted, true);
  assert.equal(crew.work.residents.length, 8);
  const loot = playRuin();
  assert.ok(loot.score > 0);
  let current = crew;
  const costs = crew.classroomBuild.materials;
  for (let count = 0; count < 12 && Object.entries(costs).some(([id, amount]) => (current.materials[id] || 0) < amount); count += 1) {
    current = await send({ type: 'minigame-reward', result: { minigameId: 'minigame.ruin-crawl', score: loot.score } });
  }
  const supplied = current;
  assert.ok(supplied.materials.wood > crew.materials.wood);
  const constructed = await send({ type: 'expand-spend', roomId: classroom });
  assert.ok(constructed.builtRoomIds.includes(classroom));
  for (const [id, amount] of Object.entries(costs)) {
    assert.equal(constructed.materials[id] || 0, supplied.materials[id] - amount);
  }
  const assigned = await send({ type: 'assign-job', residentId: 'e5', jobId: 'job.circulate-air' });
  assert.equal(assigned.work.residents.find(({ id }) => id === 'e5').jobId, 'job.circulate-air');
  current = await send({ type: 'configure-supply-shifts', enabled: true });
  assert.equal(current.supplies.enabled, true);

  const wearCycles = current.generator.condition;
  for (let cycle = 0; cycle < wearCycles; cycle += 1) {
    const before = current;
    current = await send({ type: 'run-generator', expectedTick: before.tick });
    assert.equal(current.generator.condition, before.generator.condition - 1);
    assert.ok(current.materials.power > before.materials.power);
  }
  assert.equal(current.generator.status, 'down');
  const midpoint = await send({ type: 'save-checkpoint', name: slot });
  assert.equal(midpoint.stateHash, current.stateHash);
  assert.equal(midpoint.feedback, 'Saved checkpoint "' + slot + '"');
  return midpoint;
}

async function follow(send, midpoint) {
  const trace = [];
  let current = midpoint;
  async function step(command) {
    current = await send(command);
    trace.push({
      command,
      tick: current.tick,
      commandCount: current.commandCount,
      stateHash: current.stateHash,
      result: current.command.detail,
    });
    return current;
  }
  const lesson = await step({
    type: 'teach-skill', teacherId: 'e2', learnerId: 'e4', skillId: 'skill.electrical',
    expectedTick: current.tick,
  });
  assert.equal(lesson.training.residents.find(({ id }) => id === 'e4').band, 'competent');
  assert.equal(lesson.command.detail.foodConsumed, 8);
  assert.equal(lesson.command.detail.waterConsumed, 8);
  assert.ok(lesson.command.detail.supplyShifts.some(({ resource }) => resource === 'food'));
  assert.ok(lesson.command.detail.supplyShifts.some(({ resource }) => resource === 'water'));

  await step({ type: 'event-draw', eventId: 'event.rival-radio' });
  await step({ type: 'event-choose', occurrenceId: current.pendingEvent.occurrenceId, choiceId: 'open-trade' });
  await step({ type: 'resume' });
  for (let day = 0; day < 4; day += 1) await step({ type: 'advance', ticks: 24 });
  assert.equal(current.trade.active, true);
  const gold = current.trade.gold;
  const spareParts = current.materials['spare-parts'] || 0;
  await step({ type: 'trade-rival', expectedBunkerId: current.bunkerId, offerId: 'buy-spare-parts', transactionId: 'sim10-repair-parts' });
  assert.equal(current.trade.gold, gold - 40);
  assert.equal(current.materials['spare-parts'], spareParts + 4);
  await step({ type: 'repair-generator', expectedTick: current.tick });
  assert.equal(current.generator.condition, current.generator.conditionMax);
  assert.equal(current.materials['spare-parts'] || 0, spareParts);
  await step({ type: 'run-generator', expectedTick: current.tick });
  assert.equal(current.generator.condition, current.generator.conditionMax - 1);

  await step({ type: 'event-draw', eventId: 'event.refugee-at-door' });
  assert.equal(current.pendingEvent.arrival.members.length, 3);
  assert.equal(current.work.residents.length, 8);
  await step({ type: 'event-choose', occurrenceId: current.pendingEvent.occurrenceId, choiceId: 'admit' });
  assert.equal(current.work.residents.length, 11);
  await step({ type: 'start-defense', expectedBunkerId: current.bunkerId, requestId: 'sim10-defense' });
  const { waveId, board } = current.defense.pending;
  // Make one imperfect choice to prove persistent damage rather than only success.
  const optimal = { 1: 'hold_fire', 2: 'reinforce', 3: 'place_turret' };
  const inputs = board.waves.map(({ pressure }, index) => ({
    type: index === 0 && pressure === 1 ? 'place_turret' : index === 0 ? 'hold_fire' : optimal[pressure],
    step: index,
    wave: index,
  }));
  await step({ type: 'finish-defense', expectedBunkerId: current.bunkerId, waveId, inputs });
  assert.equal(current.defense.pending, null);
  const raid = current.defense.lastResult;
  assert.equal(raid.waveId, waveId);
  assert.ok(raid.damage > 0);
  assert.equal(current.defense.integrity, raid.integrityBefore - raid.damage);
  return { trace, final: current };
}

async function main() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'last100-sim10-'));
  const checkpointPath = path.join(directory, 'run.json');
  const slots = checkpointPath + '.slots';
  // Keep the event timing entirely controlled by the explicit incident commands.
  const options = { seed, checkpointPath, port: 0, eventDrawChance: 0, writeLiveEvent: false };
  let server;
  let listening = false;
  try {
    server = createSidecarServer(options);
    let { url } = await server.listen();
    listening = true;
    const midpoint = await prepare((command) => request(url, command));
    const first = await follow((command) => request(url, command), midpoint);
    await server.close();
    listening = false;

    server = createSidecarServer(options);
    ({ url } = await server.listen());
    listening = true;
    const persisted = await request(url);
    assert.equal(persisted.stateHash, first.final.stateHash);
    assert.deepEqual(persisted.defense.lastResult, first.final.defense.lastResult);
    const restored = await request(url, { type: 'restore-checkpoint', name: slot });
    assert.equal(restored.feedback, 'Restored checkpoint "' + slot + '"');
    assert.equal(restored.stateHash, midpoint.stateHash);
    assert.equal(restored.bunkerId, midpoint.bunkerId);
    const replay = await follow((command) => request(url, command), restored);
    assert.deepEqual(replay.trace, first.trace);
    assert.deepEqual(replay.final, first.final);
    console.log(JSON.stringify({
      seed, checkpointHash: midpoint.stateHash, replayedCommands: replay.trace.length,
      finalHash: replay.final.stateHash, tick: replay.final.tick,
      residents: replay.final.work.residents.length, lesson: replay.final.lastLesson,
      generatorCondition: replay.final.generator.condition, gold: replay.final.trade.gold,
      defense: { score: replay.final.defense.lastResult.score, integrity: replay.final.defense.integrity },
    }, null, 2));
  } finally {
    try {
      if (listening) await server.close();
    } finally {
      await fs.rm(path.join(slots, 'slot-' + slot + '.json'), { force: true });
      await fs.rmdir(slots).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      await fs.rm(checkpointPath, { force: true });
      await fs.rmdir(directory);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
