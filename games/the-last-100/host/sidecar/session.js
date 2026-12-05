'use strict';

/**
 * In-memory Last 100 desktop sidecar session.
 * Starts from Slice A + intro host APIs, keeps a live kernel, and projects
 * HUD / overlay snapshots for Godot. Desktop demo only — not a finished game.
 *
 * Also keeps an event journal (flags / attraction / morale / delayed
 * consequences). Desktop event-choose and expand-spend write the live kernel
 * (appliedToKernel true), matching minigame-reward.
 */

const fs = require('node:fs');
const path = require('node:path');
const { runSliceAScenario, acceptCrew, replay, loadKernel } = require('../index');
const { runIntroFlow } = require('../intro');
const {
  createCouncil,
  CouncilError,
  SAVE_FORMAT,
  savePathFor,
} = require('./council');
const { applyMinigameResult } = require('../minigames');
const { advanceWithDayCycle } = require('../dayCycle');
const { projectHostReport } = require('../../presentation');
const { createEventRules, EventError } = require('../../rules/events');
const { createConstructionRules, ConstructionError } = require('../../rules/construction');
const { createSpeedRules, SpeedError } = require('../../rules/speed');
const { createLocalSurvivalRecords } = require('../../../../platform/records/localSurvivalRecords');
const { createLocalEntitlements } = require('../../../../platform/entitlements/localEntitlements');
const manifest = require('../../content/manifest.json');
const eventsTable = require('../../content/events.json');
const roomsTable = require('../../content/rooms.json');
const resourcesTable = require('../../content/resources.json');
const skills = require('../../content/skills.json');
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
/** Expandable bays Godot Expand can spend into (matches expand_bay.gd). */
const EXPANDABLE_ROOM_IDS = Object.freeze([
  'room.storage',
  'room.workshop',
  'room.canteen',
  'room.hydroponics',
  'room.clinic',
  'room.security',
]);
const COUNCIL_COMMANDS = Object.freeze([
  'trade-offer',
  'trade-generate',
  'trade-accept',
  'trade-reject',
  'refugee-arrive',
  'refugee-admit',
  'refugee-deny',
  'refugee-decide',
  'defense-status',
  'defense-alert',
  'defense-raid',
  'defense-repair',
]);
/**
 * Kernel inventory keys exposed on snapshot.materials for Godot loot inventory sync.
 * Matches Last100RunState.MATERIAL_KEYS plus medicine (ruin-crawl host grant).
 */
const MATERIAL_BAG_KEYS = Object.freeze([
  'metal',
  'wood',
  'sand',
  'construction-material',
  'spare-parts',
  'food',
  'fuel',
  'ammunition',
  'electronics',
  'gold',
  'medicine',
]);
/**
 * Incident choice tags → kernel stock deltas (1 unit). Soft-consumes when thin.
 * Journal flags / attraction / morale still come from rules/events.
 */
const EVENT_TAG_STOCK_DELTAS = Object.freeze({
  'gold-spend': Object.freeze({ gold: -1 }),
  'food-spend': Object.freeze({ food: -1 }),
  'water-loss': Object.freeze({ water: -1 }),
  'water-stabilize': Object.freeze({ water: 1 }),
  'scrap-gain': Object.freeze({ 'spare-parts': 1 }),
  'scrap-loss': Object.freeze({ 'spare-parts': -1 }),
  'spare-parts-spend': Object.freeze({ 'spare-parts': -1 }),
  'ammunition-spend': Object.freeze({ ammunition: -1 }),
});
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

/**
 * Full kernel inventory bag for Godot loot inventory / Expand sync.
 * HUD chips stay food/water/power/air/gold; materials carries minigame loot stocks.
 * @param {object} kernel
 * @param {string} stockId
 * @returns {Record<string, number>}
 */
function readMaterialsBagFromKernel(kernel, stockId) {
  const state = kernel.exportState();
  const slot = state.inventories[stockId] && typeof state.inventories[stockId] === 'object'
    ? state.inventories[stockId]
    : {};
  const bag = {};
  for (let i = 0; i < MATERIAL_BAG_KEYS.length; i += 1) {
    const name = MATERIAL_BAG_KEYS[i];
    const amount = Object.prototype.hasOwnProperty.call(slot, name) ? slot[name] : 0;
    bag[name] = Number.isFinite(amount) ? amount : 0;
  }
  // Surface any extra host-produced stocks (unknown keys stay visible to inventory).
  const extraKeys = Object.keys(slot);
  for (let i = 0; i < extraKeys.length; i += 1) {
    const name = extraKeys[i];
    if (Object.prototype.hasOwnProperty.call(bag, name)) continue;
    const amount = slot[name];
    if (!Number.isFinite(amount)) continue;
    bag[name] = amount;
  }
  return bag;
}

