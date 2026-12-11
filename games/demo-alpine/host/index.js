'use strict';

/**
 * Headless host for the Alpine Watch smoke pack.
 *
 * Loads games/demo-alpine/content, asks the generic kernel to record
 * a storehouse, produce and consume berries and timber, and advance one
 * Alpine Watch day. A bounded soak can then walk a few more days.
 * Pack ids stay in this folder. The kernel is not modified here.
 * This is not a product and not a Godot session.
 */

const { createKernel, loadKernel, replay } = require('../../../simulation/kernel');
const { validatePack } = require('../content/validatePack');

const manifest = require('../content/manifest.json');
const time = require('../content/time.json');
const rooms = require('../content/rooms.json');
const resources = require('../content/resources.json');

const PACK_ID = 'demo-alpine';
const STOCK_ID = 'e1';
const RESOURCE_UNIT = 'count';
const RATION_PRODUCE = 5;
const RATION_CONSUME = 2;
const SCRAP_CONSUME = 3;
const SOAK_DAYS = 7;
const SOAK_DAYS_MAX = 14;
const SOAK_RATION_EACH_DAY = 1;

class ScenarioHostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ScenarioHostError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new ScenarioHostError(code, message);
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function applyBatch(kernel, batches, commands) {
  kernel.apply(commands);
  batches.push(commands.map((command) => ({
    type: command.type,
    payload: command.payload,
  })));
}

function roomIdsFrom(table) {
  const list = Array.isArray(table.rooms) ? table.rooms : [];
  const ids = [];
  for (let i = 0; i < list.length; i += 1) {
    const room = list[i];
    if (room && typeof room.id === 'string') ids.push(room.id);
  }
  return ids;
}

function resourceIdsFrom(table) {
  const list = Array.isArray(table.resources) ? table.resources : [];
  const ids = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (item && typeof item.id === 'string') ids.push(item.id);
  }
  return ids;
}

/**
 * Parsed Alpine Watch pack after demo validation.
 * Does not start a world.
 */
function loadPack() {
  const pack = {
    manifest,
    modules: { time, rooms, resources },
  };
  validatePack(pack);
  if (pack.manifest.id !== PACK_ID) {
    fail('wrong-pack', 'Alpine Watch host only loads demo-alpine');
  }
  return pack;
}

function readPackMeta(pack) {
  const packId = pack.manifest.id;
  const ticksPerDay = pack.modules.time.ticksPerDay;
  const tickDurationMinutes = pack.modules.time.tickDurationMinutes;
  const startingScrap = pack.modules.resources.startingScrap;
  const roomIds = roomIdsFrom(pack.modules.rooms);
  const resourceIds = resourceIdsFrom(pack.modules.resources);

  if (packId !== PACK_ID) fail('wrong-pack', 'pack id must be demo-alpine');
  if (resourceIds.indexOf('berries') === -1 || resourceIds.indexOf('timber') === -1) {
    fail('missing-stock', 'Alpine Watch needs berries and timber');
  }
  if (!Number.isInteger(startingScrap) || startingScrap < 1) {
    fail('starting-timber', 'startingScrap must be a positive integer');
  }
  if (startingScrap <= SCRAP_CONSUME) {
    fail('starting-timber', 'startingScrap must exceed the smoke consume');
  }
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail('time-mismatch', 'ticksPerDay must be a positive integer');
  }

  return {
    packId,
    ticksPerDay,
    tickDurationMinutes,
    startingScrap,
    roomIds,
    resourceIds,
    purpose: pack.manifest.purpose,
    setting: pack.modules.rooms.setting,
  };
}

function openStorehouse(seed, meta) {
  const kernel = createKernel({ seed });
  const batches = [];

  const defineResources = [];
  for (let i = 0; i < meta.resourceIds.length; i += 1) {
    defineResources.push({
      type: 'define-resource',
      payload: { name: meta.resourceIds[i], unit: RESOURCE_UNIT },
    });
  }
  applyBatch(kernel, batches, defineResources);

  applyBatch(kernel, batches, [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: STOCK_ID } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'role', value: 'stock' } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'packId', value: meta.packId } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'setting', value: meta.setting } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'rooms', value: meta.roomIds.slice() } },
  ]);

  applyBatch(kernel, batches, [
    { type: 'produce', payload: { id: STOCK_ID, resource: 'timber', amount: meta.startingScrap } },
    { type: 'produce', payload: { id: STOCK_ID, resource: 'berries', amount: RATION_PRODUCE } },
  ]);

  return { kernel, batches };
}

