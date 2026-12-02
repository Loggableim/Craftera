'use strict';

/**
 * In-memory Last 100 desktop sidecar session.
 * Starts from Slice A + intro host APIs, keeps a live kernel, and projects
 * HUD / overlay snapshots for Godot. Desktop demo only — not a finished game.
 *
 * Also keeps an event journal (flags / attraction / morale / delayed
 * consequences). Tags stay host-side — appliedToKernel false.
 */

const fs = require('node:fs');
const path = require('node:path');
const { runSliceAScenario, acceptCrew, replay } = require('../index');
const { runIntroFlow } = require('../intro');
const { applyMinigameResult } = require('../minigames');
const { advanceWithDayCycle } = require('../dayCycle');
const { projectHostReport } = require('../../presentation');
const { createEventRules, EventError } = require('../../rules/events');
const eventsTable = require('../../content/events.json');
const {
  readChipValues,
  diffChipValues,
  formatPlayLoopFeedback,
} = require('./playLoopFeedback');
const time = require('../../content/time.json');

const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const DEFAULT_DIFFICULTY = 'standard';
/** Low rate: chance to draw when an Advance crosses a day and nothing is pending. */
const DEFAULT_EVENT_DRAW_CHANCE = 0.08;
const LIVE_EVENT_PATH = path.join(
  __dirname,
  '..',
  '..',
  'godot',
  'data',
  'live',
  'pending_event.json',
);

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

function journalSeedFrom(seed) {
  return `sidecar-${String(seed)}`;
}

