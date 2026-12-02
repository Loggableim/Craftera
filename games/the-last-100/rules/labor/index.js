'use strict';

/**
 * The Last 100 labor rules: auto-fill, manual assign, job-lock.
 *
 * Game-specific. Hosts pass labor flags and a jobs catalog.
 * Does not import the simulation kernel or tick a world.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_STATE: 'invalid-state',
  UNKNOWN_RESIDENT: 'unknown-resident',
  UNKNOWN_JOB: 'unknown-job',
  UNKNOWN_ROOM: 'unknown-room',
  JOB_ROOM_MISMATCH: 'job-room-mismatch',
  AMBIGUOUS_ROOM_JOBS: 'ambiguous-room-jobs',
  JOB_LOCKED: 'job-locked',
  POST_FULL: 'post-full',
  NOT_ASSIGNED: 'not-assigned',
  RESIDENT_UNAVAILABLE: 'resident-unavailable',
  ASSIGN_DISABLED: 'assign-disabled',
  LOCK_DISABLED: 'lock-disabled',
  AUTOFILL_DISABLED: 'autofill-disabled',
  LABOR_ASSIGN_LOCKED: 'labor-assign-locked',
  LABOR_LOCK_LOCKED: 'labor-lock-locked',
  ALREADY_LOCKED: 'already-locked',
  ALREADY_UNLOCKED: 'already-unlocked',
});

const SYSTEM_ASSIGN = 'system.labor-assign';
const SYSTEM_LOCK = 'system.labor-job-lock';

class LaborError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'LaborError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new LaborError(code, message, details);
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

function jobSlots(post, job) {
  if (post && Number.isInteger(post.slots) && post.slots >= 0) return post.slots;
  return 1;
}

/**
 * @param {{labor: object, jobs?: object[], skills?: object}} table
 */
