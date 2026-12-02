'use strict';

/**
 * The Last 100 random-event rules.
 * Seeded draw, consequential choices, delayed tags. No kernel. No narrative AI.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  EventError,
  createEventRules,
} = require('../games/the-last-100/rules/events');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'events');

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

test('event catalog is not Slice A and is not a narrative generator', () => {
  const events = createEventRules();
  assert.strictEqual(events.notInSliceA, true);
  assert.strictEqual(events.includedInSliceA, false);
  assert.strictEqual(events.optionalSlice, true);
  assert.strictEqual(events.appliedToKernel, false);
  assert.strictEqual(events.narrativeAi, false);
  assert.strictEqual(events.consequentialChoices, true);
  assert.ok(events.eventIds.includes('event.pipe-burst'));
  assert.ok(events.eventIds.includes('event.raid-warning'));
  assert.ok(events.eventIds.includes('event.morale-dip'));
  assert.ok(events.eventIds.includes('event.scrap-find'));
  assert.ok(events.eventIds.includes('event.refugee-at-door'));
  assert.strictEqual(events.eventOf('event.pipe-burst').severity, 'severe');
  assert.ok(events.eventOf('event.scrap-find').effects.includes('scrap-gain'));
  assert.ok(events.eventOf('event.raid-warning').choices.length >= 2);
  assert.throws(
    () => createEventRules({ includedInSliceA: true }),
    (error) => error instanceof EventError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('draw is deterministic for the same seed and accepts an injected rng', () => {
  const events = createEventRules();
  const first = events.draw(events.createJournal({ seed: 'run-alpha' }));
  const second = events.draw(events.createJournal({ seed: 'run-alpha' }));
  assert.strictEqual(first.pending[0].eventId, second.pending[0].eventId);
  assert.strictEqual(first.events[0].type, 'event-drawn');
  assert.strictEqual(first.events[0].appliedToKernel, false);
  assert.ok(Array.isArray(first.events[0].choices));
  assert.ok(first.events[0].choices.length >= 1);

  const againA = events.draw(first);
  const againB = events.draw(second);
  assert.strictEqual(againA.pending[1].eventId, againB.pending[1].eventId);

  const injected = events.draw(events.createJournal({ seed: null }), () => 0);
  assert.strictEqual(injected.pending[0].eventId, 'event.pipe-burst');
  assert.throws(
    () => events.draw(events.createJournal()),
    (error) => error instanceof EventError && error.code === ERROR_CODES.INVALID_SEED,
  );
  assert.throws(
    () => events.draw(events.createJournal({ seed: 'x' }), () => 1),
    (error) => error instanceof EventError && error.code === ERROR_CODES.INVALID_RNG,
  );
});

test('choices set flags and delayed consequences that fire on advanceDay', () => {
  const events = createEventRules();
  let journal = events.createJournal({ seed: 'run-beta', morale: 50, attraction: 0 });
  journal = events.schedule(journal, 'event.refugee-at-door');
  assert.strictEqual(journal.pending[0].eventId, 'event.refugee-at-door');

  assert.throws(
    () => events.resolve(journal, 'event.refugee-at-door'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.CHOICE_REQUIRED,
  );

  const admitted = events.resolveChoice(journal, 'event.refugee-at-door', 'admit');
  assert.deepStrictEqual(admitted.pending, []);
  assert.strictEqual(admitted.resolved[0].choiceId, 'admit');
  assert.strictEqual(admitted.flags['flag.admitted-unknowns'], true);
  assert.ok(admitted.attraction > journal.attraction);
  assert.ok(admitted.pendingConsequences.length >= 1);
  assert.strictEqual(admitted.events[0].type, 'event-choice-resolved');
  assert.strictEqual(admitted.appliedToKernel, undefined);
  assert.strictEqual(admitted.resolved[0].appliedToKernel, false);

  const later = events.advanceDay(admitted, 4);
  assert.strictEqual(later.day, 4);
  assert.strictEqual(later.events[0].type, 'event-day-advanced');
  assert.ok(later.events[0].fired.length >= 1);
  assert.ok(later.events[0].fired[0].tags.includes('loyalty-reveal-risk'));
  assert.strictEqual(later.flags['flag.probation-ended'], true);
  assert.ok(later.attraction >= admitted.attraction);

  const turned = events.resolveChoice(
    events.schedule(events.createJournal({ seed: 'turn' }), 'event.refugee-at-door'),
    'event.refugee-at-door',
    'turn-away',
  );
  assert.strictEqual(turned.flags['flag.closed-hatch'], true);
  assert.ok(turned.morale < 50);

  journal = events.schedule(events.createJournal({ seed: 'raid' }), 'event.raid-warning');
  journal = events.resolveChoice(journal, 'event.raid-warning', 'deterrent');
  assert.strictEqual(journal.flags['flag.showed-teeth'], true);
  assert.ok(journal.resolved[0].effects.includes('ammunition-spend'));

  journal = events.schedule(events.createJournal({ seed: 'dip' }), 'event.morale-dip');
  journal = events.dismiss(journal, journal.pending[0].occurrenceId);
  assert.strictEqual(journal.dismissed[0].eventId, 'event.morale-dip');
  assert.strictEqual(journal.dismissed[0].appliedToKernel, false);

  assert.throws(
    () => events.schedule(journal, 'event.missing'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.UNKNOWN_EVENT,
  );
  assert.throws(
    () => events.resolveChoice(journal, 'event.morale-dip', 'feast'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.EVENT_NOT_PENDING,
  );
});

test('edge cases: unknown choice, double resolve, empty advanceDay keep journal intact', () => {
  const events = createEventRules();
  let journal = events.schedule(events.createJournal({ seed: 'edge' }), 'event.refugee-at-door');

  assert.throws(
    () => events.resolveChoice(events.createJournal({ seed: 'edge' }), 'event.refugee-at-door', 'admit'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.EVENT_NOT_PENDING,
  );

  assert.throws(
    () => events.resolveChoice(journal, 'event.refugee-at-door', 'not-a-choice'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.UNKNOWN_CHOICE,
  );
  assert.strictEqual(journal.pending.length, 1);
  assert.strictEqual(journal.resolved.length, 0);

  journal = events.resolveChoice(journal, 'event.refugee-at-door', 'admit');
  assert.throws(
    () => events.resolveChoice(journal, 'event.refugee-at-door', 'admit'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.EVENT_NOT_PENDING,
  );

  const empty = events.advanceDay(events.createJournal({ seed: 'edge-day' }), 2);
  assert.strictEqual(empty.day, 2);
  assert.deepStrictEqual(empty.events[0].fired, []);
  assert.strictEqual(empty.events[0].appliedToKernel, false);
  assert.strictEqual(empty.pendingConsequences.length, 0);

  // Duplicate pending eventIds resolve FIFO by eventId (first occurrence).
  let stacked = events.schedule(events.createJournal({ seed: 'stack' }), 'event.morale-dip');
  stacked = events.schedule(stacked, 'event.morale-dip');
  assert.strictEqual(stacked.pending.length, 2);
  const firstId = stacked.pending[0].occurrenceId;
  const choiceId = events.eventOf('event.morale-dip').choices[0].id;
  stacked = events.resolveChoice(stacked, 'event.morale-dip', choiceId);
  assert.strictEqual(stacked.resolved[0].occurrenceId, firstId);
  assert.strictEqual(stacked.pending.length, 1);
});

test('event sources stay free of kernel and host builtins', () => {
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
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'games', 'the-last-100', 'design', 'EVENTS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
