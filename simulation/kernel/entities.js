'use strict';

const { fail } = require('./errors');
const { assertEntityClear } = require('./accounts');
const { entityInPlant } = require('./plant');
const { entityInExchange } = require('./exchange');
const { entityInDefense } = require('./defense');
const { cloneCanonical } = require('./canonical');
const { formatEntityId } = require('./ids');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');

function copyEntities(entities) {
  const next = {};
  const ids = Object.keys(entities);
  for (let i = 0; i < ids.length; i += 1) {
    next[ids[i]] = entities[ids[i]];
  }
  return next;
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
  return state.entities[id];
}

function createEntity(state, components) {
  const seq = state.nextEntitySeq;
  const id = formatEntityId(seq);
  const nextSeq = seq + 1;
  if (!Number.isSafeInteger(nextSeq)) {
    fail('invalid-id', 'entity sequence is exhausted');
  }
  if (Object.hasOwn(state.entities, id)) {
    fail('duplicate-entity', `entity ${id} already exists`);
  }
  const stored = cloneCanonical(components);
  const entities = copyEntities(state.entities);
  entities[id] = { id, components: stored };
  return appendEvent(copyState(state, { nextEntitySeq: nextSeq, entities }), {
    type: 'entity-created',
    entityId: id,
    components: stored,
  });
}

function removeEntity(state, id) {
  const current = requireEntity(state, id);
  if (Object.hasOwn(state.lives, id)) {
    fail('entity-has-life', `entity ${id} has a life record`);
  }
  if (entityInPlant(state, id)) {
    fail('entity-in-plant', `entity ${id} is part of a structure or network`);
  }
  if (entityInExchange(state, id)) {
    fail('entity-in-exchange', `entity ${id} is part of a faction, deal, or arrival`);
  }
  if (entityInDefense(state, id)) {
    fail('entity-in-defense', `entity ${id} is part of a wave, act, or integrity record`);
  }
  assertEntityClear(state, id);
  const entities = copyEntities(state.entities);
  delete entities[id];
  return appendEvent(copyState(state, { entities }), {
    type: 'entity-removed',
    entityId: id,
    components: cloneCanonical(current.components),
  });
}

function setComponent(state, id, name, value) {
  requireEntity(state, id);
  const components = cloneCanonical(state.entities[id].components);
  components[name] = cloneCanonical(value);
  const entities = copyEntities(state.entities);
  entities[id] = { id, components };
  return appendEvent(copyState(state, { entities }), {
    type: 'component-set',
    entityId: id,
    name,
    value: components[name],
  });
}

function removeComponent(state, id, name) {
  const current = requireEntity(state, id);
  if (!Object.hasOwn(current.components, name)) {
    fail('unknown-component', `entity ${id} has no component ${name}`);
  }
  const components = cloneCanonical(current.components);
  delete components[name];
  const entities = copyEntities(state.entities);
  entities[id] = { id, components };
  return appendEvent(copyState(state, { entities }), {
    type: 'component-removed',
    entityId: id,
    name,
  });
}

module.exports = {
  createEntity,
  removeEntity,
  setComponent,
  removeComponent,
};
