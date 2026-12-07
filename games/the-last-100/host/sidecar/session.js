'use strict';

/**
 * Last 100 desktop sidecar session with optional on-disk checkpoints.
 * Starts from Slice A + intro host APIs, keeps a live kernel, and projects
 * HUD / overlay snapshots for Godot. Desktop demo only — not a finished game.
 *
 * Also keeps an event journal (flags / attraction / morale / delayed
 * consequences). Desktop event-choose and expand-spend write the live kernel
 * (appliedToKernel true), matching minigame-reward.
 */

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { allocateBunkerId, getOrCreateLegacyBunkerId, isBunkerId } = require('./bunkerIdentity');
const generator = require('./generator');
const defense = require('./defense');
const raidHold = require('../../minigames/raidHold');
const { KernelError, loadKernel, sha256Hex } = require('../../../../simulation/kernel');
const { runSliceAScenario, acceptCrew, replay } = require('../index');
const { runIntroFlow } = require('../intro');
const {
  createCouncil,
  CouncilError,
  SAVE_FORMAT,
  savePathFor,
} = require('./council');
const { applyMinigameResult } = require('../minigames');
const { advanceWithDayCycle, livingIds } = require('../dayCycle');
const { CALENDAR_V2, readCalendarId } = require('../calendar');
const { VERSION: BENCHMARK_V1, VERSION_V2: BENCHMARK_V2 } = require('../../benchmark');
const { createBenchmarkQueue, readBenchmarkRanking } = require('../../benchmark/queue');
const rivalTrade = require('./trade');
const refugeeArrival = require('../refugeeArrival');
const { RecruitmentError, planRecruitment } = require('../recruitment');
const supplyShifts = require('./supplyShifts');
const roomUpgrades = require('./roomUpgrades');
const { planPowerDispatch } = require('./powerDispatch');
const { projectHostReport } = require('../../presentation');
const { createEventRules, EventError } = require('../../rules/events');
const { createConstructionRules, ConstructionError } = require('../../rules/construction');
const { createSpeedRules, SpeedError } = require('../../rules/speed');
const { createLocalSurvivalRecords } = require('../../../../platform/records/localSurvivalRecords');
const { createLocalEntitlements } = require('../../../../platform/entitlements/localEntitlements');
const { createTeachingRules, TeachingError, SYSTEM_TEACHING } = require('../../rules/teaching');
const { createLaborRules, LaborError } = require('../../rules/labor');
const manifest = require('../../content/manifest.json');
const eventsTable = require('../../content/events.json');
const roomsTable = require('../../content/rooms.json');
const resourcesTable = require('../../content/resources.json');
const laborTable = require('../../content/labor.json');
const skillsTable = require('../../content/skills.json');
const skills = skillsTable;
const {
  readChipValues,
  diffChipValues,
  formatPlayLoopFeedback,
} = require('./playLoopFeedback');
const time = require('../../content/time.json');

// Host metadata only; never inject this receipt into the canonical kernel.
function validSupplyDay(value, tick) {
  const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).length === keys.length && keys.every((key) => Object.hasOwn(obj, key));
  const amount = (n) => Number.isSafeInteger(n) && n >= 0;
  if (!exact(value, ['day', 'tick', 'shifts', 'powerDispatch']) || !amount(value.day)
      || !amount(value.tick) || value.tick > tick || value.tick % time.ticksPerDay !== 0
      || value.day !== value.tick / time.ticksPerDay || !Array.isArray(value.shifts) || value.shifts.length > 2) return false;
  const seen = new Set();
  for (const shift of value.shifts) {
    if (!exact(shift, ['resource', 'produced', 'powerSpent']) || !['water', 'food'].includes(shift.resource)
        || seen.has(shift.resource) || !amount(shift.produced) || !amount(shift.powerSpent)) return false;
    seen.add(shift.resource);
  }
  const dispatch = value.powerDispatch;
  return dispatch === null || (exact(dispatch, ['potentialPower', 'fuelCost', 'wear'])
    && amount(dispatch.potentialPower) && amount(dispatch.fuelCost) && amount(dispatch.wear));
}

