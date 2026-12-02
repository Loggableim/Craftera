'use strict';

/**
 * The Last 100 government / laws / decrees stubs (after Slice A).
 *
 * Decree catalog plus enact/repeal conflicts and detain/release flags.
 * Not a justice sim. Not a politics UI. Does not import the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_LEDGER: 'invalid-ledger',
  UNKNOWN_DECREE: 'unknown-decree',
  DECREE_ACTIVE: 'decree-active',
  DECREE_INACTIVE: 'decree-inactive',
  DECREE_CONFLICT: 'decree-conflict',
  UNKNOWN_RESIDENT: 'unknown-resident',
  ALREADY_PRISONER: 'already-prisoner',
  NOT_PRISONER: 'not-prisoner',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const LEGAL_STATUSES = Object.freeze(['free', 'prisoner']);

const DEFAULT_DECREES = Object.freeze([
  {
    id: 'decree.curfew',
    effects: Object.freeze(['movement-limit', 'surface-lock']),
    conflictsWith: Object.freeze(['decree.open-admission-day', 'decree.holiday']),
  },
  {
    id: 'decree.rationing',
    effects: Object.freeze(['food-limit', 'water-limit']),
    conflictsWith: Object.freeze(['decree.holiday']),
  },
  {
    id: 'decree.quarantine-order',
    effects: Object.freeze(['movement-limit', 'isolation']),
    conflictsWith: Object.freeze(['decree.open-admission-day', 'decree.amnesty']),
  },
  {
    id: 'decree.holiday',
    effects: Object.freeze(['work-pause']),
    conflictsWith: Object.freeze(['decree.curfew', 'decree.mobilization', 'decree.rationing']),
  },
  {
    id: 'decree.amnesty',
    effects: Object.freeze(['release-path', 'reintegration']),
    conflictsWith: Object.freeze(['decree.quarantine-order']),
  },
  {
    id: 'decree.open-admission-day',
    effects: Object.freeze(['admission-open']),
    conflictsWith: Object.freeze([
      'decree.curfew',
      'decree.quarantine-order',
      'decree.trade-boycott',
    ]),
  },
  {
    id: 'decree.mobilization',
    effects: Object.freeze(['labor-draft']),
    conflictsWith: Object.freeze(['decree.holiday']),
  },
  {
    id: 'decree.trade-boycott',
    effects: Object.freeze(['trade-closed']),
    conflictsWith: Object.freeze(['decree.open-admission-day']),
  },
]);

class GovernmentError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'GovernmentError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new GovernmentError(code, message, details);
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

function normalizeDecree(raw, index) {
  assertPlainObject(raw, `decrees[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `decrees[${index}].id must be a non-empty string`);
  }
  const effects = Array.isArray(raw.effects) ? raw.effects.slice() : [];
  const conflictsWith = Array.isArray(raw.conflictsWith) ? raw.conflictsWith.slice() : [];
  for (let i = 0; i < effects.length; i += 1) {
    if (typeof effects[i] !== 'string' || effects[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.effects must be string tags`);
    }
  }
  for (let i = 0; i < conflictsWith.length; i += 1) {
    if (typeof conflictsWith[i] !== 'string' || conflictsWith[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.conflictsWith must be string ids`);
    }
  }
  return { id: raw.id, effects, conflictsWith };
}

function normalizeTable(table) {
  if (table === undefined) return normalizeTable({});
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'government stubs are not in Slice A');
  }
  const raw = Array.isArray(table.decrees) && table.decrees.length > 0
    ? table.decrees
    : DEFAULT_DECREES;
  const decrees = [];
  const decreesById = {};
  for (let i = 0; i < raw.length; i += 1) {
    const decree = normalizeDecree(raw[i], i);
    if (decreesById[decree.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate decree ${decree.id}`);
    decrees.push(decree);
    decreesById[decree.id] = decree;
  }
  return { decrees, decreesById };
}

function normalizeResident(raw, index) {
  assertPlainObject(raw, `residents[${index}]`, ERROR_CODES.INVALID_LEDGER);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_LEDGER, `residents[${index}].id must be a non-empty string`);
  }
  const legalStatus = raw.legalStatus === undefined ? 'free' : raw.legalStatus;
  if (LEGAL_STATUSES.indexOf(legalStatus) === -1) {
    fail(ERROR_CODES.INVALID_LEDGER, `${raw.id}.legalStatus must be free or prisoner`);
  }
  return { id: raw.id, legalStatus };
}

function copyLedger(ledger) {
  assertPlainObject(ledger, 'ledger', ERROR_CODES.INVALID_LEDGER);
  const decrees = Array.isArray(ledger.decrees) ? ledger.decrees.slice() : [];
  const seen = {};
  for (let i = 0; i < decrees.length; i += 1) {
    if (typeof decrees[i] !== 'string' || seen[decrees[i]]) {
      fail(ERROR_CODES.INVALID_LEDGER, 'ledger.decrees must be unique string ids');
    }
    seen[decrees[i]] = true;
  }
  const residents = [];
  const byId = {};
  const rawResidents = Array.isArray(ledger.residents) ? ledger.residents : [];
  for (let i = 0; i < rawResidents.length; i += 1) {
    const resident = normalizeResident(rawResidents[i], i);
    if (byId[resident.id]) fail(ERROR_CODES.INVALID_LEDGER, `duplicate resident ${resident.id}`);
    residents.push(resident);
    byId[resident.id] = resident;
  }
  return { decrees, residents, byId, events: [] };
}

function snapshot(next) {
  return freezeDeep({
    decrees: next.decrees.slice(),
    residents: clonePlain(next.residents),
    events: clonePlain(next.events),
  });
}

function requireResident(ledger, residentId) {
  if (typeof residentId !== 'string' || residentId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, 'residentId must be a non-empty string');
  }
  const resident = ledger.byId[residentId];
  if (!resident) fail(ERROR_CODES.UNKNOWN_RESIDENT, `unknown resident ${residentId}`, { residentId });
  return resident;
}

/**
 * @param {object} [table] optional decree table
 */