/**
 * Prefer sealed roster residents/members from Godot Accept crew.
 * Looks ignore presentation-only tone fields; founding-crew rules only need archetype.
 * @param {object} body
 * @returns {{residents?: object[], members?: object[]}|null}
 */
function readAcceptCrewSelection(body) {
  if (!body || typeof body !== 'object') return null;
  if (Array.isArray(body.residents) && body.residents.length > 0) {
    const residents = [];
    for (let i = 0; i < body.residents.length; i += 1) {
      const row = body.residents[i];
      if (!row || typeof row !== 'object') continue;
      const archetype = typeof row.archetype === 'string' ? row.archetype.trim() : '';
      if (!archetype) continue;
      residents.push({
        archetype,
        displayName: typeof row.displayName === 'string' ? row.displayName : undefined,
        id: typeof row.id === 'string' ? row.id : undefined,
        roleTag: typeof row.roleTag === 'string' ? row.roleTag : undefined,
      });
    }
    if (residents.length > 0) return { residents };
  }
  if (Array.isArray(body.members) && body.members.length > 0) {
    return { members: body.members };
  }
  return null;
}

function selectionCanTeach(accepted) {
  if (!accepted || !Array.isArray(accepted.residents) || accepted.residents.length < 2) {
    return false;
  }
  let hasExpert = false;
  let hasNonExpert = false;
  for (let i = 0; i < accepted.residents.length; i += 1) {
    const row = accepted.residents[i];
    if (!row || typeof row.archetype !== 'string') continue;
    if (row.archetype === 'expert') hasExpert = true;
    else hasNonExpert = true;
  }
  return hasExpert && hasNonExpert;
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

/**
 * Wrap the kernel so every live command batch is kept for a local replay
 * record. Scenario initialization is already stored in scenario.batches.
 */
function makeLoggedKernel(realKernel, initialLog) {
  const log = Array.isArray(initialLog) ? initialLog.slice() : [];
  const kernel = {
    get tick() {
      return realKernel.tick;
    },
    get schemaVersion() {
      return realKernel.schemaVersion;
    },
    get idStrategy() {
      return realKernel.idStrategy;
    },
    apply(commands) {
      const events = realKernel.apply(commands);
      log.push(JSON.parse(JSON.stringify(commands)));
      return events;
    },
    applyEnvelope(envelope) {
      const events = realKernel.applyEnvelope(envelope);
      log.push(JSON.parse(JSON.stringify(envelope.commands)));
      return events;
    },
    exportState() {
      return realKernel.exportState();
    },
    stateHash() {
      return realKernel.stateHash();
    },
    snapshot() {
      return realKernel.snapshot();
    },
    save() {
      return realKernel.save();
    },
    saveJson() {
      return realKernel.saveJson();
    },
  };
  return { kernel, log };
}

/** Prefer kernel builtRooms component; fall back to Slice A construction list. */
function readBuiltRoomsFromKernel(kernel, stockId, scenario) {
  const state = kernel.exportState();
  const entity = state.entities && state.entities[stockId];
  const value = entity && entity.components && entity.components.builtRooms;
  if (Array.isArray(value) && value.length > 0) return value.slice();
  if (
    scenario
    && scenario.construction
    && Array.isArray(scenario.construction.completedRoomIds)
  ) {
    return scenario.construction.completedRoomIds.slice();
  }
  return Array.isArray(value) ? value.slice() : [];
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
  const construction = createConstructionRules({
    rooms: roomsTable,
    resources: resourcesTable,
  });
  const speedRules = createSpeedRules(time);
  function normalizeEntitlements(state) {
    const created = speedRules.createEntitlements(state);
    // 5x always includes 2x, even when a caller only sets the 5x flag.
    return created.unlocked5x && !created.unlocked2x
      ? speedRules.unlock5x(created)
      : created;
  }
  const persistEntitlements = opts.persistEntitlements === true;
  const entitlementsDir = opts.entitlementsDir
    || path.join(__dirname, '..', '..', 'godot', 'data', 'live');
  const localEntitlements = createLocalEntitlements({ dir: entitlementsDir });
  const storedEntitlements = persistEntitlements
    ? normalizeEntitlements(localEntitlements.read())
    : normalizeEntitlements(undefined);
  let entitlements = normalizeEntitlements(opts.entitlements || storedEntitlements);
  if (persistEntitlements) {
    localEntitlements.write({
      selected: entitlements.selected,
      unlocked2x: entitlements.unlocked2x,
      unlocked5x: entitlements.unlocked5x,
    });
  }
  const recordsDir = opts.recordsDir || path.join(__dirname, '..', '..', 'godot', 'data', 'live');
  const localRecords = createLocalSurvivalRecords({
    dir: recordsDir,
    rulesVersion: manifest.packVersion,
  });

  let scenario = runSliceAScenario({ seed, templateId, difficultyId });
  const builtKernel = makeLoggedKernel(replay(scenario.seed, scenario.batches));
  let kernel = builtKernel.kernel;
  let commandLog = builtKernel.log;
  let intro = runIntroFlow({ seed, templateId });
  let paused = true;
  let lastMinigame = null;
  let lastExpand = null;
  let commandCount = 0;
  let eventJournal = eventRules.createJournal({ seed: journalSeedFrom(seed) });
  let builtRoomIds = readBuiltRoomsFromKernel(kernel, scenario.stockId, scenario);
  let council = createCouncil({ kernel, scenario, seed });
  let lastSave = null;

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

  function founderIds() {
    const state = kernel.exportState();
    return Object.keys(state.lives || {})
      .filter((id) => {
        const life = state.lives[id];
        const entity = state.entities[id];
        return life && life.alive === true
          && entity && entity.components
          && typeof entity.components.archetype === 'string';
      })
      .sort();
  }

  function residentJob(id) {
    const state = kernel.exportState();
    const entity = state.entities[id];
    return entity && entity.components && typeof entity.components.job === 'string'
      ? entity.components.job
      : null;
  }

  function residentLocked(id) {
    const state = kernel.exportState();
    const entity = state.entities[id];
    return entity && entity.components && entity.components.locked === true;
  }

  function jobName(jobId) {
    for (let i = 0; i < skills.jobs.length; i += 1) {
      if (skills.jobs[i].id === jobId) return skills.jobs[i].name;
    }
    return null;
  }

  function defaultFounder(predicate) {
    const ids = founderIds();
    if (predicate) {
      for (let i = 0; i < ids.length; i += 1) {
        if (predicate(ids[i])) return ids[i];
      }
    }
    return ids.length > 0 ? ids[0] : null;
  }

  function teacherAndLearner(body) {
    const ids = founderIds();
    const state = kernel.exportState();
    let teacher = body && typeof body.teacherId === 'string' ? body.teacherId : null;
    let learner = body && typeof body.learnerId === 'string' ? body.learnerId : null;
    if (!teacher) {
      teacher = defaultFounder((id) => state.entities[id].components.archetype === 'expert');
    }
    if (!learner) {
      for (let i = ids.length - 1; i >= 0; i -= 1) {
        if (ids[i] !== teacher && state.entities[ids[i]].components.archetype !== 'expert') {
          learner = ids[i];
          break;
        }
      }
    }
    if (!teacher || !learner || teacher === learner) {
      fail('teaching-pair', 'teaching needs an expert and a different non-expert founder');
    }
    return { teacher, learner };
  }

  function laborView() {
    const state = kernel.exportState();
    const ids = founderIds();
    const pair = (() => {
      try {
        return teacherAndLearner({});
      } catch (_err) {
        return { teacher: null, learner: null };
      }
    })();
    const skill = 'electrical';
    const teacherLevel = pair.teacher && state.proficiency[pair.teacher]
      ? (state.proficiency[pair.teacher][skill] || 0)
      : 0;
    const learnerLevel = pair.learner && state.proficiency[pair.learner]
      ? (state.proficiency[pair.learner][skill] || 0)
      : 0;
    return {
      founders: ids.map((id) => {
        const job = residentJob(id);
        return {
          id,
          archetype: state.entities[id].components.archetype,
          jobId: job,
          jobName: job ? jobName(job) : null,
          locked: residentLocked(id),
        };
      }),
      jobs: skills.jobs.map((job) => ({ id: job.id, name: job.name, roomId: job.roomId })),
      teaching: {
        teacherId: pair.teacher,
        learnerId: pair.learner,
        skill,
        teacherLevel,
        learnerLevel,
      },
      appliedToKernel: true,
    };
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
      note: 'Sidecar pending incident for Godot. Choosing posts event-choose; stock tags write the live kernel (appliedToKernel true).',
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
    const materials = readMaterialsBagFromKernel(kernel, scenario.stockId);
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
      // Kernel inventory bag (incl. minigame loot stocks). Godot Inventory syncs from this.
      materials,
      overlay,
      crew: crewDocFromIntro(intro),
      lastMinigame,
      lastExpand,
      builtRoomIds: builtRoomIds.slice(),
      features: scenario.features,
      pendingEvent,
      eventJournal: journalView(),
      speed: {
        selected: entitlements.selected,
        unlocked2x: entitlements.unlocked2x === true,
        unlocked5x: entitlements.unlocked5x === true,
        wallClockFactor: speedRules.wallClockFactor(entitlements),
        affects: 'wall-clock-pacing-only',
        storeIntegrated: false,
        persisted: persistEntitlements,
        appliedToKernel: false,
      },
      labor: laborView(),
      records: {
        count: localRecords.list().length,
        best: localRecords.best(),
        top: localRecords.list().slice(0, 5),
        rulesVersion: localRecords.rulesVersion,
        globalLeaderboard: false,
      },
      council: council.snapshot(),
      save: lastSave || {
        path: savePathFor(),
        exists: fs.existsSync(savePathFor()),
      },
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

  function consumeStock(resource, amount) {
    if (!Number.isInteger(amount) || amount <= 0) return 0;
    ensureResource(resource);
    const have = stockOf(kernel.exportState(), scenario.stockId, resource);
    const spend = have < amount ? have : amount;
    if (spend <= 0) return 0;
    kernel.apply([{
      type: 'consume',
      payload: { id: scenario.stockId, resource, amount: spend },
    }]);
    return spend;
  }

  function ensureStockAtLeast(resource, amount) {
    if (!Number.isInteger(amount) || amount <= 0) return;
    ensureResource(resource);
    const have = stockOf(kernel.exportState(), scenario.stockId, resource);
    if (have < amount) produceStock(resource, amount - have);
  }

  function syncBuiltRoomsToKernel() {
    kernel.apply([{
      type: 'set-component',
      payload: {
        id: scenario.stockId,
        name: 'builtRooms',
        value: builtRoomIds.slice(),
      },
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

  function applyEventTagsToKernel(tags) {
    const list = Array.isArray(tags) ? tags : [];
    const stockChanges = {};
    for (let i = 0; i < list.length; i += 1) {
      const deltas = EVENT_TAG_STOCK_DELTAS[list[i]];
      if (!deltas) continue;
      const keys = Object.keys(deltas);
      for (let k = 0; k < keys.length; k += 1) {
        const resource = keys[k];
        const amount = deltas[resource];
        if (!Number.isInteger(amount) || amount === 0) continue;
        if (amount > 0) {
          produceStock(resource, amount);
          stockChanges[resource] = (stockChanges[resource] || 0) + amount;
        } else {
          const spent = consumeStock(resource, -amount);
          if (spent > 0) {
            stockChanges[resource] = (stockChanges[resource] || 0) - spent;
          }
        }
      }
    }
    return stockChanges;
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

  function handleCouncilCommand(type, body) {
    const chipsBefore = chipBagFromKernel();
    let detail;
    try {
      detail = council.command(type, body);
    } catch (err) {
      if (err instanceof CouncilError) {
        fail(err.code || 'council-error', err.message);
      }
      throw err;
    }
    const chipsAfter = chipBagFromKernel();
    detail.chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    return detail;
  }

  function handleSave(body) {
    const filePath = savePathFor(body && body.slot);
    const document = {
      format: SAVE_FORMAT,
      kind: 'last100-sidecar-save',
      savedAtTick: kernel.tick,
      stateHash: kernel.stateHash(),
      kernel: kernel.save(),
      council: council.saveState(),
      host: {
        scenario,
        eventJournal,
        builtRoomIds: builtRoomIds.slice(),
        lastMinigame,
        lastExpand,
        intro,
        paused,
        commandCount,
        entitlements,
        commandLog,
      },
    };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    lastSave = {
      path: filePath,
      exists: true,
      tick: document.savedAtTick,
      stateHash: document.stateHash,
    };
    return {
      saved: true,
      path: filePath,
      tick: document.savedAtTick,
      stateHash: document.stateHash,
      appliedToKernel: true,
    };
  }

  function handleLoad(body) {
    const filePath = savePathFor(body && body.slot);
    if (!fs.existsSync(filePath)) fail('save-not-found', `no save at ${filePath}`);
    let document;
    try {
      document = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      fail('invalid-save', `cannot read save: ${err.message}`);
    }
    if (!document || document.format !== SAVE_FORMAT || document.kind !== 'last100-sidecar-save') {
      fail('invalid-save', 'save format or kind does not match');
    }
    let loadedKernel;
    try {
      loadedKernel = loadKernel(document.kernel);
    } catch (err) {
      fail('invalid-save', `kernel state rejected: ${err.message}`);
    }
    const stateHash = loadedKernel.stateHash();
    if (document.stateHash !== stateHash) {
      fail('hash-mismatch', 'save state hash does not match the loaded kernel');
    }
    const host = document.host;
    if (!host || !host.scenario || typeof host.scenario.stockId !== 'string') {
      fail('invalid-save', 'save host payload is missing the scenario');
    }
    if (!loadedKernel.exportState().entities[host.scenario.stockId]) {
      fail('invalid-save', 'save scenario stock entity is missing from the kernel');
    }
    if (!host.eventJournal || typeof host.eventJournal !== 'object') {
      fail('invalid-save', 'save host payload is missing the event journal');
    }
    const loggedLoaded = makeLoggedKernel(loadedKernel, host.commandLog);
    let loadedCouncil;
    try {
      loadedCouncil = createCouncil({
        kernel: loggedLoaded.kernel,
        scenario: host.scenario,
        seed: host.scenario.seed,
        state: document.council,
      });
    } catch (err) {
      fail('invalid-save', `council state rejected: ${err.message}`);
    }

    kernel = loggedLoaded.kernel;
    commandLog = loggedLoaded.log;
    scenario = host.scenario;
    council = loadedCouncil;
    eventJournal = host.eventJournal;
    builtRoomIds = Array.isArray(host.builtRoomIds) ? host.builtRoomIds.slice() : [];
    lastMinigame = host.lastMinigame || null;
    lastExpand = host.lastExpand || null;
    intro = host.intro || runIntroFlow({ seed: scenario.seed, templateId: scenario.crew.templateId });
    paused = host.paused === true;
    commandCount = Number.isInteger(host.commandCount) ? host.commandCount : 0;
    if (host.entitlements && typeof host.entitlements === 'object') {
      try {
        entitlements = normalizeEntitlements(host.entitlements);
      } catch (err) {
        fail('invalid-save', `entitlements rejected: ${err.message}`);
      }
    }
    if (persistEntitlements) {
      localEntitlements.write({
        selected: entitlements.selected,
        unlocked2x: entitlements.unlocked2x,
        unlocked5x: entitlements.unlocked5x,
      });
    }
    syncResourcesFromKernel();
    lastSave = {
      path: filePath,
      exists: true,
      tick: kernel.tick,
      stateHash: kernel.stateHash(),
    };
    return {
      loaded: true,
      path: filePath,
      tick: kernel.tick,
      stateHash: kernel.stateHash(),
      appliedToKernel: true,
    };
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
    const sabotage = council.onAdvance(ticks);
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
      sabotage: sabotage || null,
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
    const payload = body && typeof body === 'object' ? body : {};
    const nextTemplate = typeof payload.templateId === 'string' && payload.templateId
      ? payload.templateId
      : templateId;
    const selection = readAcceptCrewSelection(payload);
    let accepted;
    if (selection) {
      accepted = acceptCrew(selection);
    } else {
      accepted = acceptCrew(nextTemplate);
    }
    if (accepted.ok !== true) {
      fail('crew-rejected', 'founding crew accept failed');
    }
    // Intro flow only allows mixed / expert-heavy. Keep a legal hint for cinematic accept.
    const introTemplate = nextTemplate === 'crew.shape.expert-heavy'
      ? 'crew.shape.expert-heavy'
      : 'crew.shape.mixed';
    const canTeach = selectionCanTeach(accepted);
    const scenarioOpts = {
      seed: scenario.seed,
      templateId: canTeach || nextTemplate === 'crew.shape.mixed' || nextTemplate === 'crew.shape.expert-heavy'
        ? (canTeach ? introTemplate : nextTemplate)
        : 'crew.shape.mixed',
      difficultyId: scenario.difficultyId,
    };
    if (selection && canTeach) {
      scenarioOpts.crewSelection = selection;
    }
    intro = runIntroFlow({ seed: scenario.seed, templateId: introTemplate });
    // Prefer sealed selection counts in the sidecar crew doc (presentation + HUD).
    intro = {
      ...intro,
      crew: {
        ...intro.crew,
        templateId: accepted.templateId || nextTemplate || 'crew.selection',
        ok: accepted.ok === true,
        size: accepted.size,
        cost: accepted.cost,
        remainingPoints: accepted.remainingPoints,
        members: Array.isArray(accepted.members) ? accepted.members : intro.crew.members,
      },
    };
    scenario = runSliceAScenario(scenarioOpts);
    const rebuilt = makeLoggedKernel(replay(scenario.seed, scenario.batches));
    kernel = rebuilt.kernel;
    commandLog = rebuilt.log;
    council = createCouncil({ kernel, scenario, seed: scenario.seed });
    paused = true;
    lastMinigame = null;
    lastExpand = null;
    lastSave = null;
    builtRoomIds = readBuiltRoomsFromKernel(kernel, scenario.stockId, scenario);
    resetEventJournal();
    return {
      accepted: true,
      templateId: accepted.templateId || nextTemplate,
      crewSize: accepted.size,
      pointsRemaining: accepted.remainingPoints,
      fromSelection: Boolean(selection),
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
    const chipsBefore = chipBagFromKernel();
    eventJournal = runEvents(() => eventRules.resolveChoice(eventJournal, id, choiceId));
    const pendingEvent = persistPendingEvent();
    const resolved = eventJournal.resolved[eventJournal.resolved.length - 1] || null;
    const tags = resolved && Array.isArray(resolved.effects) ? resolved.effects : [];
    const stockChanges = applyEventTagsToKernel(tags);
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    return {
      chosen: true,
      choiceId,
      resolved,
      pendingConsequences: eventJournal.pendingConsequences.slice(),
      pendingEvent,
      eventJournal: journalView(),
      stockChanges,
      chipDeltas,
      // Host resolved the incident and applied stock tags into the live kernel.
      appliedToKernel: true,
    };
  }

  function handleExpandSpend(body) {
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    if (!roomId) fail('missing-room', 'roomId is required');
    if (EXPANDABLE_ROOM_IDS.indexOf(roomId) === -1) {
      fail('room-not-expandable', `${roomId} is not an expandable bay`, { roomId });
    }
    if (builtRoomIds.indexOf(roomId) !== -1) {
      fail('already-built', `${roomId} is already built`, { roomId });
    }

    let cost;
    try {
      cost = construction.buildCost(roomId);
    } catch (err) {
      if (err instanceof ConstructionError) {
        fail(err.code || 'construction-error', err.message);
      }
      throw err;
    }
    const materials = cost.materials && typeof cost.materials === 'object'
      ? cost.materials
      : {};
    const materialKeys = Object.keys(materials);
    if (materialKeys.length === 0) {
      fail('invalid-cost', `${roomId} has no material cost`);
    }

    // Presentation Expand already gated afford from Last100RunState. Seed any
    // missing construction stocks so the host consume is authoritative.
    const chipsBefore = chipBagFromKernel();
    for (let i = 0; i < materialKeys.length; i += 1) {
      ensureStockAtLeast(materialKeys[i], materials[materialKeys[i]]);
    }
    const spent = {};
    for (let i = 0; i < materialKeys.length; i += 1) {
      const id = materialKeys[i];
      const need = materials[id];
      const took = consumeStock(id, need);
      if (took < need) {
        fail('insufficient-materials', `not enough ${id} to build ${roomId}`, {
          roomId,
          materialId: id,
          required: need,
          available: took,
        });
      }
      spent[id] = took;
    }

    builtRoomIds.push(roomId);
    syncBuiltRoomsToKernel();
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    lastExpand = {
      roomId,
      spent,
      laborHours: cost.laborHours,
      builtRoomIds: builtRoomIds.slice(),
      appliedToKernel: true,
      chipDeltas,
    };
    return lastExpand;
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
      case 'expand-spend':
      case 'expand_spend':
      case 'bay-expand':
        detail = handleExpandSpend(body);
        break;
      case 'reset':
        scenario = runSliceAScenario({ seed, templateId, difficultyId });
        const rebuilt = makeLoggedKernel(replay(scenario.seed, scenario.batches));
        kernel = rebuilt.kernel;
        commandLog = rebuilt.log;
        council = createCouncil({ kernel, scenario, seed: scenario.seed });
        intro = runIntroFlow({ seed, templateId });
        paused = true;
        lastMinigame = null;
        lastExpand = null;
        lastSave = null;
        builtRoomIds = readBuiltRoomsFromKernel(kernel, scenario.stockId, scenario);
        resetEventJournal();
        detail = { reset: true };
        break;
      case 'crew-status':
      case 'labor-status':
        detail = laborView();
        break;
      case 'job-assign': {
        const jobId = typeof body.jobId === 'string' ? body.jobId : '';
        if (!jobId || !skills.jobs.some((job) => job.id === jobId)) {
          fail('unknown-job', 'jobId must be a known Slice A job');
        }
        const residentId = typeof body.residentId === 'string' && body.residentId
          ? body.residentId
          : defaultFounder((id) => residentJob(id) === null);
        if (!residentId || founderIds().indexOf(residentId) === -1) {
          fail('unknown-resident', 'residentId must be a living founder');
        }
        kernel.apply([
          { type: 'set-component', payload: { id: residentId, name: 'job', value: jobId } },
          { type: 'set-component', payload: { id: residentId, name: 'locked', value: false } },
        ]);
        detail = {
          assigned: true,
          residentId,
          jobId,
          jobName: jobName(jobId),
          labor: laborView(),
          appliedToKernel: true,
        };
        break;
      }
      case 'job-lock': {
        const residentId = typeof body.residentId === 'string' && body.residentId
          ? body.residentId
          : defaultFounder((id) => residentJob(id) !== null && !residentLocked(id));
        if (!residentId || founderIds().indexOf(residentId) === -1) {
          fail('unknown-resident', 'residentId must be a living founder');
        }
        if (residentJob(residentId) === null) fail('no-job', 'resident has no job to lock');
        const locked = body.locked !== false;
        kernel.apply([{
          type: 'set-component',
          payload: { id: residentId, name: 'locked', value: locked },
        }]);
        detail = {
          locked,
          residentId,
          jobId: residentJob(residentId),
          labor: laborView(),
          appliedToKernel: true,
        };
        break;
      }
      case 'job-unassign': {
        const residentId = typeof body.residentId === 'string' && body.residentId
          ? body.residentId
          : defaultFounder((id) => residentJob(id) !== null);
        if (!residentId || founderIds().indexOf(residentId) === -1) {
          fail('unknown-resident', 'residentId must be a living founder');
        }
        if (residentJob(residentId) === null) fail('no-job', 'resident has no job to remove');
        kernel.apply([
          { type: 'remove-component', payload: { id: residentId, name: 'job' } },
          { type: 'set-component', payload: { id: residentId, name: 'locked', value: false } },
        ]);
        detail = {
          unassigned: true,
          residentId,
          labor: laborView(),
          appliedToKernel: true,
        };
        break;
      }
      case 'teach-run': {
        const pair = teacherAndLearner(body);
        const founderList = founderIds();
        if (founderList.indexOf(pair.teacher) === -1 || founderList.indexOf(pair.learner) === -1) {
          fail('unknown-resident', 'teacher and learner must be living founders');
        }
        const state = kernel.exportState();
        const skill = typeof body.skill === 'string' && body.skill ? body.skill : 'electrical';
        if (!state.skills || !Object.prototype.hasOwnProperty.call(state.skills, skill)) {
          fail('unknown-skill', `skill ${skill} is not defined in the kernel`);
        }
        const before = state.proficiency[pair.learner]
          ? (state.proficiency[pair.learner][skill] || 0)
          : 0;
        const teacherLevel = state.proficiency[pair.teacher]
          ? (state.proficiency[pair.teacher][skill] || 0)
          : 0;
        if (teacherLevel <= before) {
          fail('teaching-pair', 'teacher must be strictly above the learner');
        }
        kernel.apply([{
          type: 'teach',
          payload: { teacher: pair.teacher, learner: pair.learner, skill, ticks: 1 },
        }]);
        const afterState = kernel.exportState();
        const after = afterState.proficiency[pair.learner]
          ? (afterState.proficiency[pair.learner][skill] || 0)
          : 0;
        detail = {
          taught: true,
          teacherId: pair.teacher,
          learnerId: pair.learner,
          skill,
          fromLevel: before,
          toLevel: after,
          levelGain: after - before,
          labor: laborView(),
          appliedToKernel: true,
        };
        break;
      }
      case 'speed-status':
        detail = {
          ...entitlements,
          wallClockFactor: speedRules.wallClockFactor(entitlements),
          affects: 'wall-clock-pacing-only',
          storeIntegrated: false,
          persisted: persistEntitlements,
          appliedToKernel: false,
        };
        break;
      case 'speed-select':
      case 'set-speed':
        try {
          entitlements = speedRules.selectSpeed(entitlements, body.speed);
        } catch (err) {
          if (err instanceof SpeedError) fail(err.code || 'speed-error', err.message);
          throw err;
        }
        if (persistEntitlements) localEntitlements.select(entitlements.selected);
        detail = {
          ...entitlements,
          wallClockFactor: speedRules.wallClockFactor(entitlements),
          affects: 'wall-clock-pacing-only',
          storeIntegrated: false,
          persisted: persistEntitlements,
          appliedToKernel: false,
        };
        break;
      case 'speed-restore':
        if (!persistEntitlements) {
          detail = {
            restored: false,
            reason: 'not-persistent',
            ...entitlements,
            wallClockFactor: speedRules.wallClockFactor(entitlements),
            storeIntegrated: false,
            appliedToKernel: false,
          };
          break;
        }
        entitlements = normalizeEntitlements(localEntitlements.read());
        detail = {
          restored: true,
          ...entitlements,
          wallClockFactor: speedRules.wallClockFactor(entitlements),
          storeIntegrated: false,
          persisted: true,
          appliedToKernel: false,
        };
        break;
      case 'record-run': {
        const state = kernel.exportState();
        const population = Object.keys(state.lives || {})
          .filter((id) => state.lives[id] && state.lives[id].alive === true)
          .length;
        const row = localRecords.record({
          seed: scenario.seed,
          survivalTicks: kernel.tick,
          population,
          stateHash: kernel.stateHash(),
          difficultyId: scenario.difficultyId,
          createdAt: body && typeof body.createdAt === 'string' ? body.createdAt : undefined,
          replay: {
            seed: scenario.seed,
            batches: scenario.batches.concat(commandLog),
          },
        });
        detail = {
          recorded: true,
          ...row,
          globalLeaderboard: false,
          appliedToKernel: false,
        };
        break;
      }
      case 'records':
      case 'record-list':
        detail = {
          records: localRecords.list(),
          best: localRecords.best(),
          rulesVersion: localRecords.rulesVersion,
          globalLeaderboard: false,
          appliedToKernel: false,
        };
        break;
      case 'verify-record': {
        const recordId = body && typeof body.recordId === 'string' ? body.recordId : '';
        const row = localRecords.get(recordId);
        if (!row) fail('record-not-found', `unknown local record ${recordId || '(missing)'}`);
        let replayDoc = null;
        try {
          replayDoc = localRecords.readReplay(recordId);
        } catch (err) {
          fail('invalid-replay', err.message);
        }
        if (!replayDoc) {
          detail = {
            verified: false,
            reason: 'no-replay',
            recordId,
            expectedStateHash: row.stateHash,
            globalLeaderboard: false,
            appliedToKernel: false,
          };
          break;
        }
        let replayed;
        try {
          replayed = replay(replayDoc.seed, replayDoc.batches);
        } catch (err) {
          detail = {
            verified: false,
            reason: 'replay-failed',
            message: err.message,
            recordId,
            expectedStateHash: row.stateHash,
            globalLeaderboard: false,
            appliedToKernel: false,
          };
          break;
        }
        const actualStateHash = replayed.stateHash();
        detail = {
          verified: actualStateHash === row.stateHash,
          recordId,
          expectedStateHash: row.stateHash,
          actualStateHash,
          replayBatches: Array.isArray(replayDoc.batches) ? replayDoc.batches.length : 0,
          globalLeaderboard: false,
          appliedToKernel: false,
        };
        break;
      }
      case 'save':
        detail = handleSave(body);
        break;
      case 'load':
        detail = handleLoad(body);
        break;
      default:
        if (COUNCIL_COMMANDS.indexOf(type) !== -1) {
          detail = handleCouncilCommand(type, body);
          break;
        }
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
  EXPANDABLE_ROOM_IDS,
  EVENT_TAG_STOCK_DELTAS,
  MATERIAL_BAG_KEYS,
  readMaterialsBagFromKernel,
};
