'use strict';

/**
 * The Last 100 random-event table stubs (after Slice A).
 *
 * Catalog ids plus schedule/draw/resolve/dismiss. Draw is deterministic
 * from a seed string or an injected rng. Effect tags are not applied to
 * the kernel. Not a narrative generator.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_JOURNAL: 'invalid-journal',
  UNKNOWN_EVENT: 'unknown-event',
  EVENT_NOT_PENDING: 'event-not-pending',
  INVALID_SEED: 'invalid-seed',
  INVALID_RNG: 'invalid-rng',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const SEVERITY = Object.freeze(['mild', 'moderate', 'severe']);
const POLARITY = Object.freeze(['positive', 'negative']);

const DEFAULT_EVENTS = Object.freeze([
  {
    id: 'event.pipe-burst',
    severity: 'severe',
    polarity: 'negative',
    weight: 3,
    effects: Object.freeze(['infrastructure-damage', 'water-loss']),
  },
  {
    id: 'event.raid-warning',
    severity: 'severe',
    polarity: 'negative',
    weight: 2,
    effects: Object.freeze(['defense-alert']),
  },
  {
    id: 'event.morale-dip',
    severity: 'moderate',
    polarity: 'negative',
    weight: 3,
    effects: Object.freeze(['morale-down']),
  },
  {
    id: 'event.scrap-find',
    severity: 'mild',
    polarity: 'positive',
    weight: 2,
    effects: Object.freeze(['scrap-gain']),
  },
  {
    id: 'event.filter-clog',
    severity: 'moderate',
    polarity: 'negative',
    weight: 2,
    effects: Object.freeze(['air-pressure']),
  },
  {
    id: 'event.holiday-cheer',
    severity: 'mild',
    polarity: 'positive',
    weight: 1,
    effects: Object.freeze(['morale-up']),
  },
]);

class EventError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'EventError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new EventError(code, message, details);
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

function fnv1a32(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unitFromSeed(seed, drawCount) {
  return fnv1a32(`${seed}:${drawCount}`) / 4294967296;
}

function normalizeEvent(raw, index) {
  assertPlainObject(raw, `events[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `events[${index}].id must be a non-empty string`);
  }
  if (SEVERITY.indexOf(raw.severity) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.severity must be mild, moderate, or severe`);
  }
  if (POLARITY.indexOf(raw.polarity) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.polarity must be positive or negative`);
  }
  if (!Number.isInteger(raw.weight) || raw.weight < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.weight must be a positive integer`);
  }
  const effects = Array.isArray(raw.effects) ? raw.effects.slice() : [];
  for (let i = 0; i < effects.length; i += 1) {
    if (typeof effects[i] !== 'string' || effects[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.effects must be string tags`);
    }
  }
  return {
    id: raw.id,
    severity: raw.severity,
    polarity: raw.polarity,
    weight: raw.weight,
    effects,
  };
}

function normalizeTable(table) {
  if (table === undefined) return normalizeTable({});
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'event stubs are not in Slice A');
  }
  const raw = Array.isArray(table.events) && table.events.length > 0
    ? table.events
    : DEFAULT_EVENTS;
  const events = [];
  const eventsById = {};
  let totalWeight = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const event = normalizeEvent(raw[i], i);
    if (eventsById[event.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate event ${event.id}`);
    events.push(event);
    eventsById[event.id] = event;
    totalWeight += event.weight;
  }
  return { events, eventsById, totalWeight };
}

function copyPending(raw) {
  const pending = [];
  const seen = {};
  const list = Array.isArray(raw) ? raw : [];
  for (let i = 0; i < list.length; i += 1) {
    assertPlainObject(list[i], `pending[${i}]`, ERROR_CODES.INVALID_JOURNAL);
    const occurrenceId = list[i].occurrenceId;
    const eventId = list[i].eventId;
    if (typeof occurrenceId !== 'string' || occurrenceId.trim() === '') {
      fail(ERROR_CODES.INVALID_JOURNAL, `pending[${i}].occurrenceId must be a non-empty string`);
    }
    if (seen[occurrenceId]) fail(ERROR_CODES.INVALID_JOURNAL, `duplicate occurrence ${occurrenceId}`);
    seen[occurrenceId] = true;
    pending.push({
      occurrenceId,
      eventId,
      drawIndex: list[i].drawIndex,
    });
  }
  return pending;
}

function copyJournal(journal) {
  assertPlainObject(journal, 'journal', ERROR_CODES.INVALID_JOURNAL);
  if (journal.seed !== null && (typeof journal.seed !== 'string' || journal.seed.trim() === '')) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.seed must be a non-empty string or null');
  }
  if (!Number.isInteger(journal.drawCount) || journal.drawCount < 0) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.drawCount must be a non-negative integer');
  }
  return {
    seed: journal.seed,
    pending: copyPending(journal.pending),
    resolved: Array.isArray(journal.resolved) ? clonePlain(journal.resolved) : [],
    dismissed: Array.isArray(journal.dismissed) ? clonePlain(journal.dismissed) : [],
    drawCount: journal.drawCount,
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    seed: next.seed,
    pending: clonePlain(next.pending),
    resolved: clonePlain(next.resolved),
    dismissed: clonePlain(next.dismissed),
    drawCount: next.drawCount,
    events: clonePlain(next.events),
  });
}

function pickWeighted(catalog, unit) {
  let cursor = unit * catalog.totalWeight;
  for (let i = 0; i < catalog.events.length; i += 1) {
    cursor -= catalog.events[i].weight;
    if (cursor < 0) return catalog.events[i];
  }
  return catalog.events[catalog.events.length - 1];
}

function readUnit(rng, seed, drawCount) {
  if (rng !== undefined) {
    if (typeof rng !== 'function') {
      fail(ERROR_CODES.INVALID_RNG, 'rng must be a function that returns [0, 1)');
    }
    const value = rng();
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
      fail(ERROR_CODES.INVALID_RNG, 'rng must return a number in [0, 1)', { value });
    }
    return value;
  }
  if (typeof seed !== 'string' || seed.trim() === '') {
    fail(ERROR_CODES.INVALID_SEED, 'draw requires a seed string or an injected rng');
  }
  return unitFromSeed(seed, drawCount);
}

function findPendingIndex(pending, id) {
  let byOccurrence = -1;
  let byEvent = -1;
  let eventHits = 0;
  for (let i = 0; i < pending.length; i += 1) {
    if (pending[i].occurrenceId === id) byOccurrence = i;
    if (pending[i].eventId === id) {
      byEvent = i;
      eventHits += 1;
    }
  }
  if (byOccurrence !== -1) return byOccurrence;
  if (eventHits === 1) return byEvent;
  return -1;
}

/**
 * @param {object} [table] optional event table
 */
