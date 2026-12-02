'use strict';

/**
 * The Last 100 maintenance / wear stubs (after Slice A).
 *
 * Equipment and rooms accumulate wear from ticks or use tags. Damage,
 * repair, and fail thresholds emit effect tags as data. Those tags are
 * not applied to the kernel. An optional edgeId is stored so a host can
 * compose with infrastructure.breakEdge at the call site.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_BAY: 'invalid-bay',
  INVALID_TICKS: 'invalid-ticks',
  INVALID_WEAR: 'invalid-wear',
  UNKNOWN_ASSET: 'unknown-asset',
  DUPLICATE_ASSET: 'duplicate-asset',
  UNKNOWN_KIND: 'unknown-kind',
  ALREADY_INTACT: 'already-intact',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const ASSET_KINDS = Object.freeze(['equipment', 'room']);

const BAND_IDS = Object.freeze(['intact', 'worn', 'damaged', 'failing', 'failed']);

const DEFAULT_THRESHOLDS = Object.freeze({
  worn: 25,
  damaged: 50,
  failing: 75,
  failed: 100,
});

class MaintenanceError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MaintenanceError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new MaintenanceError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function requirePositiveInt(value, label, code) {
  if (!Number.isInteger(value) || value < 1) {
    fail(code, `${label} must be a positive integer`, { value });
  }
  return value;
}

function normalizeThresholds(raw) {
  const source = raw === undefined ? DEFAULT_THRESHOLDS : raw;
  assertPlainObject(source, 'thresholds');
  const worn = source.worn === undefined ? DEFAULT_THRESHOLDS.worn : source.worn;
  const damaged = source.damaged === undefined ? DEFAULT_THRESHOLDS.damaged : source.damaged;
  const failing = source.failing === undefined ? DEFAULT_THRESHOLDS.failing : source.failing;
  const failed = source.failed === undefined ? DEFAULT_THRESHOLDS.failed : source.failed;
  if (!Number.isInteger(worn) || worn < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.worn must be a positive integer');
  }
  if (!Number.isInteger(damaged) || damaged <= worn) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.damaged must be greater than worn');
  }
  if (!Number.isInteger(failing) || failing <= damaged) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.failing must be greater than damaged');
  }
  if (!Number.isInteger(failed) || failed <= failing) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.failed must be greater than failing');
  }
  return { worn, damaged, failing, failed };
}

function normalizeUseWear(raw) {
  if (raw === undefined) return { default: 2 };
  assertPlainObject(raw, 'useWear');
  const mapped = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i += 1) {
    const value = raw[keys[i]];
    if (!Number.isInteger(value) || value < 1) {
      fail(ERROR_CODES.INVALID_TABLE, `useWear.${keys[i]} must be a positive integer`);
    }
    mapped[keys[i]] = value;
  }
  if (mapped.default === undefined) mapped.default = 2;
  return mapped;
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({
      includedInSliceA: false,
      ticksPerDay: 24,
      tickDurationHours: 1,
      wearPerTick: 1,
    });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'maintenance stubs are not in Slice A');
  }
  const ticksPerDay = table.ticksPerDay === undefined ? 24 : table.ticksPerDay;
  const tickDurationHours = table.tickDurationHours === undefined ? 1 : table.tickDurationHours;
  const wearPerTick = table.wearPerTick === undefined ? 1 : table.wearPerTick;
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'ticksPerDay must be a positive integer');
  }
  if (!Number.isInteger(tickDurationHours) || tickDurationHours < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'tickDurationHours must be a positive integer');
  }
  if (!Number.isInteger(wearPerTick) || wearPerTick < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'wearPerTick must be a positive integer');
  }
  return {
    ticksPerDay,
    tickDurationHours,
    wearPerTick,
    thresholds: normalizeThresholds(table.thresholds),
    useWear: normalizeUseWear(table.useWear),
  };
}

function bandAt(wear, thresholds) {
  if (wear >= thresholds.failed) return 'failed';
  if (wear >= thresholds.failing) return 'failing';
  if (wear >= thresholds.damaged) return 'damaged';
  if (wear >= thresholds.worn) return 'worn';
  return 'intact';
}

function effectsFor(bandId, edgeId) {
  if (bandId === 'intact') return [];
  const effects = [`wear.${bandId}`];
  if (bandId === 'failed') {
    effects.push('infrastructure-fault');
    if (edgeId) effects.push('edge-broken');
  }
  return effects;
}

function eventTypeFor(prevBand, nextBand) {
  if (nextBand === prevBand) return null;
  if (nextBand === 'failed') return 'asset-failed';
  const order = {};
  for (let i = 0; i < BAND_IDS.length; i += 1) order[BAND_IDS[i]] = i;
  if (order[nextBand] > order[prevBand]) {
    if (nextBand === 'worn') return 'asset-worn';
    return 'asset-damaged';
  }
  return 'asset-repaired';
}

function clampWear(wear, failed) {
  if (wear < 0) return 0;
  if (wear > failed) return failed;
  return wear;
}

function copyBay(bay) {
  assertPlainObject(bay, 'bay', ERROR_CODES.INVALID_BAY);
  if (!Number.isInteger(bay.tick) || bay.tick < 0) {
    fail(ERROR_CODES.INVALID_BAY, 'bay.tick must be a non-negative integer');
  }
  if (!Array.isArray(bay.assets)) {
    fail(ERROR_CODES.INVALID_BAY, 'bay.assets must be an array');
  }
  return {
    tick: bay.tick,
    assets: clonePlain(bay.assets),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    tick: next.tick,
    assets: clonePlain(next.assets),
    events: clonePlain(next.events),
  });
}

function findAsset(assets, assetId) {
  for (let i = 0; i < assets.length; i += 1) {
    if (assets[i].id === assetId) return assets[i];
  }
  return null;
}

function requireAsset(next, assetId) {
  if (typeof assetId !== 'string' || assetId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_ASSET, 'assetId must be a non-empty string');
  }
  const asset = findAsset(next.assets, assetId);
  if (!asset) fail(ERROR_CODES.UNKNOWN_ASSET, `unknown asset ${assetId}`, { assetId });
  return asset;
}

function applyWear(asset, amount, thresholds) {
  const prevBand = asset.bandId;
  asset.wear = clampWear(asset.wear + amount, thresholds.failed);
  asset.bandId = bandAt(asset.wear, thresholds);
  const type = eventTypeFor(prevBand, asset.bandId);
  if (!type) return null;
  return {
    type,
    assetId: asset.id,
    kind: asset.kind,
    wear: asset.wear,
    bandId: asset.bandId,
    edgeId: asset.edgeId,
    effects: effectsFor(asset.bandId, asset.edgeId),
    appliedToKernel: false,
  };
}

/**
 * @param {object} [table] optional clock / threshold table
 */
