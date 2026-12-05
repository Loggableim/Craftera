'use strict';

const { fail } = require('./errors');
const { canonicalJson, cloneCanonical, isPlainObject } = require('./canonical');
const { sha256Hex } = require('./sha256');
const { copyState } = require('./state');

/**
 * Append-only event journal with explicit, deterministic checkpoint compaction.
 * Sequence numbers start at 1 and stay strictly monotonic even after
 * compaction. Regular commands only append; compaction requires an explicit
 * retention policy (`retainLast`) and records a `journal-checkpoint` summary
 * entry at index 0 referencing the prior canonical state hash.
 */

const JOURNAL_CHECKPOINT_TYPE = 'journal-checkpoint';
const SHA256_RE = /^[0-9a-f]{64}$/;

function isCheckpointEvent(entry) {
  return isPlainObject(entry) && entry.type === JOURNAL_CHECKPOINT_TYPE;
}

function nextEventSeq(state) {
  const journal = state.journal;
  if (journal.length === 0) return 1;
  const last = journal[journal.length - 1];
  return last.seq + 1;
}

function assertJournal(journal) {
  if (!Array.isArray(journal)) {
    fail('invalid-save', 'journal must be an array');
  }
  let prevSeq = 0;
  for (let i = 0; i < journal.length; i += 1) {
    const entry = journal[i];
    if (!isPlainObject(entry)) {
      fail('invalid-save', `journal[${i}] must be an object`);
    }
    if (!Number.isSafeInteger(entry.seq) || entry.seq < 1) {
      fail('invalid-save', `journal[${i}].seq must be a positive safe integer`);
    }
    if (entry.seq <= prevSeq) {
      fail('invalid-save', `journal[${i}].seq must be strictly increasing`);
    }
    if (!Number.isSafeInteger(entry.tick) || entry.tick < 0) {
      fail('invalid-save', `journal[${i}].tick must be a non-negative safe integer`);
    }
    if (typeof entry.type !== 'string' || entry.type.length === 0) {
      fail('invalid-save', `journal[${i}].type must be a non-empty string`);
    }
    if (entry.type === JOURNAL_CHECKPOINT_TYPE) {
      if (i !== 0) {
        fail('invalid-save', 'journal-checkpoint may only appear at journal[0]');
      }
      if (!Number.isSafeInteger(entry.compactedCount) || entry.compactedCount < 1) {
        fail('invalid-save', 'journal-checkpoint compactedCount must be a positive safe integer');
      }
      if (!Number.isSafeInteger(entry.compactedThroughSeq) || entry.compactedThroughSeq !== entry.seq) {
        fail('invalid-save', 'journal-checkpoint compactedThroughSeq must match seq');
      }
      if (!Number.isSafeInteger(entry.compactedThroughTick) || entry.compactedThroughTick !== entry.tick) {
        fail('invalid-save', 'journal-checkpoint compactedThroughTick must match tick');
      }
      if (!Number.isSafeInteger(entry.checkpointTick) || entry.checkpointTick < 0) {
        fail('invalid-save', 'journal-checkpoint checkpointTick must be a non-negative safe integer');
      }
      if (!Number.isSafeInteger(entry.retainLast) || entry.retainLast < 0) {
        fail('invalid-save', 'journal-checkpoint retainLast must be a non-negative safe integer');
      }
      if (typeof entry.previousStateHash !== 'string' || !SHA256_RE.test(entry.previousStateHash)) {
        fail('invalid-save', 'journal-checkpoint previousStateHash must be a sha256 hex digest');
      }
      if (
        entry.previousCheckpointSeq !== null
        && (!Number.isSafeInteger(entry.previousCheckpointSeq)
          || entry.previousCheckpointSeq < 1
          || entry.previousCheckpointSeq >= entry.seq)
      ) {
        fail('invalid-save', 'journal-checkpoint previousCheckpointSeq must be null or earlier than seq');
      }
    }
    prevSeq = entry.seq;
  }
}

