'use strict';

const { fail } = require('./errors');
const { cloneCanonical, isPlainObject } = require('./canonical');
const { advanceTick } = require('./clock');
const { createEntity, removeEntity, setComponent, removeComponent } = require('./entities');
const { drawUint32s } = require('./rng');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');

/**
 * Generic commands. They carry no scenario rules. A batch applied by
 * `applyCommands` is atomic: the caller keeps the previous state if any
 * command in the batch throws.
 */
const COMMAND_TYPES = Object.freeze([
  'advance',
  'create-entity',
  'draw-random',
  'remove-component',
  'remove-entity',
  'set-component',
]);

const COMPONENT_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const MAX_DRAW = 32;

function assertKeys(payload, required, optional, index) {
  const allowed = new Set(required.concat(optional));
  const keys = Object.keys(payload);
  for (let i = 0; i < keys.length; i += 1) {
    if (!allowed.has(keys[i])) {
      fail('invalid-payload', `commands[${index}].payload has unknown field ${keys[i]}`);
    }
  }
  for (let i = 0; i < required.length; i += 1) {
    if (!Object.hasOwn(payload, required[i])) {
      fail('invalid-payload', `commands[${index}].payload.${required[i]} is required`);
    }
  }
}

function assertEntityId(id, index) {
  if (typeof id !== 'string' || id.length === 0) {
    fail('invalid-payload', `commands[${index}].payload.id must be a non-empty string`);
  }
}

function assertComponentName(name, index) {
  if (typeof name !== 'string' || !COMPONENT_NAME.test(name)) {
    fail('invalid-payload', `commands[${index}].payload.name must be an identifier`);
  }
}

function applyCreateEntity(state, payload, index) {
  assertKeys(payload, [], ['components'], index);
  const components = Object.hasOwn(payload, 'components') ? payload.components : {};
  if (!isPlainObject(components)) {
    fail('invalid-payload', `commands[${index}].payload.components must be a plain object`);
  }
  const names = Object.keys(components);
  for (let i = 0; i < names.length; i += 1) {
    if (!COMPONENT_NAME.test(names[i])) {
      fail('invalid-payload', `commands[${index}].payload.components.${names[i]} is not an identifier`);
    }
  }
  return createEntity(state, components);
}

function applyRemoveEntity(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return removeEntity(state, payload.id);
}

function applySetComponent(state, payload, index) {
  assertKeys(payload, ['id', 'name', 'value'], [], index);
  assertEntityId(payload.id, index);
  assertComponentName(payload.name, index);
  return setComponent(state, payload.id, payload.name, payload.value);
}

function applyRemoveComponent(state, payload, index) {
  assertKeys(payload, ['id', 'name'], [], index);
  assertEntityId(payload.id, index);
  assertComponentName(payload.name, index);
  return removeComponent(state, payload.id, payload.name);
}

function applyAdvance(state, payload, index) {
  assertKeys(payload, ['ticks'], [], index);
  if (!Number.isSafeInteger(payload.ticks) || payload.ticks < 1) {
    fail('invalid-payload', `commands[${index}].payload.ticks must be a positive safe integer`);
  }
  const nextTick = advanceTick(state.tick, payload.ticks);
  const recorded = appendEvent(state, {
    type: 'tick-advanced',
    ticks: payload.ticks,
    nextTick,
  });
  return copyState(recorded, { tick: nextTick });
}

function applyDrawRandom(state, payload, index) {
  assertKeys(payload, ['count'], [], index);
  if (!Number.isSafeInteger(payload.count) || payload.count < 1 || payload.count > MAX_DRAW) {
    fail('invalid-payload', `commands[${index}].payload.count must be an integer from 1 to ${MAX_DRAW}`);
  }
  const drawn = drawUint32s(state.rng.s, payload.count);
  const withRng = copyState(state, {
    rng: { algorithm: state.rng.algorithm, s: drawn.state },
  });
  return appendEvent(withRng, {
    type: 'random-drawn',
    count: payload.count,
    values: drawn.values,
  });
}

const HANDLERS = {
  advance: applyAdvance,
  'create-entity': applyCreateEntity,
  'draw-random': applyDrawRandom,
  'remove-component': applyRemoveComponent,
  'remove-entity': applyRemoveEntity,
  'set-component': applySetComponent,
};

function applyOne(state, command, index) {
  if (command === null || typeof command !== 'object' || Array.isArray(command)) {
    fail('invalid-command', `commands[${index}] must be an object`);
  }
  if (!isPlainObject(command)) {
    fail('invalid-command', `commands[${index}] must be a plain object`);
  }
  const keys = Object.keys(command);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i] !== 'type' && keys[i] !== 'payload') {
      fail('invalid-command', `commands[${index}] has unknown field ${keys[i]}`);
    }
  }
  if (typeof command.type !== 'string' || command.type.length === 0) {
    fail('invalid-command', `commands[${index}].type must be a non-empty string`);
  }
  if (!Object.hasOwn(command, 'payload') || !isPlainObject(command.payload)) {
    fail('invalid-payload', `commands[${index}].payload must be a plain object`);
  }
  const handler = HANDLERS[command.type];
  if (!handler) {
    fail('unknown-command', `commands[${index}] has unknown type ${command.type}`);
  }
  return handler(state, cloneCanonical(command.payload), index);
}

/**
 * @param {object} state
 * @param {unknown} commands
 * @returns {object} next state, or throws without the caller observing a partial result
 */
function applyCommands(state, commands) {
  if (!Array.isArray(commands)) {
    fail('invalid-command', 'commands must be an array');
  }
  let next = state;
  for (let index = 0; index < commands.length; index += 1) {
    if (!Object.hasOwn(commands, index)) {
      fail('invalid-command', `commands[${index}] is missing`);
    }
    next = applyOne(next, commands[index], index);
  }
  return next;
}

module.exports = {
  COMMAND_TYPES,
  MAX_DRAW,
  applyCommands,
};
