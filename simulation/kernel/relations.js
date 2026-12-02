'use strict';

const { fail } = require('./errors');
const { assertIdentifier } = require('./names');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');

/**
 * Directed bonds between two entities. Bounds are fixed when the kind is
 * defined. A bond changes only through open, change, and close.
 * The tick does not move a bond.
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

function requireKind(state, name) {
  if (!Object.hasOwn(state.relationKinds, name)) {
    fail('unknown-relation', `unknown relation ${name}`);
  }
  return state.relationKinds[name];
}

function readBond(state, from, name, to) {
  if (!Object.hasOwn(state.relations, from)) return null;
  if (!Object.hasOwn(state.relations[from], name)) return null;
  if (!Object.hasOwn(state.relations[from][name], to)) return null;
  return state.relations[from][name][to];
}

function entityHasRelation(state, id) {
  if (Object.hasOwn(state.relations, id)) return true;
  const sources = Object.keys(state.relations);
  for (let i = 0; i < sources.length; i += 1) {
    const kinds = state.relations[sources[i]];
    const names = Object.keys(kinds);
    for (let j = 0; j < names.length; j += 1) {
      if (Object.hasOwn(kinds[names[j]], id)) return true;
    }
  }
  return false;
}

function assertRange(min, max, value) {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || !Number.isSafeInteger(value)) {
    fail('invalid-payload', 'relation bounds and value must be safe integers');
  }
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  if (value < min || value > max) {
    fail('invalid-payload', 'value must lie between min and max');
  }
}

function writeBond(state, from, name, to, value) {
  const relations = copyMap(state.relations);
  const fromMap = Object.hasOwn(state.relations, from) ? copyMap(state.relations[from]) : {};
  const kindMap = Object.hasOwn(fromMap, name) ? copyMap(fromMap[name]) : {};
  kindMap[to] = value;
  fromMap[name] = kindMap;
  relations[from] = fromMap;
  return relations;
}

function clearBond(state, from, name, to) {
  const relations = copyMap(state.relations);
  const fromMap = copyMap(state.relations[from]);
  const kindMap = copyMap(fromMap[name]);
  delete kindMap[to];
  if (Object.keys(kindMap).length === 0) delete fromMap[name];
  else fromMap[name] = kindMap;
  if (Object.keys(fromMap).length === 0) delete relations[from];
  else relations[from] = fromMap;
  return relations;
}

function defineRelation(state, name, min, max) {
  assertIdentifier(name, 'invalid-payload', 'relation name must be an identifier');
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
    fail('invalid-payload', 'relation bounds must be safe integers');
  }
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  if (Object.hasOwn(state.relationKinds, name)) {
    fail('duplicate-relation', `relation ${name} is already defined`);
  }
  const relationKinds = copyMap(state.relationKinds);
  relationKinds[name] = { min, max };
  return appendEvent(copyState(state, { relationKinds }), {
    type: 'relation-defined',
    name,
    min,
    max,
  });
}

function openRelation(state, from, to, name, value) {
  if (from === to) fail('same-entity', 'a relation needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  const kind = requireKind(state, name);
  assertRange(kind.min, kind.max, value);
  if (readBond(state, from, name, to) !== null) {
    fail('already-related', `${from} already has ${name} toward ${to}`);
  }
  return appendEvent(copyState(state, { relations: writeBond(state, from, name, to, value) }), {
    type: 'relation-opened',
    from,
    to,
    name,
    value,
    min: kind.min,
    max: kind.max,
  });
}

function changeRelation(state, from, to, name, delta) {
  if (from === to) fail('same-entity', 'a relation needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', 'relation delta must be a non-zero safe integer');
  }
  const kind = requireKind(state, name);
  const previous = readBond(state, from, name, to);
  if (previous === null) {
    fail('unknown-relation', `${from} has no ${name} toward ${to}`);
  }
  const value = previous + delta;
  if (!Number.isSafeInteger(value)) {
    fail('amount-overflow', `relation ${name} would overflow`);
  }
  if (value < kind.min || value > kind.max) {
    fail('out-of-bounds', `relation ${name} would leave ${kind.min}..${kind.max}`);
  }
  return appendEvent(copyState(state, { relations: writeBond(state, from, name, to, value) }), {
    type: 'relation-changed',
    from,
    to,
    name,
    delta,
    previous,
    value,
    min: kind.min,
    max: kind.max,
  });
}

function closeRelation(state, from, to, name) {
  if (from === to) fail('same-entity', 'a relation needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  const kind = requireKind(state, name);
  const value = readBond(state, from, name, to);
  if (value === null) {
    fail('unknown-relation', `${from} has no ${name} toward ${to}`);
  }
  return appendEvent(copyState(state, { relations: clearBond(state, from, name, to) }), {
    type: 'relation-closed',
    from,
    to,
    name,
    value,
    min: kind.min,
    max: kind.max,
  });
}

module.exports = {
  entityHasRelation,
  defineRelation,
  openRelation,
  changeRelation,
  closeRelation,
};
