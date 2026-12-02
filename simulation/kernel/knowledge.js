'use strict';

const { fail } = require('./errors');
const { isPlainObject } = require('./canonical');
const { assertIdentifier } = require('./names');
const { advanceTick } = require('./clock');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { assertCanAct } = require('./lifecycle');

/**
 * Skills, holders, teaching, and records.
 * A level changes only through grant, forget, teach, or study.
 * Teaching and study each name a positive number of ticks.
 * Lost levels are not put back when the tick advances.
 * A record is a snapshot authored by a living holder. Studying it is the
 * recovery step. Forget still works after death so a life can be cleared.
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

function requireSkill(state, name) {
  if (!Object.hasOwn(state.skills, name)) {
    fail('unknown-skill', `unknown skill ${name}`);
  }
  return state.skills[name];
}

function requireRecord(state, recordId) {
  if (!Object.hasOwn(state.records, recordId)) {
    fail('unknown-record', `unknown record ${recordId}`);
  }
  return state.records[recordId];
}

function readLevel(state, id, skill) {
  if (!Object.hasOwn(state.proficiency, id)) return 0;
  if (!Object.hasOwn(state.proficiency[id], skill)) return 0;
  return state.proficiency[id][skill];
}

function hasAccess(record, id) {
  for (let i = 0; i < record.access.length; i += 1) {
    if (record.access[i] === id) return true;
  }
  return false;
}

function sortIds(ids) {
  return ids.slice().sort((a, b) => {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });
}

function assertPrerequisites(state, id, skill) {
  const definition = requireSkill(state, skill);
  const required = definition.prerequisites;
  for (let i = 0; i < required.length; i += 1) {
    const item = required[i];
    if (readLevel(state, id, item.skill) < item.level) {
      fail('missing-prerequisite', `${id} lacks ${item.skill} at ${item.level}`);
    }
  }
}

function writeLevel(state, id, skill, level) {
  const proficiency = copyMap(state.proficiency);
  const held = Object.hasOwn(state.proficiency, id) ? copyMap(state.proficiency[id]) : {};
  held[skill] = level;
  proficiency[id] = held;
  return proficiency;
}

function clearLevel(state, id, skill) {
  const proficiency = copyMap(state.proficiency);
  const held = copyMap(state.proficiency[id]);
  delete held[skill];
  if (Object.keys(held).length === 0) delete proficiency[id];
  else proficiency[id] = held;
  return proficiency;
}

function normalizePrerequisites(state, name, prerequisites) {
  if (!Array.isArray(prerequisites)) {
    fail('invalid-payload', 'prerequisites must be an array');
  }
  const normalized = [];
  const seen = new Set();
  for (let i = 0; i < prerequisites.length; i += 1) {
    if (!Object.hasOwn(prerequisites, i)) {
      fail('invalid-payload', `prerequisites[${i}] is missing`);
    }
    const item = prerequisites[i];
    if (!isPlainObject(item)) {
      fail('invalid-payload', `prerequisites[${i}] must be an object`);
    }
    const keys = Object.keys(item);
    for (let k = 0; k < keys.length; k += 1) {
      if (keys[k] !== 'skill' && keys[k] !== 'level') {
        fail('invalid-payload', `prerequisites[${i}] has unknown field ${keys[k]}`);
      }
    }
    if (!Object.hasOwn(item, 'skill') || !Object.hasOwn(item, 'level')) {
      fail('invalid-payload', `prerequisites[${i}] needs skill and level`);
    }
    assertIdentifier(item.skill, 'invalid-payload', `prerequisites[${i}].skill must be an identifier`);
    if (!Number.isSafeInteger(item.level) || item.level < 1) {
      fail('invalid-payload', `prerequisites[${i}].level must be a positive safe integer`);
    }
    if (item.skill === name) {
      fail('invalid-payload', 'a skill cannot require itself');
    }
    if (seen.has(item.skill)) {
      fail('invalid-payload', `prerequisite ${item.skill} is repeated`);
    }
    seen.add(item.skill);
    if (!Object.hasOwn(state.skills, item.skill)) {
      fail('unknown-skill', `unknown skill ${item.skill}`);
    }
    normalized.push({ skill: item.skill, level: item.level });
  }
  normalized.sort((a, b) => {
    if (a.skill < b.skill) return -1;
    if (a.skill > b.skill) return 1;
    return 0;
  });
  return normalized;
}

function defineSkill(state, name, prerequisites) {
  assertIdentifier(name, 'invalid-payload', 'skill name must be an identifier');
  if (Object.hasOwn(state.skills, name)) {
    fail('duplicate-skill', `skill ${name} is already defined`);
  }
  const normalized = normalizePrerequisites(state, name, prerequisites);
  const skills = copyMap(state.skills);
  skills[name] = { prerequisites: normalized };
  return appendEvent(copyState(state, { skills }), {
    type: 'skill-defined',
    skill: name,
    prerequisites: normalized,
  });
}

function grantProficiency(state, id, skill, level) {
  assertCanAct(state, id);
  requireEntity(state, id);
  assertIdentifier(skill, 'invalid-payload', 'skill name must be an identifier');
  if (!Number.isSafeInteger(level) || level < 1) {
    fail('invalid-payload', 'level must be a positive safe integer');
  }
  requireSkill(state, skill);
  if (readLevel(state, id, skill) > 0) {
    fail('already-known', `${id} already holds ${skill}`);
  }
  assertPrerequisites(state, id, skill);
  return appendEvent(copyState(state, { proficiency: writeLevel(state, id, skill, level) }), {
    type: 'proficiency-granted',
    entityId: id,
    skill,
    level,
  });
}

function forgetProficiency(state, id, skill) {
  requireEntity(state, id);
  assertIdentifier(skill, 'invalid-payload', 'skill name must be an identifier');
  requireSkill(state, skill);
  const previous = readLevel(state, id, skill);
  if (previous < 1) {
    fail('missing-proficiency', `${id} does not hold ${skill}`);
  }
  return appendEvent(copyState(state, { proficiency: clearLevel(state, id, skill) }), {
    type: 'proficiency-forgotten',
    entityId: id,
    skill,
    previous,
  });
}

function teach(state, teacher, learner, skill, ticks) {
  if (teacher === learner) {
    fail('same-entity', 'teacher and learner must differ');
  }
  requireEntity(state, teacher);
  requireEntity(state, learner);
  assertCanAct(state, teacher);
  assertCanAct(state, learner);
  assertIdentifier(skill, 'invalid-payload', 'skill name must be an identifier');
  requireSkill(state, skill);
  const teacherLevel = readLevel(state, teacher, skill);
  const previous = readLevel(state, learner, skill);
  if (teacherLevel < 1) {
    fail('missing-proficiency', `${teacher} does not hold ${skill}`);
  }
  if (teacherLevel <= previous) {
    fail('teacher-not-ahead', `${teacher} is not ahead of ${learner} in ${skill}`);
  }
  const level = previous + 1;
  assertPrerequisites(state, learner, skill);
  const nextTick = advanceTick(state.tick, ticks);
  const recorded = appendEvent(copyState(state, {
    proficiency: writeLevel(state, learner, skill, level),
  }), {
    type: 'knowledge-taught',
    teacher,
    learner,
    skill,
    previous,
    level,
    teacherLevel,
    ticks,
    nextTick,
  });
  return copyState(recorded, { tick: nextTick });
}

function createRecord(state, id, skill) {
  assertCanAct(state, id);
  requireEntity(state, id);
  assertIdentifier(skill, 'invalid-payload', 'skill name must be an identifier');
  requireSkill(state, skill);
  const level = readLevel(state, id, skill);
  if (level < 1) {
    fail('missing-proficiency', `${id} does not hold ${skill}`);
  }
  const seq = state.nextRecordSeq;
  if (!Number.isSafeInteger(seq) || seq < 1) {
    fail('invalid-id', 'record sequence must be a positive safe integer');
  }
  const recordId = `r${seq}`;
  const nextRecordSeq = seq + 1;
  if (!Number.isSafeInteger(nextRecordSeq)) {
    fail('invalid-id', 'record sequence is exhausted');
  }
  if (Object.hasOwn(state.records, recordId)) {
    fail('duplicate-record', `record ${recordId} already exists`);
  }
  const records = copyMap(state.records);
  records[recordId] = {
    skill,
    level,
    creator: id,
    access: [id],
  };
  return appendEvent(copyState(state, { records, nextRecordSeq }), {
    type: 'record-created',
    recordId,
    skill,
    level,
    creator: id,
  });
}

function grantAccess(state, recordId, id) {
  requireEntity(state, id);
  const current = requireRecord(state, recordId);
  if (hasAccess(current, id)) {
    fail('duplicate-access', `record ${recordId} already admits ${id}`);
  }
  const records = copyMap(state.records);
  records[recordId] = {
    skill: current.skill,
    level: current.level,
    creator: current.creator,
    access: sortIds(current.access.concat([id])),
  };
  return appendEvent(copyState(state, { records }), {
    type: 'access-granted',
    recordId,
    entityId: id,
  });
}

function revokeAccess(state, recordId, id) {
  const current = requireRecord(state, recordId);
  if (!hasAccess(current, id)) {
    fail('unknown-access', `record ${recordId} does not admit ${id}`);
  }
  const access = [];
  for (let i = 0; i < current.access.length; i += 1) {
    if (current.access[i] !== id) access.push(current.access[i]);
  }
  const records = copyMap(state.records);
  records[recordId] = {
    skill: current.skill,
    level: current.level,
    creator: current.creator,
    access,
  };
  return appendEvent(copyState(state, { records }), {
    type: 'access-revoked',
    recordId,
    entityId: id,
  });
}

function destroyRecord(state, recordId) {
  const current = requireRecord(state, recordId);
  const records = copyMap(state.records);
  delete records[recordId];
  return appendEvent(copyState(state, { records }), {
    type: 'record-destroyed',
    recordId,
    skill: current.skill,
    level: current.level,
    creator: current.creator,
  });
}

function studyRecord(state, id, recordId, ticks) {
  assertCanAct(state, id);
  requireEntity(state, id);
  const record = requireRecord(state, recordId);
  if (!hasAccess(record, id)) {
    fail('access-denied', `${id} cannot study ${recordId}`);
  }
  requireSkill(state, record.skill);
  const previous = readLevel(state, id, record.skill);
  if (previous >= record.level) {
    fail('already-known', `${id} already holds ${record.skill} at the recorded level`);
  }
  const level = previous + 1;
  assertPrerequisites(state, id, record.skill);
  const nextTick = advanceTick(state.tick, ticks);
  const recorded = appendEvent(copyState(state, {
    proficiency: writeLevel(state, id, record.skill, level),
  }), {
    type: 'record-studied',
    entityId: id,
    recordId,
    skill: record.skill,
    previous,
    level,
    recordLevel: record.level,
    ticks,
    nextTick,
  });
  return copyState(recorded, { tick: nextTick });
}

function perform(state, id, skill, level) {
  assertCanAct(state, id);
  requireEntity(state, id);
  assertIdentifier(skill, 'invalid-payload', 'skill name must be an identifier');
  if (!Number.isSafeInteger(level) || level < 1) {
    fail('invalid-payload', 'level must be a positive safe integer');
  }
  requireSkill(state, skill);
  const held = readLevel(state, id, skill);
  if (held < level) {
    fail('missing-proficiency', `${id} lacks ${skill} at ${level}`);
  }
  assertPrerequisites(state, id, skill);
  return appendEvent(state, {
    type: 'action-performed',
    entityId: id,
    skill,
    level,
    held,
  });
}

module.exports = {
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
};
