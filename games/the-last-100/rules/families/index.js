'use strict';

/**
 * The Last 100 family / household stubs (after Slice A).
 *
 * Consensual adult households, child-link tags, and succession
 * preference tags. Those tags are not applied to the kernel. A host can
 * later compose them with generic lifecycle give-birth / succeed at the
 * call site. No explicit content. Children are not adult workers.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_CENSUS: 'invalid-census',
  UNKNOWN_HOUSEHOLD: 'unknown-household',
  DUPLICATE_HOUSEHOLD: 'duplicate-household',
  INVALID_ADULTS: 'invalid-adults',
  ALREADY_HOUSED: 'already-housed',
  UNKNOWN_CHILD: 'unknown-child',
  DUPLICATE_CHILD: 'duplicate-child',
  PARENT_NOT_IN_HOUSEHOLD: 'parent-not-in-household',
  SUCCESSION_UNSET: 'succession-unset',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const DEFAULT_ROLE = 'household-head';

class FamilyError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'FamilyError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new FamilyError(code, message, details);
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

function requireId(value, label, code) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(code || ERROR_CODES.INVALID_CENSUS, `${label} must be a non-empty string`);
  }
  return value;
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({ includedInSliceA: false, maxAdults: 2 });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'family stubs are not in Slice A');
  }
  const maxAdults = table.maxAdults === undefined ? 2 : table.maxAdults;
  if (!Number.isInteger(maxAdults) || maxAdults < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'maxAdults must be a positive integer');
  }
  return { maxAdults };
}

function copyCensus(census) {
  assertPlainObject(census, 'census', ERROR_CODES.INVALID_CENSUS);
  if (!Array.isArray(census.households)) {
    fail(ERROR_CODES.INVALID_CENSUS, 'census.households must be an array');
  }
  return {
    households: clonePlain(census.households),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    households: clonePlain(next.households),
    events: clonePlain(next.events),
  });
}

function findHousehold(households, householdId) {
  for (let i = 0; i < households.length; i += 1) {
    if (households[i].id === householdId) return households[i];
  }
  return null;
}

function requireHousehold(next, householdId) {
  requireId(householdId, 'householdId', ERROR_CODES.UNKNOWN_HOUSEHOLD);
  const household = findHousehold(next.households, householdId);
  if (!household) {
    fail(ERROR_CODES.UNKNOWN_HOUSEHOLD, `unknown household ${householdId}`, { householdId });
  }
  return household;
}

function memberHousehold(households, memberId) {
  for (let i = 0; i < households.length; i += 1) {
    const house = households[i];
    if (house.adultIds.indexOf(memberId) !== -1) return house;
    if (house.childIds.indexOf(memberId) !== -1) return house;
  }
  return null;
}

function copyAdults(raw, maxAdults) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > maxAdults) {
    fail(ERROR_CODES.INVALID_ADULTS, `adultIds must have between 1 and ${maxAdults} members`);
  }
  const adultIds = [];
  const seen = {};
  for (let i = 0; i < raw.length; i += 1) {
    const id = requireId(raw[i], `adultIds[${i}]`, ERROR_CODES.INVALID_ADULTS);
    if (seen[id]) {
      fail(ERROR_CODES.INVALID_ADULTS, 'adultIds must be distinct', { adultId: id });
    }
    seen[id] = true;
    adultIds.push(id);
  }
  return adultIds;
}

function copyParents(raw, household) {
  if (!Array.isArray(raw) || raw.length < 1) {
    fail(ERROR_CODES.PARENT_NOT_IN_HOUSEHOLD, 'parentIds must be a non-empty array');
  }
  const parentIds = [];
  const seen = {};
  for (let i = 0; i < raw.length; i += 1) {
    const id = requireId(raw[i], `parentIds[${i}]`, ERROR_CODES.PARENT_NOT_IN_HOUSEHOLD);
    if (household.adultIds.indexOf(id) === -1) {
      fail(ERROR_CODES.PARENT_NOT_IN_HOUSEHOLD, `parent ${id} is not an adult in ${household.id}`, {
        parentId: id,
        householdId: household.id,
      });
    }
    if (seen[id]) {
      fail(ERROR_CODES.PARENT_NOT_IN_HOUSEHOLD, 'parentIds must be distinct', { parentId: id });
    }
    seen[id] = true;
    parentIds.push(id);
  }
  return parentIds;
}

function householdTags() {
  return ['household.formed', 'partnership.consensual'];
}

function childTags() {
  return ['child-link', 'caregiving', 'lifecycle.give-birth'];
}

function successionTags() {
  return ['succession.preferred', 'lifecycle.succeed'];
}

/**
 * @param {object} [table] optional household table
 */
