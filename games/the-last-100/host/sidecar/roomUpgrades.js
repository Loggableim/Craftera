'use strict';

const { stockOf } = require('../dayCycle');
const supplyShifts = require('./supplyShifts');

const COMPONENT = 'roomUpgrades';
const MAX_LEVEL = 3;

// Exact tier costs matching games/the-last-100/godot/scripts/run_state.gd.
const STANDARD_UPGRADE_COSTS = Object.freeze([
  Object.freeze({ wood: 4, metal: 3, 'construction-material': 4 }),
  Object.freeze({ wood: 12, metal: 12, 'construction-material': 10 }),
  Object.freeze({ wood: 30, metal: 80, 'construction-material': 60 }),
]);

const DORMITORY_UPGRADE_COSTS = Object.freeze([
  Object.freeze({ wood: 4, metal: 2 }),
  Object.freeze({ wood: 12, metal: 8, 'construction-material': 8 }),
  Object.freeze({ wood: 30, metal: 60, 'construction-material': 40 }),
]);

// Multipliers in half-steps (2/2 = 1.0x, 3/2 = 1.5x, 4/2 = 2.0x, 8/2 = 4.0x).
const SUPPLY_OUTPUT_MULTIPLIERS = Object.freeze([2, 3, 4, 8]);
const SUPPORT_BONUS_AMOUNTS = Object.freeze([0, 1, 2, 6]);
const DORMITORY_CAPACITIES = Object.freeze([4, 6, 10, 20]);
const VENTILATION_BASE_AIR = 8;
// Extra power produced per run-generator action above the level-0 baseline (1 -> 2 -> 3 -> 4).
const GENERATOR_BONUS_POWER = Object.freeze([0, 1, 2, 3]);

const SUPPLY_DELEGATED_ROOM_IDS = Object.freeze([
  'room.water-treatment',
  'room.hydroponics',
]);

const ROOMS = Object.freeze([
  Object.freeze({
    roomId: 'room.water-treatment',
    name: 'Water treatment',
    category: 'supply',
    source: 'supplyShifts',
  }),
  Object.freeze({
    roomId: 'room.hydroponics',
    name: 'Hydroponics',
    category: 'supply',
    source: 'supplyShifts',
  }),
  Object.freeze({
    roomId: 'room.ventilation',
    name: 'Ventilation',
    category: 'supply',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'ventilation',
  }),
  Object.freeze({
    roomId: 'room.generator',
    name: 'Generator',
    category: 'supply',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'generator',
  }),
  Object.freeze({
    roomId: 'room.dormitory',
    name: 'Dormitory',
    category: 'dormitory',
    source: 'roomUpgrades',
    costs: DORMITORY_UPGRADE_COSTS,
    effectKind: 'dormitory',
  }),
  Object.freeze({
    roomId: 'room.storage',
    name: 'Storage',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-resource',
    resource: 'construction-material',
    scale: 1,
  }),
  Object.freeze({
    roomId: 'room.workshop',
    name: 'Workshop',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-resource',
    resource: 'spare-parts',
    scale: 1,
  }),
  Object.freeze({
    roomId: 'room.canteen',
    name: 'Canteen',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-resource',
    resource: 'food',
    scale: 2,
  }),
  Object.freeze({
    roomId: 'room.clinic',
    name: 'Clinic',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-morale',
    moraleScale: 0.5,
  }),
  Object.freeze({
    roomId: 'room.security',
    name: 'Security',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-morale',
    moraleScale: 0.5,
  }),
  Object.freeze({
    roomId: 'room.classroom',
    name: 'Classroom',
    category: 'support',
    source: 'roomUpgrades',
    costs: STANDARD_UPGRADE_COSTS,
    effectKind: 'support-morale',
    moraleScale: 0.5,
  }),
]);

const ROOM_BY_ID = new Map(ROOMS.map((def) => [def.roomId, def]));

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isKnownRoom(roomId) {
  return typeof roomId === 'string' && ROOM_BY_ID.has(roomId);
}

function isSupplyDelegatedRoom(roomId) {
  const def = typeof roomId === 'string' ? ROOM_BY_ID.get(roomId) : null;
  return Boolean(def && def.source === 'supplyShifts');
}

function readLevels(state, stockId) {
  const entity = state?.entities?.[stockId];
  if (!entity || !entity.components) {
    fail('missing-bunker-stock', 'Bunker entity is missing from kernel state.');
  }
  const raw = entity.components[COMPONENT];
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    fail('invalid-room-upgrades', 'Invalid roomUpgrades component.');
  }
  const out = {};
  for (const [roomId, level] of Object.entries(raw)) {
    const def = ROOM_BY_ID.get(roomId);
    if (!def || def.source !== 'roomUpgrades') {
      fail('invalid-room-upgrades', `Unknown room upgrade key: ${roomId}`);
    }
    if (!Number.isInteger(level) || level < 0 || level > MAX_LEVEL) {
      fail('invalid-room-upgrades', `Invalid upgrade level for ${roomId}.`);
    }
    if (level > 0) out[roomId] = level;
  }
  return out;
}

