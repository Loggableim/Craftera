'use strict';

/**
 * The Last 100 sabotage plot stubs (Slice B+).
 *
 * An admitted saboteur can schedule an attempt after delay ticks. Resolve
 * emits effect tags aimed at a network edge or room. Those tags are not
 * applied to the kernel. Hidden-intent quotes come from the refugee desk
 * at the call site; this module does not import refugees or infrastructure.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_PLOT: 'invalid-plot',
  INVALID_TARGET: 'invalid-target',
  INVALID_DELAY: 'invalid-delay',
  INVALID_TICKS: 'invalid-ticks',
  INVALID_QUOTE: 'invalid-quote',
  UNKNOWN_ATTEMPT: 'unknown-attempt',
  NOT_ADMITTED: 'not-admitted',
  CANNOT_SABOTAGE: 'cannot-sabotage',
  ALREADY_PENDING: 'already-pending',
  ATTEMPT_NOT_PENDING: 'attempt-not-pending',
  ATTEMPT_NOT_READY: 'attempt-not-ready',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const TARGET_KINDS = Object.freeze(['edge', 'room']);

const EFFECTS_BY_KIND = Object.freeze({
  edge: Object.freeze(['infrastructure-fault', 'edge-broken']),
  room: Object.freeze(['infrastructure-fault', 'room-fault']),
});

class SabotageError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SabotageError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new SabotageError(code, message, details);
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

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({
      includedInSliceA: false,
      ticksPerDay: 24,
      tickDurationHours: 1,
      delayTicks: 24,
    });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'sabotage stubs are not in Slice A');
  }
  const ticksPerDay = table.ticksPerDay === undefined ? 24 : table.ticksPerDay;
  const tickDurationHours = table.tickDurationHours === undefined ? 1 : table.tickDurationHours;
  const delayTicks = table.delayTicks === undefined ? 24 : table.delayTicks;
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'ticksPerDay must be a positive integer');
  }
  if (!Number.isInteger(tickDurationHours) || tickDurationHours < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'tickDurationHours must be a positive integer');
  }
  if (!Number.isInteger(delayTicks) || delayTicks < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'delayTicks must be a positive integer');
  }
  return { ticksPerDay, tickDurationHours, delayTicks };
}

function copyTarget(raw) {
  assertPlainObject(raw, 'target', ERROR_CODES.INVALID_TARGET);
  if (TARGET_KINDS.indexOf(raw.kind) === -1) {
    fail(ERROR_CODES.INVALID_TARGET, 'target.kind must be edge or room', { kind: raw.kind });
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TARGET, 'target.id must be a non-empty string');
  }
  const target = { kind: raw.kind, id: raw.id };
  if (raw.network !== undefined) {
    if (typeof raw.network !== 'string' || raw.network.trim() === '') {
      fail(ERROR_CODES.INVALID_TARGET, 'target.network must be a non-empty string');
    }
    target.network = raw.network;
  }
  return target;
}

function copyQuote(raw, arrivalId) {
  if (raw === undefined || raw === null) return null;
  assertPlainObject(raw, 'quote', ERROR_CODES.INVALID_QUOTE);
  if (typeof raw.quote !== 'string' || raw.quote.trim() === '') {
    fail(ERROR_CODES.INVALID_QUOTE, 'quote.quote must be a non-empty string');
  }
  if (raw.arrivalId !== undefined && raw.arrivalId !== arrivalId) {
    fail(ERROR_CODES.INVALID_QUOTE, 'quote.arrivalId must match the saboteur', {
      arrivalId,
      quoteArrivalId: raw.arrivalId,
    });
  }
  const copied = {
    quote: raw.quote,
    source: typeof raw.source === 'string' && raw.source.trim() !== '' ? raw.source : 'interview',
  };
  if (typeof raw.sentenceId === 'string' && raw.sentenceId.trim() !== '') {
    copied.sentenceId = raw.sentenceId;
  }
  if (typeof raw.arrivalId === 'string' && raw.arrivalId.trim() !== '') {
    copied.arrivalId = raw.arrivalId;
  }
  return copied;
}

function copyPlot(plot) {
  assertPlainObject(plot, 'plot', ERROR_CODES.INVALID_PLOT);
  if (!Number.isInteger(plot.tick) || plot.tick < 0) {
    fail(ERROR_CODES.INVALID_PLOT, 'plot.tick must be a non-negative integer');
  }
  if (!Array.isArray(plot.pending)) {
    fail(ERROR_CODES.INVALID_PLOT, 'plot.pending must be an array');
  }
  if (!Array.isArray(plot.resolved)) {
    fail(ERROR_CODES.INVALID_PLOT, 'plot.resolved must be an array');
  }
  const nextAttempt = plot.nextAttempt === undefined ? plot.pending.length + plot.resolved.length + 1 : plot.nextAttempt;
  if (!Number.isInteger(nextAttempt) || nextAttempt < 1) {
    fail(ERROR_CODES.INVALID_PLOT, 'plot.nextAttempt must be a positive integer');
  }
  return {
    tick: plot.tick,
    nextAttempt,
    pending: clonePlain(plot.pending),
    resolved: clonePlain(plot.resolved),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    tick: next.tick,
    nextAttempt: next.nextAttempt,
    pending: clonePlain(next.pending),
    resolved: clonePlain(next.resolved),
    events: clonePlain(next.events),
  });
}

function findPendingIndex(pending, attemptId) {
  for (let i = 0; i < pending.length; i += 1) {
    if (pending[i].attemptId === attemptId) return i;
  }
  return -1;
}

function pendingForArrival(pending, arrivalId) {
  for (let i = 0; i < pending.length; i += 1) {
    if (pending[i].arrivalId === arrivalId) return pending[i];
  }
  return null;
}

/**
 * @param {object} [table] optional clock / delay table
 */
