'use strict';

const { fail } = require('./errors');
const { assertIdentifier } = require('./names');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { assertCanAct } = require('./lifecycle');

/**
 * Named bounded stats on an entity. Bounds are fixed when the need opens.
 * A change that would leave the range is rejected. The kernel does not
 * move a need when the tick advances.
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

function requireNeed(state, id, name) {
  requireEntity(state, id);
  assertIdentifier(name, 'invalid-payload', 'need name must be an identifier');
  if (!Object.hasOwn(state.needs, id) || !Object.hasOwn(state.needs[id], name)) {
    fail('unknown-need', `entity ${id} has no need ${name}`);
  }
  return state.needs[id][name];
}

function openNeed(state, id, name, min, max, value) {
  assertCanAct(state, id);
  requireEntity(state, id);
  assertIdentifier(name, 'invalid-payload', 'need name must be an identifier');
  assertRange(min, max, value);
  if (Object.hasOwn(state.needs, id) && Object.hasOwn(state.needs[id], name)) {
    fail('duplicate-need', `entity ${id} already has need ${name}`);
  }
  const needs = copyMap(state.needs);
  const entityNeeds = Object.hasOwn(state.needs, id) ? copyMap(state.needs[id]) : {};
  entityNeeds[name] = { min, max, value };
  needs[id] = entityNeeds;
  return appendEvent(copyState(state, { needs }), {
    type: 'need-opened',
    entityId: id,
    name,
    min,
    max,
    value,
  });
}

function changeNeed(state, id, name, delta) {
  assertCanAct(state, id);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', 'need delta must be a non-zero safe integer');
  }
  const current = requireNeed(state, id, name);
  const nextValue = current.value + delta;
  if (!Number.isSafeInteger(nextValue)) {
    fail('amount-overflow', `need ${name} would overflow`);
  }
  if (nextValue < current.min || nextValue > current.max) {
    fail('out-of-bounds', `need ${name} would leave ${current.min}..${current.max}`);
  }
  const needs = copyMap(state.needs);
  const entityNeeds = copyMap(state.needs[id]);
  entityNeeds[name] = { min: current.min, max: current.max, value: nextValue };
  needs[id] = entityNeeds;
  return appendEvent(copyState(state, { needs }), {
    type: 'need-changed',
    entityId: id,
    name,
    delta,
    previous: current.value,
    value: nextValue,
    min: current.min,
    max: current.max,
  });
}

function closeNeed(state, id, name) {
  const current = requireNeed(state, id, name);
  const needs = copyMap(state.needs);
  const entityNeeds = copyMap(state.needs[id]);
  delete entityNeeds[name];
  if (Object.keys(entityNeeds).length === 0) delete needs[id];
  else needs[id] = entityNeeds;
  return appendEvent(copyState(state, { needs }), {
    type: 'need-closed',
    entityId: id,
    name,
    min: current.min,
    max: current.max,
    value: current.value,
  });
}

module.exports = {
  openNeed,
  changeNeed,
  closeNeed,
};