function buildEffect(def, level, station) {
  if (def.source === 'supplyShifts') {
    return {
      kind: 'supply-station',
      resource: station.resource,
      jobId: station.jobId,
      slots: station.slots,
      nextSlots: station.nextUpgrade ? station.nextUpgrade.slots : null,
      outputPerWorker: station.output,
      powerPerWorker: station.power,
      supplyLevel: station.level,
    };
  }
  if (def.effectKind === 'ventilation') {
    const ratedOutput = (VENTILATION_BASE_AIR * SUPPLY_OUTPUT_MULTIPLIERS[level]) / 2;
    const nextRated = level < MAX_LEVEL
      ? (VENTILATION_BASE_AIR * SUPPLY_OUTPUT_MULTIPLIERS[level + 1]) / 2
      : null;
    return {
      kind: 'supply-output',
      resource: 'oxygen',
      multiplierHalf: SUPPLY_OUTPUT_MULTIPLIERS[level],
      multiplier: SUPPLY_OUTPUT_MULTIPLIERS[level] / 2,
      nextMultiplier: level < MAX_LEVEL ? SUPPLY_OUTPUT_MULTIPLIERS[level + 1] / 2 : null,
      ratedOutput,
      dailyBonusAmount: ratedOutput - VENTILATION_BASE_AIR,
      nextDailyBonusAmount: nextRated !== null ? nextRated - VENTILATION_BASE_AIR : null,
    };
  }
  if (def.effectKind === 'generator') {
    return {
      kind: 'generator-output',
      resource: 'power',
      multiplierHalf: SUPPLY_OUTPUT_MULTIPLIERS[level],
      multiplier: SUPPLY_OUTPUT_MULTIPLIERS[level] / 2,
      nextMultiplier: level < MAX_LEVEL ? SUPPLY_OUTPUT_MULTIPLIERS[level + 1] / 2 : null,
      runBonusPower: GENERATOR_BONUS_POWER[level],
      nextRunBonusPower: level < MAX_LEVEL ? GENERATOR_BONUS_POWER[level + 1] : null,
    };
  }
  if (def.effectKind === 'dormitory') {
    return {
      kind: 'dormitory-capacity',
      capacity: DORMITORY_CAPACITIES[level],
      nextCapacity: level < MAX_LEVEL ? DORMITORY_CAPACITIES[level + 1] : null,
    };
  }
  if (def.effectKind === 'support-resource') {
    return {
      kind: 'daily-resource-bonus',
      resource: def.resource,
      amount: SUPPORT_BONUS_AMOUNTS[level] * def.scale,
      nextAmount: level < MAX_LEVEL ? SUPPORT_BONUS_AMOUNTS[level + 1] * def.scale : null,
    };
  }
  return {
    kind: 'daily-morale-bonus',
    morale: SUPPORT_BONUS_AMOUNTS[level] * def.moraleScale,
    nextMorale: level < MAX_LEVEL ? SUPPORT_BONUS_AMOUNTS[level + 1] * def.moraleScale : null,
  };
}

function cloneEntry(entry) {
  return {
    ...entry,
    nextCost: entry.nextCost ? { ...entry.nextCost } : null,
    effect: { ...entry.effect },
  };
}

function projection(state, stockId, roomIds) {
  const list = Array.isArray(roomIds) ? roomIds : [];
  const roomSet = new Set(list);
  const storedLevels = readLevels(state, stockId);
  const supplyView = supplyShifts.projection(state, stockId, list);
  const stationByRoomId = new Map(supplyView.stations.map((station) => [station.roomId, station]));

  const rooms = [];
  const byRoomId = {};
  for (const def of ROOMS) {
    let entry;
    if (def.source === 'supplyShifts') {
      const station = stationByRoomId.get(def.roomId);
      const level = station.level - 1;
      const built = station.built === true;
      const nextCost = station.nextUpgrade ? { ...station.nextUpgrade.cost } : null;
      const affordable = station.nextUpgrade ? station.nextUpgrade.affordable === true : false;
      entry = {
        roomId: def.roomId,
        name: def.name,
        category: def.category,
        level,
        maxLevel: MAX_LEVEL,
        built,
        affordable,
        canUpgrade: built && nextCost !== null && affordable,
        nextLevel: nextCost !== null ? level + 1 : null,
        nextCost,
        delegatedTo: 'upgrade-supply',
        effect: buildEffect(def, level, station),
      };
    } else {
      const level = storedLevels[def.roomId] ?? 0;
      const built = roomSet.has(def.roomId);
      const rawNext = level < MAX_LEVEL ? def.costs[level] : null;
      const nextCost = rawNext ? { ...rawNext } : null;
      const affordable = rawNext !== null
        && Object.entries(rawNext).every(([resource, amount]) => stockOf(state, stockId, resource) >= amount);
      entry = {
        roomId: def.roomId,
        name: def.name,
        category: def.category,
        level,
        maxLevel: MAX_LEVEL,
        built,
        affordable,
        canUpgrade: built && nextCost !== null && affordable,
        nextLevel: nextCost !== null ? level + 1 : null,
        nextCost,
        delegatedTo: null,
        effect: buildEffect(def, level, null),
      };
    }
    rooms.push(entry);
    byRoomId[def.roomId] = cloneEntry(entry);
  }
  return { maxLevel: MAX_LEVEL, rooms, byRoomId };
}

