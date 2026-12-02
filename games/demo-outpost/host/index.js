'use strict';

/**
 * Headless host for the Ridge Watch smoke pack.
 *
 * Loads games/demo-outpost/content, asks the generic kernel to record
 * a storehouse, produce and consume rations and scrap, and advance one
 * Ridge Watch day. Pack ids stay in this folder. The kernel is not
 * modified here. This is not a product and not a Godot session.
 */

const { createKernel, loadKernel, replay } = require('../../../simulation/kernel');
const { validatePack } = require('../content/validatePack');

const manifest = require('../content/manifest.json');
const time = require('../content/time.json');
const rooms = require('../content/rooms.json');
const resources = require('../content/resources.json');

const PACK_ID = 'demo-outpost';
const STOCK_ID = 'e1';
const RESOURCE_UNIT = 'count';
const RATION_PRODUCE = 5;
const RATION_CONSUME = 2;
const SCRAP_CONSUME = 3;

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
 * Parsed Ridge Watch pack after demo validation.
 * Does not start a world.
 */
function loadPack() {
  const pack = {
    manifest,
    modules: { time, rooms, resources },
  };
  validatePack(pack);
  if (pack.manifest.id !== PACK_ID) {
    fail('wrong-pack', 'Ridge Watch host only loads demo-outpost');
  }
  return pack;
}

/**
 * @param {{seed?: number|string}} [options]
 */
function runDemoOutpostScenario(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const pack = loadPack();
  const packId = pack.manifest.id;
  const ticksPerDay = pack.modules.time.ticksPerDay;
  const tickDurationMinutes = pack.modules.time.tickDurationMinutes;
  const startingScrap = pack.modules.resources.startingScrap;
  const roomIds = roomIdsFrom(pack.modules.rooms);
  const resourceIds = resourceIdsFrom(pack.modules.resources);

  if (packId !== PACK_ID) fail('wrong-pack', 'pack id must be demo-outpost');
  if (resourceIds.indexOf('rations') === -1 || resourceIds.indexOf('scrap') === -1) {
    fail('missing-stock', 'Ridge Watch needs rations and scrap');
  }
  if (!Number.isInteger(startingScrap) || startingScrap < 1) {
    fail('starting-scrap', 'startingScrap must be a positive integer');
  }
  if (startingScrap <= SCRAP_CONSUME) {
    fail('starting-scrap', 'startingScrap must exceed the smoke consume');
  }
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail('time-mismatch', 'ticksPerDay must be a positive integer');
  }

  const kernel = createKernel({ seed });
  const batches = [];

  const defineResources = [];
  for (let i = 0; i < resourceIds.length; i += 1) {
    defineResources.push({
      type: 'define-resource',
      payload: { name: resourceIds[i], unit: RESOURCE_UNIT },
    });
  }
  applyBatch(kernel, batches, defineResources);

  applyBatch(kernel, batches, [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: STOCK_ID } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'role', value: 'stock' } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'packId', value: packId } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'setting', value: pack.modules.rooms.setting } },
    { type: 'set-component', payload: { id: STOCK_ID, name: 'rooms', value: roomIds.slice() } },
  ]);

  applyBatch(kernel, batches, [
    { type: 'produce', payload: { id: STOCK_ID, resource: 'scrap', amount: startingScrap } },
    { type: 'produce', payload: { id: STOCK_ID, resource: 'rations', amount: RATION_PRODUCE } },
  ]);

  const checkpoint = {
    batchCount: batches.length,
    json: kernel.saveJson(),
    stateHash: kernel.stateHash(),
  };

  applyBatch(kernel, batches, [
    { type: 'consume', payload: { id: STOCK_ID, resource: 'rations', amount: RATION_CONSUME } },
    { type: 'consume', payload: { id: STOCK_ID, resource: 'scrap', amount: SCRAP_CONSUME } },
  ]);
  applyBatch(kernel, batches, [
    { type: 'advance', payload: { ticks: ticksPerDay } },
  ]);

  const state = kernel.exportState();
  const rations = stockOf(state, STOCK_ID, 'rations');
  const scrap = stockOf(state, STOCK_ID, 'scrap');

  return {
    playable: false,
    product: false,
    godot: false,
    kernelBound: true,
    packId,
    purpose: pack.manifest.purpose,
    scenarioId: `${packId}.ridge-watch`,
    seed,
    stateHash: kernel.stateHash(),
    tick: kernel.tick,
    ticksPerDay,
    tickDurationMinutes,
    startingScrap,
    rationProduce: RATION_PRODUCE,
    rationConsume: RATION_CONSUME,
    scrapConsume: SCRAP_CONSUME,
    rooms: roomIds.slice(),
    resourceIds: resourceIds.slice(),
    stocks: {
      rations,
      scrap,
      water: stockOf(state, STOCK_ID, 'water'),
      charge: stockOf(state, STOCK_ID, 'charge'),
    },
    checkpoint,
    batches,
    stockId: STOCK_ID,
  };
}

module.exports = {
  ScenarioHostError,
  PACK_ID,
  STOCK_ID,
  loadPack,
  runDemoOutpostScenario,
  loadKernel,
  replay,
};