function chanceUnit(seedText, tick) {
  const text = `${seedText}:${tick}:event-chance`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

function writePendingEventFile(payload) {
  try {
    fs.mkdirSync(path.dirname(LIVE_EVENT_PATH), { recursive: true });
    if (payload == null) {
      if (fs.existsSync(LIVE_EVENT_PATH)) fs.unlinkSync(LIVE_EVENT_PATH);
      return;
    }
    fs.writeFileSync(LIVE_EVENT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  } catch (_err) {
    // Live export is best-effort for Godot; commands still succeed.
  }
}

/**
 * @param {{seed?: number|string, templateId?: string, difficultyId?: string, eventDrawChance?: number, writeLiveEvent?: boolean}} [options]
 */
function createSidecarSession(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const templateId = opts.templateId || DEFAULT_TEMPLATE;
  const difficultyId = opts.difficultyId || DEFAULT_DIFFICULTY;
  const eventDrawChance = typeof opts.eventDrawChance === 'number' && Number.isFinite(opts.eventDrawChance)
    ? Math.max(0, Math.min(1, opts.eventDrawChance))
    : DEFAULT_EVENT_DRAW_CHANCE;
  const writeLiveEvent = opts.writeLiveEvent !== false;

  const eventRules = createEventRules(eventsTable);

  let scenario = runSliceAScenario({ seed, templateId, difficultyId });
  let kernel = buildKernel(scenario);
  let intro = runIntroFlow({ seed, templateId });
  let paused = true;
  let lastMinigame = null;
  let commandCount = 0;
  let eventJournal = eventRules.createJournal({ seed: journalSeedFrom(seed) });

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

  function runEvents(fn) {
    try {
      return fn();
    } catch (err) {
      if (err instanceof EventError) {
        fail(err.code || 'event-error', err.message);
      }
      throw err;
    }
  }

  function buildPendingEventPayload() {
    if (!eventJournal.pending || eventJournal.pending.length === 0) return null;
    const row = eventJournal.pending[0];
    const event = eventRules.eventOf(row.eventId);
    return {
      occurrenceId: row.occurrenceId,
      eventId: event.id,
      title: event.title,
      prompt: event.prompt,
      severity: event.severity,
      polarity: event.polarity,
      appliedToKernel: false,
      note: 'Sidecar pending incident for Godot. Choice tags update the event journal only — appliedToKernel false.',
      choices: event.choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        hint: choice.hint,
        immediateTags: choice.immediate.tags.slice(),
        delayed: choice.delayed.map((beat) => ({
          afterDays: beat.afterDays,
          tags: beat.tags.slice(),
        })),
      })),
    };
  }

  function journalView() {
    return {
      day: eventJournal.day,
      attraction: eventJournal.attraction,
      morale: eventJournal.morale,
      flags: { ...eventJournal.flags },
      pendingCount: eventJournal.pending.length,
      pendingConsequenceCount: eventJournal.pendingConsequences.length,
      drawCount: eventJournal.drawCount,
      resolvedCount: eventJournal.resolved.length,
      appliedToKernel: false,
    };
  }

  function persistPendingEvent() {
    const payload = buildPendingEventPayload();
    if (writeLiveEvent) writePendingEventFile(payload);
    return payload;
  }

  function resetEventJournal() {
    eventJournal = eventRules.createJournal({ seed: journalSeedFrom(scenario.seed) });
    if (writeLiveEvent) writePendingEventFile(null);
  }

  function snapshot() {
    syncResourcesFromKernel();
    const projected = projectHostReport(scenario);
    const overlay = projected.overlay && projected.overlay.snapshot
      ? projected.overlay.snapshot
      : { edges: [] };
    const pendingEvent = buildPendingEventPayload();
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
      pendingEvent,
      eventJournal: journalView(),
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

  function maybeChanceDraw(force) {
    if (eventJournal.pending.length > 0) return null;
    if (force !== true) {
      const roll = chanceUnit(eventJournal.seed || journalSeedFrom(scenario.seed), kernel.tick);
      if (roll >= eventDrawChance) return null;
    }
    eventJournal = runEvents(() => eventRules.draw(eventJournal));
    return persistPendingEvent();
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

    let eventDay = null;
    let chanceDrawn = null;
    if (stepped.daysApplied > 0) {
      eventDay = runEvents(() => eventRules.advanceDay(eventJournal, stepped.daysApplied));
      eventJournal = eventDay;
      const forceDraw = body.drawEvent === true;
      const skipDraw = body.drawEvent === false;
      if (!skipDraw) {
        chanceDrawn = maybeChanceDraw(forceDraw);
      }
    } else if (body.drawEvent === true) {
      chanceDrawn = maybeChanceDraw(true);
    }

    return {
      advanced: ticks,
      daysApplied: stepped.daysApplied,
      foodConsumed: stepped.foodConsumed,
      waterConsumed: stepped.waterConsumed,
      aged: stepped.aged,
      struck: stepped.struck,
      shortages: stepped.shortages,
      chipDeltas,
      eventDay: eventDay
        ? {
          day: eventDay.day,
          fired: eventDay.events[0] && eventDay.events[0].fired
            ? eventDay.events[0].fired
            : [],
          appliedToKernel: false,
        }
        : null,
      chanceDrawn: chanceDrawn != null,
      pendingEvent: buildPendingEventPayload(),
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
    resetEventJournal();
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
    const chipsBefore = chipBagFromKernel();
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
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    lastMinigame = {
      minigameId: applied.minigameId,
      score: applied.score,
      rewards: granted,
      leaderboardSafe: applied.leaderboardSafe === true,
      // Host produced stocks into the live kernel bag — desktop authority path.
      appliedToKernel: true,
      chipDeltas,
    };
    return lastMinigame;
  }

  function handleEventDraw(body) {
    if (typeof body.eventId === 'string' && body.eventId.trim()) {
      eventJournal = runEvents(() => eventRules.schedule(eventJournal, body.eventId.trim()));
    } else {
      eventJournal = runEvents(() => eventRules.draw(eventJournal));
    }
    const pendingEvent = persistPendingEvent();
    return {
      drawn: true,
      pendingEvent,
      eventJournal: journalView(),
      appliedToKernel: false,
    };
  }

  function handleEventChoose(body) {
    const choiceId = typeof body.choiceId === 'string' ? body.choiceId.trim() : '';
    if (!choiceId) fail('missing-choice', 'choiceId is required');
    const id = typeof body.occurrenceId === 'string' && body.occurrenceId.trim()
      ? body.occurrenceId.trim()
      : (typeof body.eventId === 'string' && body.eventId.trim()
        ? body.eventId.trim()
        : '');
    if (!id) fail('missing-event', 'occurrenceId or eventId is required');
    eventJournal = runEvents(() => eventRules.resolveChoice(eventJournal, id, choiceId));
    const pendingEvent = persistPendingEvent();
    const resolved = eventJournal.resolved[eventJournal.resolved.length - 1] || null;
    return {
      chosen: true,
      choiceId,
      resolved,
      pendingConsequences: eventJournal.pendingConsequences.slice(),
      pendingEvent,
      eventJournal: journalView(),
      appliedToKernel: false,
    };
  }

  function handleEventAdvanceDay(body) {
    const days = body.days === undefined ? 1 : body.days;
    if (!Number.isInteger(days) || days < 1) {
      fail('invalid-days', 'days must be a positive integer');
    }
    eventJournal = runEvents(() => eventRules.advanceDay(eventJournal, days));
    const fired = eventJournal.events[0] && Array.isArray(eventJournal.events[0].fired)
      ? eventJournal.events[0].fired
      : [];
    return {
      days,
      day: eventJournal.day,
      fired,
      pendingConsequences: eventJournal.pendingConsequences.slice(),
      pendingEvent: buildPendingEventPayload(),
      eventJournal: journalView(),
      appliedToKernel: false,
    };
  }

  function normalizeCommand(raw) {
    const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const nested = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? body.payload
      : null;
    // Accept flat Godot bodies and nested { type, payload } clients.
    // Top-level fields win over payload so explicit overrides stay authoritative.
    const merged = nested ? { ...nested, ...body } : { ...body };
    delete merged.payload;
    return merged;
  }

  function command(raw) {
    const body = normalizeCommand(raw);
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
      case 'event-draw':
      case 'event_draw':
        detail = handleEventDraw(body);
        break;
      case 'event-choose':
      case 'event_choose':
        detail = handleEventChoose(body);
        break;
      case 'event-advance-day':
      case 'event_advance_day':
        detail = handleEventAdvanceDay(body);
        break;
      case 'reset':
        scenario = runSliceAScenario({ seed, templateId, difficultyId });
        kernel = buildKernel(scenario);
        intro = runIntroFlow({ seed, templateId });
        paused = true;
        lastMinigame = null;
        resetEventJournal();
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
    if (detail && detail.appliedToKernel === true) {
      snap.appliedToKernel = true;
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
    pendingEventPayload: buildPendingEventPayload,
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
  LIVE_EVENT_PATH,
  DEFAULT_EVENT_DRAW_CHANCE,
};
