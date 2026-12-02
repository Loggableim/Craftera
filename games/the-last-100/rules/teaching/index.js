'use strict';

/**
 * The Last 100 teaching / knowledge-transfer rules.
 *
 * An expert can raise a learner one proficiency band in a shared skill.
 * Practical-work discovery is a stub flag only — no XP economy.
 * Does not import the simulation kernel or tick a world.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_STATE: 'invalid-state',
  UNKNOWN_RESIDENT: 'unknown-resident',
  UNKNOWN_SKILL: 'unknown-skill',
  UNKNOWN_TAG: 'unknown-tag',
  UNKNOWN_BAND: 'unknown-band',
  SAME_RESIDENT: 'same-resident',
  TEACHER_BELOW_BAND: 'teacher-below-band',
  LEARNER_NOT_BELOW_TEACHER: 'learner-not-below-teacher',
  WRONG_SKILL: 'wrong-skill',
  SKILL_NOT_TEACHABLE: 'skill-not-teachable',
  TEACHING_LOCKED: 'teaching-locked',
  FACILITY_LOCKED: 'facility-locked',
});

const SYSTEM_TEACHING = 'system.teaching';
const UNLOCK_GATE = 'teach-novice';

class TeachingError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'TeachingError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new TeachingError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function hasSystem(systems, id) {
  if (systems === undefined) return true;
  return systems.indexOf(id) !== -1;
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  if (!Array.isArray(table.proficiencyBands) || table.proficiencyBands.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.proficiencyBands must be a non-empty array');
  }
  if (!Array.isArray(table.skills) || table.skills.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.skills must be a non-empty array');
  }
  if (!table.model || table.model.expertsCanTeach !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'model.expertsCanTeach must be true');
  }

  const bandsById = {};
  const bandsByRank = {};
  let maxRank = -1;
  for (let i = 0; i < table.proficiencyBands.length; i += 1) {
    const band = table.proficiencyBands[i];
    assertPlainObject(band, `proficiencyBands[${i}]`);
    if (typeof band.id !== 'string' || band.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `proficiencyBands[${i}].id must be a non-empty string`);
    }
    if (!Number.isInteger(band.rank) || band.rank < 0) {
      fail(ERROR_CODES.INVALID_TABLE, `${band.id}.rank must be a non-negative integer`);
    }
    if (bandsById[band.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate band ${band.id}`);
    bandsById[band.id] = {
      id: band.id,
      rank: band.rank,
      min: band.min,
      max: band.max,
      canTeach: band.canTeach === true,
    };
    bandsByRank[band.rank] = bandsById[band.id];
    if (band.rank > maxRank) maxRank = band.rank;
  }

  const skills = {};
  const skillsByTag = {};
  for (let i = 0; i < table.skills.length; i += 1) {
    const skill = table.skills[i];
    assertPlainObject(skill, `skills[${i}]`);
    if (typeof skill.id !== 'string' || skill.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `skills[${i}].id must be a non-empty string`);
    }
    if (skills[skill.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate skill ${skill.id}`);
    assertPlainObject(skill.teaching, `${skill.id}.teaching`);
    const tag = skill.teaching.tag;
    if (typeof tag !== 'string' || tag.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${skill.id}.teaching.tag must be a non-empty string`);
    }
    if (skillsByTag[tag]) fail(ERROR_CODES.INVALID_TABLE, `duplicate teaching tag ${tag}`);
    const minBand = skill.teaching.teacherMinBand;
    if (!bandsById[minBand]) {
      fail(ERROR_CODES.INVALID_TABLE, `${skill.id} teacherMinBand ${minBand} is unknown`);
    }
    skills[skill.id] = {
      id: skill.id,
      tag,
      teachable: skill.teaching.teachable === true,
      teacherMinBand: minBand,
      facilityRoomId: skill.teaching.facilityRoomId,
      consumesTicks: Number.isInteger(skill.teaching.consumesTicks) ? skill.teaching.consumesTicks : 0,
    };
    skillsByTag[tag] = skills[skill.id];
  }

  return {
    bandsById,
    bandsByRank,
    maxRank,
    skills,
    skillsByTag,
    practicalWorkCanDiscoverSkills: table.model.practicalWorkCanDiscoverSkills === true,
    practicalWorkRaisesProficiency: false,
  };
}

function normalizeResident(raw, index) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail(ERROR_CODES.INVALID_STATE, `residents[${index}] must be a plain object`);
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_STATE, `residents[${index}].id must be a non-empty string`);
  }
  const skills = {};
  const source = raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills)
    ? raw.skills
    : {};
  const ids = Object.keys(source);
  for (let i = 0; i < ids.length; i += 1) {
    skills[ids[i]] = clonePlain(source[ids[i]]);
  }
  const practicalWork = raw.practicalWork && typeof raw.practicalWork === 'object' && !Array.isArray(raw.practicalWork)
    ? clonePlain(raw.practicalWork)
    : {};
  return { id: raw.id, skills, practicalWork };
}

function copyState(state) {
  assertPlainObject(state, 'state', ERROR_CODES.INVALID_STATE);
  if (!Array.isArray(state.residents)) {
    fail(ERROR_CODES.INVALID_STATE, 'state.residents must be an array');
  }
  const residents = [];
  const byId = {};
  for (let i = 0; i < state.residents.length; i += 1) {
    const resident = normalizeResident(state.residents[i], i);
    if (byId[resident.id]) {
      fail(ERROR_CODES.INVALID_STATE, `duplicate resident ${resident.id}`);
    }
    residents.push(resident);
    byId[resident.id] = resident;
  }
  const unlockedSystems = state.unlockedSystems === undefined
    ? undefined
    : Array.isArray(state.unlockedSystems)
      ? state.unlockedSystems.slice()
      : fail(ERROR_CODES.INVALID_STATE, 'state.unlockedSystems must be an array');
  const unlockedRoomIds = state.unlockedRoomIds === undefined
    ? undefined
    : Array.isArray(state.unlockedRoomIds)
      ? state.unlockedRoomIds.slice()
      : fail(ERROR_CODES.INVALID_STATE, 'state.unlockedRoomIds must be an array');
  return { residents, byId, unlockedSystems, unlockedRoomIds };
}

function snapshot(next, events) {
  return freezeDeep({
    residents: clonePlain(next.residents),
    unlockedSystems: next.unlockedSystems === undefined ? undefined : next.unlockedSystems.slice(),
    unlockedRoomIds: next.unlockedRoomIds === undefined ? undefined : next.unlockedRoomIds.slice(),
    events: clonePlain(events),
  });
}

function requireResident(next, id, label) {
  if (typeof id !== 'string' || id.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, `${label} must be a non-empty string`);
  }
  const resident = next.byId[id];
  if (!resident) {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, `unknown resident ${id}`, { residentId: id });
  }
  return resident;
}

function resolveSkill(catalog, input) {
  const hasSkill = typeof input.skillId === 'string' && input.skillId.trim() !== '';
  const hasTag = typeof input.tag === 'string' && input.tag.trim() !== '';
  if (!hasSkill && !hasTag) {
    fail(ERROR_CODES.UNKNOWN_SKILL, 'teaching requires skillId or tag');
  }
  if (hasSkill) {
    const skill = catalog.skills[input.skillId];
    if (!skill) {
      fail(ERROR_CODES.UNKNOWN_SKILL, `unknown skill ${input.skillId}`, { skillId: input.skillId });
    }
    if (hasTag && skill.tag !== input.tag) {
      fail(ERROR_CODES.WRONG_SKILL, `tag ${input.tag} does not match ${skill.id}`, {
        skillId: skill.id,
        tag: input.tag,
      });
    }
    return skill;
  }
  const skill = catalog.skillsByTag[input.tag];
  if (!skill) {
    fail(ERROR_CODES.UNKNOWN_TAG, `unknown teaching tag ${input.tag}`, { tag: input.tag });
  }
  return skill;
}

function bandFromEntry(catalog, entry) {
  if (entry === undefined || entry === null) return catalog.bandsById.untrained || catalog.bandsByRank[0];
  if (typeof entry === 'string') {
    const band = catalog.bandsById[entry];
    if (!band) fail(ERROR_CODES.UNKNOWN_BAND, `unknown band ${entry}`, { band: entry });
    return band;
  }
  if (typeof entry !== 'object' || Array.isArray(entry)) {
    fail(ERROR_CODES.INVALID_STATE, 'skill entry must be a band id or object');
  }
  if (typeof entry.band === 'string') {
    const band = catalog.bandsById[entry.band];
    if (!band) fail(ERROR_CODES.UNKNOWN_BAND, `unknown band ${entry.band}`, { band: entry.band });
    return band;
  }
  if (Number.isInteger(entry.proficiency)) {
    const ids = Object.keys(catalog.bandsById);
    for (let i = 0; i < ids.length; i += 1) {
      const band = catalog.bandsById[ids[i]];
      if (entry.proficiency >= band.min && entry.proficiency <= band.max) return band;
    }
    fail(ERROR_CODES.UNKNOWN_BAND, `proficiency ${entry.proficiency} is outside all bands`);
  }
  return catalog.bandsById.untrained || catalog.bandsByRank[0];
}

function residentBand(catalog, resident, skillId) {
  return bandFromEntry(catalog, resident.skills[skillId]);
}

function nextBand(catalog, band) {
  const next = catalog.bandsByRank[band.rank + 1];
  if (!next) return null;
  return next;
}

/**
 * @param {object} table skills content module
 */