function createSabotageRules(table) {
  const catalog = normalizeTable(table);

  function createPlot() {
    return snapshot({
      tick: 0,
      nextAttempt: 1,
      pending: [],
      resolved: [],
      events: [],
    });
  }

  function scheduleAttempt(plot, input) {
    const next = copyPlot(plot);
    assertPlainObject(input, 'attempt', ERROR_CODES.INVALID_PLOT);
    if (typeof input.arrivalId !== 'string' || input.arrivalId.trim() === '') {
      fail(ERROR_CODES.INVALID_PLOT, 'arrivalId must be a non-empty string');
    }
    if (input.admitted !== true) {
      fail(ERROR_CODES.NOT_ADMITTED, `arrival ${input.arrivalId} was not admitted`, {
        arrivalId: input.arrivalId,
        admitted: input.admitted === true,
      });
    }
    if (input.canSabotage !== true) {
      fail(ERROR_CODES.CANNOT_SABOTAGE, `arrival ${input.arrivalId} cannot sabotage`, {
        arrivalId: input.arrivalId,
      });
    }
    if (pendingForArrival(next.pending, input.arrivalId)) {
      fail(ERROR_CODES.ALREADY_PENDING, `arrival ${input.arrivalId} already has a pending attempt`, {
        arrivalId: input.arrivalId,
      });
    }
    const delayTicks = input.delayTicks === undefined ? catalog.delayTicks : input.delayTicks;
    if (!Number.isInteger(delayTicks) || delayTicks < 1) {
      fail(ERROR_CODES.INVALID_DELAY, 'delayTicks must be a positive integer', { delayTicks });
    }
    const target = copyTarget(input.target);
    const quote = copyQuote(input.quote, input.arrivalId);
    const attemptId = `attempt.${next.nextAttempt}`;
    next.nextAttempt += 1;
    const record = {
      attemptId,
      arrivalId: input.arrivalId,
      scheduledTick: next.tick,
      delayTicks,
      readyTick: next.tick + delayTicks,
      target,
      quote,
      appliedToKernel: false,
    };
    next.pending.push(record);
    next.events = [{
      type: 'sabotage-scheduled',
      attemptId,
      arrivalId: input.arrivalId,
      readyTick: record.readyTick,
      target: clonePlain(target),
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function advancePlot(plot, input) {
    const next = copyPlot(plot);
    assertPlainObject(input, 'advance', ERROR_CODES.INVALID_PLOT);
    const ticks = input.ticks;
    if (!Number.isInteger(ticks) || ticks < 1) {
      fail(ERROR_CODES.INVALID_TICKS, 'ticks must be a positive integer', { ticks });
    }
    next.tick += ticks;
    next.events = [{
      type: 'sabotage-advanced',
      tick: next.tick,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function resolveAttempt(plot, attemptId) {
    const next = copyPlot(plot);
    if (typeof attemptId !== 'string' || attemptId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_ATTEMPT, 'attemptId must be a non-empty string');
    }
    const index = findPendingIndex(next.pending, attemptId);
    if (index === -1) {
      const already = next.resolved.some((item) => item.attemptId === attemptId);
      if (already) {
        fail(ERROR_CODES.ATTEMPT_NOT_PENDING, `${attemptId} is already resolved`, { attemptId });
      }
      fail(ERROR_CODES.UNKNOWN_ATTEMPT, `unknown attempt ${attemptId}`, { attemptId });
    }
    const pending = next.pending[index];
    if (next.tick < pending.readyTick) {
      fail(ERROR_CODES.ATTEMPT_NOT_READY, `${attemptId} is not ready until tick ${pending.readyTick}`, {
        attemptId,
        tick: next.tick,
        readyTick: pending.readyTick,
      });
    }
    next.pending.splice(index, 1);
    const effects = EFFECTS_BY_KIND[pending.target.kind].slice();
    const record = {
      attemptId: pending.attemptId,
      arrivalId: pending.arrivalId,
      resolvedTick: next.tick,
      target: clonePlain(pending.target),
      effects,
      quote: pending.quote ? clonePlain(pending.quote) : null,
      appliedToKernel: false,
    };
    next.resolved.push(record);
    next.events = [{
      type: 'sabotage-resolved',
      attemptId: record.attemptId,
      arrivalId: record.arrivalId,
      target: clonePlain(record.target),
      effects: effects.slice(),
      quote: record.quote ? clonePlain(record.quote) : null,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    sliceBPlus: true,
    ticksPerDay: catalog.ticksPerDay,
    tickDurationHours: catalog.tickDurationHours,
    delayTicks: catalog.delayTicks,
    targetKinds: TARGET_KINDS.slice(),
    createPlot,
    scheduleAttempt,
    advancePlot,
    resolveAttempt,
  });
}

module.exports = {
  ERROR_CODES,
  TARGET_KINDS,
  EFFECTS_BY_KIND,
  SabotageError,
  createSabotageRules,
};