function createGovernmentRules(table) {
  const catalog = normalizeTable(table);

  function requireDecree(decreeId) {
    if (typeof decreeId !== 'string' || decreeId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_DECREE, 'decreeId must be a non-empty string');
    }
    const decree = catalog.decreesById[decreeId];
    if (!decree) fail(ERROR_CODES.UNKNOWN_DECREE, `unknown decree ${decreeId}`, { decreeId });
    return decree;
  }

  function createLedger(input) {
    const source = input === undefined ? {} : input;
    assertPlainObject(source, 'ledger', ERROR_CODES.INVALID_LEDGER);
    return snapshot(copyLedger({
      decrees: [],
      residents: source.residents || [],
    }));
  }

  function enact(ledger, decreeId) {
    const next = copyLedger(ledger);
    const decree = requireDecree(decreeId);
    if (next.decrees.indexOf(decreeId) !== -1) {
      fail(ERROR_CODES.DECREE_ACTIVE, `${decreeId} is already enacted`, { decreeId });
    }
    for (let i = 0; i < next.decrees.length; i += 1) {
      const active = catalog.decreesById[next.decrees[i]];
      if (!active) continue;
      if (decree.conflictsWith.indexOf(active.id) !== -1 || active.conflictsWith.indexOf(decreeId) !== -1) {
        fail(ERROR_CODES.DECREE_CONFLICT, `${decreeId} conflicts with ${active.id}`, {
          decreeId,
          conflictsWith: active.id,
        });
      }
    }
    next.decrees.push(decreeId);
    next.events = [{ type: 'decree-enacted', decreeId, effects: decree.effects.slice() }];
    return snapshot(next);
  }

  function repeal(ledger, decreeId) {
    const next = copyLedger(ledger);
    requireDecree(decreeId);
    const index = next.decrees.indexOf(decreeId);
    if (index === -1) {
      fail(ERROR_CODES.DECREE_INACTIVE, `${decreeId} is not enacted`, { decreeId });
    }
    next.decrees.splice(index, 1);
    next.events = [{ type: 'decree-repealed', decreeId }];
    return snapshot(next);
  }

  function detain(ledger, residentId) {
    const next = copyLedger(ledger);
    const resident = requireResident(next, residentId);
    if (resident.legalStatus === 'prisoner') {
      fail(ERROR_CODES.ALREADY_PRISONER, `${residentId} is already a prisoner`, { residentId });
    }
    resident.legalStatus = 'prisoner';
    next.events = [{ type: 'detained', residentId, legalStatus: 'prisoner' }];
    return snapshot(next);
  }

  function release(ledger, residentId) {
    const next = copyLedger(ledger);
    const resident = requireResident(next, residentId);
    if (resident.legalStatus !== 'prisoner') {
      fail(ERROR_CODES.NOT_PRISONER, `${residentId} is not a prisoner`, { residentId });
    }
    resident.legalStatus = 'free';
    next.events = [{ type: 'released', residentId, legalStatus: 'free' }];
    return snapshot(next);
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    justiceSim: false,
    politicsUi: false,
    forcedLaborAdvantage: false,
    legalStatuses: LEGAL_STATUSES.slice(),
    decreeIds: catalog.decrees.map((item) => item.id),
    createLedger,
    enact,
    repeal,
    detain,
    release,
    decreeOf(decreeId) {
      return freezeDeep(clonePlain(requireDecree(decreeId)));
    },
  });
}

module.exports = {
  ERROR_CODES,
  LEGAL_STATUSES,
  DEFAULT_DECREES,
  GovernmentError,
  createGovernmentRules,
};
