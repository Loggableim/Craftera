'use strict';

/**
 * The Last 100 labor rules: auto-fill, assign, job-lock.
 * Does not tick a world, import the kernel, or drive Godot.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const labor = require('../games/the-last-100/content/labor.json');
const skills = require('../games/the-last-100/content/skills.json');
const {
  ERROR_CODES,
  LaborError,
  SYSTEM_ASSIGN,
  SYSTEM_LOCK,
  createLaborRules,
} = require('../games/the-last-100/rules/labor');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'labor');

function walk(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}

function rules() {
  return createLaborRules({ labor, jobs: skills.jobs });
}

function baseState(overrides) {
  return {
    unlockedSystems: [SYSTEM_ASSIGN, SYSTEM_LOCK],
    unlockedRoomIds: ['room.generator', 'room.water-treatment', 'room.canteen'],
    posts: [
      { jobId: 'job.operate-generator', slots: 1 },
      { jobId: 'job.treat-water', slots: 1 },
      { jobId: 'job.cook', slots: 1 },
    ],
    residents: [
      { id: 'r-elec', unlocked: true, skillIds: ['skill.electrical'] },
      { id: 'r-cook', unlocked: true, skillIds: ['skill.cooking'] },
      { id: 'r-pipe', unlocked: true, skillIds: ['skill.plumbing'] },
    ],
    ...overrides,
  };
}

function resident(state, id) {
  return state.residents.find((item) => item.id === id);
}

test('auto-fill seats unlocked idle residents and prefers matching skills', () => {
  const laborRules = rules();
  const state = baseState();
  const next = laborRules.autoFill(state);
  assert.strictEqual(resident(next, 'r-elec').jobId, 'job.operate-generator');
  assert.strictEqual(resident(next, 'r-elec').roomId, 'room.generator');
  assert.strictEqual(resident(next, 'r-pipe').jobId, 'job.treat-water');
  assert.strictEqual(resident(next, 'r-cook').jobId, 'job.cook');
  assert.ok(next.events.some((event) => event.type === 'job-assigned' && event.source === 'autofill'));
  assert.strictEqual(resident(state, 'r-elec').jobId, undefined);
  assert.deepStrictEqual(laborRules.vacancies(next), []);
});

test('auto-fill skips unavailable residents and locked posts', () => {
  const laborRules = rules();
  const state = baseState({
    residents: [
      { id: 'r-closed', unlocked: false, skillIds: ['skill.electrical'] },
      {
        id: 'r-locked',
        unlocked: true,
        skillIds: ['skill.plumbing'],
        jobId: 'job.treat-water',
        roomId: 'room.water-treatment',
        locked: true,
      },
      { id: 'r-idle', unlocked: true, skillIds: ['skill.electrical'] },
    ],
  });
  const next = laborRules.autoFill(state);
  assert.strictEqual(resident(next, 'r-closed').jobId, null);
  assert.strictEqual(resident(next, 'r-locked').jobId, 'job.treat-water');
  assert.strictEqual(resident(next, 'r-locked').locked, true);
  assert.strictEqual(resident(next, 'r-idle').jobId, 'job.operate-generator');
});

test('job-lock blocks autonomous leave; unlocked assigned residents may move', () => {
  const laborRules = rules();
  const state = baseState({
    posts: [
      { jobId: 'job.operate-generator', slots: 1 },
      { jobId: 'job.treat-water', slots: 1 },
    ],
    residents: [
      {
        id: 'r-locked-gen',
        unlocked: true,
        skillIds: ['skill.electrical', 'skill.plumbing'],
        jobId: 'job.operate-generator',
        roomId: 'room.generator',
        locked: true,
      },
      {
        id: 'r-free-cook',
        unlocked: true,
        skillIds: ['skill.plumbing'],
        jobId: 'job.cook',
        roomId: 'room.canteen',
        locked: false,
      },
    ],
  });
  const next = laborRules.autoFill(state);
  assert.strictEqual(resident(next, 'r-locked-gen').jobId, 'job.operate-generator');
  assert.strictEqual(resident(next, 'r-locked-gen').locked, true);
  assert.strictEqual(resident(next, 'r-free-cook').jobId, 'job.treat-water');
  assert.ok(next.events.some((event) => event.type === 'job-left' && event.reason === 'autonomous'));
});

test('manual assign targets a job or a single-job room and ignores profession', () => {
  const laborRules = rules();
  const state = baseState();
  const byJob = laborRules.assign(state, { residentId: 'r-cook', jobId: 'job.operate-generator' });
  assert.strictEqual(resident(byJob, 'r-cook').jobId, 'job.operate-generator');
  assert.strictEqual(resident(byJob, 'r-cook').roomId, 'room.generator');
  assert.strictEqual(byJob.events[0].source, 'assign');

  const byRoom = laborRules.assign(state, { residentId: 'r-elec', roomId: 'room.canteen' });
  assert.strictEqual(resident(byRoom, 'r-elec').jobId, 'job.cook');

  assert.throws(
    () => laborRules.assign(state, { residentId: 'r-elec', roomId: 'room.workshop' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.AMBIGUOUS_ROOM_JOBS,
  );
});

test('lock prevents reassign until unlock; reassign({ unlock: true }) moves', () => {
  const laborRules = rules();
  let state = laborRules.assign(baseState(), { residentId: 'r-elec', jobId: 'job.operate-generator' });
  state = laborRules.lockJob(state, { residentId: 'r-elec' });
  assert.strictEqual(resident(state, 'r-elec').locked, true);
  assert.strictEqual(state.events[0].type, 'job-locked');

  assert.throws(
    () => laborRules.assign(state, { residentId: 'r-elec', jobId: 'job.cook' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.JOB_LOCKED,
  );
  assert.throws(
    () => laborRules.unassign(state, { residentId: 'r-elec' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.JOB_LOCKED,
  );

  const moved = laborRules.reassign(state, {
    residentId: 'r-elec',
    jobId: 'job.cook',
    unlock: true,
  });
  assert.strictEqual(resident(moved, 'r-elec').jobId, 'job.cook');
  assert.strictEqual(resident(moved, 'r-elec').locked, false);
  assert.ok(moved.events.some((event) => event.type === 'job-unlocked'));
  assert.ok(moved.events.some((event) => event.type === 'job-assigned'));
});

test('rejects invalid refs, full posts, and tutorial-gated assign/lock', () => {
  const laborRules = rules();
  const state = baseState();
  const filled = laborRules.assign(state, { residentId: 'r-elec', jobId: 'job.operate-generator' });

  assert.throws(
    () => laborRules.assign(state, { residentId: 'nobody', jobId: 'job.cook' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.UNKNOWN_RESIDENT,
  );
  assert.throws(
    () => laborRules.assign(state, { residentId: 'r-elec', jobId: 'job.missing' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.UNKNOWN_JOB,
  );
  assert.throws(
    () => laborRules.assign(state, { residentId: 'r-elec', roomId: 'room.nope' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.UNKNOWN_ROOM,
  );
  assert.throws(
    () => laborRules.assign(state, { residentId: 'r-elec', jobId: 'job.cook', roomId: 'room.generator' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.JOB_ROOM_MISMATCH,
  );
  assert.throws(
    () => laborRules.assign(filled, { residentId: 'r-cook', jobId: 'job.operate-generator' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.POST_FULL,
  );
  assert.throws(
    () => laborRules.lockJob(state, { residentId: 'r-elec' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.NOT_ASSIGNED,
  );

  const gated = baseState({ unlockedSystems: [] });
  assert.throws(
    () => laborRules.assign(gated, { residentId: 'r-elec', jobId: 'job.cook' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.LABOR_ASSIGN_LOCKED,
  );
  const assigned = {
    ...gated,
    unlockedSystems: [SYSTEM_ASSIGN],
    residents: [{
      id: 'r-elec',
      unlocked: true,
      skillIds: ['skill.electrical'],
      jobId: 'job.operate-generator',
      roomId: 'room.generator',
    }],
  };
  assert.throws(
    () => laborRules.lockJob(assigned, { residentId: 'r-elec' }),
    (error) => error instanceof LaborError && error.code === ERROR_CODES.LABOR_LOCK_LOCKED,
  );
});

test('labor sources stay free of kernel and Node host builtins', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('godot'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
});