function planUpgrade(state, stockId, roomIds, roomId, expectedLevel) {
  const id = typeof roomId === 'string' ? roomId.trim() : '';
  const def = ROOM_BY_ID.get(id);
  if (!def) fail('unknown-room', `Unknown upgradeable room: ${id || '(missing)'}.`);
  if (def.source === 'supplyShifts') {
    fail('use-supply-delegation', 'Delegate supply station upgrades through upgradeSupply.');
  }
  const view = projection(state, stockId, roomIds);
  const entry = view.byRoomId[id];
  if (!entry.built) {
    fail('room-not-built', `Build ${entry.name} before upgrading it.`);
  }
  if (expectedLevel !== undefined) {
    if (!Number.isInteger(expectedLevel) || expectedLevel !== entry.level) {
      fail('stale-room-level', `Refresh ${entry.name} before upgrading.`);
    }
  }
  if (entry.level >= MAX_LEVEL || !entry.nextCost) {
    fail('room-max-level', `${entry.name} is already at maximum upgrade level.`);
  }
  if (!entry.affordable) {
    fail('insufficient-materials', `Not enough materials to upgrade ${entry.name}.`);
  }
  const stored = readLevels(state, stockId);
  const nextLevel = entry.level + 1;
  const nextStored = { ...stored, [id]: nextLevel };
  const commands = [
    ...Object.entries(entry.nextCost).map(([resource, amount]) => ({
      type: 'consume',
      payload: { id: stockId, resource, amount },
    })),
    {
      type: 'set-component',
      payload: { id: stockId, name: COMPONENT, value: nextStored },
    },
  ];
  return {
    commands,
    roomId: id,
    category: entry.category,
    level: nextLevel,
    maxLevel: MAX_LEVEL,
    cost: { ...entry.nextCost },
    effect: buildEffect(def, nextLevel, null),
  };
}

function generatorBonusPower(state, stockId) {
  const levels = readLevels(state, stockId);
  const level = levels['room.generator'] ?? 0;
  return GENERATOR_BONUS_POWER[level] ?? 0;
}

function planDayBonuses(state, stockId, roomIds) {
  const levels = readLevels(state, stockId);
  const roomSet = new Set(Array.isArray(roomIds) ? roomIds : []);
  const commands = [];
  const bonuses = [];
  const defined = new Set(Object.keys(state.resources || {}));
  let moraleBonus = 0;

  for (const def of ROOMS) {
    if (def.source !== 'roomUpgrades') continue;
    const level = levels[def.roomId] ?? 0;
    if (level <= 0 || !roomSet.has(def.roomId)) continue;

    if (def.effectKind === 'ventilation') {
      const amount = ((VENTILATION_BASE_AIR * SUPPLY_OUTPUT_MULTIPLIERS[level]) / 2) - VENTILATION_BASE_AIR;
      if (amount > 0) {
        if (!defined.has('oxygen')) {
          commands.push({ type: 'define-resource', payload: { name: 'oxygen', unit: 'count' } });
          defined.add('oxygen');
        }
        commands.push({ type: 'produce', payload: { id: stockId, resource: 'oxygen', amount } });
        bonuses.push({ roomId: def.roomId, resource: 'oxygen', amount });
      }
    } else if (def.effectKind === 'support-resource') {
      const amount = SUPPORT_BONUS_AMOUNTS[level] * def.scale;
      if (amount > 0) {
        if (!defined.has(def.resource)) {
          commands.push({ type: 'define-resource', payload: { name: def.resource, unit: 'count' } });
          defined.add(def.resource);
        }
        commands.push({ type: 'produce', payload: { id: stockId, resource: def.resource, amount } });
        bonuses.push({ roomId: def.roomId, resource: def.resource, amount });
      }
    } else if (def.effectKind === 'support-morale') {
      const amount = SUPPORT_BONUS_AMOUNTS[level] * def.moraleScale;
      if (amount > 0) {
        moraleBonus += amount;
        bonuses.push({ roomId: def.roomId, morale: amount });
      }
    }
  }

  return { commands, bonuses, moraleBonus };
}

module.exports = {
  COMPONENT,
  MAX_LEVEL,
  STANDARD_UPGRADE_COSTS,
  DORMITORY_UPGRADE_COSTS,
  SUPPLY_OUTPUT_MULTIPLIERS,
  SUPPORT_BONUS_AMOUNTS,
  DORMITORY_CAPACITIES,
  VENTILATION_BASE_AIR,
  GENERATOR_BONUS_POWER,
  SUPPLY_DELEGATED_ROOM_IDS,
  ROOMS,
  isKnownRoom,
  isSupplyDelegatedRoom,
  readLevels,
  projection,
  planUpgrade,
  generatorBonusPower,
  planDayBonuses,
};