function stocksFrom(kernel) {
  const state = kernel.exportState();
  return {
    berries: stockOf(state, STOCK_ID, 'berries'),
    timber: stockOf(state, STOCK_ID, 'timber'),
    water: stockOf(state, STOCK_ID, 'water'),
    charge: stockOf(state, STOCK_ID, 'charge'),
  };
}

function reportBase(meta, seed, kernel, batches, checkpoint) {
  return {
    playable: false,
    product: false,
    godot: false,
    kernelBound: true,
    packId: meta.packId,
    purpose: meta.purpose,
    scenarioId: `${meta.packId}.alpine-watch`,
    seed,
    stateHash: kernel.stateHash(),
    tick: kernel.tick,
    ticksPerDay: meta.ticksPerDay,
    tickDurationMinutes: meta.tickDurationMinutes,
    startingScrap: meta.startingScrap,
    rooms: meta.roomIds.slice(),
    resourceIds: meta.resourceIds.slice(),
    stocks: stocksFrom(kernel),
    checkpoint,
    batches,
    stockId: STOCK_ID,
  };
}

/**
 * @param {{seed?: number|string}} [options]
 */
function runDemoOutpostScenario(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const meta = readPackMeta(loadPack());
  const { kernel, batches } = openStorehouse(seed, meta);

  const checkpoint = {
    batchCount: batches.length,
    json: kernel.saveJson(),
    stateHash: kernel.stateHash(),
  };

  applyBatch(kernel, batches, [
    { type: 'consume', payload: { id: STOCK_ID, resource: 'berries', amount: RATION_CONSUME } },
    { type: 'consume', payload: { id: STOCK_ID, resource: 'timber', amount: SCRAP_CONSUME } },
  ]);
  applyBatch(kernel, batches, [
    { type: 'advance', payload: { ticks: meta.ticksPerDay } },
  ]);

  return {
    ...reportBase(meta, seed, kernel, batches, checkpoint),
    rationProduce: RATION_PRODUCE,
    rationConsume: RATION_CONSUME,
    timberConsume: SCRAP_CONSUME,
  };
}

function readSoakDays(opts) {
  if (opts.days === undefined) return SOAK_DAYS;
  if (!Number.isInteger(opts.days) || opts.days < 1) {
    fail('invalid-days', 'soak days must be a positive integer');
  }
  if (opts.days > SOAK_DAYS_MAX) {
    fail('soak-too-long', `Alpine Watch soak is at most ${SOAK_DAYS_MAX} days`);
  }
  return opts.days;
}

/**
 * Bounded longer run. Default 7 Alpine Watch days (336 ticks).
 * Not a 365-day acceptance harness.
 * @param {{seed?: number|string, days?: number}} [options]
 */
function runDemoOutpostSoak(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const days = readSoakDays(opts);
  const started = Date.now();
  const meta = readPackMeta(loadPack());
  const { kernel, batches } = openStorehouse(seed, meta);

  const checkpoint = {
    batchCount: batches.length,
    json: kernel.saveJson(),
    stateHash: kernel.stateHash(),
  };

  for (let day = 0; day < days; day += 1) {
    applyBatch(kernel, batches, [
      {
        type: 'produce',
        payload: { id: STOCK_ID, resource: 'berries', amount: SOAK_RATION_EACH_DAY },
      },
      {
        type: 'consume',
        payload: { id: STOCK_ID, resource: 'berries', amount: SOAK_RATION_EACH_DAY },
      },
      { type: 'advance', payload: { ticks: meta.ticksPerDay } },
    ]);
  }

  return {
    ...reportBase(meta, seed, kernel, batches, checkpoint),
    soak: true,
    days,
    ticks: days * meta.ticksPerDay,
    rationEachDay: SOAK_RATION_EACH_DAY,
    durationMs: Date.now() - started,
  };
}

module.exports = {
  ScenarioHostError,
  PACK_ID,
  STOCK_ID,
  SOAK_DAYS,
  SOAK_DAYS_MAX,
  loadPack,
  runDemoOutpostScenario,
  runDemoOutpostSoak,
  loadKernel,
  replay,
};
