'use strict';

const { fail } = require('./errors');
const { cloneCanonical } = require('./canonical');
const { copyState } = require('./state');

/**
 * Append-only event journal. Events are added by committed commands.
 * Sequence numbers start at 1 and follow journal order. Callers cannot
 * rewrite an earlier event through this module: it only concatenates.
 */

function appendEvent(state, fields) {
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
    fail('invalid-event', 'event fields must be an object');
  }
  if (typeof fields.type !== 'string' || fields.type.length === 0) {
    fail('invalid-event', 'event type must be a non-empty string');
  }
  const seq = state.journal.length + 1;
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

module.exports = {
  appendEvent,
};
