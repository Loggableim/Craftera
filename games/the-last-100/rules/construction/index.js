'use strict';

/**
 * The Last 100 construction / room-build rules.
 *
 * Labor hours + materials + time come from the rooms pack.
 * The host passes a plain materials bag. No production chain,
 * no kernel import, no world tick.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_SITE: 'invalid-site',
  INVALID_BAG: 'invalid-bag',
  UNKNOWN_ROOM: 'unknown-room',
  ROOM_NOT_IN_SLICE: 'room-not-in-slice',
  UNLOCK_MISSING: 'unlock-missing',
  INSUFFICIENT_MATERIALS: 'insufficient-materials',
  UNKNOWN_MATERIAL: 'unknown-material',
  ALREADY_IN_PROGRESS: 'already-in-progress',
  ALREADY_BUILT: 'already-built',
  UNKNOWN_BUILD: 'unknown-build',
  NOT_READY: 'not-ready',
  BUILD_COMPLETE: 'build-complete',
  INVALID_HOURS: 'invalid-hours',
});

const BUILD_STATUS = Object.freeze({
  IN_PROGRESS: 'in-progress',
  READY: 'ready',
  COMPLETE: 'complete',
});

class ConstructionError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ConstructionError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new ConstructionError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function assertNonNegativeInteger(value, label, code) {
  if (!Number.isInteger(value) || value < 0) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a non-negative integer`);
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

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  const roomsModule = table.rooms;
  const resourcesModule = table.resources;
  assertPlainObject(roomsModule, 'table.rooms');
  assertPlainObject(resourcesModule, 'table.resources');
  if (!Array.isArray(roomsModule.rooms) || roomsModule.rooms.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.rooms.rooms must be a non-empty array');
  }
  if (!Array.isArray(resourcesModule.resources) || resourcesModule.resources.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.resources.resources must be a non-empty array');
  }

  const resourceIds = {};
  for (let i = 0; i < resourcesModule.resources.length; i += 1) {
    const resource = resourcesModule.resources[i];
    assertPlainObject(resource, `resources[${i}]`);
    if (typeof resource.id !== 'string' || resource.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `resources[${i}].id must be a non-empty string`);
    }
    resourceIds[resource.id] = true;
  }

  const rooms = {};
  for (let i = 0; i < roomsModule.rooms.length; i += 1) {
    const room = roomsModule.rooms[i];
    assertPlainObject(room, `rooms[${i}]`);
    if (typeof room.id !== 'string' || room.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `rooms[${i}].id must be a non-empty string`);
    }
    if (rooms[room.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate room ${room.id}`);
    assertPlainObject(room.build, `${room.id}.build`);
    if (!Number.isInteger(room.build.laborHours) || room.build.laborHours < 1) {
      fail(ERROR_CODES.INVALID_TABLE, `${room.id}.build.laborHours must be a positive integer`);
    }
    assertPlainObject(room.build.materials, `${room.id}.build.materials`);
    const materials = {};
    const keys = Object.keys(room.build.materials);
    if (keys.length === 0) {
      fail(ERROR_CODES.INVALID_TABLE, `${room.id}.build.materials must not be empty`);
    }
    for (let k = 0; k < keys.length; k += 1) {
      const id = keys[k];
      if (!resourceIds[id]) {
        fail(ERROR_CODES.INVALID_TABLE, `${room.id} uses unknown material ${id}`);
      }
      assertNonNegativeInteger(room.build.materials[id], `${room.id}.build.materials.${id}`);
      materials[id] = room.build.materials[id];
    }
    rooms[room.id] = {
      id: room.id,
      slice: room.slice,
      startingPresent: room.startingPresent === true,
      tutorialGateId: room.tutorialGateId == null ? null : room.tutorialGateId,
      laborHours: room.build.laborHours,
      materials,
    };
  }

  if (!rooms['room.hydroponics']) {
    fail(ERROR_CODES.INVALID_TABLE, 'rooms pack must include room.hydroponics');
  }

  return { rooms, resourceIds };
}

function copyBag(bag) {
  assertPlainObject(bag, 'materials', ERROR_CODES.INVALID_BAG);
  const copy = {};
  const keys = Object.keys(bag);
  for (let i = 0; i < keys.length; i += 1) {
    const id = keys[i];
    assertNonNegativeInteger(bag[id], `materials.${id}`, ERROR_CODES.INVALID_BAG);
    copy[id] = bag[id];
  }
  return copy;
}

function stock(bag, id) {
  return Object.prototype.hasOwnProperty.call(bag, id) ? bag[id] : 0;
}

function copySite(site) {
  assertPlainObject(site, 'site', ERROR_CODES.INVALID_SITE);
  if (!Array.isArray(site.builds)) fail(ERROR_CODES.INVALID_SITE, 'site.builds must be an array');
  if (!Array.isArray(site.unlockedIds)) {
    fail(ERROR_CODES.INVALID_SITE, 'site.unlockedIds must be an array');
  }
  if (!Array.isArray(site.completedRoomIds)) {
    fail(ERROR_CODES.INVALID_SITE, 'site.completedRoomIds must be an array');
  }
  const nextSeq = Number.isInteger(site.nextBuildSeq) && site.nextBuildSeq >= 1
    ? site.nextBuildSeq
    : 1;
  return {
    unlockedIds: site.unlockedIds.slice(),
    completedRoomIds: site.completedRoomIds.slice(),
    builds: clonePlain(site.builds),
    nextBuildSeq: nextSeq,
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    unlockedIds: next.unlockedIds.slice(),
    completedRoomIds: next.completedRoomIds.slice(),
    builds: clonePlain(next.builds),
    nextBuildSeq: next.nextBuildSeq,
    events: clonePlain(next.events),
  });
}

function findBuild(next, buildId) {
  for (let i = 0; i < next.builds.length; i += 1) {
    if (next.builds[i].id === buildId) return next.builds[i];
  }
  return null;
}

/**
 * @param {{rooms: object, resources: object}} table
 */
