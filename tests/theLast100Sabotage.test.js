'use strict';

/**
 * The Last 100 sabotage plot stubs.
 * Delay then tag-only resolve. Compose quotes at the call site. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const refugeesTable = require('../games/the-last-100/content/refugees.json');
const { createRefugeeRules } = require('../games/the-last-100/rules/refugees');
const {
  ERROR_CODES,
  SabotageError,
  createSabotageRules,
} = require('../games/the-last-100/rules/sabotage');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'sabotage');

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
  return createSabotageRules();
}

function scripted(values) {
  let index = 0;
  return {
    nextUint32() {
      if (index >= values.length) {
        const error = new Error('scripted rng exhausted');
        error.name = 'HarnessError';
        throw error;
      }
      const value = values[index];
      index += 1;
      return value;
    },
  };
}

test('sabotage is Slice B+ and is not Slice A', () => {
  const sabotage = rules();
  assert.strictEqual(sabotage.notInSliceA, true);
  assert.strictEqual(sabotage.includedInSliceA, false);
  assert.strictEqual(sabotage.optionalSlice, true);
  assert.strictEqual(sabotage.appliedToKernel, false);
  assert.strictEqual(sabotage.sliceBPlus, true);
  assert.strictEqual(sabotage.ticksPerDay, 24);
  assert.strictEqual(sabotage.tickDurationHours, 1);
  assert.strictEqual(sabotage.delayTicks, 24);
  assert.deepStrictEqual(sabotage.targetKinds, ['edge', 'room']);
  assert.throws(
    () => createSabotageRules({ includedInSliceA: true }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('an admitted saboteur schedules after a delay then resolves edge or room tags', () => {
  const sabotage = rules();
  let plot = sabotage.createPlot();
  plot = sabotage.scheduleAttempt(plot, {
    arrivalId: 'ref-bomb',
    admitted: true,
    canSabotage: true,
    delayTicks: 24,
    target: { kind: 'edge', id: 'edge.power.main', network: 'power' },
  });
  assert.strictEqual(plot.pending[0].attemptId, 'attempt.1');
  assert.strictEqual(plot.pending[0].readyTick, 24);
  assert.strictEqual(plot.events[0].type, 'sabotage-scheduled');
  assert.strictEqual(plot.events[0].appliedToKernel, false);

  assert.throws(
    () => sabotage.resolveAttempt(plot, 'attempt.1'),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.ATTEMPT_NOT_READY,
  );

  plot = sabotage.advancePlot(plot, { ticks: 23 });
  assert.throws(
    () => sabotage.resolveAttempt(plot, 'attempt.1'),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.ATTEMPT_NOT_READY,
  );

  plot = sabotage.advancePlot(plot, { ticks: 1 });
  plot = sabotage.resolveAttempt(plot, 'attempt.1');
  assert.strictEqual(plot.pending.length, 0);
  assert.strictEqual(plot.resolved[0].appliedToKernel, false);
  assert.strictEqual(plot.resolved[0].target.kind, 'edge');
  assert.strictEqual(plot.resolved[0].target.id, 'edge.power.main');
  assert.strictEqual(plot.resolved[0].target.network, 'power');
  assert.deepStrictEqual(plot.resolved[0].effects, ['infrastructure-fault', 'edge-broken']);
  assert.strictEqual(plot.events[0].type, 'sabotage-resolved');
  assert.strictEqual(plot.events[0].appliedToKernel, false);

  plot = sabotage.scheduleAttempt(plot, {
    arrivalId: 'ref-other',
    admitted: true,
    canSabotage: true,
    target: { kind: 'room', id: 'room.ventilation' },
  });
  plot = sabotage.advancePlot(plot, { ticks: 24 });
  plot = sabotage.resolveAttempt(plot, 'attempt.2');
  assert.deepStrictEqual(plot.resolved[1].effects, ['infrastructure-fault', 'room-fault']);
  assert.strictEqual(plot.resolved[1].target.kind, 'room');
});

test('call site composes refugee falseSentenceQuote; clear errors otherwise', () => {
  const refugees = createRefugeeRules(refugeesTable);
  const sabotage = rules();
  let desk = refugees.arrive(refugees.createDesk(), {
    id: 'ref-bomb',
    rng: scripted([90, 0, 1]),
  });
  desk = refugees.admit(desk, { arrivalId: 'ref-bomb' });
  const quoted = refugees.falseSentenceQuote(desk, 'ref-bomb');
  assert.strictEqual(quoted.source, 'interview');

  let plot = sabotage.scheduleAttempt(sabotage.createPlot(), {
    arrivalId: 'ref-bomb',
    admitted: true,
    canSabotage: true,
    delayTicks: 8,
    target: { kind: 'edge', id: 'edge.air.vent' },
    quote: quoted,
  });
  plot = sabotage.advancePlot(plot, { ticks: 8 });
  plot = sabotage.resolveAttempt(plot, 'attempt.1');
  assert.strictEqual(plot.resolved[0].quote.quote, quoted.quote);
  assert.strictEqual(plot.resolved[0].quote.sentenceId, quoted.sentenceId);
  assert.strictEqual(plot.resolved[0].quote.source, 'interview');
  assert.strictEqual(plot.resolved[0].appliedToKernel, false);

  assert.throws(
    () => sabotage.scheduleAttempt(sabotage.createPlot(), {
      arrivalId: 'ref-denied',
      admitted: false,
      canSabotage: true,
      target: { kind: 'edge', id: 'edge.x' },
    }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.NOT_ADMITTED,
  );
  assert.throws(
    () => sabotage.scheduleAttempt(sabotage.createPlot(), {
      arrivalId: 'ref-true',
      admitted: true,
      canSabotage: false,
      target: { kind: 'room', id: 'room.clinic' },
    }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.CANNOT_SABOTAGE,
  );
  assert.throws(
    () => sabotage.scheduleAttempt(sabotage.createPlot(), {
      arrivalId: 'ref-bomb',
      admitted: true,
      canSabotage: true,
      delayTicks: 0,
      target: { kind: 'edge', id: 'edge.x' },
    }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.INVALID_DELAY,
  );
  assert.throws(
    () => sabotage.scheduleAttempt(sabotage.createPlot(), {
      arrivalId: 'ref-bomb',
      admitted: true,
      canSabotage: true,
      target: { kind: 'turret', id: 'td.1' },
    }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.INVALID_TARGET,
  );
  assert.throws(
    () => sabotage.resolveAttempt(sabotage.createPlot(), 'attempt.missing'),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.UNKNOWN_ATTEMPT,
  );
  assert.throws(
    () => sabotage.advancePlot(sabotage.createPlot(), { ticks: 0 }),
    (error) => error instanceof SabotageError && error.code === ERROR_CODES.INVALID_TICKS,
  );
});

test('sabotage sources stay free of kernel, refugees, and host builtins', () => {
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
    assert.strictEqual(source.includes("require('./refugees')"), false, label);
    assert.strictEqual(source.includes("require('../refugees')"), false, label);
    assert.strictEqual(source.includes("require('./infrastructure')"), false, label);
    assert.strictEqual(source.includes("require('../infrastructure')"), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
