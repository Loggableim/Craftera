'use strict';

/**
 * In-memory Last 100 desktop sidecar session.
 * Starts from Slice A + intro host APIs, keeps a live kernel, and projects
 * HUD / overlay snapshots for Godot. Desktop demo only — not a finished game.
 */

const { runSliceAScenario, acceptCrew, replay } = require('../index');
const { runIntroFlow } = require('../intro');
const { applyMinigameResult } = require('../minigames');
const { advanceWithDayCycle } = require('../dayCycle');
const { projectHostReport } = require('../../presentation');
const {
  readChipValues,
  diffChipValues,
  formatPlayLoopFeedback,
} = require('./playLoopFeedback');
const time = require('../../content/time.json');

const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const DEFAULT_DIFFICULTY = 'standard';

class SidecarSessionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SidecarSessionError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new SidecarSessionError(code, message);
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.prototype.hasOwnProperty.call(slot, resource)) return 0;
  return slot[resource];
}

function readKernelStocks(kernel, stockId) {
  const state = kernel.exportState();
  return {
    food: stockOf(state, stockId, 'food'),
    water: stockOf(state, stockId, 'water'),
    oxygen: stockOf(state, stockId, 'oxygen'),
    power: stockOf(state, stockId, 'power'),
    gold: stockOf(state, stockId, 'gold'),
  };
}

function crewDocFromIntro(intro) {
  return {
    bridge: 'sidecar',
    playable: true,
    playableScope: 'desktop-sidecar',
    completeGame: false,
    androidSidecar: false,
    godotCallsNode: true,
    live: true,
    seed: intro.seed,
    templateId: intro.crew.templateId,
    ok: intro.crew.ok === true,
    pointsRemaining: intro.crew.remainingPoints,
    crewSize: intro.crew.size,
    members: intro.crew.members,
    note: 'Desktop sidecar crew accept. Android cannot run this sidecar.',
  };
}

function buildKernel(scenario) {
  return replay(scenario.seed, scenario.batches);
}

/**
 * @param {{seed?: number|string, templateId?: string, difficultyId?: string}} [options]
 */
