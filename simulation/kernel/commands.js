'use strict';

const { fail } = require('./errors');
const { cloneCanonical, isPlainObject } = require('./canonical');
const { IDENTIFIER } = require('./names');
const { advanceTick } = require('./clock');
const { createEntity, removeEntity, setComponent, removeComponent } = require('./entities');
const { drawUint32s } = require('./rng');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { openHealth, changeHealth, closeHealth } = require('./health');
const { openNeed, changeNeed, closeNeed } = require('./needs');
const {
  defineResource,
  openInventory,
  closeInventory,
  produce,
  consume,
  transfer,
} = require('./resources');
const {
  defineSkill,
  grantProficiency,
  forgetProficiency,
  teach,
  createRecord,
  grantAccess,
  revokeAccess,
  destroyRecord,
  studyRecord,
  perform,
} = require('./knowledge');
const {
  defineRelation,
  openRelation,
  changeRelation,
  closeRelation,
} = require('./relations');
const { defineOption, decide } = require('./decisions');
const {
  beginLife,
  giveBirth,
  age,
  endLife,
  defineRole,
  appoint,
  succeed,
} = require('./lifecycle');
const {
  openStructure,
  startStructure,
  workStructure,
  finishStructure,
  openPost,
  seat,
  lockPost,
  unlockPost,
  unseat,
  setOutput,
  runStructure,
  maintainStructure,
  defineNetwork,
  supply,
  needUtility,
  connect,
  breakLink,
  repairLink,
} = require('./plant');

/**
 * Generic commands. They carry no scenario rules. Resource, need, and health
 * commands share the same batch: `applyCommands` is atomic, and the caller
 * keeps the previous state if any command in the batch throws.
 */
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

function assertEntityId(id, index, field = 'id') {
  if (typeof id !== 'string' || id.length === 0) {
    fail('invalid-payload', `commands[${index}].payload.${field} must be a non-empty string`);
  }
}

function assertComponentName(name, index) {
  if (typeof name !== 'string' || !IDENTIFIER.test(name)) {
    fail('invalid-payload', `commands[${index}].payload.name must be an identifier`);
  }
}

function assertToken(value, index, field) {
  if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
    fail('invalid-payload', `commands[${index}].payload.${field} must be an identifier`);
  }
}

function assertPositiveAmount(amount, index) {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', `commands[${index}].payload.amount must be a positive safe integer`);
  }
}

function assertPositiveLevel(level, index) {
  if (!Number.isSafeInteger(level) || level < 1) {
    fail('invalid-payload', `commands[${index}].payload.level must be a positive safe integer`);
  }
}

function assertPositiveTicks(ticks, index) {
  if (!Number.isSafeInteger(ticks) || ticks < 1) {
    fail('invalid-payload', `commands[${index}].payload.ticks must be a positive safe integer`);
  }
}

function assertRecordId(recordId, index) {
  if (typeof recordId !== 'string' || recordId.length === 0) {
    fail('invalid-payload', `commands[${index}].payload.record must be a non-empty string`);
  }
}

function assertDelta(delta, index) {
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', `commands[${index}].payload.delta must be a non-zero safe integer`);
  }
}

