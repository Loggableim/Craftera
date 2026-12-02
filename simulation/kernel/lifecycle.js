'use strict';

const { fail } = require('./errors');
const { assertIdentifier } = require('./names');
const { formatEntityId } = require('./ids');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');

/**
 * Aging, death, birth, and succession.
 * Age is a counter on a life record. The tick does not age anyone.
 * Death keeps the entity and does not drop stock, skills, or bonds.
 * A role passes only from a dead holder to a living descendant.
 * An entity with no life record is not mortal and is left alone.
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

function assertCanAct(state, id) {
  if (!Object.hasOwn(state.lives, id)) return;
  if (!state.lives[id].alive) fail('dead', `entity ${id} is dead`);
}

function requireLife(state, id) {
  requireEntity(state, id);
  if (!Object.hasOwn(state.lives, id)) {
    fail('not-living', `entity ${id} has no life record`);
  }
  return state.lives[id];
}

function requireAlive(state, id) {
  const life = requireLife(state, id);
  if (!life.alive) fail('dead', `entity ${id} is dead`);
  return life;
}

function assertLifespan(age, lifespan) {
  if (!Number.isSafeInteger(age) || age < 0) {
    fail('invalid-payload', 'age must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(lifespan) || lifespan < 1) {
    fail('invalid-payload', 'lifespan must be a positive safe integer');
  }
  if (age >= lifespan) {
    fail('invalid-payload', 'age must be below lifespan');
  }
}

function writeLife(state, id, life) {
  const lives = copyMap(state.lives);
  lives[id] = life;
  return lives;
}

function sortIds(ids) {
  return ids.slice().sort((a, b) => {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });
}

function beginLife(state, id, age, lifespan) {
  requireEntity(state, id);
  if (Object.hasOwn(state.lives, id)) {
    fail('duplicate-life', `entity ${id} already has a life record`);
  }
  assertLifespan(age, lifespan);
  const life = {
    born: state.tick,
    age,
    lifespan,
    alive: true,
    parents: [],
    generation: 1,
  };
  return appendEvent(copyState(state, { lives: writeLife(state, id, life) }), {
    type: 'life-begun',
    entityId: id,
    age,
    lifespan,
    generation: 1,
    born: state.tick,
  });
}

function giveBirth(state, parents, lifespan) {
  if (!Array.isArray(parents) || parents.length < 1 || parents.length > 2) {
    fail('invalid-payload', 'birth needs one or two parents');
  }
  const seen = new Set();
  for (let i = 0; i < parents.length; i += 1) {
    if (!Object.hasOwn(parents, i)) {
      fail('invalid-payload', `parents[${i}] is missing`);
    }
    const id = parents[i];
    if (typeof id !== 'string' || id.length === 0) {
      fail('invalid-payload', `parents[${i}] must be a non-empty string`);
    }
    if (seen.has(id)) fail('invalid-payload', 'parents must be distinct');
    seen.add(id);
    requireAlive(state, id);
  }
  if (!Number.isSafeInteger(lifespan) || lifespan < 1) {
    fail('invalid-payload', 'lifespan must be a positive safe integer');
  }
  const ordered = sortIds(parents);
  let generation = 1;
  for (let i = 0; i < ordered.length; i += 1) {
    const parentGeneration = state.lives[ordered[i]].generation;
    if (parentGeneration + 1 > generation) generation = parentGeneration + 1;
  }
  if (!Number.isSafeInteger(generation)) {
    fail('amount-overflow', 'generation would overflow');
  }
  const seq = state.nextEntitySeq;
  const entityId = formatEntityId(seq);
  const nextEntitySeq = seq + 1;
  if (!Number.isSafeInteger(nextEntitySeq)) {
    fail('invalid-id', 'entity sequence is exhausted');
  }
  const entities = copyMap(state.entities);
  entities[entityId] = { id: entityId, components: {} };
  const life = {
    born: state.tick,
    age: 0,
    lifespan,
    alive: true,
    parents: ordered,
    generation,
  };
  const withEntity = appendEvent(copyState(state, { entities, nextEntitySeq }), {
    type: 'entity-created',
    entityId,
    components: {},
  });
  return appendEvent(copyState(withEntity, { lives: writeLife(withEntity, entityId, life) }), {
    type: 'life-born',
    entityId,
    parents: ordered,
    generation,
    lifespan,
    age: 0,
    born: state.tick,
  });
}

function age(state, id, requested) {
  const life = requireAlive(state, id);
  if (!Number.isSafeInteger(requested) || requested < 1) {
    fail('invalid-payload', 'age amount must be a positive safe integer');
  }
  const sum = life.age + requested;
  if (!Number.isSafeInteger(sum)) {
    fail('amount-overflow', 'age would overflow');
  }
  const crossed = sum >= life.lifespan;
  const nextAge = crossed ? life.lifespan : sum;
  const applied = nextAge - life.age;
  const nextLife = {
    born: life.born,
    age: nextAge,
    lifespan: life.lifespan,
    alive: !crossed,
    parents: life.parents,
    generation: life.generation,
  };
  const aged = appendEvent(copyState(state, { lives: writeLife(state, id, nextLife) }), {
    type: 'life-aged',
    entityId: id,
    previous: life.age,
    age: nextAge,
    applied,
    requested,
  });
  if (!crossed) return aged;
  return appendEvent(aged, {
    type: 'life-ended',
    entityId: id,
    cause: 'lifespan',
    age: nextAge,
  });
}

function endLife(state, id, cause) {
  const life = requireAlive(state, id);
  assertIdentifier(cause, 'invalid-payload', 'cause must be an identifier');
  const nextLife = {
    born: life.born,
    age: life.age,
    lifespan: life.lifespan,
    alive: false,
    parents: life.parents,
    generation: life.generation,
  };
  return appendEvent(copyState(state, { lives: writeLife(state, id, nextLife) }), {
    type: 'life-ended',
    entityId: id,
    cause,
    age: life.age,
  });
}

function defineRole(state, name) {
  assertIdentifier(name, 'invalid-payload', 'role name must be an identifier');
  if (Object.hasOwn(state.roles, name)) {
    fail('duplicate-role', `role ${name} is already defined`);
  }
  const roles = copyMap(state.roles);
  roles[name] = {};
  return appendEvent(copyState(state, { roles }), {
    type: 'role-defined',
    role: name,
  });
}

function requireRole(state, name) {
  if (!Object.hasOwn(state.roles, name)) {
    fail('unknown-role', `unknown role ${name}`);
  }
  return state.roles[name];
}

function appoint(state, role, id) {
  const current = requireRole(state, role);
  if (Object.hasOwn(current, 'holder')) {
    fail('role-held', `role ${role} is already held`);
  }
  const life = requireAlive(state, id);
  const roles = copyMap(state.roles);
  roles[role] = { holder: id };
  return appendEvent(copyState(state, { roles }), {
    type: 'role-appointed',
    role,
    holder: id,
    generation: life.generation,
  });
}

function isDescendant(state, ancestor, id, seen) {
  if (Object.hasOwn(seen, id)) return false;
  seen[id] = true;
  if (!Object.hasOwn(state.lives, id)) return false;
  const parents = state.lives[id].parents;
  for (let i = 0; i < parents.length; i += 1) {
    const parent = parents[i];
    if (parent === ancestor) return true;
    if (isDescendant(state, ancestor, parent, seen)) return true;
  }
  return false;
}

function succeed(state, role, id) {
  const current = requireRole(state, role);
  if (!Object.hasOwn(current, 'holder')) {
    fail('role-vacant', `role ${role} has no holder`);
  }
  const from = current.holder;
  const holder = requireLife(state, from);
  if (holder.alive) fail('holder-alive', `holder of ${role} is alive`);
  const life = requireAlive(state, id);
  if (!isDescendant(state, from, id, {})) {
    fail('not-descendant', `${id} is not a descendant of ${from}`);
  }
  const roles = copyMap(state.roles);
  roles[role] = { holder: id };
  return appendEvent(copyState(state, { roles }), {
    type: 'role-succeeded',
    role,
    from,
    to: id,
    fromGeneration: holder.generation,
    toGeneration: life.generation,
  });
}

module.exports = {
  assertCanAct,
  beginLife,
  giveBirth,
  age,
  endLife,
  defineRole,
  appoint,
  succeed,
};
