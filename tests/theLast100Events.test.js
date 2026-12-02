'use strict';

/**
 * The Last 100 random-event table stubs.
 * Seeded draw. Tags only. No kernel. No narrative AI.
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
  assert.ok(events.eventIds.includes('event.pipe-burst'));
  assert.ok(events.eventIds.includes('event.raid-warning'));
  assert.ok(events.eventIds.includes('event.morale-dip'));
  assert.ok(events.eventIds.includes('event.scrap-find'));
  assert.strictEqual(events.eventOf('event.pipe-burst').severity, 'severe');
  assert.ok(events.eventOf('event.scrap-find').effects.includes('scrap-gain'));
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

test('schedule, resolve, and dismiss keep tags off the kernel', () => {
  const events = createEventRules();
  let journal = events.createJournal({ seed: 'run-beta' });
  journal = events.schedule(journal, 'event.raid-warning');
  assert.strictEqual(journal.pending[0].eventId, 'event.raid-warning');
  journal = events.resolve(journal, 'event.raid-warning');
  assert.deepStrictEqual(journal.pending, []);
  assert.strictEqual(journal.resolved[0].eventId, 'event.raid-warning');
  assert.ok(journal.resolved[0].effects.includes('defense-alert'));
  assert.strictEqual(journal.resolved[0].appliedToKernel, false);

  journal = events.schedule(journal, 'event.morale-dip');
  journal = events.dismiss(journal, journal.pending[0].occurrenceId);
  assert.strictEqual(journal.dismissed[0].eventId, 'event.morale-dip');
  assert.strictEqual(journal.dismissed[0].appliedToKernel, false);

  assert.throws(
    () => events.schedule(journal, 'event.missing'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.UNKNOWN_EVENT,
  );
  assert.throws(
    () => events.resolve(journal, 'event.morale-dip'),
    (error) => error instanceof EventError && error.code === ERROR_CODES.EVENT_NOT_PENDING,
  );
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
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
