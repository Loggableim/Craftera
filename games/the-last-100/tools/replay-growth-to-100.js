'use strict';

// Scripted QA route using normal host commands and evaluated minigame inputs.
// The optional output is the earned checkpoint, not a population fixture.
const { writeFileSync } = require('node:fs');
const { createSidecarSession } = require('../host/sidecar/session');
const { createGame, applyInput, finish } = require('../minigames');

const SEED = 975;
const MINIGAME_SEED = '11';
const DAY_TICKS = 24;
const TARGET = 100;
const WATER_JOB = 'job.treat-water';
const FOOD_JOB = 'job.grow-food';
const GENERATOR_JOB = 'job.operate-generator';
const SALVAGE_JOB = 'job.store-goods';
const SHIFT_JOBS = [WATER_JOB, FOOD_JOB];
const host = createSidecarSession({ seed: SEED, writeLiveEvent: false });
const minigames = {};
let inputCount = 0;

const rewards = {
  'ruin-crawl': 'minigame.ruin-crawl',
  'scavenge-sweep': 'minigame.scavenge',
  'power-balance': 'minigame.power-balance',
};

const chooseInput = {
  'ruin-crawl': ({ step, board }) => ({
    type: step === 3 ? 'skip' : 'enter', site: board.sites[step].site, step,
  }),
  'scavenge-sweep': ({ step, board }) => {
    const spawn = board.spawns[step];
    return spawn.kind === 'hazard' ? { type: 'pass', step } : { type: 'sweep', lane: spawn.lane, step };
  },
  'power-balance': ({ step, needle, board }) => {
    const next = needle + board.drifts[step];
    const direction = next > 4 ? -1 : next < -4 ? 1 : 0;
    return { type: 'nudge', direction, step };
  },
};

function play(game) {
  let state = createGame(game, MINIGAME_SEED);
  while (state.step < state.timeLimit) {
    state = applyInput(state, chooseInput[game](state));
    inputCount += 1;
  }
  const { score } = finish(state);
  host.command({ type: 'minigame-reward', result: { minigameId: rewards[game], score } });
  minigames[game] = { score, plays: (minigames[game]?.plays || 0) + 1 };
}

function stock(resource, target, game) {
  let present = host.snapshot().materials[resource] || 0;
  for (let attempt = 0; attempt < 120 && present < target; attempt += 1) {
    play(game);
    present = host.snapshot().materials[resource] || 0;
  }
  if (present < target) throw new Error(`Insufficient ${resource}: ${present} / ${target}`);
}

function prepareBunker() {
  stock('wood', 8, 'ruin-crawl');
  stock('construction-material', 8, 'ruin-crawl');
  host.command({ type: 'expand-spend', roomId: 'room.storage' });
  host.command({ type: 'configure-supply-shifts', enabled: true });
  host.command({ type: 'resume' });
}

function staffStations() {
  const { work, supplies } = host.snapshot();
  const targets = supplies.stations.map(({ jobId, workers, slots, output }) => ({
    jobId, workers, slots: Math.min(slots, Math.ceil((work.residents.length + 3) / output)),
  }));
  const candidates = work.residents.filter(({ jobId }) => ![GENERATOR_JOB, SALVAGE_JOB, ...SHIFT_JOBS].includes(jobId));
  for (const target of targets) {
    while (candidates.length && target.workers < target.slots) {
      host.command({ type: 'assign-job', residentId: candidates.shift().id, jobId: target.jobId });
      target.workers += 1;
    }
  }
  for (let count = supplies.salvage.workers; count < supplies.salvage.slots && candidates.length; count += 1) {
    host.command({ type: 'assign-job', residentId: candidates.shift().id, jobId: SALVAGE_JOB });
  }
}

function upgradeStations() {
  for (const roomId of ['room.water-treatment', 'room.hydroponics']) {
    const snapshot = host.snapshot();
    const station = snapshot.supplies.stations.find(row => row.roomId === roomId);
    if (station.slots * station.output < snapshot.supplies.upkeep + 6 && station.nextUpgrade?.affordable) {
      host.command({ type: 'upgrade-supply', roomId, expectedLevel: station.level });
    }
  }
}

function resolveIncident() {
  const pending = host.snapshot().pendingEvent;
  if (!pending) return;
  const choices = pending.arrival
    ? [pending.arrival.canAdmit ? 'admit' : 'quarantine']
    : pending.choices.map(({ id }) => id);
  let error;
  for (const choiceId of choices) {
    try {
      host.command({ type: 'event-choose', occurrenceId: pending.occurrenceId, choiceId });
      return;
    } catch (failure) {
      error = failure;
    }
  }
  throw error || new Error(`No available choice for ${pending.eventId}`);
}

function playDay() {
  upgradeStations();
  staffStations();
  let current = host.snapshot();
  if (current.generator.condition === 0) {
    stock(current.generator.repairResource, current.generator.repairCost, 'scavenge-sweep');
    host.command({ type: 'repair-generator', expectedTick: current.tick });
    current = host.snapshot();
  }
  if (current.supplies.powerDispatch.reason === 'insufficient-fuel') {
    play('power-balance');
    current = host.snapshot();
  }
  host.command({ type: 'advance', ticks: DAY_TICKS - current.tick % DAY_TICKS });
  resolveIncident();
  current = host.snapshot();
  const capacity = Math.min(...current.supplies.stations.map(({ slots, output }) => slots * output));
  const option = current.recruitment.options.filter(({ available, groupSize }) =>
    available && current.supplies.upkeep + groupSize <= capacity).at(-1);
  if (option) {
    host.command({
      type: 'invite-travelers', expectedBunkerId: current.recruitment.bunkerId, groupSize: option.groupSize,
    });
    resolveIncident();
  }
  return host.snapshot();
}

const checkpoint = process.argv[2];
prepareBunker();
for (let day = 1; day <= 40; day += 1) {
  const current = playDay();
  const living = current.work.residents.length;
  const { food, water, fuel } = current.materials;
  console.log(JSON.stringify({ day, tick: current.tick, living, food, water, fuel }));
  if (living === TARGET) {
    if (checkpoint) writeFileSync(checkpoint, host.saveCheckpoint(), { flag: 'wx' });
    console.log(JSON.stringify({ reached: TARGET, stateHash: current.stateHash, minigames, inputCount, checkpoint }));
    process.exit(0);
  }
}
throw new Error(`The bunker did not reach ${TARGET} living residents within 40 days.`);