function normalizeTable(table) {
  assertPlainObject(table, 'table');
  assertPlainObject(table.labor, 'table.labor');
  const labor = table.labor;
  if (labor.autoFill !== true) fail(ERROR_CODES.INVALID_TABLE, 'labor.autoFill must be true');
  if (labor.manualAssign !== true) fail(ERROR_CODES.INVALID_TABLE, 'labor.manualAssign must be true');
  if (labor.jobLock !== true) fail(ERROR_CODES.INVALID_TABLE, 'labor.jobLock must be true');

  let jobList = table.jobs;
  if (jobList === undefined && table.skills && Array.isArray(table.skills.jobs)) {
    jobList = table.skills.jobs;
  }
  if (!Array.isArray(jobList) || jobList.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.jobs must be a non-empty array');
  }

  const jobs = {};
  const jobsByRoom = {};
  const rooms = {};
  for (let i = 0; i < jobList.length; i += 1) {
    const job = jobList[i];
    assertPlainObject(job, `table.jobs[${i}]`);
    if (typeof job.id !== 'string' || job.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `table.jobs[${i}].id must be a non-empty string`);
    }
    if (Object.prototype.hasOwnProperty.call(jobs, job.id)) {
      fail(ERROR_CODES.INVALID_TABLE, `duplicate job ${job.id}`);
    }
    if (typeof job.roomId !== 'string' || job.roomId.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${job.id}.roomId must be a non-empty string`);
    }
    jobs[job.id] = {
      id: job.id,
      roomId: job.roomId,
      primarySkillId: typeof job.primarySkillId === 'string' ? job.primarySkillId : '',
      autoFill: job.autoFill !== false,
      manualAssign: job.manualAssign !== false,
      jobLock: job.jobLock !== false,
    };
    rooms[job.roomId] = true;
    if (!Object.prototype.hasOwnProperty.call(jobsByRoom, job.roomId)) {
      jobsByRoom[job.roomId] = [];
    }
    jobsByRoom[job.roomId].push(job.id);
  }

  return {
    labor: {
      autoFill: true,
      manualAssign: true,
      jobLock: true,
      autoFillPrefersMatchingSkill: labor.autoFillPrefersMatchingSkill !== false,
      manualAssignIgnoresProfession: labor.manualAssignIgnoresProfession !== false,
      lockedJobPreventsAutonomousLeave: labor.lockedJobPreventsAutonomousLeave !== false,
      playerMayAssignAnyRoomRegardlessOfProfession:
        labor.playerMayAssignAnyRoomRegardlessOfProfession !== false,
    },
    jobs,
    jobsByRoom,
    rooms,
  };
}

function normalizeResident(raw, index) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail(ERROR_CODES.INVALID_STATE, `residents[${index}] must be a plain object`);
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_STATE, `residents[${index}].id must be a non-empty string`);
  }
  const skillIds = Array.isArray(raw.skillIds) ? raw.skillIds.slice() : [];
  return {
    id: raw.id,
    unlocked: raw.unlocked !== false,
    skillIds,
    jobId: raw.jobId == null ? null : raw.jobId,
    roomId: raw.roomId == null ? null : raw.roomId,
    locked: raw.locked === true,
  };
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
    if (Object.prototype.hasOwnProperty.call(byId, resident.id)) {
      fail(ERROR_CODES.INVALID_STATE, `duplicate resident ${resident.id}`);
    }
    if (resident.locked && resident.jobId == null) {
      fail(ERROR_CODES.INVALID_STATE, `resident ${resident.id} is locked without a job`);
    }
    residents.push(resident);
    byId[resident.id] = resident;
  }

  const posts = [];
  const postsByJob = {};
  const rawPosts = Array.isArray(state.posts) ? state.posts : [];
  for (let i = 0; i < rawPosts.length; i += 1) {
    const post = rawPosts[i];
    assertPlainObject(post, `state.posts[${i}]`, ERROR_CODES.INVALID_STATE);
    if (typeof post.jobId !== 'string' || post.jobId.trim() === '') {
      fail(ERROR_CODES.INVALID_STATE, `state.posts[${i}].jobId must be a non-empty string`);
    }
    const copy = {
      jobId: post.jobId,
      roomId: typeof post.roomId === 'string' ? post.roomId : undefined,
      slots: Number.isInteger(post.slots) && post.slots >= 0 ? post.slots : 1,
    };
    posts.push(copy);
    postsByJob[copy.jobId] = copy;
  }

  const unlockedRoomIds = state.unlockedRoomIds === undefined
    ? undefined
    : Array.isArray(state.unlockedRoomIds)
      ? state.unlockedRoomIds.slice()
      : fail(ERROR_CODES.INVALID_STATE, 'state.unlockedRoomIds must be an array');
  const unlockedSystems = state.unlockedSystems === undefined
    ? undefined
    : Array.isArray(state.unlockedSystems)
      ? state.unlockedSystems.slice()
      : fail(ERROR_CODES.INVALID_STATE, 'state.unlockedSystems must be an array');

  return { residents, byId, posts, postsByJob, unlockedRoomIds, unlockedSystems };
}

function snapshot(next, events) {
  const residents = [];
  for (let i = 0; i < next.residents.length; i += 1) {
    residents.push(clonePlain(next.residents[i]));
  }
  return freezeDeep({
    residents,
    posts: clonePlain(next.posts),
    unlockedRoomIds: next.unlockedRoomIds === undefined ? undefined : next.unlockedRoomIds.slice(),
    unlockedSystems: next.unlockedSystems === undefined ? undefined : next.unlockedSystems.slice(),
    events: clonePlain(events),
  });
}

function requireJob(catalog, jobId) {
  const job = catalog.jobs[jobId];
  if (!job) fail(ERROR_CODES.UNKNOWN_JOB, `unknown job ${jobId}`, { jobId });
  return job;
}

function requireResident(next, residentId) {
  const resident = next.byId[residentId];
  if (!resident) {
    fail(ERROR_CODES.UNKNOWN_RESIDENT, `unknown resident ${residentId}`, { residentId });
  }
  return resident;
}

function occupied(residents, jobId, excludeId) {
  let count = 0;
  for (let i = 0; i < residents.length; i += 1) {
    const resident = residents[i];
    if (resident.jobId === jobId && resident.id !== excludeId) count += 1;
  }
  return count;
}

function resolvePost(next, job) {
  const existing = next.postsByJob[job.id];
  if (existing) {
    if (existing.roomId && existing.roomId !== job.roomId) {
      fail(ERROR_CODES.JOB_ROOM_MISMATCH, `post ${job.id} room does not match catalog`, {
        jobId: job.id,
        roomId: existing.roomId,
        catalogRoomId: job.roomId,
      });
    }
    return existing;
  }
  const post = { jobId: job.id, roomId: job.roomId, slots: 1 };
  next.posts.push(post);
  next.postsByJob[job.id] = post;
  return post;
}

function roomUnlocked(next, roomId) {
  if (next.unlockedRoomIds === undefined) return true;
  return next.unlockedRoomIds.indexOf(roomId) !== -1;
}

function skillMatch(resident, primarySkillId) {
  if (!primarySkillId) return false;
  return resident.skillIds.indexOf(primarySkillId) !== -1;
}

function placeResident(resident, job, source, events) {
  const previousJobId = resident.jobId;
  const previousRoomId = resident.roomId;
  if (previousJobId && previousJobId !== job.id) {
    events.push({
      type: 'job-left',
      residentId: resident.id,
      jobId: previousJobId,
      roomId: previousRoomId,
      reason: source === 'autofill' ? 'autonomous' : 'reassign',
    });
  }
  resident.jobId = job.id;
  resident.roomId = job.roomId;
  if (source === 'autofill') resident.locked = false;
  events.push({
    type: 'job-assigned',
    residentId: resident.id,
    jobId: job.id,
    roomId: job.roomId,
    source,
  });
}

function pickCandidate(residents, job, preferSkill, idleOnly) {
  let bestIndex = -1;
  let bestMatch = -1;
  for (let i = 0; i < residents.length; i += 1) {
    const resident = residents[i];
    if (resident.unlocked !== true) continue;
    if (resident.locked) continue;
    const idle = resident.jobId == null;
    if (idleOnly && !idle) continue;
    if (!idleOnly && idle) continue;
    if (resident.jobId === job.id) continue;
    const match = skillMatch(resident, job.primarySkillId);
    if (!idleOnly && preferSkill && !match) continue;
    const rank = preferSkill && match ? 1 : 0;
    if (bestIndex === -1 || rank > bestMatch || (rank === bestMatch && i < bestIndex)) {
      bestIndex = i;
      bestMatch = rank;
    }
  }
  return bestIndex === -1 ? null : residents[bestIndex];
}

function resolveTargetJob(catalog, next, input) {
  assertPlainObject(input, 'assignment', ERROR_CODES.INVALID_STATE);
  const hasJob = typeof input.jobId === 'string' && input.jobId.trim() !== '';
  const hasRoom = typeof input.roomId === 'string' && input.roomId.trim() !== '';
  if (!hasJob && !hasRoom) {
    fail(ERROR_CODES.UNKNOWN_JOB, 'assignment requires jobId or roomId');
  }
  if (hasJob) {
    const job = requireJob(catalog, input.jobId);
    if (hasRoom && input.roomId !== job.roomId) {
      fail(ERROR_CODES.JOB_ROOM_MISMATCH, `job ${job.id} belongs to ${job.roomId}`, {
        jobId: job.id,
        roomId: input.roomId,
        catalogRoomId: job.roomId,
      });
    }
    return job;
  }
  if (!catalog.rooms[input.roomId] && !roomHasPost(next, input.roomId)) {
    fail(ERROR_CODES.UNKNOWN_ROOM, `unknown room ${input.roomId}`, { roomId: input.roomId });
  }
  const ids = catalog.jobsByRoom[input.roomId] || jobsInPostsForRoom(next, input.roomId);
  if (!ids || ids.length === 0) {
    fail(ERROR_CODES.UNKNOWN_ROOM, `unknown room ${input.roomId}`, { roomId: input.roomId });
  }
  if (ids.length > 1) {
    fail(ERROR_CODES.AMBIGUOUS_ROOM_JOBS, `room ${input.roomId} has multiple jobs`, {
      roomId: input.roomId,
      jobIds: ids.slice(),
    });
  }
  return requireJob(catalog, ids[0]);
}

function roomHasPost(next, roomId) {
  for (let i = 0; i < next.posts.length; i += 1) {
    if (next.posts[i].roomId === roomId) return true;
  }
  return false;
}

function jobsInPostsForRoom(next, roomId) {
  const ids = [];
  for (let i = 0; i < next.posts.length; i += 1) {
    if (next.posts[i].roomId === roomId) ids.push(next.posts[i].jobId);
  }
  return ids;
}

function listVacancies(catalog, next) {
  const vacancies = [];
  const seen = {};
  for (let i = 0; i < next.posts.length; i += 1) {
    const post = next.posts[i];
    const job = catalog.jobs[post.jobId];
    if (!job) continue;
    seen[job.id] = true;
    const open = jobSlots(post, job) - occupied(next.residents, job.id);
    if (open > 0) {
      vacancies.push({
        jobId: job.id,
        roomId: job.roomId,
        open,
        slots: jobSlots(post, job),
      });
    }
  }
  return vacancies;
}

/**
 * @param {{labor: object, jobs?: object[], skills?: object}} table
 */
function createLaborRules(table) {
  const catalog = normalizeTable(table);

  function autoFill(state, options) {
    if (catalog.labor.autoFill !== true) {
      fail(ERROR_CODES.AUTOFILL_DISABLED, 'auto-fill is disabled');
    }
    const next = copyState(state);
    const events = [];
    const preferSkill = catalog.labor.autoFillPrefersMatchingSkill;
    const allowLeave = !options || options.allowAutonomousLeave !== false;
    const posts = next.posts.length > 0 ? next.posts : defaultPosts(catalog);

    function fillPhase(idleOnly) {
      for (let p = 0; p < posts.length; p += 1) {
        const post = posts[p];
        const job = catalog.jobs[post.jobId];
        if (!job) fail(ERROR_CODES.UNKNOWN_JOB, `unknown job ${post.jobId}`, { jobId: post.jobId });
        if (!job.autoFill) continue;
        if (!roomUnlocked(next, job.roomId)) continue;
        let open = jobSlots(post, job) - occupied(next.residents, job.id);
        while (open > 0) {
          const candidate = pickCandidate(next.residents, job, preferSkill, idleOnly);
          if (!candidate) break;
          placeResident(candidate, job, 'autofill', events);
          open -= 1;
        }
      }
    }

    fillPhase(true);
    if (allowLeave) fillPhase(false);
    return snapshot(next, events);
  }

  function assign(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'assignment', ERROR_CODES.INVALID_STATE);
    if (typeof input.residentId !== 'string' || input.residentId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_RESIDENT, 'assignment.residentId must be a non-empty string');
    }
    if (!hasSystem(next.unlockedSystems, SYSTEM_ASSIGN)) {
      fail(ERROR_CODES.LABOR_ASSIGN_LOCKED, 'manual assign is tutorial-gated', {
        systemId: SYSTEM_ASSIGN,
      });
    }
    const resident = requireResident(next, input.residentId);
    if (resident.unlocked !== true) {
      fail(ERROR_CODES.RESIDENT_UNAVAILABLE, `resident ${resident.id} is not available`, {
        residentId: resident.id,
      });
    }
    const job = resolveTargetJob(catalog, next, input);
    if (!job.manualAssign) {
      fail(ERROR_CODES.ASSIGN_DISABLED, `job ${job.id} does not allow manual assign`, { jobId: job.id });
    }
    if (resident.jobId === job.id) {
      return snapshot(next, []);
    }
    if (resident.locked) {
      fail(ERROR_CODES.JOB_LOCKED, `resident ${resident.id} is locked to ${resident.jobId}`, {
        residentId: resident.id,
        jobId: resident.jobId,
      });
    }
    const post = resolvePost(next, job);
    if (occupied(next.residents, job.id, resident.id) >= jobSlots(post, job)) {
      fail(ERROR_CODES.POST_FULL, `job ${job.id} has no open slots`, { jobId: job.id });
    }
    const events = [];
    placeResident(resident, job, 'assign', events);
    return snapshot(next, events);
  }

  function lockJob(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'lock', ERROR_CODES.INVALID_STATE);
    if (!hasSystem(next.unlockedSystems, SYSTEM_LOCK)) {
      fail(ERROR_CODES.LABOR_LOCK_LOCKED, 'job-lock is tutorial-gated', { systemId: SYSTEM_LOCK });
    }
    const resident = requireResident(next, input.residentId);
    if (resident.jobId == null) {
      fail(ERROR_CODES.NOT_ASSIGNED, `resident ${resident.id} is not assigned`, {
        residentId: resident.id,
      });
    }
    const job = requireJob(catalog, resident.jobId);
    if (!job.jobLock) {
      fail(ERROR_CODES.LOCK_DISABLED, `job ${job.id} does not allow job-lock`, { jobId: job.id });
    }
    if (input.jobId && input.jobId !== resident.jobId) {
      fail(ERROR_CODES.JOB_ROOM_MISMATCH, `resident ${resident.id} is assigned to ${resident.jobId}`, {
        residentId: resident.id,
        jobId: input.jobId,
      });
    }
    if (resident.locked) {
      fail(ERROR_CODES.ALREADY_LOCKED, `resident ${resident.id} is already locked`, {
        residentId: resident.id,
        jobId: resident.jobId,
      });
    }
    resident.locked = true;
    return snapshot(next, [{
      type: 'job-locked',
      residentId: resident.id,
      jobId: resident.jobId,
      roomId: resident.roomId,
    }]);
  }

  function unlockJob(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'unlock', ERROR_CODES.INVALID_STATE);
    if (!hasSystem(next.unlockedSystems, SYSTEM_LOCK)) {
      fail(ERROR_CODES.LABOR_LOCK_LOCKED, 'job-lock is tutorial-gated', { systemId: SYSTEM_LOCK });
    }
    const resident = requireResident(next, input.residentId);
    if (resident.jobId == null) {
      fail(ERROR_CODES.NOT_ASSIGNED, `resident ${resident.id} is not assigned`, {
        residentId: resident.id,
      });
    }
    if (!resident.locked) {
      fail(ERROR_CODES.ALREADY_UNLOCKED, `resident ${resident.id} is not locked`, {
        residentId: resident.id,
        jobId: resident.jobId,
      });
    }
    resident.locked = false;
    return snapshot(next, [{
      type: 'job-unlocked',
      residentId: resident.id,
      jobId: resident.jobId,
      roomId: resident.roomId,
    }]);
  }

  function unassign(state, input) {
    const next = copyState(state);
    assertPlainObject(input, 'unassign', ERROR_CODES.INVALID_STATE);
    const resident = requireResident(next, input.residentId);
    if (resident.jobId == null) {
      fail(ERROR_CODES.NOT_ASSIGNED, `resident ${resident.id} is not assigned`, {
        residentId: resident.id,
      });
    }
    if (resident.locked) {
      fail(ERROR_CODES.JOB_LOCKED, `resident ${resident.id} is locked to ${resident.jobId}`, {
        residentId: resident.id,
        jobId: resident.jobId,
      });
    }
    const events = [{
      type: 'job-left',
      residentId: resident.id,
      jobId: resident.jobId,
      roomId: resident.roomId,
      reason: 'unassign',
    }];
    resident.jobId = null;
    resident.roomId = null;
    resident.locked = false;
    return snapshot(next, events);
  }

  function reassign(state, input) {
    assertPlainObject(input, 'reassign', ERROR_CODES.INVALID_STATE);
    let current = state;
    const prefix = [];
    if (input.unlock === true) {
      const peek = copyState(state);
      const resident = requireResident(peek, input.residentId);
      if (resident.locked) {
        current = unlockJob(current, { residentId: input.residentId });
        for (let i = 0; i < current.events.length; i += 1) prefix.push(current.events[i]);
      }
    }
    const assigned = assign(current, input);
    if (prefix.length === 0) return assigned;
    return freezeDeep({
      residents: clonePlain(assigned.residents),
      posts: clonePlain(assigned.posts),
      unlockedRoomIds: assigned.unlockedRoomIds,
      unlockedSystems: assigned.unlockedSystems,
      events: prefix.concat(assigned.events),
    });
  }

  function vacancies(state) {
    const next = copyState(state);
    return freezeDeep(listVacancies(catalog, next));
  }

  return freezeDeep({
    autoFill: catalog.labor.autoFill,
    manualAssign: catalog.labor.manualAssign,
    jobLock: catalog.labor.jobLock,
    autoFill,
    assign,
    lockJob,
    unlockJob,
    unassign,
    reassign,
    vacancies,
  });
}

function defaultPosts(catalog) {
  const posts = [];
  const ids = Object.keys(catalog.jobs);
  for (let i = 0; i < ids.length; i += 1) {
    const job = catalog.jobs[ids[i]];
    posts.push({ jobId: job.id, roomId: job.roomId, slots: 1 });
  }
  return posts;
}

module.exports = {
  ERROR_CODES,
  LaborError,
  SYSTEM_ASSIGN,
  SYSTEM_LOCK,
  createLaborRules,
};