function createMaintenanceRules(table) {
  const catalog = normalizeTable(table);

  function decorate(asset) {
    return {
      id: asset.id,
      kind: asset.kind,
      wear: asset.wear,
      bandId: asset.bandId,
      edgeId: asset.edgeId,
      effects: effectsFor(asset.bandId, asset.edgeId),
      appliedToKernel: false,
    };
  }

  function createBay() {
    return snapshot({
      tick: 0,
      assets: [],
      events: [],
    });
  }

  function registerAsset(bay, input) {
    const next = copyBay(bay);
    assertPlainObject(input, 'asset', ERROR_CODES.INVALID_BAY);
    if (typeof input.id !== 'string' || input.id.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_ASSET, 'asset.id must be a non-empty string');
    }
    if (ASSET_KINDS.indexOf(input.kind) === -1) {
      fail(ERROR_CODES.UNKNOWN_KIND, 'asset.kind must be equipment or room', { kind: input.kind });
    }
    if (findAsset(next.assets, input.id)) {
      fail(ERROR_CODES.DUPLICATE_ASSET, `duplicate asset ${input.id}`, { assetId: input.id });
    }
    const wear = input.wear === undefined ? 0 : input.wear;
    if (!Number.isInteger(wear) || wear < 0) {
      fail(ERROR_CODES.INVALID_WEAR, 'asset.wear must be a non-negative integer');
    }
    let edgeId = null;
    if (input.edgeId !== undefined && input.edgeId !== null) {
      if (typeof input.edgeId !== 'string' || input.edgeId.trim() === '') {
        fail(ERROR_CODES.INVALID_BAY, 'asset.edgeId must be a non-empty string');
      }
      edgeId = input.edgeId;
    }
    const asset = {
      id: input.id,
      kind: input.kind,
      wear: clampWear(wear, catalog.thresholds.failed),
      bandId: bandAt(clampWear(wear, catalog.thresholds.failed), catalog.thresholds),
      edgeId,
    };
    next.assets.push(asset);
    next.events = [{
      type: 'asset-registered',
      assetId: asset.id,
      kind: asset.kind,
      wear: asset.wear,
      bandId: asset.bandId,
      edgeId: asset.edgeId,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function advanceWear(bay, input) {
    const next = copyBay(bay);
    assertPlainObject(input, 'advance', ERROR_CODES.INVALID_BAY);
    const ticks = requirePositiveInt(input.ticks, 'ticks', ERROR_CODES.INVALID_TICKS);
    next.tick += ticks;
    const amount = ticks * catalog.wearPerTick;
    const events = [];
    for (let i = 0; i < next.assets.length; i += 1) {
      const event = applyWear(next.assets[i], amount, catalog.thresholds);
      if (event) events.push(event);
    }
    next.events = events.length > 0
      ? events
      : [{ type: 'wear-advanced', tick: next.tick, appliedToKernel: false }];
    return snapshot(next);
  }

  function recordUse(bay, input) {
    const next = copyBay(bay);
    assertPlainObject(input, 'use', ERROR_CODES.INVALID_BAY);
    const asset = requireAsset(next, input.assetId);
    if (!Array.isArray(input.tags) || input.tags.length === 0) {
      fail(ERROR_CODES.INVALID_WEAR, 'use tags must be a non-empty string array');
    }
    let amount = 0;
    for (let i = 0; i < input.tags.length; i += 1) {
      const tag = input.tags[i];
      if (typeof tag !== 'string' || tag.trim() === '') {
        fail(ERROR_CODES.INVALID_WEAR, 'use tags must be a non-empty string array');
      }
      const add = catalog.useWear[tag] === undefined ? catalog.useWear.default : catalog.useWear[tag];
      amount += add;
    }
    const event = applyWear(asset, amount, catalog.thresholds);
    next.events = event
      ? [event]
      : [{
        type: 'asset-used',
        assetId: asset.id,
        tags: input.tags.slice(),
        wear: asset.wear,
        appliedToKernel: false,
      }];
    return snapshot(next);
  }

  function damage(bay, input) {
    const next = copyBay(bay);
    assertPlainObject(input, 'damage', ERROR_CODES.INVALID_BAY);
    const asset = requireAsset(next, input.assetId);
    const amount = requirePositiveInt(input.amount, 'amount', ERROR_CODES.INVALID_WEAR);
    const event = applyWear(asset, amount, catalog.thresholds);
    next.events = event
      ? [event]
      : [{
        type: 'asset-damaged',
        assetId: asset.id,
        wear: asset.wear,
        bandId: asset.bandId,
        effects: effectsFor(asset.bandId, asset.edgeId),
        appliedToKernel: false,
      }];
    return snapshot(next);
  }

  function repair(bay, input) {
    const next = copyBay(bay);
    assertPlainObject(input, 'repair', ERROR_CODES.INVALID_BAY);
    const asset = requireAsset(next, input.assetId);
    const amount = requirePositiveInt(input.amount, 'amount', ERROR_CODES.INVALID_WEAR);
    if (asset.wear === 0) {
      fail(ERROR_CODES.ALREADY_INTACT, `asset ${asset.id} is already intact`, { assetId: asset.id });
    }
    const event = applyWear(asset, -amount, catalog.thresholds);
    next.events = event
      ? [event]
      : [{
        type: 'asset-repaired',
        assetId: asset.id,
        wear: asset.wear,
        bandId: asset.bandId,
        effects: effectsFor(asset.bandId, asset.edgeId),
        appliedToKernel: false,
      }];
    return snapshot(next);
  }

  function inspect(bay, assetId) {
    const next = copyBay(bay);
    const asset = requireAsset(next, assetId);
    return freezeDeep(decorate(asset));
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    ticksPerDay: catalog.ticksPerDay,
    tickDurationHours: catalog.tickDurationHours,
    wearPerTick: catalog.wearPerTick,
    thresholds: clonePlain(catalog.thresholds),
    assetKinds: ASSET_KINDS.slice(),
    bandIds: BAND_IDS.slice(),
    createBay,
    registerAsset,
    advanceWear,
    recordUse,
    damage,
    repair,
    inspect,
  });
}

module.exports = {
  ERROR_CODES,
  ASSET_KINDS,
  BAND_IDS,
  DEFAULT_THRESHOLDS,
  MaintenanceError,
  createMaintenanceRules,
};
