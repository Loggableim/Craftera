'use strict';

/**
 * Host-agnostic generic content-pack checks.
 * Accepts already-parsed objects. Does not read files, tick a world,
 * import the simulation kernel, or encode The Last 100 rules.
 */

function fail(message) {
  const error = new Error(message);
  error.name = 'ContentPackError';
  throw error;
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} must be a plain object`);
  }
}

function assertArray(value, label) {
  if (!Array.isArray(value)) fail(`${label} must be an array`);
}

function requiredKeys(object, keys, label) {
  assertPlainObject(object, label);
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(object, key)) {
      fail(`${label} missing required key "${key}"`);
    }
  }
}

function uniqueIds(items, label) {
  const seen = new Set();
  for (const item of items) {
    if (typeof item.id !== 'string' || item.id.trim() === '') {
      fail(`${label} entry missing id`);
    }
    if (seen.has(item.id)) fail(`${label} duplicate id "${item.id}"`);
    seen.add(item.id);
  }
}

/**
 * @param {{manifest: object, modules: Record<string, object>}} pack
 * @param {{requiredModules?: string[]}} [options]
 * @returns {{ok: true, id: string}}
 */
function validateGenericPack(pack, options) {
  const requiredModules = options && Array.isArray(options.requiredModules)
    ? options.requiredModules
    : ['time', 'rooms', 'resources'];

  assertPlainObject(pack, 'pack');
  requiredKeys(pack, ['manifest', 'modules'], 'pack');
  const { manifest, modules } = pack;
  requiredKeys(manifest, ['schemaVersion', 'id', 'playable', 'modules'], 'manifest');
  if (manifest.schemaVersion !== 1) fail('manifest.schemaVersion must be 1');
  if (typeof manifest.id !== 'string' || manifest.id.trim() === '') {
    fail('manifest.id must be a non-empty string');
  }
  if (typeof manifest.playable !== 'boolean') fail('manifest.playable must be a boolean');
  assertPlainObject(manifest.modules, 'manifest.modules');
  assertPlainObject(modules, 'modules');

  for (const name of requiredModules) {
    if (typeof manifest.modules[name] !== 'string') {
      fail(`manifest.modules.${name} must be a filename`);
    }
    assertPlainObject(modules[name], `modules.${name}`);
    if (modules[name].schemaVersion !== 1) {
      fail(`modules.${name}.schemaVersion must be 1`);
    }
  }

  if (modules.time) {
    requiredKeys(modules.time, ['ticksPerDay'], 'time');
    if (!Number.isInteger(modules.time.ticksPerDay) || modules.time.ticksPerDay < 1) {
      fail('ticksPerDay must be a positive integer');
    }
    const hours = modules.time.tickDurationHours;
    const minutes = modules.time.tickDurationMinutes;
    const hasHours = typeof hours === 'number' && Number.isFinite(hours) && hours > 0;
    const hasMinutes = typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0;
    if (!hasHours && !hasMinutes) {
      fail('time must set tickDurationHours or tickDurationMinutes');
    }
  }

  if (modules.rooms) {
    requiredKeys(modules.rooms, ['rooms'], 'rooms');
    assertArray(modules.rooms.rooms, 'rooms.rooms');
    if (modules.rooms.rooms.length < 1) fail('rooms.rooms must not be empty');
    uniqueIds(modules.rooms.rooms, 'rooms');
    for (const room of modules.rooms.rooms) {
      requiredKeys(room, ['id', 'name'], `room ${room.id}`);
    }
  }

  if (modules.resources) {
    requiredKeys(modules.resources, ['resources'], 'resources');
    assertArray(modules.resources.resources, 'resources.resources');
    if (modules.resources.resources.length < 1) fail('resources.resources must not be empty');
    uniqueIds(modules.resources.resources, 'resources');
    for (const resource of modules.resources.resources) {
      requiredKeys(resource, ['id', 'group'], `resource ${resource.id}`);
    }
  }

  return { ok: true, id: manifest.id };
}

module.exports = {
  fail,
  assertPlainObject,
  assertArray,
  requiredKeys,
  uniqueIds,
  validateGenericPack,
};