function appendEvent(state, fields) {
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
    fail('invalid-event', 'event fields must be an object');
  }
  if (typeof fields.type !== 'string' || fields.type.length === 0) {
    fail('invalid-event', 'event type must be a non-empty string');
  }
  if (fields.type === JOURNAL_CHECKPOINT_TYPE) {
    fail('invalid-event', `event type ${JOURNAL_CHECKPOINT_TYPE} is reserved`);
  }
  const seq = nextEventSeq(state);
  if (!Number.isSafeInteger(seq)) {
    fail('journal-full', 'event journal sequence is exhausted');
  }
  const event = {
    seq,
    tick: state.tick,
    type: fields.type,
  };
  const keys = Object.keys(fields).sort();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key === 'type') continue;
    if (key === 'seq' || key === 'tick') {
      fail('invalid-event', 'event fields must not set seq or tick');
    }
    event[key] = cloneCanonical(fields[key]);
  }
  return copyState(state, { journal: state.journal.concat([event]) });
}

function assertCompactionOptions(options) {
  if (!isPlainObject(options)) {
    fail('invalid-options', 'compaction options must be a plain object');
  }
  const keys = Object.keys(options);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i] !== 'retainLast') {
      fail('invalid-options', `unknown compaction option ${keys[i]}`);
    }
  }
  if (!Object.hasOwn(options, 'retainLast') || !Number.isSafeInteger(options.retainLast) || options.retainLast < 0) {
    fail('invalid-options', 'retainLast must be a non-negative safe integer');
  }
  return options.retainLast;
}

/**
 * Compact journal events older than the last `retainLast` non-checkpoint
 * entries into a single deterministic `journal-checkpoint` entry at index 0.
 * Never mutates non-journal world state or reuses sequence numbers.
 *
 * @param {object} state
 * @param {{ retainLast: number }} options
 */
function compactJournal(state, options) {
  const retainLast = assertCompactionOptions(options);
  const journal = state.journal;
  const hasCheckpoint = journal.length > 0 && isCheckpointEvent(journal[0]);
  const prevCheckpoint = hasCheckpoint ? journal[0] : null;
  const regular = hasCheckpoint ? journal.slice(1) : journal;
  const previousStateHash = sha256Hex(canonicalJson(state));

  if (regular.length <= retainLast) {
    return {
      state,
      compacted: false,
      droppedCount: 0,
      compactedCount: prevCheckpoint ? prevCheckpoint.compactedCount : 0,
      compactedThroughSeq: prevCheckpoint ? prevCheckpoint.compactedThroughSeq : 0,
      retainedCount: regular.length,
      journalLength: journal.length,
      checkpoint: prevCheckpoint ? cloneCanonical(prevCheckpoint) : null,
      previousStateHash,
      stateHash: previousStateHash,
    };
  }

  const dropCount = regular.length - retainLast;
  const lastDropped = regular[dropCount - 1];
  const retained = retainLast === 0 ? [] : regular.slice(dropCount);
  const priorCompactedCount = prevCheckpoint ? prevCheckpoint.compactedCount : 0;
  const compactedCount = priorCompactedCount + dropCount;

  const checkpoint = {
    seq: lastDropped.seq,
    tick: lastDropped.tick,
    type: JOURNAL_CHECKPOINT_TYPE,
    checkpointTick: state.tick,
    compactedCount,
    compactedThroughSeq: lastDropped.seq,
    compactedThroughTick: lastDropped.tick,
    previousCheckpointSeq: prevCheckpoint ? prevCheckpoint.compactedThroughSeq : null,
    previousStateHash,
    retainLast,
  };

  const nextJournal = [checkpoint].concat(retained);
  const nextState = copyState(state, { journal: nextJournal });
  const stateHash = sha256Hex(canonicalJson(nextState));

  return {
    state: nextState,
    compacted: true,
    droppedCount: dropCount,
    compactedCount,
    compactedThroughSeq: lastDropped.seq,
    retainedCount: retained.length,
    journalLength: nextJournal.length,
    checkpoint: cloneCanonical(checkpoint),
    previousStateHash,
    stateHash,
  };
}

module.exports = {
  JOURNAL_CHECKPOINT_TYPE,
  isCheckpointEvent,
  nextEventSeq,
  assertJournal,
  appendEvent,
  compactJournal,
};
