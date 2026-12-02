'use strict';

const { fail } = require('./errors');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { assertCanAct } = require('./lifecycle');

/**
 * One bounded health stat per entity. Bounds are fixed when health opens.
 * A change that would leave the range is rejected. The kernel does not
 * move health when the tick advances.
 */

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function assertStat(value, label) {
  if (!Number.isSafeInteger(value)) {
    fail('invalid-payload', `${label} must be a safe integer`);
  }
}

function assertRange(min, max, value) {
  assertStat(min, 'min');
  assertStat(max, 'max');
  assertStat(value, 'value');
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  if (value < min || value > max) {
    fail('invalid-payload', 'value must lie between min and max');
  }
}

function requireHealth(state, id) {
  requireEntity(state, id);
  if (!Object.hasOwn(state.health, id)) {
    fail('unknown-health', `entity ${id} has no health`);
  }
  return state.health[id];
}

function openHealth(state, id, min, max, value) {
  assertCanAct(state, id);
  requireEntity(state, id);
  assertRange(min, max, value);
  if (Object.hasOwn(state.health, id)) {
    fail('duplicate-health', `entity ${id} already has health`);
  }
  const health = copyMap(state.health);
  health[id] = { min, max, value };
  return appendEvent(copyState(state, { health }), {
    type: 'health-opened',
    entityId: id,
    min,
    max,
    value,
  });
}

function changeHealth(state, id, delta) {
  assertCanAct(state, id);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', 'health delta must be a non-zero safe integer');
  }
  const current = requireHealth(state, id);
  const nextValue = current.value + delta;
  if (!Number.isSafeInteger(nextValue)) {
    fail('amount-overflow', 'health would overflow');
  }
  if (nextValue < current.min || nextValue > current.max) {
    fail('out-of-bounds', `health would leave ${current.min}..${current.max}`);
  }
  const health = copyMap(state.health);
  health[id] = { min: current.min, max: current.max, value: nextValue };
  return appendEvent(copyState(state, { health }), {
    type: 'health-changed',
    entityId: id,
    delta,
    previous: current.value,
    value: nextValue,
    min: current.min,
    max: current.max,
  });
}

function closeHealth(state, id) {
  const current = requireHealth(state, id);
  const health = copyMap(state.health);
  delete health[id];
  return appendEvent(copyState(state, { health }), {
    type: 'health-closed',
    entityId: id,
    min: current.min,
    max: current.max,
    value: current.value,
  });
}

module.exports = {
  openHealth,
  changeHealth,
  closeHealth,
};
