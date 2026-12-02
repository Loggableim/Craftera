'use strict';

/**
 * The Last 100 teaching / knowledge-transfer rules.
 * One proficiency step; no kernel, no XP economy.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const skills = require('../games/the-last-100/content/skills.json');
const {
  ERROR_CODES,
  SYSTEM_TEACHING,
  UNLOCK_GATE,
  TeachingError,
  createTeachingRules,
} = require('../games/the-last-100/rules/teaching');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'teaching');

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
  return createTeachingRules(skills);
}

function baseState(overrides) {
  return {
    unlockedSystems: [SYSTEM_TEACHING],
    unlockedRoomIds: ['room.classroom'],
    residents: [
      {
        id: 'r-expert',
        skills: { 'skill.electrical': { band: 'expert' } },
      },
      {
        id: 'r-novice',
        skills: { 'skill.electrical': { band: 'novice' } },
      },
    ],
    ...overrides,
  };
}

function resident(state, id) {
  return state.residents.find((item) => item.id === id);
}

test('expert teaches novice one proficiency step in a shared skill', () => {
  const teaching = rules();
  assert.strictEqual(teaching.unlockGate, 'teach-novice');
  assert.strictEqual(UNLOCK_GATE, 'teach-novice');
  const next = teaching.teach(baseState(), {
    teacherId: 'r-expert',
    learnerId: 'r-novice',
    skillId: 'skill.electrical',
  });
  assert.strictEqual(resident(next, 'r-novice').skills['skill.electrical'].band, 'competent');
  assert.strictEqual(resident(next, 'r-expert').skills['skill.electrical'].band, 'expert');
  assert.strictEqual(next.events[0].type, 'skill-taught');
  assert.strictEqual(next.events[0].fromBand, 'novice');
  assert.strictEqual(next.events[0].toBand, 'competent');
  assert.strictEqual(next.events[0].tag, 'teach.electrical');
  assert.strictEqual(next.events[0].ticksConsumed, 8);
  assert.strictEqual(teaching.bandOf(baseState(), 'r-novice', 'skill.electrical'), 'novice');
});

test('teaching by tag works; untrained learner rises one band', () => {
  const teaching = rules();
  const state = baseState({
    residents: [
      { id: 'r-expert', skills: { 'skill.electrical': { band: 'expert' } } },
      { id: 'r-raw', skills: {} },
    ],
  });
  const next = teaching.teach(state, {
    teacherId: 'r-expert',
    learnerId: 'r-raw',
    tag: 'teach.electrical',
  });
  assert.strictEqual(resident(next, 'r-raw').skills['skill.electrical'].band, 'novice');
});

test('rejects teacher below band, learner at or above teacher, and wrong skill', () => {
  const teaching = rules();
  const weakTeacher = baseState({
    residents: [
      { id: 'r-proficient', skills: { 'skill.electrical': { band: 'proficient' } } },
      { id: 'r-novice', skills: { 'skill.electrical': { band: 'novice' } } },
    ],
  });
  assert.throws(
    () => teaching.teach(weakTeacher, {
      teacherId: 'r-proficient',
      learnerId: 'r-novice',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.TEACHER_BELOW_BAND,
  );

  const peers = baseState({
    residents: [
      { id: 'r-expert', skills: { 'skill.electrical': { band: 'expert' } } },
      { id: 'r-peer', skills: { 'skill.electrical': { band: 'expert' } } },
    ],
  });
  assert.throws(
    () => teaching.teach(peers, {
      teacherId: 'r-expert',
      learnerId: 'r-peer',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.LEARNER_NOT_BELOW_TEACHER,
  );

  const mismatch = baseState({
    residents: [
      { id: 'r-cook', skills: { 'skill.cooking': { band: 'expert' } } },
      { id: 'r-novice', skills: { 'skill.electrical': { band: 'novice' } } },
    ],
  });
  assert.throws(
    () => teaching.teach(mismatch, {
      teacherId: 'r-cook',
      learnerId: 'r-novice',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.WRONG_SKILL,
  );
});

test('rejects missing residents, same person, and locked teaching system', () => {
  const teaching = rules();
  assert.throws(
    () => teaching.teach(baseState(), {
      teacherId: 'nobody',
      learnerId: 'r-novice',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.UNKNOWN_RESIDENT,
  );
  assert.throws(
    () => teaching.teach(baseState(), {
      teacherId: 'r-expert',
      learnerId: 'r-expert',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.SAME_RESIDENT,
  );
  const gated = baseState({ unlockedSystems: [] });
  assert.throws(
    () => teaching.teach(gated, {
      teacherId: 'r-expert',
      learnerId: 'r-novice',
      skillId: 'skill.electrical',
    }),
    (error) => error instanceof TeachingError && error.code === ERROR_CODES.TEACHING_LOCKED,
  );
});

test('practical work is a discovery stub and does not raise proficiency', () => {
  const teaching = rules();
  assert.strictEqual(teaching.practicalWorkRaisesProficiency, false);
  const state = baseState();
  const next = teaching.practicalWork(state, {
    residentId: 'r-novice',
    skillId: 'skill.electrical',
  });
  assert.strictEqual(resident(next, 'r-novice').practicalWork['skill.electrical'], true);
  assert.strictEqual(resident(next, 'r-novice').skills['skill.electrical'].band, 'novice');
  assert.strictEqual(next.events[0].type, 'practical-work-noted');
  assert.strictEqual(next.events[0].raisesProficiency, false);
});

test('teaching sources stay free of kernel and host builtins', () => {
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