function createEventRules(table) {
  const catalog = normalizeTable(table);

  function requireEvent(eventId) {
    if (typeof eventId !== 'string' || eventId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_EVENT, 'eventId must be a non-empty string');
    }
    const event = catalog.eventsById[eventId];
    if (!event) fail(ERROR_CODES.UNKNOWN_EVENT, `unknown event ${eventId}`, { eventId });
    return event;
  }

  function createJournal(input) {
    const source = input === undefined ? {} : input;
    assertPlainObject(source, 'journal', ERROR_CODES.INVALID_JOURNAL);
    const seed = source.seed === undefined ? null : source.seed;
    if (seed !== null && (typeof seed !== 'string' || seed.trim() === '')) {
      fail(ERROR_CODES.INVALID_SEED, 'seed must be a non-empty string');
    }
    return snapshot({
      seed,
      pending: [],
      resolved: [],
      dismissed: [],
      drawCount: 0,
      events: [],
    });
  }

  function enqueue(next, event, kind) {
    const occurrenceId = `${kind}-${next.drawCount}`;
    const entry = {
      occurrenceId,
      eventId: event.id,
      drawIndex: next.drawCount,
      severity: event.severity,
      polarity: event.polarity,
      effects: event.effects.slice(),
      appliedToKernel: false,
    };
    next.pending.push({
      occurrenceId,
      eventId: event.id,
      drawIndex: next.drawCount,
    });
    next.drawCount += 1;
    next.events = [{ type: kind, ...entry }];
    return next;
  }

  function schedule(journal, eventId) {
    const next = copyJournal(journal);
    const event = requireEvent(eventId);
    return snapshot(enqueue(next, event, 'event-scheduled'));
  }

  function draw(journal, rng) {
    const next = copyJournal(journal);
    const unit = readUnit(rng, next.seed, next.drawCount);
    const event = pickWeighted(catalog, unit);
    return snapshot(enqueue(next, event, 'event-drawn'));
  }

  function resolve(journal, id) {
    const next = copyJournal(journal);
    const index = findPendingIndex(next.pending, id);
    if (index === -1) {
      fail(ERROR_CODES.EVENT_NOT_PENDING, `${id} is not pending`, { id });
    }
    const pending = next.pending.splice(index, 1)[0];
    const event = requireEvent(pending.eventId);
    const record = {
      occurrenceId: pending.occurrenceId,
      eventId: event.id,
      severity: event.severity,
      polarity: event.polarity,
      effects: event.effects.slice(),
      appliedToKernel: false,
    };
    next.resolved.push(record);
    next.events = [{ type: 'event-resolved', ...record }];
    return snapshot(next);
  }

  function dismiss(journal, id) {
    const next = copyJournal(journal);
    const index = findPendingIndex(next.pending, id);
    if (index === -1) {
      fail(ERROR_CODES.EVENT_NOT_PENDING, `${id} is not pending`, { id });
    }
    const pending = next.pending.splice(index, 1)[0];
    const record = {
      occurrenceId: pending.occurrenceId,
      eventId: pending.eventId,
      appliedToKernel: false,
    };
    next.dismissed.push(record);
    next.events = [{ type: 'event-dismissed', ...record }];
    return snapshot(next);
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    narrativeAi: false,
    eventIds: catalog.events.map((item) => item.id),
    createJournal,
    schedule,
    draw,
    resolve,
    dismiss,
    eventOf(eventId) {
      return freezeDeep(clonePlain(requireEvent(eventId)));
    },
  });
}

module.exports = {
  ERROR_CODES,
  SEVERITY,
  POLARITY,
  DEFAULT_EVENTS,
  EventError,
  createEventRules,
};