function createSidecarSession(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const templateId = opts.templateId || DEFAULT_TEMPLATE;
  const difficultyId = opts.difficultyId || DEFAULT_DIFFICULTY;

  let scenario = runSliceAScenario({ seed, templateId, difficultyId });
  let kernel = buildKernel(scenario);
  let intro = runIntroFlow({ seed, templateId });
  let paused = true;
  let lastMinigame = null;
  let commandCount = 0;

  function syncResourcesFromKernel() {
    const stocks = readKernelStocks(kernel, scenario.stockId);
    const state = kernel.exportState();
    const bag = state.inventories[scenario.stockId] || {};
    scenario.resources = {
      food: stocks.food,
      water: stocks.water,
      oxygen: stocks.oxygen,
      power: stocks.power,
    };
    // Surface minigame bonus stocks the HUD projector knows how to copy.
    const bonusKeys = Object.keys(bag);
    for (let i = 0; i < bonusKeys.length; i += 1) {
      const name = bonusKeys[i];
      if (name === 'gold' || Object.prototype.hasOwnProperty.call(scenario.resources, name)) continue;
      scenario.resources[name] = bag[name];
    }
    scenario.gold = {
      starting: scenario.gold.starting,
      spent: scenario.gold.spent,
      remaining: stocks.gold,
      kernel: stocks.gold,
      salaryDebits: scenario.gold.salaryDebits,
    };
    scenario.tick = kernel.tick;
    scenario.stateHash = kernel.stateHash();
  }

  function snapshot() {
    syncResourcesFromKernel();
    const projected = projectHostReport(scenario);
    const overlay = projected.overlay && projected.overlay.snapshot
      ? projected.overlay.snapshot
      : { edges: [] };
    return {
      ok: true,
      bridge: 'sidecar',
      playable: true,
      playableScope: 'desktop-sidecar',
      completeGame: false,
      androidSidecar: false,
      godotCallsNode: true,
      live: true,
      paused,
      seed: scenario.seed,
      tick: kernel.tick,
      stateHash: kernel.stateHash(),
      templateId: scenario.crew.templateId,
      difficultyId: scenario.difficultyId,
      commandCount,
      note: 'Desktop sidecar demo. Pause/Advance talk to Node on localhost. Android cannot run this. Not a finished bunker.',
      hud: projected.hud.snapshot,
      overlay,
      crew: crewDocFromIntro(intro),
      lastMinigame,
      features: scenario.features,
    };
  }

  function ensureTicks(ticks) {
    if (ticks === undefined || ticks === null) return 1;
    if (!Number.isInteger(ticks) || ticks < 1 || ticks > 24) {
      fail('invalid-ticks', 'ticks must be an integer from 1 to 24');
    }
    return ticks;
  }

  function ensureResource(resource) {
    const state = kernel.exportState();
    if (state.resources && Object.prototype.hasOwnProperty.call(state.resources, resource)) {
      return;
    }
    kernel.apply([{
      type: 'define-resource',
      payload: { name: resource, unit: 'count' },
    }]);
  }

  function produceStock(resource, amount) {
    if (!Number.isInteger(amount) || amount <= 0) return;
    ensureResource(resource);
    kernel.apply([{
      type: 'produce',
      payload: { id: scenario.stockId, resource, amount },
    }]);
  }

  function chipBagFromKernel() {
    const stocks = readKernelStocks(kernel, scenario.stockId);
    return readChipValues({
      resources: {
        food: stocks.food,
        water: stocks.water,
        oxygen: stocks.oxygen,
        power: stocks.power,
        gold: stocks.gold,
      },
    });
  }

  function handleAdvance(body) {
    if (paused) {
      fail('paused', 'session is paused; resume or unpause before advancing');
    }
    const ticks = ensureTicks(body.ticks);
    const chipsBefore = chipBagFromKernel();
    const stepped = advanceWithDayCycle(kernel, {
      ticks,
      stockId: scenario.stockId,
      ticksPerDay: time.ticksPerDay,
    });
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    commandCount += 1;
    return {
      advanced: ticks,
      daysApplied: stepped.daysApplied,
      foodConsumed: stepped.foodConsumed,
      waterConsumed: stepped.waterConsumed,
      aged: stepped.aged,
      struck: stepped.struck,
      shortages: stepped.shortages,
      chipDeltas,
    };
  }

  function handleAcceptCrew(body) {
    const nextTemplate = typeof body.templateId === 'string' && body.templateId
      ? body.templateId
      : templateId;
    const accepted = acceptCrew(nextTemplate);
    if (accepted.ok !== true) {
      fail('crew-rejected', 'founding crew accept failed');
    }
    intro = runIntroFlow({ seed: scenario.seed, templateId: nextTemplate });
    scenario = runSliceAScenario({
      seed: scenario.seed,
      templateId: nextTemplate,
      difficultyId: scenario.difficultyId,
    });
    kernel = buildKernel(scenario);
    paused = true;
    lastMinigame = null;
    return {
      accepted: true,
      templateId: nextTemplate,
      crewSize: accepted.size,
      pointsRemaining: accepted.remainingPoints,
    };
  }

  function handleMinigame(body) {
    const result = body.result && typeof body.result === 'object'
      ? body.result
      : {
        minigameId: body.minigameId || 'minigame.scavenge',
        score: body.score === undefined ? 50 : body.score,
      };
    const stocks = readKernelStocks(kernel, scenario.stockId);
    const applied = applyMinigameResult({
      ledger: { gold: stocks.gold },
      resources: {
        food: stocks.food,
        water: stocks.water,
        oxygen: stocks.oxygen,
        power: stocks.power,
      },
      result,
      run: {
        schemaVersion: 1,
        seed: scenario.seed,
        ticksSurvived: kernel.tick,
        dayLengthTicks: 24,
      },
    });
    const granted = applied.rewards || {};
    const resourceKeys = Object.keys(granted);
    for (let i = 0; i < resourceKeys.length; i += 1) {
      const name = resourceKeys[i];
      if (name === 'gold') continue;
      produceStock(name, granted[name]);
    }
    if (Number.isInteger(granted.gold) && granted.gold > 0) {
      produceStock('gold', granted.gold);
    }
    lastMinigame = {
      minigameId: applied.minigameId,
      score: applied.score,
      rewards: granted,
      leaderboardSafe: applied.leaderboardSafe === true,
    };
    return lastMinigame;
  }

  function command(raw) {
    const body = raw && typeof raw === 'object' ? raw : {};
    const type = typeof body.type === 'string' ? body.type.trim() : '';
    if (!type) fail('missing-type', 'command.type is required');

    let detail = null;
    switch (type) {
      case 'advance':
      case 'advance-tick':
        detail = handleAdvance(body);
        break;
      case 'pause':
        paused = true;
        detail = { paused: true };
        break;
      case 'resume':
      case 'unpause':
        paused = false;
        detail = { paused: false };
        break;
      case 'accept-crew':
      case 'accept_crew':
        detail = handleAcceptCrew(body);
        break;
      case 'minigame-reward':
      case 'apply-minigame':
      case 'minigame':
        detail = handleMinigame(body);
        break;
      case 'reset':
        scenario = runSliceAScenario({ seed, templateId, difficultyId });
        kernel = buildKernel(scenario);
        intro = runIntroFlow({ seed, templateId });
        paused = true;
        lastMinigame = null;
        detail = { reset: true };
        break;
      default:
        fail('unknown-command', `unknown command ${type}`);
    }
    commandCount += 1;
    const snap = snapshot();
    snap.command = { type, ok: true, detail };
    if (detail && detail.chipDeltas && typeof detail.chipDeltas === 'object') {
      snap.chipDeltas = detail.chipDeltas;
    }
    // Preformatted bridge fragment for Godot; safe if detail is partial.
    snap.feedback = formatPlayLoopFeedback(snap.command, {
      tick: snap.tick,
      chipDeltas: snap.chipDeltas,
    });
    return snap;
  }

  return {
    playable: true,
    playableScope: 'desktop-sidecar',
    completeGame: false,
    androidSidecar: false,
    snapshot,
    command,
    get paused() {
      return paused;
    },
    get tick() {
      return kernel.tick;
    },
  };
}

module.exports = {
  SidecarSessionError,
  createSidecarSession,
};