function createFamilyRules(table) {
  const catalog = normalizeTable(table);

  function createCensus() {
    return snapshot({
      households: [],
      events: [],
    });
  }

  function formHousehold(census, input) {
    const next = copyCensus(census);
    assertPlainObject(input, 'household', ERROR_CODES.INVALID_CENSUS);
    const id = requireId(input.id, 'household.id', ERROR_CODES.UNKNOWN_HOUSEHOLD);
    if (findHousehold(next.households, id)) {
      fail(ERROR_CODES.DUPLICATE_HOUSEHOLD, `duplicate household ${id}`, { householdId: id });
    }
    const adultIds = copyAdults(input.adultIds, catalog.maxAdults);
    for (let i = 0; i < adultIds.length; i += 1) {
      const existing = memberHousehold(next.households, adultIds[i]);
      if (existing) {
        fail(ERROR_CODES.ALREADY_HOUSED, `${adultIds[i]} already belongs to ${existing.id}`, {
          memberId: adultIds[i],
          householdId: existing.id,
        });
      }
    }
    const household = {
      id,
      adultIds,
      childIds: [],
      succession: null,
    };
    next.households.push(household);
    next.events = [{
      type: 'household-formed',
      householdId: id,
      adultIds: adultIds.slice(),
      tags: householdTags(),
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function addChild(census, input) {
    const next = copyCensus(census);
    assertPlainObject(input, 'child', ERROR_CODES.INVALID_CENSUS);
    const household = requireHousehold(next, input.householdId);
    const childId = requireId(input.childId, 'childId', ERROR_CODES.UNKNOWN_CHILD);
    if (household.adultIds.indexOf(childId) !== -1) {
      fail(ERROR_CODES.INVALID_CENSUS, `${childId} is already an adult in ${household.id}`, {
        childId,
        householdId: household.id,
      });
    }
    if (household.childIds.indexOf(childId) !== -1) {
      fail(ERROR_CODES.DUPLICATE_CHILD, `child ${childId} is already in ${household.id}`, {
        childId,
        householdId: household.id,
      });
    }
    const existing = memberHousehold(next.households, childId);
    if (existing) {
      fail(ERROR_CODES.ALREADY_HOUSED, `${childId} already belongs to ${existing.id}`, {
        memberId: childId,
        householdId: existing.id,
      });
    }
    const parentIds = copyParents(input.parentIds, household);
    household.childIds.push(childId);
    next.events = [{
      type: 'child-linked',
      householdId: household.id,
      childId,
      parentIds,
      tags: childTags(),
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function setSuccessionPreference(census, input) {
    const next = copyCensus(census);
    assertPlainObject(input, 'succession', ERROR_CODES.INVALID_CENSUS);
    const household = requireHousehold(next, input.householdId);
    const successorId = requireId(input.successorId, 'successorId', ERROR_CODES.UNKNOWN_CHILD);
    if (household.childIds.indexOf(successorId) === -1) {
      fail(ERROR_CODES.UNKNOWN_CHILD, `${successorId} is not a child of ${household.id}`, {
        successorId,
        householdId: household.id,
      });
    }
    const role = input.role === undefined ? DEFAULT_ROLE : requireId(input.role, 'role', ERROR_CODES.INVALID_CENSUS);
    household.succession = {
      successorId,
      role,
      tags: successionTags(),
    };
    next.events = [{
      type: 'succession-preferred',
      householdId: household.id,
      successorId,
      role,
      tags: successionTags(),
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function householdOf(census, householdId) {
    const next = copyCensus(census);
    const household = requireHousehold(next, householdId);
    return freezeDeep({
      id: household.id,
      adultIds: household.adultIds.slice(),
      childIds: household.childIds.slice(),
      succession: household.succession ? clonePlain(household.succession) : null,
      tags: householdTags(),
      appliedToKernel: false,
    });
  }

  function successionOf(census, householdId) {
    const next = copyCensus(census);
    const household = requireHousehold(next, householdId);
    if (!household.succession) {
      fail(ERROR_CODES.SUCCESSION_UNSET, `${household.id} has no succession preference`, {
        householdId: household.id,
      });
    }
    return freezeDeep({
      householdId: household.id,
      successorId: household.succession.successorId,
      role: household.succession.role,
      tags: household.succession.tags.slice(),
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    explicitContent: false,
    childLabor: false,
    kernelLifecycle: false,
    maxAdults: catalog.maxAdults,
    createCensus,
    formHousehold,
    addChild,
    setSuccessionPreference,
    householdOf,
    successionOf,
  });
}

module.exports = {
  ERROR_CODES,
  DEFAULT_ROLE,
  FamilyError,
  createFamilyRules,
};
