'use strict';

/**
 * The Last 100 logistics / hauling stubs.
 * Queue, assign, complete tags only. No kernel stock moves.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  LogisticsError,
  createLogisticsRules,
} = require('../games/the-last-100/rules/logistics');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'logistics');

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
  return createLogisticsRules();
}

test('logistics is not Slice A and does not move stocks', () => {
  const logistics = rules();
  assert.strictEqual(logistics.notInSliceA, true);
  assert.strictEqual(logistics.includedInSliceA, false);
  assert.strictEqual(logistics.optionalSlice, true);
  assert.strictEqual(logistics.appliedToKernel, false);
  assert.strictEqual(logistics.stocksMovedHere, false);
  assert.deepStrictEqual(logistics.statuses, ['queued', 'assigned', 'complete']);
  assert.throws(
    () => createLogisticsRules({ includedInSliceA: true }),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('enqueue, assign, and complete emit haul tags without kernel transfers', () => {
  const logistics = rules();
  let board = logistics.enqueueHaul(logistics.createJobBoard(), {
    from: 'room.storage',
    to: 'room.hydroponics',
    resource: 'water',
    amount: 4,
  });
  assert.strictEqual(board.events[0].type, 'haul-queued');
  assert.strictEqual(board.events[0].jobId, 'haul.1');
  assert.ok(board.events[0].tags.includes('haul.queued'));
  assert.strictEqual(board.events[0].appliedToKernel, false);
  assert.strictEqual(logistics.jobOf(board, 'haul.1').status, 'queued');

  board = logistics.assignHauler(board, { jobId: 'haul.1', haulerId: 'res.porter' });
  assert.strictEqual(board.events[0].type, 'haul-assigned');
  assert.ok(board.events[0].tags.includes('haul.assigned'));
  assert.strictEqual(logistics.jobOf(board, 'haul.1').haulerId, 'res.porter');
  assert.strictEqual(logistics.jobOf(board, 'haul.1').appliedToKernel, false);

  board = logistics.completeHaul(board, 'haul.1');
  assert.strictEqual(board.events[0].type, 'haul-completed');
  assert.strictEqual(board.events[0].from, 'room.storage');
  assert.strictEqual(board.events[0].to, 'room.hydroponics');
  assert.strictEqual(board.events[0].resource, 'water');
  assert.strictEqual(board.events[0].amount, 4);
  assert.ok(board.events[0].tags.includes('haul.complete'));
  assert.ok(board.events[0].tags.includes('stock-moved'));
  assert.ok(board.events[0].tags.includes('resource.water'));
  assert.strictEqual(board.events[0].appliedToKernel, false);
  assert.strictEqual(logistics.jobOf(board, 'haul.1').status, 'complete');
});

test('typed errors reject bad hauls, busy haulers, and skip-complete', () => {
  const logistics = rules();
  const empty = logistics.createJobBoard();
  assert.throws(
    () => logistics.enqueueHaul(empty, {
      from: 'room.storage',
      to: 'room.storage',
      resource: 'food',
      amount: 1,
    }),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.INVALID_HAUL,
  );
  assert.throws(
    () => logistics.enqueueHaul(empty, {
      from: 'room.storage',
      to: 'room.canteen',
      resource: 'food',
      amount: 0,
    }),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.INVALID_AMOUNT,
  );

  let board = logistics.enqueueHaul(empty, {
    from: 'room.storage',
    to: 'room.canteen',
    resource: 'food',
    amount: 2,
  });
  assert.throws(
    () => logistics.completeHaul(board, 'haul.1'),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.NOT_ASSIGNED,
  );
  board = logistics.assignHauler(board, { jobId: 'haul.1', haulerId: 'res.a' });
  board = logistics.enqueueHaul(board, {
    from: 'room.storage',
    to: 'room.clinic',
    resource: 'medicine',
    amount: 1,
  });
  assert.throws(
    () => logistics.assignHauler(board, { jobId: 'haul.2', haulerId: 'res.a' }),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.HAULER_BUSY,
  );
  assert.throws(
    () => logistics.assignHauler(board, { jobId: 'haul.1', haulerId: 'res.b' }),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.ALREADY_ASSIGNED,
  );
  board = logistics.completeHaul(board, 'haul.1');
  assert.throws(
    () => logistics.completeHaul(board, 'haul.1'),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.ALREADY_COMPLETE,
  );
  assert.throws(
    () => logistics.jobOf(board, 'haul.missing'),
    (error) => error instanceof LogisticsError && error.code === ERROR_CODES.UNKNOWN_JOB,
  );
});

test('logistics sources stay free of kernel and host builtins', () => {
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