function createTeachingRules(table) {
  const catalog = normalizeTable(table);

  function teach(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'lesson', ERROR_CODES.INVALID_STATE);
    if (!hasSystem(next.unlockedSystems, SYSTEM_TEACHING)) {
      fail(ERROR_CODES.TEACHING_LOCKED, 'teaching is tutorial-gated', {
        systemId: SYSTEM_TEACHING,
        unlockGate: UNLOCK_GATE,
      });
    }
    if (input.teacherId === input.learnerId) {
      fail(ERROR_CODES.SAME_RESIDENT, 'teacher and learner must differ');
    }
    const teacher = requireResident(next, input.teacherId, 'teacherId');
    const learner = requireResident(next, input.learnerId, 'learnerId');
    const skill = resolveSkill(catalog, input);
    if (!skill.teachable) {
      fail(ERROR_CODES.SKILL_NOT_TEACHABLE, `skill ${skill.id} is not teachable`, { skillId: skill.id });
    }
    if (skill.facilityRoomId && next.unlockedRoomIds !== undefined) {
      if (next.unlockedRoomIds.indexOf(skill.facilityRoomId) === -1) {
        fail(ERROR_CODES.FACILITY_LOCKED, `facility ${skill.facilityRoomId} is not unlocked`, {
          facilityRoomId: skill.facilityRoomId,
        });
      }
    }

    const teacherBand = residentBand(catalog, teacher, skill.id);
    const learnerBand = residentBand(catalog, learner, skill.id);
    const minBand = catalog.bandsById[skill.teacherMinBand];
    if (!teacher.skills[skill.id]) {
      fail(ERROR_CODES.WRONG_SKILL, `teacher ${teacher.id} does not know ${skill.id}`, {
        teacherId: teacher.id,
        skillId: skill.id,
      });
    }
    if (teacherBand.rank < minBand.rank || teacherBand.canTeach !== true) {
      fail(ERROR_CODES.TEACHER_BELOW_BAND, `teacher ${teacher.id} is ${teacherBand.id}, needs ${minBand.id}`, {
        teacherId: teacher.id,
        teacherBand: teacherBand.id,
        requiredBand: minBand.id,
      });
    }
    if (learnerBand.rank >= teacherBand.rank) {
      fail(ERROR_CODES.LEARNER_NOT_BELOW_TEACHER, `learner ${learner.id} is not below the teacher`, {
        learnerId: learner.id,
        learnerBand: learnerBand.id,
        teacherBand: teacherBand.id,
      });
    }
    const raised = nextBand(catalog, learnerBand);
    if (!raised) {
      fail(ERROR_CODES.LEARNER_NOT_BELOW_TEACHER, `learner ${learner.id} cannot rise above ${learnerBand.id}`, {
        learnerId: learner.id,
        learnerBand: learnerBand.id,
      });
    }

    learner.skills[skill.id] = { band: raised.id };
    return snapshot(next, [{
      type: 'skill-taught',
      teacherId: teacher.id,
      learnerId: learner.id,
      skillId: skill.id,
      tag: skill.tag,
      fromBand: learnerBand.id,
      toBand: raised.id,
      ticksConsumed: skill.consumesTicks,
    }]);
  }

  function practicalWork(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'practicalWork', ERROR_CODES.INVALID_STATE);
    const resident = requireResident(next, input.residentId, 'residentId');
    const skill = resolveSkill(catalog, input);
    const before = residentBand(catalog, resident, skill.id);
    resident.practicalWork[skill.id] = true;
    return snapshot(next, [{
      type: 'practical-work-noted',
      residentId: resident.id,
      skillId: skill.id,
      band: before.id,
      raisesProficiency: false,
    }]);
  }

  function bandOf(state, residentId, skillId) {
    const next = copyState(state);
    const resident = requireResident(next, residentId, 'residentId');
    const skill = catalog.skills[skillId];
    if (!skill) fail(ERROR_CODES.UNKNOWN_SKILL, `unknown skill ${skillId}`, { skillId });
    return residentBand(catalog, resident, skillId).id;
  }

  return freezeDeep({
    systemId: SYSTEM_TEACHING,
    unlockGate: UNLOCK_GATE,
    practicalWorkRaisesProficiency: catalog.practicalWorkRaisesProficiency,
    practicalWorkCanDiscoverSkills: catalog.practicalWorkCanDiscoverSkills,
    teach,
    practicalWork,
    bandOf,
  });
}

module.exports = {
  ERROR_CODES,
  SYSTEM_TEACHING,
  UNLOCK_GATE,
  TeachingError,
  createTeachingRules,
};