const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const DEFAULT_DIFFICULTY = 'standard';
const CHECKPOINT_VERSION = 1;
const CLASSROOM_ID = 'room.classroom';
const GENERATOR_RUN_TICKS = 1;
const GENERATOR_REPAIR_TICKS = 4;
const ELECTRICAL_KERNEL_SKILL = 'electrical';
const ELECTRICAL_SKILL = skillsTable.skills.find(({ id }) => id === 'skill.electrical');
/** Chance to draw when an Advance crosses a day and nothing is pending. */
const DEFAULT_EVENT_DRAW_CHANCE = 0.35;
/** Expandable bays Godot Expand can spend into (matches expand_bay.gd). */
const EXPANDABLE_ROOM_IDS = Object.freeze([
  'room.storage',
  'room.workshop',
  'room.canteen',
  'room.hydroponics',
  'room.clinic',
  'room.security',
  CLASSROOM_ID,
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
    compactJournal(options) {
      return realKernel.compactJournal(options);
    },
    exportState() {
      return realKernel.exportState();
    },
    stateHash() {
      return realKernel.stateHash();
    },
    worldHash() {
      return realKernel.worldHash();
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

function buildKernel(scenario) {
  const logged = makeLoggedKernel(replay(scenario.seed, scenario.batches));
  installStarterGenerator(logged.kernel, scenario.stockId);
  return logged;
}

function generatorIds(state, stockId) {
  return { deviceId: state.entities[stockId].components.generatorId, stockId };
}

function installStarterGenerator(kernel, stockId) {
  const state = kernel.exportState();
  const ids = generatorIds(state, stockId);
  if (ids.deviceId) return ids;
  ids.deviceId = `e${state.nextEntitySeq}`;
  kernel.apply([{ type: 'create-entity', payload: {} }]);
  kernel.apply([
    ...generator.setupBatch(kernel.exportState(), ids),
    { type: 'set-component', payload: { id: stockId, name: 'generatorId', value: ids.deviceId } },
  ]);
  return ids;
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
 * @param {{seed?: number|string, templateId?: string, difficultyId?: string, eventDrawChance?: number, writeLiveEvent?: boolean, checkpointPath?: string}} [options]
 */
function createSidecarSession(options) {
  const opts = options && typeof options === 'object' ? options : {};
  let seed = opts.seed === undefined ? 1 : opts.seed;
  let templateId = opts.templateId || DEFAULT_TEMPLATE;
  let difficultyId = opts.difficultyId || DEFAULT_DIFFICULTY;
  let eventDrawChance = typeof opts.eventDrawChance === 'number' && Number.isFinite(opts.eventDrawChance)
    ? Math.max(0, Math.min(1, opts.eventDrawChance))
    : DEFAULT_EVENT_DRAW_CHANCE;
  const writeLiveEvent = opts.writeLiveEvent !== false;
  const checkpointPath = opts.checkpointPath ? path.resolve(opts.checkpointPath) : null;
  const benchmarkDirectory = checkpointPath ? checkpointPath + '.benchmark' : null;
  let benchmarkQueue;

  const eventRules = createEventRules(eventsTable);
  const teachingRules = createTeachingRules(skillsTable);
  const laborRules = createLaborRules({ labor: laborTable, jobs: skillsTable.jobs });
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

  let scenario = runSliceAScenario({ seed, templateId, difficultyId, interactiveTeaching: true, calendarId: CALENDAR_V2 });
  const builtKernel = buildKernel(scenario);
  let kernel = builtKernel.kernel;
  let commandLog = builtKernel.log;
  let intro = runIntroFlow({ seed, templateId });
  let paused = true;
  let lastMinigame = null;
  let lastExpand = null;
  let lastLesson = null;
  let lastSupplyDay = null;
  let bunkerId = allocateBunkerId();
  // Deliberately outside checkpoint/kernel state: restoring a checkpoint must
  // never restore the authority of commands prepared before that restore.
  const sessionInstanceId = randomUUID();
  let restoreGeneration = 0;
  const sessionEpoch = () => `${sessionInstanceId}:${restoreGeneration}`;
  let commandCount = 0;
  let eventDrawVersion = 2;
  let eventJournal = eventRules.createJournal({ seed: journalSeedFrom(seed) });
  let builtRoomIds = readBuiltRoomsFromKernel(kernel, scenario.stockId, scenario);
  let council = createCouncil({ kernel, scenario, seed });
  let lastSave = null;

  function saveCheckpoint() {
    const councilState = council ? council.saveState() : null;
    const state = {
      bunkerId,
      seed,
      templateId,
      difficultyId,
      eventDrawChance,
      eventDrawVersion,
      scenario,
      kernel: kernel.save(),
      intro,
      paused,
      lastMinigame,
      lastExpand,
      lastLesson,
      ...(lastSupplyDay === null ? {} : { lastSupplyDay }),
      ...(councilState && councilState.initialized ? { council: councilState } : {}),
      commandCount,
      eventJournal,
    };
    const serialized = JSON.stringify(state);
    return `{"version":${CHECKPOINT_VERSION},"digest":"${sha256Hex(serialized)}","state":${serialized}}\n`;
  }

  function loadCheckpoint(json, publishEvent = true) {
    let restored;
    let restoredKernel;
    let restoredRooms;
    let restoredBunkerId;
    try {
      const { version, digest, state } = JSON.parse(json);
      if (version !== CHECKPOINT_VERSION || !state
        || digest !== sha256Hex(JSON.stringify(state))) {
        throw new Error('unsupported version or content checksum mismatch');
      }
      if (Object.hasOwn(state, 'bunkerId') && !isBunkerId(state.bunkerId)) {
        throw new Error('invalid bunker identity');
      }
      if ((typeof state.seed !== 'string' && !Number.isFinite(state.seed))
        || typeof state.templateId !== 'string' || typeof state.difficultyId !== 'string'
        || !Number.isFinite(state.eventDrawChance)
        || state.eventDrawChance < 0 || state.eventDrawChance > 1
        || ![1, 2].includes(state.eventDrawVersion ?? 1)
        || typeof state.paused !== 'boolean'
        || !Number.isSafeInteger(state.commandCount) || state.commandCount < 0
        || !state.scenario?.gold || !state.scenario?.crew || !state.intro?.crew
        || !Array.isArray(state.eventJournal?.pending)
        || !Array.isArray(state.eventJournal.pendingConsequences)) {
        throw new Error('invalid session state');
      }
      restoredKernel = loadKernel(state.kernel);
      if (Object.hasOwn(state, 'lastSupplyDay') && !validSupplyDay(state.lastSupplyDay, restoredKernel.tick)) {
        throw new Error('invalid last supply day receipt');
      }
      if (!Object.hasOwn(restoredKernel.exportState().inventories, state.scenario.stockId)) {
        throw new Error('missing bunker inventory');
      }
      readCalendarId(restoredKernel.exportState(), state.scenario.stockId);
      for (const { eventId } of state.eventJournal.pending) eventRules.eventOf(eventId);
      // Exercise the journal validator and the HUD projector before replacing live state.
      eventRules.advanceDay(state.eventJournal, 1);
      projectHostReport(state.scenario);
      restoredRooms = readBuiltRoomsFromKernel(restoredKernel, state.scenario.stockId, state.scenario);
      const restoredAvailableRooms = roomsTable.rooms
        .filter((room) => room.startingPresent || restoredRooms.includes(room.id))
        .map((room) => room.id);
      roomUpgrades.projection(restoredKernel.exportState(), state.scenario.stockId, restoredAvailableRooms);
      restoredBunkerId = state.bunkerId ?? (checkpointPath ? getOrCreateLegacyBunkerId(checkpointPath) : bunkerId);
      restored = state;
    } catch (error) {
      fail('invalid-checkpoint', `Cannot restore desktop checkpoint (${error.message})`);
    }

    ({ seed, templateId, difficultyId, eventDrawChance, scenario, intro, paused,
      lastMinigame, lastExpand, lastLesson = null, commandCount, eventJournal } = restored);
    lastSupplyDay = restored.lastSupplyDay ? structuredClone(restored.lastSupplyDay) : null;
    eventDrawVersion = restored.eventDrawVersion ?? 1;
    const loggedRestored = makeLoggedKernel(restoredKernel);
    kernel = loggedRestored.kernel;
    commandLog = loggedRestored.log;
    council = createCouncil({ kernel, scenario, seed: scenario.seed, state: restored.council });
    builtRoomIds = restoredRooms;
    bunkerId = restoredBunkerId;
    if (publishEvent && writeLiveEvent) writePendingEventFile(buildPendingEventPayload());
  }

  function writeCheckpointFile(targetPath, exclusive = false) {
    const temporaryPath = `${targetPath}.${randomUUID()}.tmp`;
    try {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const file = fs.openSync(temporaryPath, 'wx');
      try {
        fs.writeFileSync(file, saveCheckpoint());
        fs.fsyncSync(file);
      } finally {
        fs.closeSync(file);
      }
      if (exclusive) {
        fs.linkSync(temporaryPath, targetPath);
      } else {
        fs.renameSync(temporaryPath, targetPath);
      }
    } catch (error) {
      if (exclusive && error.code === 'EEXIST') {
        fail('checkpoint-exists', 'A saved checkpoint already uses that name.');
      }
      fail('checkpoint-write-failed', `Cannot save desktop checkpoint (${error.message})`);
    } finally {
      try {
        fs.rmSync(temporaryPath, { force: true });
      } catch (_cleanupError) {
        // The temporary file is not a named checkpoint.
      }
    }
  }

  function checkpointSlots() {
    if (!checkpointPath) return null;
    try {
      // Only expose names; contents and validity are checked by restore itself.
      return fs.readdirSync(`${checkpointPath}.slots`, { withFileTypes: true })
        .filter((entry) => entry.isFile() && /^slot-[a-z0-9][a-z0-9_-]{0,31}\.json$/.test(entry.name))
        .map((entry) => entry.name.slice(5, -5))
        .sort();
    } catch (error) {
      // A new bunker has no slots directory until its first named save.
      return error.code === 'ENOENT' ? [] : null;
    }
  }

  function handleNamedCheckpoint(type, rawName) {
    if (!checkpointPath) fail('checkpoints-disabled', 'Launch the desktop sidecar with --checkpoint-file.');
    const name = typeof rawName === 'string' ? rawName.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) {
      fail('invalid-checkpoint-name', 'Use 1–32 letters, numbers, hyphens or underscores. Start with a letter or number.');
    }

    const targetPath = path.join(`${checkpointPath}.slots`, `slot-${name}.json`);
    if (type === 'save-checkpoint') {
      writeCheckpointFile(targetPath, true);
    } else {
      let saved;
      try {
        saved = fs.readFileSync(targetPath, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') fail('checkpoint-not-found', 'No saved checkpoint uses that name.');
        fail('checkpoint-read-failed', `Cannot open desktop checkpoint (${error.message})`);
      }
      const previous = saveCheckpoint();
      loadCheckpoint(saved, false);
      try {
        writeCheckpointFile(checkpointPath);
      } catch (error) {
        loadCheckpoint(previous, false);
        throw error;
      }
      // Rotate only after the restored autosave has committed. Internal
      // loadCheckpoint calls for startup and rollback do not advance it.
      restoreGeneration += 1;
      if (writeLiveEvent) writePendingEventFile(buildPendingEventPayload());
      resumeBenchmark();
    }
    return {
      ...snapshot(),
      command: { type, ok: true, detail: { name } },
      feedback: `${type === 'save-checkpoint' ? 'Saved' : 'Restored'} checkpoint "${name}"`,
    };
  }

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

  function buildPendingEventPayload(journal = eventJournal) {
    if (!journal.pending || journal.pending.length === 0) return null;
    const row = journal.pending[0];
    const event = eventRules.eventOf(row.eventId);
    let arrival = null;
    if (row.eventId === refugeeArrival.EVENT_ID) {
      arrival = refugeeArrival.projectArrival(kernel.exportState(), {
        stockId: scenario.stockId, occurrenceId: row.occurrenceId,
      });
      if (!arrival) {
        arrival = refugeeArrival.prepareArrival(kernel.exportState(), {
          stockId: scenario.stockId, pending: row, flags: journal.flags,
        }).publicOffer;
      }
    }
    return {
      occurrenceId: row.occurrenceId,
      eventId: event.id,
      title: event.title,
      prompt: arrival && arrival.members.length !== 3
        ? `Invited travelers at the hatch: ${arrival.members.length}. Admit the group, quarantine first, or turn them away?`
        : event.prompt,
      severity: event.severity,
      polarity: event.polarity,
      arrival,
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
    if (writeLiveEvent && !checkpointPath) writePendingEventFile(payload);
    return payload;
  }

  function resetEventJournal() {
    eventDrawVersion = 2;
    eventJournal = eventRules.createJournal({ seed: journalSeedFrom(scenario.seed) });
    if (writeLiveEvent && !checkpointPath) writePendingEventFile(null);
  }

  function drawFromPool(journal) {
    // Keep the opening encounter and legacy saves on their established draw.
    if (eventDrawVersion === 1 || journal.drawCount === 0) return eventRules.draw(journal);
    const digest = sha256Hex(`last100:incident:v2:${journal.seed}:${journal.drawCount}`);
    const unit = parseInt(digest.slice(0, 8), 16) / 4294967296;
    return eventRules.draw(journal, () => unit);
  }

  function workView() {
    const state = kernel.exportState();
    const availableRooms = new Set(availableRoomIds());
    const residents = [];
    const identityCounts = new Map();
    const arrivalCounts = new Map();
    const deskCounts = new Map();
    const confirmedArrivals = new Set();
    const validArrivalId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 256
      && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value);
    // Count all life entities, including the deceased: a reused provenance is ambiguous.
    for (const id of Object.keys(state.lives)) {
      const value = state.entities[id]?.components?.refugeeArrivalId;
      if (validArrivalId(value)) arrivalCounts.set(value, (arrivalCounts.get(value) || 0) + 1);
    }
    const desk = state.entities[scenario.stockId]?.components?.refugeeDesk;
    if (Array.isArray(desk)) {
      for (const group of desk) {
        if (!Array.isArray(group?.desk?.arrivals)) continue;
        for (const member of group.desk.arrivals) {
          if (!validArrivalId(member?.id)) continue;
          deskCounts.set(member.id, (deskCounts.get(member.id) || 0) + 1);
          if (group.decision === 'admitted' && member.decision === 'admitted') confirmedArrivals.add(member.id);
        }
      }
    }
    for (const [id, life] of Object.entries(state.lives)) {
      if (!life.alive) continue;
      const { archetype, job, locked, clientResidentId, refugeeArrivalId } = state.entities[id].components;
      const identity = typeof clientResidentId === 'string' && clientResidentId &&
        clientResidentId === clientResidentId.trim() ? clientResidentId : null;
      const arrival = validArrivalId(refugeeArrivalId) ? refugeeArrivalId : null;
      if (identity) identityCounts.set(identity, (identityCounts.get(identity) || 0) + 1);
      residents.push({ id, archetype, jobId: job ?? null, locked: locked === true, identity, arrival });
    }
    return {
      residents: residents.map(({ identity, arrival, ...resident }) => ({
        ...resident,
        ...(identityCounts.get(identity) === 1 ? { clientResidentId: identity } : {}),
        ...(arrivalCounts.get(arrival) === 1 && deskCounts.get(arrival) === 1 && confirmedArrivals.has(arrival)
          ? { refugeeArrivalId: arrival } : {}),
      })),
      jobs: skillsTable.jobs.filter((job) => job.manualAssign && availableRooms.has(job.roomId))
        .map(({ id, name, roomId }) => ({ id, name, roomId })),
    };
  }

  function handleAssignJob(body) {
    // Older published clients omit this field; a supplied identity must match.
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('assign-bunker-mismatch', 'The active bunker has changed. Reopen work assignment.');
    }
    const work = workView();
    const job = skillsTable.jobs.find(({ id }) => id === body.jobId);
    if (job?.manualAssign && !work.jobs.some(({ id }) => id === job.id)) {
      fail('room-not-built', `${job.name} needs a built room.`);
    }
    let result;
    try {
      const { stations, salvage } = supplyShifts.projection(kernel.exportState(), scenario.stockId, availableRoomIds());
      result = laborRules.assign({
        residents: work.residents.map((resident) => ({ ...resident, unlocked: true })),
        posts: [...stations, salvage]
          .filter(station => station.built)
          .map(({jobId,roomId,slots}) => ({jobId,roomId,slots})),
      }, { residentId: body.residentId, jobId: body.jobId });
    } catch (error) {
      if (error instanceof LaborError) fail(error.code, error.message);
      throw error;
    }
    const changed = result.events.length > 0;
    if (changed) {
      kernel.apply([{
        type: 'set-component', payload: { id: body.residentId, name: 'job', value: job.id },
      }]);
    }
    return { residentId: body.residentId, jobId: job.id, jobName: job.name, appliedToKernel: changed };
  }

  function teachingState(state) {
    const classroomBuilt = builtRoomIds.includes(CLASSROOM_ID);
    return {
      unlockedSystems: scenario.unlockedSystems ?? [SYSTEM_TEACHING],
      unlockedRoomIds: classroomBuilt ? [CLASSROOM_ID] : [],
      residents: Object.entries(state.lives).filter(([, life]) => life.alive).map(([id]) => {
        const proficiency = state.proficiency[id]?.[ELECTRICAL_KERNEL_SKILL];
        return { id, skills: proficiency ? { [ELECTRICAL_SKILL.id]: { proficiency } } : {} };
      }),
    };
  }

  function trainingView() {
    const state = teachingState(kernel.exportState());
    const teacherMinimum = skillsTable.proficiencyBands.find(
      ({ id }) => id === ELECTRICAL_SKILL.teaching.teacherMinBand,
    );
    return {
      skillId: ELECTRICAL_SKILL.id,
      skillName: ELECTRICAL_SKILL.name,
      ticks: ELECTRICAL_SKILL.teaching.consumesTicks,
      classroomBuilt: state.unlockedRoomIds.includes(CLASSROOM_ID),
      residents: state.residents.map(({ id, skills }) => {
        const proficiency = skills[ELECTRICAL_SKILL.id]?.proficiency ?? 0;
        const band = skillsTable.proficiencyBands.find(({ min, max }) => proficiency >= min && proficiency <= max);
        return { id, band: band?.id ?? null, canTeach: band?.canTeach === true && band.rank >= teacherMinimum.rank };
      }),
    };
  }

  function generatorView() {
    const state = kernel.exportState();
    const ids = generatorIds(state, scenario.stockId);
    const view = ids.deviceId
      ? generator.project(state, ids)
      : {
        // Legacy saves already depict the starter generator. Its initial
        // condition is materialized by the first explicit generator action.
        installed: true, condition: generator.TARIFF.condition, conditionMax: generator.TARIFF.condition,
        status: 'up', output: generator.TARIFF.output, repairResource: generator.TARIFF.resource,
        repairCost: 0, canRepair: false,
      };
    const bonusPower = roomUpgrades.generatorBonusPower(state, scenario.stockId);
    return { ...view, output: view.output + bonusPower, runTicks: GENERATOR_RUN_TICKS, repairTicks: GENERATOR_REPAIR_TICKS };
  }

  function getBenchmarkQueue(create = false) {
    if (!benchmarkDirectory) return null;
    const hasQueue = fs.existsSync(path.join(benchmarkDirectory, 'jobs'))
      && fs.existsSync(path.join(benchmarkDirectory, 'results'));
    if (!benchmarkQueue && (create || hasQueue)) {
      benchmarkQueue = createBenchmarkQueue({ directory: benchmarkDirectory });
    }
    return benchmarkQueue || null;
  }

  function benchmarkView() {
    const population = livingIds(kernel.exportState()).length;
    if (!benchmarkDirectory) return { status: 'unavailable', population };
    try {
      const known = getBenchmarkQueue()?.get(bunkerId);
      if (known && known.status !== 'missing') return { population, ...known };
    } catch (error) {
      // Benchmark storage is independent of normal gameplay and saves.
      return { status: 'unavailable', population, error: {
        code: error.code || 'benchmark-storage-unavailable',
        message: 'The desktop cannot read benchmark storage.',
      } };
    }
    return { status: population === 100 ? 'eligible' : 'ineligible', population };
  }

  function bunkerCalendar() {
    return readCalendarId(kernel.exportState(), scenario.stockId);
  }

  function benchmarkVersion() {
    return bunkerCalendar() === CALENDAR_V2 ? BENCHMARK_V2 : BENCHMARK_V1;
  }

  function prepareInvitation(groupSize, state = kernel.exportState()) {
    const stockId = scenario.stockId;
    const day = Math.floor(state.tick / time.ticksPerDay);
    const supplies = supplyShifts.projection(state, stockId, availableRoomIds());
    const last = state.entities[stockId].components.lastOperatingSupplyDay;
    if (eventJournal.flags['flag.closed-hatch'] === true) {
      fail('hatch-closed', 'The hatch is closed to arrivals.');
    }
    const stations = Object.fromEntries(supplies.stations.map(({ resource, jobId, built }) => {
      const workerId = livingIds(state).find((id) => state.entities[id].components.job === jobId);
      return [resource, { workerId, operating: built && supplies.enabled && last?.day === day
        && last.resources.includes(resource) }];
    }));
    return planRecruitment(state, {
      stockId, groupSize, day, availableRoomIds: availableRoomIds(), stations,
      hasPendingArrival: eventJournal.pending.length > 0,
    });
  }

  function recruitmentView() {
    const state = kernel.exportState();
    const options = [1, 2, 3].map((groupSize) => {
      try {
        return { ...prepareInvitation(groupSize, state).invitation, available: true };
      } catch (error) {
        if (!(error instanceof RecruitmentError) && error.code !== 'hatch-closed') throw error;
        return { groupSize, available: false, code: error.code, reason: error.message };
      }
    });
    return { bunkerId, options };
  }

  function planSupplyPower(state, supplies) {
    const powerDemand = supplies.enabled ? supplies.stations.reduce((total, station) =>
      total + (station.built ? station.workers * station.power : 0), 0) : 0;
    return planPowerDispatch(state, { ...generatorIds(state, scenario.stockId), powerDemand });
  }

  function resumeBenchmark() {
    try {
      getBenchmarkQueue()?.resume(bunkerId);
    } catch {
      // snapshot() remains usable and reports a benchmark storage error.
    }
  }

  function handleBenchmarkSubmit(body) {
    if (!benchmarkDirectory) {
      fail('benchmark-unavailable', 'Launch the desktop sidecar with --checkpoint-file.');
    }
    if (Object.keys(body).some((key) => !['type', 'expectedBunkerId', 'expectedCheckpointHash'].includes(key))
        || (Object.hasOwn(body, 'expectedCheckpointHash')
          && (typeof body.expectedCheckpointHash !== 'string' || !/^[a-f0-9]{64}$/.test(body.expectedCheckpointHash)))) {
      fail('benchmark-invalid-input', 'Supply only the expected bunker identity and optional checkpoint hash.');
    }
    if (body.expectedBunkerId !== bunkerId) {
      fail('benchmark-bunker-mismatch', 'The active bunker has changed. Refresh its state before submitting.');
    }

    const existing = getBenchmarkQueue()?.get(bunkerId);
    const checkpointHash = existing?.checkpointHash ?? kernel.stateHash();
    if (Object.hasOwn(body, 'expectedCheckpointHash') && body.expectedCheckpointHash !== checkpointHash) {
      fail('benchmark-checkpoint-mismatch', 'The benchmark checkpoint changed. Refresh and choose the action again.');
    }
    if (!existing || existing.status === 'missing') {
      if (livingIds(kernel.exportState()).length !== 100) {
        fail('population-ineligible', 'Benchmark entry requires exactly 100 living residents.');
      }
      getBenchmarkQueue(true).submit({
        bunkerId,
        stockId: scenario.stockId,
        version: benchmarkVersion(),
        kernelSave: kernel.saveJson(),
        checkpointHash,
      });
    } else if (existing.status !== 'completed') {
      getBenchmarkQueue().resume(bunkerId);
    }
    const result = snapshot();
    return {
      ...result,
      command: { type: 'submit-benchmark', ok: true, detail: result.benchmark },
      feedback: result.benchmark.status === 'completed' ? 'Benchmark complete' : 'Benchmark submission recorded',
    };
  }

  function snapshot() {
    syncResourcesFromKernel();
    // Slice A simulates a cable fault during setup. Its report graph is not
    // part of the live kernel and cannot describe current routing.
    const projected = projectHostReport({ ...scenario, infrastructure: undefined });
    const pendingEvent = buildPendingEventPayload();
    const materials = readMaterialsBagFromKernel(kernel, scenario.stockId);
    const state = kernel.exportState();
    const roomIds = availableRoomIds();
    const supplies = supplyShifts.projection(state, scenario.stockId, roomIds);
    const roomUpgradesView = roomUpgrades.projection(state, scenario.stockId, roomIds);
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
      sessionEpoch: sessionEpoch(),
      bunkerId: checkpointPath ? bunkerId : null,
      calendarId: bunkerCalendar(),
      benchmark: benchmarkView(),
      templateId: scenario.crew.templateId,
      difficultyId: scenario.difficultyId,
      commandCount,
      manualCheckpoints: checkpointPath !== null,
      checkpointSlots: checkpointSlots(),
      note: 'Desktop sidecar demo. Pause/Advance talk to Node on localhost. Android cannot run this. Not a finished bunker.',
      hud: projected.hud.snapshot,
      // Kernel inventory bag (incl. minigame loot stocks). Godot Inventory syncs from this.
      materials,
      overlay: { edges: [], available: false },
      crew: crewDocFromIntro(intro),
      work: workView(),
      training: trainingView(),
      generator: generatorView(),
      defense: { ...defenseView(kernel), bunkerId, persistent: checkpointPath !== null },
      supplies: { ...supplies, powerDispatch: planSupplyPower(state, supplies).projection, lastDay: lastSupplyDay === null ? null : structuredClone(lastSupplyDay) },
      roomUpgrades: roomUpgradesView,
      recruitment: recruitmentView(),
      quarantineArrivals: kernel.exportState().entities[scenario.stockId].components.quarantineArrivals || [],
      trade: {
        active: eventJournal.flags[rivalTrade.GATE] === true,
        offers: rivalTrade.quotes(kernel.exportState(), { stockId: scenario.stockId, flags: eventJournal.flags }),
        gold: materials.gold,
        materials,
        bunkerId,
      },
      lastMinigame,
      lastExpand,
      lastLesson: lastLesson === null ? null : { ...lastLesson },
      builtRoomIds: builtRoomIds.slice(),
      classroomBuild: {
        roomId: CLASSROOM_ID,
        name: roomsTable.rooms.find(({ id }) => id === CLASSROOM_ID).name,
        ...construction.buildCost(CLASSROOM_ID),
      },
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

  function chipBagFromKernel(targetKernel = kernel) {
    const stocks = readKernelStocks(targetKernel, scenario.stockId);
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

  function defenseView(targetKernel) {
    const state = targetKernel.exportState();
    const rows = state.entities[scenario.stockId].components[defense.COMPONENT]?.raids || [];
    const open = rows.find(row => row.result === null);
    const last = [...rows].reverse().find(row => row.result !== null);
    const integrity = state.defense.integrity[scenario.stockId];
    return {
      integrity: integrity?.value ?? null, maxIntegrity: integrity?.max ?? null,
      pending: open ? {waveId: open.waveId, seed: open.seed, board: raidHold.createGame(open.seed).board} : null,
      lastResult: last ? structuredClone(last.result) : null,
    };
  }

  function reconcileDefense(targetKernel) {
    const state = targetKernel.exportState();
    const rows = state.entities[scenario.stockId].components[defense.COMPONENT]?.raids || [];
    for (const row of rows) {
      if (row.result === null && state.defense.waves[row.waveId]?.status === 'struck') {
        const prepared = defense.reconcile(targetKernel.exportState(), {stockId: scenario.stockId, waveId: row.waveId});
        if (prepared.commands.length) targetKernel.apply(prepared.commands);
      }
    }
  }

  function advanceSimulation(targetKernel, ticks, drawEvent) {
    const chipsBefore = chipBagFromKernel(targetKernel);
    const shifts = [];
    const salvageShifts = [];
    const roomUpgradeBonuses = [];
    let roomMoraleBonus = 0;
    let powerDispatch = null;
    let lastDayReceipt = null;
    const supplyRooms = availableRoomIds();
    const stepped = advanceWithDayCycle(targetKernel, {
      ticks,
      stockId: scenario.stockId,
      ticksPerDay: time.ticksPerDay,
      beforeDay: (dayKernel, state) => {
        const bonusPlan = roomUpgrades.planDayBonuses(state, scenario.stockId, supplyRooms);
        if (bonusPlan.commands.length > 0) {
          dayKernel.apply(bonusPlan.commands);
          state = dayKernel.exportState();
        }
        if (bonusPlan.bonuses.length > 0) roomUpgradeBonuses.push(...bonusPlan.bonuses);
        if (bonusPlan.moraleBonus > 0) roomMoraleBonus += bonusPlan.moraleBonus;
        const supplies = supplyShifts.projection(state, scenario.stockId, supplyRooms);
        let dailyDispatch = null;
        const dispatch = planSupplyPower(state, supplies);
        if (dispatch.commands.length > 0) {
          dayKernel.apply(dispatch.commands);
          powerDispatch = dispatch.projection;
          dailyDispatch = { potentialPower: dispatch.projection.potentialPower, fuelCost: dispatch.projection.fuelCost, wear: dispatch.projection.wear };
          state = dayKernel.exportState();
        }
        const { commands, completed, salvage } = supplyShifts.planDay(state, scenario.stockId, supplyRooms);
        const day = Math.floor((state.tick + 1) / time.ticksPerDay);
        lastDayReceipt = { day, tick: state.tick + 1, shifts: structuredClone(completed), powerDispatch: dailyDispatch };
        if (completed.length > 0) {
          commands.push({ type: 'set-component', payload: {
            id: scenario.stockId, name: 'lastOperatingSupplyDay',
            value: { day, resources: completed.map(({ resource }) => resource) },
          } });
        }
        if (salvage) {
          const receipt = { day, ...salvage };
          commands.push({ type: 'set-component', payload: {
            id: scenario.stockId, name: supplyShifts.SALVAGE_RECEIPT, value: receipt,
          } });
          salvageShifts.push(receipt);
        }
        if (commands.length > 0) dayKernel.apply(commands);
        shifts.push(...completed);
      },
    });
    reconcileDefense(targetKernel);
    const eventDay = stepped.daysApplied > 0
      ? runEvents(() => eventRules.advanceDay(eventJournal, stepped.daysApplied))
      : null;
    let journal = eventDay || eventJournal;
    if (roomMoraleBonus > 0) {
      journal = {
        ...journal,
        morale: Math.min(100, Math.round((journal.morale + roomMoraleBonus) * 10) / 10),
      };
    }
    const arrivals = applyQuarantineArrivals(targetKernel, eventDay?.events[0]?.fired || []);
    const chipDeltas = diffChipValues(chipsBefore, chipBagFromKernel(targetKernel));
    const chanceTick = eventDrawVersion === 1 ? targetKernel.tick : targetKernel.tick - targetKernel.tick % time.ticksPerDay;
    const chanceDrawn = journal.pending.length === 0 && (
      drawEvent === true || (drawEvent !== false && eventDay !== null
        && chanceUnit(journal.seed || journalSeedFrom(scenario.seed), chanceTick) < eventDrawChance)
    );
    if (chanceDrawn) journal = runEvents(() => drawFromPool(journal));
    return {
      journal,
      lastDayReceipt,
      detail: {
        ...stepped,
        supplyShifts: shifts,
        salvageShifts,
        roomUpgradeBonuses,
        powerDispatch,
        arrivals,
        chipDeltas,
        eventDay: eventDay ? {
          day: eventDay.day,
          fired: eventDay.events[0]?.fired || [],
          appliedToKernel: false,
        } : null,
        chanceDrawn,
        pendingEvent: buildPendingEventPayload(journal),
      },
    };
  }

  function availableRoomIds() {
    return roomsTable.rooms.filter((room) => room.startingPresent || builtRoomIds.includes(room.id))
      .map((room) => room.id);
  }

  function configureSupplyShifts(body) {
    if (typeof body.enabled !== 'boolean') {
      fail('invalid-supply-setting', 'Choose whether daily supply shifts should run.');
    }
    const { enabled } = body;
    const previous = supplyShifts.projection(kernel.exportState(), scenario.stockId, availableRoomIds());
    if (previous.enabled !== enabled) {
      kernel.apply([{ type: 'set-component', payload: {
        id: scenario.stockId, name: supplyShifts.COMPONENT, value: enabled,
      } }]);
    }
    return { enabled, appliedToKernel: previous.enabled !== enabled };
  }

  function upgradeSupply(body) {
    let prepared;
    try {
      prepared = supplyShifts.upgrade(kernel.exportState(), scenario.stockId, availableRoomIds(), body.roomId, body.expectedLevel);
    } catch (error) {
      if (typeof error.code === 'string') fail(error.code, error.message);
      throw error;
    }
    kernel.apply(prepared.commands);
    return {roomId:body.roomId,level:prepared.level,cost:prepared.cost,appliedToKernel:true};
  }

  function handleUpgradeRoom(body) {
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('upgrade-bunker-mismatch', 'The active bunker has changed. Reopen room upgrades.');
    }
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    if (!roomId || !roomUpgrades.isKnownRoom(roomId)) {
      fail('unknown-room', `Unknown upgradeable room: ${roomId || '(missing)'}.`);
    }
    const roomIds = availableRoomIds();
    if (roomUpgrades.isSupplyDelegatedRoom(roomId)) {
      const station = supplyShifts.projection(kernel.exportState(), scenario.stockId, roomIds)
        .stations.find((row) => row.roomId === roomId);
      let expectedSupplyLevel = station.level;
      if (Object.hasOwn(body, 'expectedLevel') && body.expectedLevel !== undefined) {
        if (!Number.isInteger(body.expectedLevel)) {
          fail('stale-supply-level', 'Refresh the station before upgrading.');
        }
        expectedSupplyLevel = body.expectedLevel + 1;
      }
      const delegated = upgradeSupply({ roomId, expectedLevel: expectedSupplyLevel });
      const updated = roomUpgrades.projection(kernel.exportState(), scenario.stockId, roomIds).byRoomId[roomId];
      return {
        roomId,
        category: updated.category,
        level: updated.level,
        maxLevel: roomUpgrades.MAX_LEVEL,
        supplyLevel: delegated.level,
        cost: delegated.cost,
        effect: updated.effect,
        delegatedTo: 'upgrade-supply',
        appliedToKernel: true,
      };
    }
    const hasExpectedLevel = Object.hasOwn(body, 'expectedLevel') && body.expectedLevel !== undefined;
    let prepared;
    try {
      prepared = roomUpgrades.planUpgrade(
        kernel.exportState(),
        scenario.stockId,
        roomIds,
        roomId,
        hasExpectedLevel ? body.expectedLevel : undefined,
      );
    } catch (error) {
      if (typeof error.code === 'string') fail(error.code, error.message);
      throw error;
    }
    kernel.apply(prepared.commands);
    return {
      roomId: prepared.roomId,
      category: prepared.category,
      level: prepared.level,
      maxLevel: prepared.maxLevel,
      cost: prepared.cost,
      effect: prepared.effect,
      delegatedTo: null,
      appliedToKernel: true,
    };
  }

  function applyQuarantineArrivals(targetKernel, fired) {
    const outcomes = [];
    for (const row of fired) {
      if (row.eventId !== refugeeArrival.EVENT_ID || row.choiceId !== 'quarantine') continue;
      const occurrenceId = row.id.replace(/:delay:\d+$/, '');
      const options = { stockId: scenario.stockId, occurrenceId };
      const state = targetKernel.exportState();
      const prior = state.entities[scenario.stockId].components.quarantineArrivals || [];
      if (prior.some((entry) => entry.occurrenceId === occurrenceId)) continue;
      const group = (state.entities[scenario.stockId].components.refugeeDesk || [])
        .find((entry) => entry.occurrenceId === occurrenceId);
      if (group && group.decision !== null) continue;
      let offer = refugeeArrival.projectArrival(targetKernel.exportState(), options);
      if (!offer) {
        const prepared = refugeeArrival.prepareArrival(targetKernel.exportState(), {
          stockId: scenario.stockId,
          pending: { eventId: refugeeArrival.EVENT_ID, occurrenceId },
        });
        targetKernel.apply(prepared.commands);
        offer = prepared.publicOffer;
      }
      const decision = refugeeArrival.planArrivalDecision(targetKernel.exportState(), {
        ...options, choiceId: offer.canAdmit ? 'admit' : 'turn-away',
      });
      targetKernel.apply(decision.commands);
      const outcome = { ...decision.outcome, reason: offer.canAdmit ? 'quarantine-complete' : 'capacity-unavailable' };
      targetKernel.apply([{ type: 'set-component', payload: {
        id: scenario.stockId, name: 'quarantineArrivals', value: [...prior, outcome],
      } }]);
      outcomes.push(outcome);
    }
    return outcomes;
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
    try {
      roomUpgrades.readLevels(loadedKernel.exportState(), host.scenario.stockId);
    } catch (err) {
      fail('invalid-save', `room upgrades rejected: ${err.message}`);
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
    const result = advanceSimulation(kernel, ticks, body.drawEvent);
    const sabotage = council.onAdvance(ticks);
    eventJournal = result.journal;
    if (result.lastDayReceipt !== null) lastSupplyDay = result.lastDayReceipt;
    if (result.detail.chanceDrawn) persistPendingEvent();
    return {
      ...result.detail,
      sabotage: sabotage || null,
    };
  }

  function handleGeneratorAction(type, body) {
    // Older clients may omit this field; a supplied identity must match.
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('generator-bunker-mismatch', 'The active bunker has changed. Reopen the generator.');
    }
    if (!Number.isSafeInteger(body.expectedTick)) {
      fail('invalid-expected-tick', 'Refresh the bunker before using the generator.');
    }
    if (body.expectedTick !== kernel.tick) {
      fail('stale-tick', 'The bunker clock changed. Refresh before using the generator.');
    }
    const repairing = type === 'repair-generator';
    const ticks = repairing ? GENERATOR_REPAIR_TICKS : GENERATOR_RUN_TICKS;
    const chipsBefore = chipBagFromKernel();
    const staged = makeLoggedKernel(loadKernel(kernel.save()), commandLog);
    const stagedKernel = staged.kernel;
    const ids = installStarterGenerator(stagedKernel, scenario.stockId);
    const state = stagedKernel.exportState();
    let batch;
    try {
      batch = repairing ? generator.repairBatch(state, ids) : generator.runBatch(state, ids);
    } catch (error) {
      if (typeof error.code === 'string') fail(error.code, error.message);
      throw error;
    }
    const previous = generator.project(state, ids);
    const genBonus = repairing ? 0 : roomUpgrades.generatorBonusPower(state, scenario.stockId);
    const result = advanceSimulation(stagedKernel, ticks);
    const fullBatch = genBonus > 0
      ? [...batch, { type: 'produce', payload: { id: scenario.stockId, resource: 'power', amount: genBonus } }]
      : batch;
    stagedKernel.apply(fullBatch);
    kernel = stagedKernel;
    commandLog = staged.log;
    eventJournal = result.journal;
    if (result.lastDayReceipt !== null) lastSupplyDay = result.lastDayReceipt;
    return {
      ...result.detail,
      chipDeltas: diffChipValues(chipsBefore, chipBagFromKernel()),
      condition: generator.project(kernel.exportState(), ids).condition,
      powerProduced: repairing ? 0 : previous.output + genBonus,
      sparePartsSpent: repairing ? previous.repairCost : 0,
      appliedToKernel: true,
    };
  }

  function handleTeachSkill(body) {
    // Existing published clients may omit this field; a supplied identity must match.
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('lesson-bunker-mismatch', 'The active bunker has changed. Reopen the lesson.');
    }
    if (!Number.isSafeInteger(body.expectedTick)) {
      fail('invalid-expected-tick', 'Refresh the bunker before starting a lesson.');
    }
    if (body.expectedTick !== kernel.tick) {
      fail('stale-tick', 'The bunker clock changed. Refresh before starting a lesson.');
    }
    if (body.skillId !== ELECTRICAL_SKILL.id) fail('unknown-skill', 'Only Electrical lessons are available.');
    if (!builtRoomIds.includes(CLASSROOM_ID)) fail('room-not-built', 'Build the Classroom before teaching.');

    const state = kernel.exportState();
    for (const id of [body.teacherId, body.learnerId]) {
      if (typeof id !== 'string' || !Object.hasOwn(state.lives, id) || !state.lives[id].alive) {
        fail('unknown-resident', 'Choose a living teacher and learner.');
      }
    }
    let lesson;
    try {
      [lesson] = teachingRules.teach(teachingState(state), {
        teacherId: body.teacherId,
        learnerId: body.learnerId,
        skillId: body.skillId,
      }).events;
    } catch (error) {
      if (error instanceof TeachingError) fail(error.code, error.message);
      throw error;
    }
    const { teacherId, learnerId, skillId, fromBand, toBand, ticksConsumed: ticks } = lesson;
    const level = skillsTable.proficiencyBands.find(({ id }) => id === toBand).min;
    const staged = makeLoggedKernel(loadKernel(kernel.save()), commandLog);
    const stagedKernel = staged.kernel;
    let result;
    try {
      // A lesson spends time even when paused, and preserves the pause setting.
      result = advanceSimulation(stagedKernel, ticks);
      const { lives } = stagedKernel.exportState();
      if (!lives[teacherId]?.alive || !lives[learnerId]?.alive) {
        fail('lesson-interrupted', 'The teacher or learner cannot complete this lesson.');
      }
      const commands = [];
      if (state.proficiency[learnerId]?.[ELECTRICAL_KERNEL_SKILL] > 0) {
        commands.push({
          type: 'forget-proficiency',
          payload: { id: learnerId, skill: ELECTRICAL_KERNEL_SKILL },
        });
      }
      commands.push({
        type: 'grant-proficiency',
        payload: { id: learnerId, skill: ELECTRICAL_KERNEL_SKILL, level },
      });
      stagedKernel.apply(commands);
    } catch (error) {
      if (error instanceof KernelError) fail(error.code, error.message);
      throw error;
    }
    kernel = stagedKernel;
    commandLog = staged.log;
    eventJournal = result.journal;
    if (result.lastDayReceipt !== null) lastSupplyDay = result.lastDayReceipt;
    lastLesson = { teacherId, learnerId, skillId, fromBand, toBand, ticks };
    return { ...result.detail, ...lastLesson, skillName: ELECTRICAL_SKILL.name, appliedToKernel: true };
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
    const nextScenario = runSliceAScenario({
      seed: scenario.seed,
      templateId: nextTemplate,
      difficultyId: scenario.difficultyId,
      crewSelection: selection,
      interactiveTeaching: true,
      calendarId: bunkerCalendar(),
    });
    const nextBuilt = buildKernel(nextScenario);
    const nextIntro = runIntroFlow({ seed: scenario.seed, templateId: introTemplate });
    // Prefer sealed selection counts in the sidecar crew doc (presentation + HUD).
    intro = {
      ...nextIntro,
      crew: {
        ...nextIntro.crew,
        templateId: accepted.templateId || nextTemplate || 'crew.selection',
        ok: accepted.ok === true,
        size: accepted.size,
        cost: accepted.cost,
        remainingPoints: accepted.remainingPoints,
        members: Array.isArray(accepted.members) ? accepted.members : nextIntro.crew.members,
      },
    };
    scenario = nextScenario;
    kernel = nextBuilt.kernel;
    commandLog = nextBuilt.log;
    council = createCouncil({ kernel, scenario, seed: scenario.seed });
    paused = true;
    lastMinigame = null;
    lastExpand = null;
    lastLesson = null;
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
    if (result.minigameId === 'minigame.raid' || result.minigameId === 'raid-hold') {
      fail('raid-authoritative', 'Use the authoritative defense commands for raid defense.');
    }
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
    const granted = { ...(applied.rewards || {}) };
    if ((applied.minigameId === 'minigame.ruin-crawl' || applied.minigameId === 'minigame.scavenge')
        && applied.score >= 60) {
      granted.sand = (granted.sand || 0) + 2;
    }
    const resourceKeys = Object.keys(granted);
    for (let i = 0; i < resourceKeys.length; i += 1) {
      const name = resourceKeys[i];
      if (name === 'gold') continue;
      produceStock(name, granted[name]);
    }
    if (Number.isInteger(granted.gold) && granted.gold > 0) {
      produceStock('gold', granted.gold);
    }
    const powerCost = Number.isInteger(body.powerCost)
      ? body.powerCost
      : (Number.isInteger(result.powerCost) ? result.powerCost : 0);
    let powerSpent = 0;
    if (applied.minigameId === 'minigame.convoy-run' && powerCost > 0) {
      powerSpent = Math.min(stocks.power, powerCost);
      if (powerSpent > 0) {
        consumeStock('power', powerSpent);
      }
    }
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    lastMinigame = {
      minigameId: applied.minigameId,
      score: applied.score,
      rewards: granted,
      powerSpent,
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
      eventJournal = runEvents(() => drawFromPool(eventJournal));
    }
    const pendingEvent = persistPendingEvent();
    return {
      drawn: true,
      pendingEvent,
      eventJournal: journalView(),
      appliedToKernel: false,
    };
  }

  function handleInviteTravelers(body) {
    if (body.expectedBunkerId !== bunkerId) fail('recruitment-bunker-mismatch', 'The active bunker has changed.');
    const state = kernel.exportState();
    const planned = prepareInvitation(body.groupSize, state);
    const nextJournal = runEvents(() => eventRules.schedule(eventJournal, refugeeArrival.EVENT_ID));
    const pending = nextJournal.pending[0];
    const prepared = refugeeArrival.prepareArrival(state, {
      stockId: scenario.stockId, pending, flags: nextJournal.flags, groupSize: planned.invitation.groupSize,
    });
    kernel.apply([...planned.commands, ...prepared.commands]);
    eventJournal = nextJournal;
    return { ...planned.invitation, occurrenceId: pending.occurrenceId, appliedToKernel: true };
  }

  function handleEventChoose(body) {
    // Older published clients omit this field; a supplied identity must match.
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('event-bunker-mismatch', 'The active bunker has changed. Reopen the event.');
    }
    const choiceId = typeof body.choiceId === 'string' ? body.choiceId.trim() : '';
    if (!choiceId) fail('missing-choice', 'choiceId is required');
    const id = typeof body.occurrenceId === 'string' && body.occurrenceId.trim()
      ? body.occurrenceId.trim()
      : (typeof body.eventId === 'string' && body.eventId.trim()
        ? body.eventId.trim()
        : '');
    if (!id) fail('missing-event', 'occurrenceId or eventId is required');
    const pending = eventJournal.pending.find((row) => row.occurrenceId === id || row.eventId === id);
    let arrivalOutcome = null;
    if (pending?.eventId === refugeeArrival.EVENT_ID && choiceId === 'quarantine') {
      if (stockOf(kernel.exportState(), scenario.stockId, 'medicine') < 1) {
        fail('insufficient-medicine', 'Quarantine requires one medicine.');
      }
      const prepared = refugeeArrival.prepareArrival(kernel.exportState(), {
        stockId: scenario.stockId, pending, flags: eventJournal.flags,
      });
      kernel.apply(prepared.commands);
      kernel.apply([{ type: 'consume', payload: { id: scenario.stockId, resource: 'medicine', amount: 1 } }]);
    }
    if (pending?.eventId === refugeeArrival.EVENT_ID && (choiceId === 'admit' || choiceId === 'turn-away')) {
      try {
        const options = { stockId: scenario.stockId, occurrenceId: pending.occurrenceId, choiceId };
        if (!refugeeArrival.projectArrival(kernel.exportState(), options)) {
          const prepared = refugeeArrival.prepareArrival(kernel.exportState(), {
            stockId: scenario.stockId, pending, flags: eventJournal.flags,
          });
          kernel.apply(prepared.commands);
        }
        const decision = refugeeArrival.planArrivalDecision(kernel.exportState(), options);
        kernel.apply(decision.commands);
        arrivalOutcome = decision.outcome;
      } catch (error) {
        if (typeof error.code === 'string') fail(error.code, error.message);
        throw error;
      }
    }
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
      arrival: arrivalOutcome,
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
    // Older published clients omit this field; a supplied identity must match.
    if (Object.hasOwn(body, 'expectedBunkerId') && body.expectedBunkerId !== bunkerId) {
      fail('expand-bunker-mismatch', 'The active bunker has changed. Reopen construction.');
    }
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
    const materialCosts = Object.entries(materials);
    if (materialCosts.length === 0) {
      fail('invalid-cost', `${roomId} has no material cost`);
    }

    const state = kernel.exportState();
    for (const [resource, required] of materialCosts) {
      const available = stockOf(state, scenario.stockId, resource);
      if (available < required) {
        fail('insufficient-materials', `not enough ${resource} to build ${roomId} (${available}/${required})`);
      }
    }

    const chipsBefore = chipBagFromKernel();
    const nextBuiltRoomIds = [...builtRoomIds, roomId];
    const commands = materialCosts.map(([resource, amount]) => ({
      type: 'consume',
      payload: { id: scenario.stockId, resource, amount },
    }));
    commands.push({
      type: 'set-component',
      payload: { id: scenario.stockId, name: 'builtRooms', value: nextBuiltRoomIds },
    });
    kernel.apply(commands);
    builtRoomIds = nextBuiltRoomIds;
    const chipsAfter = chipBagFromKernel();
    const chipDeltas = diffChipValues(chipsBefore, chipsAfter);
    lastExpand = {
      roomId,
      spent: { ...materials },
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
    const arrivals = applyQuarantineArrivals(kernel, fired);
    return {
      days,
      day: eventJournal.day,
      fired,
      arrivals,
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

  function applyCommand(type, body) {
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
      case 'teach-skill':
        detail = handleTeachSkill(body);
        break;
      case 'run-generator':
      case 'repair-generator':
        detail = handleGeneratorAction(type, body);
        break;
      case 'assign-job':
        detail = handleAssignJob(body);
        break;
      case 'configure-supply-shifts':
        detail = configureSupplyShifts(body);
        break;
      case 'invite-travelers':
        detail = handleInviteTravelers(body);
        break;
      case 'upgrade-supply':
        detail = upgradeSupply(body);
        break;
      case 'upgrade-room':
        detail = handleUpgradeRoom(body);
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
        scenario = runSliceAScenario({ seed, templateId, difficultyId, interactiveTeaching: true, calendarId: CALENDAR_V2 });
        {
          const rebuilt = buildKernel(scenario);
          kernel = rebuilt.kernel;
          commandLog = rebuilt.log;
        }
        council = createCouncil({ kernel, scenario, seed: scenario.seed });
        bunkerId = allocateBunkerId();
        intro = runIntroFlow({ seed, templateId });
        paused = true;
        lastMinigame = null;
        lastExpand = null;
        lastSave = null;
        lastLesson = null;
        lastSupplyDay = null;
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

  function command(raw) {
    const body = normalizeCommand(raw);
    const type = typeof body.type === 'string' ? body.type.trim() : '';
    if (!type) fail('missing-type', 'command.type is required');
    if (Object.hasOwn(body, 'expectedSessionEpoch')) {
      if (body.expectedSessionEpoch !== sessionEpoch()) {
        fail('session-epoch-mismatch', 'The bunker session changed. Refresh and choose the action again.');
      }
      // Epoch is a generic transport guard, not a game-command field. Removing
      // it preserves existing strict handler schemas and serialized replays.
      delete body.expectedSessionEpoch;
    }
    if (type === 'start-defense' || type === 'finish-defense') {
      if (body.expectedBunkerId !== bunkerId) {
        fail('defense-bunker-mismatch', 'The active bunker has changed. Refresh its state before defending.');
      }
      let startTokens;
      if (type === 'start-defense') {
        if (typeof body.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(body.requestId)) {
          fail('invalid-defense-request', 'A stable defense requestId is required.');
        }
        startTokens = kernel.exportState().entities[scenario.stockId].components.desktopDefenseStarts || {};
        if (Object.hasOwn(startTokens, body.requestId)) {
          return {...snapshot(),command:{type,ok:true,detail:{waveId:startTokens[body.requestId]}},feedback:'Defense start already confirmed.'};
        }
      }
      let prepared;
      let defenseSalvage = null;
      try {
        const stateBeforeDefense = kernel.exportState();
        const args = {stockId: scenario.stockId, waveId: body.waveId, inputs: body.inputs};
        prepared = type === 'start-defense' ? defense.start(stateBeforeDefense, args) : defense.finish(stateBeforeDefense, args);
        if (type === 'start-defense') prepared.commands.push({type:'set-component',payload:{id:scenario.stockId,name:'desktopDefenseStarts',value:{...startTokens,[body.requestId]:prepared.waveId}}});
        if (type === 'finish-defense' && !prepared.replayed
            && (prepared.result.damage === 0 || prepared.result.score >= 50)) {
          defenseSalvage = { 'spare-parts': 2, metal: 2, gold: 10 };
          for (const [resource, amount] of Object.entries(defenseSalvage)) {
            if (!stateBeforeDefense.resources || !Object.hasOwn(stateBeforeDefense.resources, resource)) {
              prepared.commands.push({ type: 'define-resource', payload: { name: resource, unit: 'count' } });
            }
            prepared.commands.push({ type: 'produce', payload: { id: scenario.stockId, resource, amount } });
          }
        }
      } catch (error) {
        if (typeof error.code === 'string') fail(error.code, error.message);
        throw error;
      }
      if (prepared.replayed) return {...snapshot(), command:{type,ok:true,detail:prepared.result},feedback:'Defense already confirmed.'};
      const previous = saveCheckpoint();
      try {
        kernel.apply(prepared.commands);
        commandCount += 1;
        const result = snapshot();
        if (checkpointPath) writeCheckpointFile(checkpointPath);
        const feedback = type === 'start-defense'
          ? 'Attack incoming.'
          : (defenseSalvage
            ? 'Defense confirmed. Salvage: +2 spare-parts, +2 metal, +10 gold.'
            : 'Defense confirmed.');
        return {...result,command:{type,ok:true,detail:prepared.result || {waveId:prepared.waveId}},feedback};
      } catch (error) {
        loadCheckpoint(previous, false);
        throw error;
      }
    }
    if (type === 'trade-rival') {
      if (body.expectedBunkerId !== bunkerId) fail('trade-bunker-mismatch', 'The active bunker has changed.');
      let prepared;
      try {
        prepared = rivalTrade.plan(kernel.exportState(), { stockId: scenario.stockId, flags: eventJournal.flags }, body);
      } catch (error) {
        if (typeof error.code === 'string') fail(error.code, error.message);
        throw error;
      }
      if (prepared.replayed) {
        return { ...snapshot(), command: { type, ok: true, detail: prepared.result }, feedback: 'Trade already confirmed.' };
      }
      const previous = saveCheckpoint();
      try {
        kernel.apply(prepared.commands);
        commandCount += 1;
        const result = snapshot();
        if (checkpointPath) writeCheckpointFile(checkpointPath);
        return { ...result, command: { type, ok: true, detail: prepared.result }, feedback: 'Trade confirmed.' };
      } catch (error) {
        loadCheckpoint(previous, false);
        throw error;
      }
    }
    if (type === 'save-checkpoint' || type === 'restore-checkpoint') {
      return handleNamedCheckpoint(type, body.name);
    }
    if (type === 'submit-benchmark') return handleBenchmarkSubmit(body);
    if (type === 'benchmark-ranking') {
      return {
        ...snapshot(),
        benchmarkRanking: readBenchmarkRanking(benchmarkDirectory, benchmarkVersion()),
        command: { type, ok: true },
      };
    }
    const stagedAction = type === 'teach-skill' || type === 'run-generator' || type === 'repair-generator'
      || type === 'event-choose' || type === 'event_choose'
      || type === 'invite-travelers'
      || type === 'advance' || type === 'advance-tick'
      || type === 'event-advance-day' || type === 'event_advance_day';
    if (!checkpointPath && !stagedAction) {
      const result = applyCommand(type, body);
      if (type === 'reset') {
        restoreGeneration += 1;
        result.sessionEpoch = sessionEpoch();
      }
      return result;
    }
    const previous = saveCheckpoint();
    try {
      const result = applyCommand(type, body);
      if (checkpointPath) writeCheckpointFile(checkpointPath);
      if (type === 'reset') {
        restoreGeneration += 1;
        result.sessionEpoch = sessionEpoch();
      }
      if (writeLiveEvent) writePendingEventFile(result.pendingEvent);
      return result;
    } catch (error) {
      loadCheckpoint(previous, !stagedAction);
      throw error;
    }
  }

  if (checkpointPath) {
    let saved;
    try {
      saved = fs.readFileSync(checkpointPath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (saved !== undefined) {
      loadCheckpoint(saved);
    } else {
      try {
        writeCheckpointFile(checkpointPath, true);
      } catch (error) {
        if (error.code !== 'checkpoint-exists') throw error;
        loadCheckpoint(fs.readFileSync(checkpointPath, 'utf8'));
      }
    }
    resumeBenchmark();
  }

  function defenseReceipt({ expectedBunkerId, requestId, waveId, inputHash }) {
    if (!checkpointPath) fail('defense-receipt-unavailable', 'A persistent host checkpoint is required.');
    if (typeof expectedBunkerId !== 'string' || expectedBunkerId.length === 0) fail('invalid-defense-receipt', 'A bunker identifier is required.');
    if (expectedBunkerId !== bunkerId) fail('defense-bunker-mismatch', 'The active bunker has changed.');
    try {
      const receipt = require('./defenseReceipt').lookup(kernel.exportState(), { stockId: scenario.stockId, requestId, waveId, inputHash });
      return { ok: true, bunkerId, sessionEpoch: sessionEpoch(), ...receipt };
    } catch (error) {
      if (typeof error.code === 'string') fail(error.code, error.message);
      throw error;
    }
  }

  function tradeReceipt({ expectedBunkerId, transactionId, offerId }) {
    if (typeof expectedBunkerId !== 'string' || expectedBunkerId.length === 0) fail('invalid-trade-receipt', 'A bunker identifier is required.');
    if (expectedBunkerId !== bunkerId) fail('trade-bunker-mismatch', 'The active bunker has changed.');
    if (typeof transactionId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(transactionId)
        || typeof offerId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(offerId)) {
      fail('invalid-trade-receipt', 'Valid transaction and offer identifiers are required.');
    }
    return { ok: true, bunkerId, sessionEpoch: sessionEpoch(), transactionId, offerId,
      receipt: rivalTrade.receipt(kernel.exportState(), scenario.stockId, transactionId, offerId) };
  }

  return {
    playable: true,
    playableScope: 'desktop-sidecar',
    completeGame: false,
    androidSidecar: false,
    snapshot,
    tradeReceipt,
    defenseReceipt,
    command,
    saveCheckpoint,
    loadCheckpoint,
    pendingEventPayload: buildPendingEventPayload,
    closeBenchmark: () => benchmarkQueue?.close(),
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