function assertBounds(payload, index) {
  if (!Number.isSafeInteger(payload.min)) {
    fail('invalid-payload', `commands[${index}].payload.min must be a safe integer`);
  }
  if (!Number.isSafeInteger(payload.max)) {
    fail('invalid-payload', `commands[${index}].payload.max must be a safe integer`);
  }
  if (!Number.isSafeInteger(payload.value)) {
    fail('invalid-payload', `commands[${index}].payload.value must be a safe integer`);
  }
  if (payload.min > payload.max) {
    fail('invalid-payload', `commands[${index}].payload.min must not exceed max`);
  }
  if (payload.value < payload.min || payload.value > payload.max) {
    fail('invalid-payload', `commands[${index}].payload.value must lie between min and max`);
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
    if (!IDENTIFIER.test(names[i])) {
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

function applyDefineResource(state, payload, index) {
  assertKeys(payload, ['name', 'unit'], [], index);
  assertToken(payload.name, index, 'name');
  assertToken(payload.unit, index, 'unit');
  return defineResource(state, payload.name, payload.unit);
}

function applyOpenInventory(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return openInventory(state, payload.id);
}

function applyCloseInventory(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return closeInventory(state, payload.id);
}

function applyProduce(state, payload, index) {
  assertKeys(payload, ['id', 'resource', 'amount'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.resource, index, 'resource');
  assertPositiveAmount(payload.amount, index);
  return produce(state, payload.id, payload.resource, payload.amount);
}

function applyConsume(state, payload, index) {
  assertKeys(payload, ['id', 'resource', 'amount'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.resource, index, 'resource');
  assertPositiveAmount(payload.amount, index);
  return consume(state, payload.id, payload.resource, payload.amount);
}

function applyTransfer(state, payload, index) {
  assertKeys(payload, ['from', 'to', 'resource', 'amount'], [], index);
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  assertToken(payload.resource, index, 'resource');
  assertPositiveAmount(payload.amount, index);
  return transfer(state, payload.from, payload.to, payload.resource, payload.amount);
}

function applyOpenNeed(state, payload, index) {
  assertKeys(payload, ['id', 'name', 'min', 'max', 'value'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.name, index, 'name');
  assertBounds(payload, index);
  return openNeed(state, payload.id, payload.name, payload.min, payload.max, payload.value);
}

function applyChangeNeed(state, payload, index) {
  assertKeys(payload, ['id', 'name', 'delta'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.name, index, 'name');
  assertDelta(payload.delta, index);
  return changeNeed(state, payload.id, payload.name, payload.delta);
}

function applyCloseNeed(state, payload, index) {
  assertKeys(payload, ['id', 'name'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.name, index, 'name');
  return closeNeed(state, payload.id, payload.name);
}

function applyOpenHealth(state, payload, index) {
  assertKeys(payload, ['id', 'min', 'max', 'value'], [], index);
  assertEntityId(payload.id, index);
  assertBounds(payload, index);
  return openHealth(state, payload.id, payload.min, payload.max, payload.value);
}

function applyChangeHealth(state, payload, index) {
  assertKeys(payload, ['id', 'delta'], [], index);
  assertEntityId(payload.id, index);
  assertDelta(payload.delta, index);
  return changeHealth(state, payload.id, payload.delta);
}

function applyCloseHealth(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return closeHealth(state, payload.id);
}

function applyDefineSkill(state, payload, index) {
  assertKeys(payload, ['name'], ['prerequisites'], index);
  assertToken(payload.name, index, 'name');
  const prerequisites = Object.hasOwn(payload, 'prerequisites') ? payload.prerequisites : [];
  if (!Array.isArray(prerequisites)) {
    fail('invalid-payload', `commands[${index}].payload.prerequisites must be an array`);
  }
  return defineSkill(state, payload.name, prerequisites);
}

function applyGrantProficiency(state, payload, index) {
  assertKeys(payload, ['id', 'skill', 'level'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.skill, index, 'skill');
  assertPositiveLevel(payload.level, index);
  return grantProficiency(state, payload.id, payload.skill, payload.level);
}

function applyForgetProficiency(state, payload, index) {
  assertKeys(payload, ['id', 'skill'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.skill, index, 'skill');
  return forgetProficiency(state, payload.id, payload.skill);
}

function applyTeach(state, payload, index) {
  assertKeys(payload, ['teacher', 'learner', 'skill', 'ticks'], [], index);
  assertEntityId(payload.teacher, index, 'teacher');
  assertEntityId(payload.learner, index, 'learner');
  assertToken(payload.skill, index, 'skill');
  assertPositiveTicks(payload.ticks, index);
  return teach(state, payload.teacher, payload.learner, payload.skill, payload.ticks);
}

function applyCreateRecord(state, payload, index) {
  assertKeys(payload, ['id', 'skill'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.skill, index, 'skill');
  return createRecord(state, payload.id, payload.skill);
}

function applyGrantAccess(state, payload, index) {
  assertKeys(payload, ['record', 'id'], [], index);
  assertRecordId(payload.record, index);
  assertEntityId(payload.id, index);
  return grantAccess(state, payload.record, payload.id);
}

function applyRevokeAccess(state, payload, index) {
  assertKeys(payload, ['record', 'id'], [], index);
  assertRecordId(payload.record, index);
  assertEntityId(payload.id, index);
  return revokeAccess(state, payload.record, payload.id);
}

function applyDestroyRecord(state, payload, index) {
  assertKeys(payload, ['record'], [], index);
  assertRecordId(payload.record, index);
  return destroyRecord(state, payload.record);
}

function applyStudyRecord(state, payload, index) {
  assertKeys(payload, ['id', 'record', 'ticks'], [], index);
  assertEntityId(payload.id, index);
  assertRecordId(payload.record, index);
  assertPositiveTicks(payload.ticks, index);
  return studyRecord(state, payload.id, payload.record, payload.ticks);
}

function applyPerform(state, payload, index) {
  assertKeys(payload, ['id', 'skill', 'level'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.skill, index, 'skill');
  assertPositiveLevel(payload.level, index);
  return perform(state, payload.id, payload.skill, payload.level);
}

function applyDefineRelation(state, payload, index) {
  assertKeys(payload, ['name', 'min', 'max'], [], index);
  assertToken(payload.name, index, 'name');
  return defineRelation(state, payload.name, payload.min, payload.max);
}

function applyOpenRelation(state, payload, index) {
  assertKeys(payload, ['from', 'to', 'name', 'value'], [], index);
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  assertToken(payload.name, index, 'name');
  return openRelation(state, payload.from, payload.to, payload.name, payload.value);
}

function applyChangeRelation(state, payload, index) {
  assertKeys(payload, ['from', 'to', 'name', 'delta'], [], index);
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  assertToken(payload.name, index, 'name');
  assertDelta(payload.delta, index);
  return changeRelation(state, payload.from, payload.to, payload.name, payload.delta);
}

function applyCloseRelation(state, payload, index) {
  assertKeys(payload, ['from', 'to', 'name'], [], index);
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  assertToken(payload.name, index, 'name');
  return closeRelation(state, payload.from, payload.to, payload.name);
}

function applyDefineOption(state, payload, index) {
  assertKeys(payload, ['name', 'terms'], [], index);
  assertToken(payload.name, index, 'name');
  if (!Array.isArray(payload.terms)) {
    fail('invalid-payload', `commands[${index}].payload.terms must be an array`);
  }
  return defineOption(state, payload.name, payload.terms);
}

function applyDecide(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return decide(state, payload.id);
}

function applyBeginLife(state, payload, index) {
  assertKeys(payload, ['id', 'age', 'lifespan'], [], index);
  assertEntityId(payload.id, index);
  return beginLife(state, payload.id, payload.age, payload.lifespan);
}

function applyGiveBirth(state, payload, index) {
  assertKeys(payload, ['parents', 'lifespan'], [], index);
  if (!Array.isArray(payload.parents)) {
    fail('invalid-payload', `commands[${index}].payload.parents must be an array`);
  }
  return giveBirth(state, payload.parents, payload.lifespan);
}

function applyAge(state, payload, index) {
  assertKeys(payload, ['id', 'amount'], [], index);
  assertEntityId(payload.id, index);
  return age(state, payload.id, payload.amount);
}

function applyEndLife(state, payload, index) {
  assertKeys(payload, ['id', 'cause'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.cause, index, 'cause');
  return endLife(state, payload.id, payload.cause);
}

function applyDefineRole(state, payload, index) {
  assertKeys(payload, ['name'], [], index);
  assertToken(payload.name, index, 'name');
  return defineRole(state, payload.name);
}

function applyAppoint(state, payload, index) {
  assertKeys(payload, ['role', 'id'], [], index);
  assertToken(payload.role, index, 'role');
  assertEntityId(payload.id, index);
  return appoint(state, payload.role, payload.id);
}

function applySucceed(state, payload, index) {
  assertKeys(payload, ['role', 'id'], [], index);
  assertToken(payload.role, index, 'role');
  assertEntityId(payload.id, index);
  return succeed(state, payload.role, payload.id);
}

function applyOpenStructure(state, payload, index) {
  assertKeys(payload, ['id', 'work', 'wear', 'condition', 'stock', 'materials'], [], index);
  assertEntityId(payload.id, index);
  assertEntityId(payload.stock, index, 'stock');
  return openStructure(
    state,
    payload.id,
    payload.work,
    payload.wear,
    payload.condition,
    payload.stock,
    payload.materials,
  );
}

function applyStartStructure(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return startStructure(state, payload.id);
}

function applyWorkStructure(state, payload, index) {
  assertKeys(payload, ['id', 'amount'], [], index);
  assertEntityId(payload.id, index);
  return workStructure(state, payload.id, payload.amount);
}

function applyFinishStructure(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return finishStructure(state, payload.id);
}

function applyOpenPost(state, payload, index) {
  assertKeys(payload, ['id', 'slots'], [], index);
  assertEntityId(payload.id, index);
  return openPost(state, payload.id, payload.slots);
}

function applySeat(state, payload, index) {
  assertKeys(payload, ['post', 'id'], [], index);
  assertEntityId(payload.post, index, 'post');
  assertEntityId(payload.id, index);
  return seat(state, payload.post, payload.id);
}

function applyLockPost(state, payload, index) {
  assertKeys(payload, ['post', 'id'], [], index);
  assertEntityId(payload.post, index, 'post');
  assertEntityId(payload.id, index);
  return lockPost(state, payload.post, payload.id);
}

function applyUnlockPost(state, payload, index) {
  assertKeys(payload, ['post', 'id'], [], index);
  assertEntityId(payload.post, index, 'post');
  assertEntityId(payload.id, index);
  return unlockPost(state, payload.post, payload.id);
}

function applyUnseat(state, payload, index) {
  assertKeys(payload, ['post', 'id'], [], index);
  assertEntityId(payload.post, index, 'post');
  assertEntityId(payload.id, index);
  return unseat(state, payload.post, payload.id);
}

function applySetOutput(state, payload, index) {
  assertKeys(payload, ['id', 'resource', 'amount', 'stock'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.resource, index, 'resource');
  assertEntityId(payload.stock, index, 'stock');
  return setOutput(state, payload.id, payload.resource, payload.amount, payload.stock);
}

function applyRunStructure(state, payload, index) {
  assertKeys(payload, ['id'], [], index);
  assertEntityId(payload.id, index);
  return runStructure(state, payload.id);
}

function applyMaintainStructure(state, payload, index) {
  assertKeys(payload, ['id', 'stock', 'resource', 'amount'], [], index);
  assertEntityId(payload.id, index);
  assertEntityId(payload.stock, index, 'stock');
  assertToken(payload.resource, index, 'resource');
  return maintainStructure(state, payload.id, payload.stock, payload.resource, payload.amount);
}

function applyDefineNetwork(state, payload, index) {
  assertKeys(payload, ['name'], [], index);
  assertToken(payload.name, index, 'name');
  return defineNetwork(state, payload.name);
}

function applySupply(state, payload, index) {
  assertKeys(payload, ['id', 'network'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.network, index, 'network');
  return supply(state, payload.id, payload.network);
}

function applyNeedUtility(state, payload, index) {
  assertKeys(payload, ['id', 'network'], [], index);
  assertEntityId(payload.id, index);
  assertToken(payload.network, index, 'network');
  return needUtility(state, payload.id, payload.network);
}

function applyConnect(state, payload, index) {
  assertKeys(payload, ['network', 'from', 'to'], [], index);
  assertToken(payload.network, index, 'network');
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  return connect(state, payload.network, payload.from, payload.to);
}

function applyBreakLink(state, payload, index) {
  assertKeys(payload, ['network', 'from', 'to'], [], index);
  assertToken(payload.network, index, 'network');
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  return breakLink(state, payload.network, payload.from, payload.to);
}

function applyRepairLink(state, payload, index) {
  assertKeys(payload, ['network', 'from', 'to'], [], index);
  assertToken(payload.network, index, 'network');
  assertEntityId(payload.from, index, 'from');
  assertEntityId(payload.to, index, 'to');
  return repairLink(state, payload.network, payload.from, payload.to);
}

const HANDLERS = {
  advance: applyAdvance,
  age: applyAge,
  appoint: applyAppoint,
  'begin-life': applyBeginLife,
  'break-link': applyBreakLink,
  'change-health': applyChangeHealth,
  'change-need': applyChangeNeed,
  'change-relation': applyChangeRelation,
  'close-health': applyCloseHealth,
  'close-inventory': applyCloseInventory,
  'close-need': applyCloseNeed,
  'close-relation': applyCloseRelation,
  connect: applyConnect,
  consume: applyConsume,
  'create-entity': applyCreateEntity,
  'create-record': applyCreateRecord,
  decide: applyDecide,
  'define-network': applyDefineNetwork,
  'define-option': applyDefineOption,
  'define-relation': applyDefineRelation,
  'define-resource': applyDefineResource,
  'define-role': applyDefineRole,
  'define-skill': applyDefineSkill,
  'destroy-record': applyDestroyRecord,
  'draw-random': applyDrawRandom,
  'end-life': applyEndLife,
  'finish-structure': applyFinishStructure,
  'forget-proficiency': applyForgetProficiency,
  'give-birth': applyGiveBirth,
  'grant-access': applyGrantAccess,
  'grant-proficiency': applyGrantProficiency,
  'lock-post': applyLockPost,
  'maintain-structure': applyMaintainStructure,
  'need-utility': applyNeedUtility,
  'open-health': applyOpenHealth,
  'open-inventory': applyOpenInventory,
  'open-need': applyOpenNeed,
  'open-post': applyOpenPost,
  'open-relation': applyOpenRelation,
  'open-structure': applyOpenStructure,
  perform: applyPerform,
  produce: applyProduce,
  'remove-component': applyRemoveComponent,
  'remove-entity': applyRemoveEntity,
  'repair-link': applyRepairLink,
  'revoke-access': applyRevokeAccess,
  'run-structure': applyRunStructure,
  seat: applySeat,
  'set-component': applySetComponent,
  'set-output': applySetOutput,
  'start-structure': applyStartStructure,
  'study-record': applyStudyRecord,
  succeed: applySucceed,
  supply: applySupply,
  teach: applyTeach,
  transfer: applyTransfer,
  'unlock-post': applyUnlockPost,
  unseat: applyUnseat,
  'work-structure': applyWorkStructure,
};

const COMMAND_TYPES = Object.freeze(Object.keys(HANDLERS).sort());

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
