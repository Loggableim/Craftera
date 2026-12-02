'use strict';

/**
 * Headless clock soak for The Last 100.
 *
 * Replays runSliceAScenario, then advances the kernel in content-day
 * chunks. Slice A may debit food, water, oxygen, or power once.
 * Further advance commands only record tick-advanced. They do not keep
 * consuming, move needs or health, or age lives. This is not the
 * 365-day acceptance gate and not a Godot session.
 */

const { runSliceAScenario } = require('../host');
const { loadKernel, replay } = require('../../../simulation/kernel');
const time = require('../content/time.json');

const TICKS_PER_DAY = time.ticksPerDay;
const CI_EXTRA_TICKS = 72;
const CI_UPPER_EXTRA_TICKS = 168;
const CI_SEEDS = Object.freeze([1, 2, 7]);
const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const MAX_SEEDS = 32;
const MAX_EXTRA_TICKS = TICKS_PER_DAY * 365;

class SoakError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SoakError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new SoakError(code, message);
}

function extraBatches(extraTicks) {
  const batches = [];
  let left = extraTicks;
  while (left > 0) {
    const step = left > TICKS_PER_DAY ? TICKS_PER_DAY : left;
    batches.push([{ type: 'advance', payload: { ticks: step } }]);
    left -= step;
  }
  return batches;
}

function applyBatches(kernel, batches) {
  for (let i = 0; i < batches.length; i += 1) {
    kernel.apply(batches[i]);
  }
}

