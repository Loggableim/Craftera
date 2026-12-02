'use strict';

/**
 * The Last 100 logistics / hauling stubs (after Slice A).
 *
 * A job board queues hauls from station to station. Assign and complete
 * emit stock-moved tags as data. Those tags are not applied to the kernel
 * and do not debit resource stocks.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_BOARD: 'invalid-board',
  INVALID_HAUL: 'invalid-haul',
  INVALID_AMOUNT: 'invalid-amount',
  UNKNOWN_JOB: 'unknown-job',
  ALREADY_ASSIGNED: 'already-assigned',
  NOT_ASSIGNED: 'not-assigned',
  ALREADY_COMPLETE: 'already-complete',
  HAULER_BUSY: 'hauler-busy',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const STATUSES = Object.freeze(['queued', 'assigned', 'complete']);

class LogisticsError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'LogisticsError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new LogisticsError(code, message, details);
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
    fail(code || ERROR_CODES.INVALID_BOARD, `${label} must be a non-empty string`);
  }
  return value;
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({ includedInSliceA: false });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'logistics stubs are not in Slice A');
  }
  return { includedInSliceA: false };
}

function copyBoard(board) {
  assertPlainObject(board, 'board', ERROR_CODES.INVALID_BOARD);
  if (!Array.isArray(board.jobs)) {
    fail(ERROR_CODES.INVALID_BOARD, 'board.jobs must be an array');
  }
  const nextJob = board.nextJob === undefined ? board.jobs.length + 1 : board.nextJob;
  if (!Number.isInteger(nextJob) || nextJob < 1) {
    fail(ERROR_CODES.INVALID_BOARD, 'board.nextJob must be a positive integer');
  }
  return {
    nextJob,
    jobs: clonePlain(board.jobs),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    nextJob: next.nextJob,
    jobs: clonePlain(next.jobs),
    events: clonePlain(next.events),
  });
}

function findJob(jobs, jobId) {
  for (let i = 0; i < jobs.length; i += 1) {
    if (jobs[i].jobId === jobId) return jobs[i];
  }
  return null;
}

function requireJob(next, jobId) {
  requireId(jobId, 'jobId', ERROR_CODES.UNKNOWN_JOB);
  const job = findJob(next.jobs, jobId);
  if (!job) fail(ERROR_CODES.UNKNOWN_JOB, `unknown job ${jobId}`, { jobId });
  return job;
}

function busyHauler(jobs, haulerId) {
  for (let i = 0; i < jobs.length; i += 1) {
    if (jobs[i].status === 'assigned' && jobs[i].haulerId === haulerId) return jobs[i];
  }
  return null;
}

function haulTags(job) {
  return [
    'haul.complete',
    'stock-moved',
    `resource.${job.resource}`,
  ];
}

/**
 * @param {object} [table] optional slice table
 */
function createLogisticsRules(table) {
  normalizeTable(table);

  function createJobBoard() {
    return snapshot({
      nextJob: 1,
      jobs: [],
      events: [],
    });
  }

  function enqueueHaul(board, input) {
    const next = copyBoard(board);
    assertPlainObject(input, 'haul', ERROR_CODES.INVALID_HAUL);
    const from = requireId(input.from, 'from', ERROR_CODES.INVALID_HAUL);
    const to = requireId(input.to, 'to', ERROR_CODES.INVALID_HAUL);
    if (from === to) {
      fail(ERROR_CODES.INVALID_HAUL, 'from and to must differ', { from, to });
    }
    const resource = requireId(input.resource, 'resource', ERROR_CODES.INVALID_HAUL);
    const amount = input.amount;
    if (!Number.isInteger(amount) || amount < 1) {
      fail(ERROR_CODES.INVALID_AMOUNT, 'amount must be a positive integer', { amount });
    }
    const jobId = `haul.${next.nextJob}`;
    next.nextJob += 1;
    const job = {
      jobId,
      from,
      to,
      resource,
      amount,
      haulerId: null,
      status: 'queued',
      appliedToKernel: false,
    };
    next.jobs.push(job);
    next.events = [{
      type: 'haul-queued',
      jobId,
      from,
      to,
      resource,
      amount,
      tags: ['haul.queued'],
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function assignHauler(board, input) {
    const next = copyBoard(board);
    assertPlainObject(input, 'assign', ERROR_CODES.INVALID_BOARD);
    const job = requireJob(next, input.jobId);
    if (job.status === 'complete') {
      fail(ERROR_CODES.ALREADY_COMPLETE, `${job.jobId} is already complete`, { jobId: job.jobId });
    }
    if (job.status === 'assigned') {
      fail(ERROR_CODES.ALREADY_ASSIGNED, `${job.jobId} is already assigned`, { jobId: job.jobId });
    }
    const haulerId = requireId(input.haulerId, 'haulerId', ERROR_CODES.INVALID_BOARD);
    const busy = busyHauler(next.jobs, haulerId);
    if (busy) {
      fail(ERROR_CODES.HAULER_BUSY, `${haulerId} is already hauling ${busy.jobId}`, {
        haulerId,
        jobId: busy.jobId,
      });
    }
    job.haulerId = haulerId;
    job.status = 'assigned';
    next.events = [{
      type: 'haul-assigned',
      jobId: job.jobId,
      haulerId,
      tags: ['haul.assigned'],
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function completeHaul(board, jobId) {
    const next = copyBoard(board);
    const job = requireJob(next, jobId);
    if (job.status === 'complete') {
      fail(ERROR_CODES.ALREADY_COMPLETE, `${job.jobId} is already complete`, { jobId: job.jobId });
    }
    if (job.status !== 'assigned') {
      fail(ERROR_CODES.NOT_ASSIGNED, `${job.jobId} has no hauler`, { jobId: job.jobId });
    }
    job.status = 'complete';
    const tags = haulTags(job);
    next.events = [{
      type: 'haul-completed',
      jobId: job.jobId,
      haulerId: job.haulerId,
      from: job.from,
      to: job.to,
      resource: job.resource,
      amount: job.amount,
      tags,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function jobOf(board, jobId) {
    const next = copyBoard(board);
    const job = requireJob(next, jobId);
    return freezeDeep({
      jobId: job.jobId,
      from: job.from,
      to: job.to,
      resource: job.resource,
      amount: job.amount,
      haulerId: job.haulerId,
      status: job.status,
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    stocksMovedHere: false,
    statuses: STATUSES.slice(),
    createJobBoard,
    enqueueHaul,
    assignHauler,
    completeHaul,
    jobOf,
  });
}

module.exports = {
  ERROR_CODES,
  STATUSES,
  LogisticsError,
  createLogisticsRules,
};