function createConstructionRules(table) {
  const catalog = normalizeTable(table);

  function createSite(input) {
    const unlockedIds = input && Array.isArray(input.unlockedIds) ? input.unlockedIds.slice() : [];
    const completedRoomIds = input && Array.isArray(input.completedRoomIds)
      ? input.completedRoomIds.slice()
      : [];
    return snapshot({
      unlockedIds,
      completedRoomIds,
      builds: [],
      nextBuildSeq: 1,
      events: [],
    });
  }

  function requireRoom(roomId) {
    if (typeof roomId !== 'string' || roomId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_ROOM, 'roomId must be a non-empty string');
    }
    const room = catalog.rooms[roomId];
    if (!room) fail(ERROR_CODES.UNKNOWN_ROOM, `unknown room ${roomId}`, { roomId });
    return room;
  }

  function buildCost(roomId) {
    const room = requireRoom(roomId);
    return freezeDeep({
      roomId: room.id,
      laborHours: room.laborHours,
      materials: clonePlain(room.materials),
    });
  }

  function startBuild(site, input, materials) {
    const next = copySite(site);
    assertPlainObject(input, 'build', ERROR_CODES.INVALID_SITE);
    const room = requireRoom(input.roomId);
    if (room.slice !== 'A') {
      fail(ERROR_CODES.ROOM_NOT_IN_SLICE, `room ${room.id} is not a Slice A build`, {
        roomId: room.id,
        slice: room.slice,
      });
    }
    if (room.tutorialGateId && next.unlockedIds.indexOf(room.id) === -1) {
      fail(ERROR_CODES.UNLOCK_MISSING, `room ${room.id} is not unlocked`, {
        roomId: room.id,
        tutorialGateId: room.tutorialGateId,
      });
    }
    if (next.completedRoomIds.indexOf(room.id) !== -1) {
      fail(ERROR_CODES.ALREADY_BUILT, `room ${room.id} is already built`, { roomId: room.id });
    }
    for (let i = 0; i < next.builds.length; i += 1) {
      const existing = next.builds[i];
      if (existing.roomId === room.id && existing.status !== BUILD_STATUS.COMPLETE) {
        fail(ERROR_CODES.ALREADY_IN_PROGRESS, `room ${room.id} is already under construction`, {
          roomId: room.id,
          buildId: existing.id,
        });
      }
    }

    const bag = copyBag(materials);
    const missing = [];
    const costKeys = Object.keys(room.materials);
    for (let i = 0; i < costKeys.length; i += 1) {
      const id = costKeys[i];
      if (!catalog.resourceIds[id]) {
        fail(ERROR_CODES.UNKNOWN_MATERIAL, `unknown material ${id}`, { materialId: id });
      }
      if (stock(bag, id) < room.materials[id]) {
        missing.push({
          materialId: id,
          required: room.materials[id],
          available: stock(bag, id),
        });
      }
    }
    if (missing.length > 0) {
      fail(ERROR_CODES.INSUFFICIENT_MATERIALS, `not enough materials to build ${room.id}`, {
        roomId: room.id,
        missing,
      });
    }
    for (let i = 0; i < costKeys.length; i += 1) {
      const id = costKeys[i];
      bag[id] = stock(bag, id) - room.materials[id];
    }

    const build = {
      id: `build.${next.nextBuildSeq}`,
      roomId: room.id,
      status: BUILD_STATUS.IN_PROGRESS,
      laborHoursRequired: room.laborHours,
      laborHoursApplied: 0,
      materials: clonePlain(room.materials),
    };
    next.nextBuildSeq += 1;
    next.builds.push(build);
    next.events = [{
      type: 'build-started',
      buildId: build.id,
      roomId: room.id,
      laborHoursRequired: room.laborHours,
      materials: clonePlain(room.materials),
    }];
    return freezeDeep({
      site: snapshot(next),
      materials: bag,
    });
  }

  function advanceBuild(site, input) {
    const next = copySite(site);
    assertPlainObject(input, 'advance', ERROR_CODES.INVALID_SITE);
    if (typeof input.buildId !== 'string' || input.buildId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_BUILD, 'buildId must be a non-empty string');
    }
    const hours = input.hours;
    if (!Number.isInteger(hours) || hours < 1) {
      fail(ERROR_CODES.INVALID_HOURS, 'hours must be a positive integer', { hours });
    }
    const build = findBuild(next, input.buildId);
    if (!build) fail(ERROR_CODES.UNKNOWN_BUILD, `unknown build ${input.buildId}`, { buildId: input.buildId });
    if (build.status === BUILD_STATUS.COMPLETE) {
      fail(ERROR_CODES.BUILD_COMPLETE, `build ${build.id} is already complete`, { buildId: build.id });
    }
    const remaining = build.laborHoursRequired - build.laborHoursApplied;
    const applied = hours < remaining ? hours : remaining;
    build.laborHoursApplied += applied;
    if (build.laborHoursApplied >= build.laborHoursRequired) {
      build.status = BUILD_STATUS.READY;
    }
    next.events = [{
      type: 'build-advanced',
      buildId: build.id,
      roomId: build.roomId,
      hours: applied,
      laborHoursApplied: build.laborHoursApplied,
      status: build.status,
    }];
    return snapshot(next);
  }

  function completeBuild(site, input) {
    const next = copySite(site);
    assertPlainObject(input, 'complete', ERROR_CODES.INVALID_SITE);
    if (typeof input.buildId !== 'string' || input.buildId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_BUILD, 'buildId must be a non-empty string');
    }
    const build = findBuild(next, input.buildId);
    if (!build) fail(ERROR_CODES.UNKNOWN_BUILD, `unknown build ${input.buildId}`, { buildId: input.buildId });
    if (build.status === BUILD_STATUS.COMPLETE) {
      fail(ERROR_CODES.BUILD_COMPLETE, `build ${build.id} is already complete`, { buildId: build.id });
    }
    if (build.status !== BUILD_STATUS.READY) {
      fail(ERROR_CODES.NOT_READY, `build ${build.id} still needs labor hours`, {
        buildId: build.id,
        remaining: build.laborHoursRequired - build.laborHoursApplied,
      });
    }
    build.status = BUILD_STATUS.COMPLETE;
    if (next.completedRoomIds.indexOf(build.roomId) === -1) {
      next.completedRoomIds.push(build.roomId);
    }
    next.events = [{
      type: 'build-completed',
      buildId: build.id,
      roomId: build.roomId,
    }];
    return snapshot(next);
  }

  return freezeDeep({
    productionChainsImplemented: false,
    createSite,
    buildCost,
    startBuild,
    advanceBuild,
    completeBuild,
  });
}

module.exports = {
  ERROR_CODES,
  BUILD_STATUS,
  ConstructionError,
  createConstructionRules,
};