function worldSlice(state) {
  return {
    entities: state.entities,
    inventories: state.inventories,
    needs: state.needs,
    health: state.health,
    lives: state.lives,
    proficiency: state.proficiency,
    rng: state.rng,
  };
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sameWorld(left, right) {
  return sameJson(left.entities, right.entities)
    && sameJson(left.inventories, right.inventories)
    && sameJson(left.needs, right.needs)
    && sameJson(left.health, right.health)
    && sameJson(left.lives, right.lives)
    && sameJson(left.proficiency, right.proficiency)
    && sameJson(left.rng, right.rng);
}

function normalizeTicks(extraTicks) {
  if (!Number.isSafeInteger(extraTicks) || extraTicks < 1 || extraTicks > MAX_EXTRA_TICKS) {
    fail('invalid-options', `extraTicks must be an integer from 1 to ${MAX_EXTRA_TICKS}`);
  }
  return extraTicks;
}

function normalizeSeeds(seeds) {
  if (!Array.isArray(seeds) || seeds.length < 1 || seeds.length > MAX_SEEDS) {
    fail('invalid-options', `seeds must be an array of 1 to ${MAX_SEEDS} seeds`);
  }
  const out = [];
  for (let i = 0; i < seeds.length; i += 1) {
    const seed = seeds[i];
    if (typeof seed === 'number') {
      if (!Number.isSafeInteger(seed)) {
        fail('invalid-options', 'a numeric seed must be a safe integer');
      }
      out.push(seed);
    } else if (typeof seed === 'string' && seed.length > 0 && seed.length <= 1024) {
      out.push(seed);
    } else {
      fail('invalid-options', 'a seed must be a safe integer or a non-empty string');
    }
  }
  return out;
}

function seedKey(seed) {
  return `${typeof seed}:${String(seed)}`;
}

function play(spec) {
  const scenario = runSliceAScenario({
    seed: spec.seed,
    templateId: spec.templateId,
    difficultyId: spec.difficultyId,
  });
  const tail = extraBatches(spec.extraTicks);
  const kernel = replay(scenario.seed, scenario.batches);
  if (kernel.stateHash() !== scenario.stateHash || kernel.tick !== scenario.tick) {
    fail('replay-drift', `seed ${seedKey(spec.seed)} replay does not match the host`);
  }
  const opened = kernel.exportState();
  const stock = opened.inventories[scenario.stockId];
  if (!stock || !Object.hasOwn(stock, 'gold')) {
    fail('stock-drift', 'Slice A stock has no Gold');
  }
  const frozen = worldSlice(opened);
  const journalAtOpen = opened.journal.length;
  const residentLives = Object.keys(opened.lives).length;
  let midTick = null;
  let finished = kernel;
  if (spec.saveLoad) {
    const mid = Math.floor(tail.length / 2);
    applyBatches(kernel, tail.slice(0, mid));
    midTick = kernel.tick;
    const loaded = loadKernel(kernel.save());
    if (loaded.stateHash() !== kernel.stateHash() || loaded.tick !== kernel.tick) {
      fail('save-drift', 'mid-run load does not match the live kernel');
    }
    const fromJson = loadKernel(kernel.saveJson());
    if (fromJson.stateHash() !== kernel.stateHash()) {
      fail('save-drift', 'mid-run JSON load does not match the live kernel');
    }
    applyBatches(loaded, tail.slice(mid));
    finished = loaded;
  } else {
    applyBatches(kernel, tail);
  }
  if (finished.tick !== scenario.tick + spec.extraTicks) {
    fail('tick-drift', 'final tick is not the scenario tick plus the extra ticks');
  }
  const state = finished.exportState();
  if (state.journal.length !== journalAtOpen + tail.length) {
    fail('tick-drift', 'each advance batch must append one journal event');
  }
  if (!sameWorld(frozen, worldSlice(state))) {
    fail('clock-mutated-world', 'advance changed stock, lives, needs, health, skills, entities, or rng');
  }
  if (spec.saveLoad && tail.length >= 2) {
    if (!(midTick > scenario.tick && midTick < finished.tick)) {
      fail('save-drift', 'save/load was not between the start and the end of the extra clock');
    }
  }
  const stateHash = finished.stateHash();
  if (!/^[0-9a-f]{64}$/.test(stateHash)) {
    fail('hash-unstable', 'stateHash is not a sha256 digest');
  }
  const remaining = scenario.supplies && scenario.supplies.remaining;
  return {
    seed: scenario.seed,
    scenarioTick: scenario.tick,
    extraTicks: spec.extraTicks,
    midTick,
    tick: finished.tick,
    stateHash,
    crewSize: scenario.crew.size,
    residentLives,
    gold: stock.gold,
    supplyStocksSimulated: scenario.supplyStocksSimulated === true,
    extraClockMovedWorld: false,
    supplies: remaining ? {
      food: remaining.food,
      water: remaining.water,
      oxygen: remaining.oxygen,
      power: remaining.power,
    } : null,
  };
}

function soakSeed(spec) {
  const started = Date.now();
  const saved = play(spec);
  const continuous = play({
    seed: spec.seed,
    extraTicks: spec.extraTicks,
    templateId: spec.templateId,
    difficultyId: spec.difficultyId,
    saveLoad: false,
  });
  if (saved.stateHash !== continuous.stateHash || saved.tick !== continuous.tick) {
    fail('hash-unstable', `seed ${seedKey(spec.seed)} diverged across repeats`);
  }
  if (saved.gold !== continuous.gold || saved.crewSize !== continuous.crewSize) {
    fail('hash-unstable', `seed ${seedKey(spec.seed)} outcomes diverged across repeats`);
  }
  return {
    seed: saved.seed,
    stateHash: saved.stateHash,
    scenarioTick: saved.scenarioTick,
    extraTicks: saved.extraTicks,
    midTick: saved.midTick,
    tick: saved.tick,
    crewSize: saved.crewSize,
    residentLives: saved.residentLives,
    gold: saved.gold,
    supplyStocksSimulated: saved.supplyStocksSimulated,
    extraClockMovedWorld: saved.extraClockMovedWorld,
    supplies: saved.supplies,
    repeats: 2,
    saveLoadMatched: spec.saveLoad === true,
    elapsedMs: Date.now() - started,
  };
}

function distinctSeeds(seeds) {
  const seen = Object.create(null);
  for (let i = 0; i < seeds.length; i += 1) {
    const key = seedKey(seeds[i]);
    if (seen[key]) return false;
    seen[key] = true;
  }
  return true;
}

function limits(extraTicks, seeds, scenarioSupplyStocksSimulated) {
  return {
    godot: false,
    playable: false,
    scenarioSupplyStocksSimulated,
    extraClockMovesSupplies: false,
    needsAndHealthMoveOnAdvance: false,
    residentsAged: false,
    crewIsTemplateNotCapacity: true,
    acceptanceSeeds: 20,
    acceptanceDailyTicks: 365,
    ranSeeds: seeds.length,
    ranExtraHourTicks: extraTicks,
    meetsAcceptanceGate: false,
    maxExtraTicks: MAX_EXTRA_TICKS,
    maxSeeds: MAX_SEEDS,
    note: 'Same-seed stateHash stability of Slice A plus an empty clock. Slice A may debit supplies once. Further advance commands do not keep consuming, do not move needs or health, and do not age lives. Not 100 residents, not 365 daily survival ticks, not Godot.',
  };
}

/**
 * @param {{extraTicks?: number, seeds?: Array<number|string>, templateId?: string, difficultyId?: string, saveLoad?: boolean}} [options]
 */
function soak(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const extraTicks = normalizeTicks(opts.extraTicks === undefined ? CI_EXTRA_TICKS : opts.extraTicks);
  const seeds = normalizeSeeds(opts.seeds === undefined ? CI_SEEDS.slice() : opts.seeds);
  const templateId = typeof opts.templateId === 'string' && opts.templateId ? opts.templateId : DEFAULT_TEMPLATE;
  const difficultyId = typeof opts.difficultyId === 'string' && opts.difficultyId ? opts.difficultyId : 'standard';
  const saveLoad = opts.saveLoad !== false;
  const started = Date.now();
  const results = [];
  for (let i = 0; i < seeds.length; i += 1) {
    results.push(soakSeed({
      seed: seeds[i],
      extraTicks,
      templateId,
      difficultyId,
      saveLoad,
    }));
  }
  if (distinctSeeds(seeds)) {
    const seen = Object.create(null);
    for (let i = 0; i < results.length; i += 1) {
      const hash = results[i].stateHash;
      if (seen[hash]) {
        fail('hash-collision', 'different seeds produced the same stateHash');
      }
      seen[hash] = true;
    }
  }
  let scenarioSupplyStocksSimulated = results[0].supplyStocksSimulated;
  for (let i = 1; i < results.length; i += 1) {
    if (results[i].supplyStocksSimulated !== scenarioSupplyStocksSimulated) {
      scenarioSupplyStocksSimulated = null;
      break;
    }
  }
  return {
    ok: true,
    threw: false,
    extraTicks,
    chunkTicks: TICKS_PER_DAY,
    seeds,
    templateId,
    difficultyId,
    saveLoad,
    elapsedMs: Date.now() - started,
    results,
    limits: limits(extraTicks, seeds, scenarioSupplyStocksSimulated),
  };
}

module.exports = {
  SoakError,
  TICKS_PER_DAY,
  CI_EXTRA_TICKS,
  CI_UPPER_EXTRA_TICKS,
  CI_SEEDS,
  MAX_EXTRA_TICKS,
  MAX_SEEDS,
  soak,
};
