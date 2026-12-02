'use strict';

/**
 * The Last 100 government / laws / decrees stubs.
 * Effect tags and detain/release flags only. No kernel. No politics UI.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  GovernmentError,
  createGovernmentRules,
} = require('../games/the-last-100/rules/government');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'government');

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

test('government stubs are not Slice A and not a justice or politics sim', () => {
  const gov = createGovernmentRules();
  assert.strictEqual(gov.notInSliceA, true);
  assert.strictEqual(gov.includedInSliceA, false);
  assert.strictEqual(gov.justiceSim, false);
  assert.strictEqual(gov.politicsUi, false);
  assert.strictEqual(gov.forcedLaborAdvantage, false);
  assert.ok(gov.decreeIds.includes('decree.curfew'));
  assert.ok(gov.decreeIds.includes('decree.rationing'));
  assert.ok(gov.decreeIds.includes('decree.quarantine-order'));
  assert.ok(gov.decreeOf('decree.curfew').effects.includes('movement-limit'));
  assert.ok(gov.decreeOf('decree.rationing').effects.includes('food-limit'));
  assert.throws(
    () => createGovernmentRules({ includedInSliceA: true }),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('enact and repeal reject unknown, duplicate, and conflicting decrees', () => {
  const gov = createGovernmentRules();
  let ledger = gov.createLedger();
  ledger = gov.enact(ledger, 'decree.curfew');
  assert.deepStrictEqual(ledger.decrees, ['decree.curfew']);
  assert.strictEqual(ledger.events[0].type, 'decree-enacted');

  assert.throws(
    () => gov.enact(ledger, 'decree.curfew'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.DECREE_ACTIVE,
  );
  assert.throws(
    () => gov.enact(ledger, 'decree.open-admission-day'),
    (error) => error instanceof GovernmentError
      && error.code === ERROR_CODES.DECREE_CONFLICT
      && error.details.conflictsWith === 'decree.curfew',
  );
  assert.throws(
    () => gov.enact(ledger, 'decree.missing'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.UNKNOWN_DECREE,
  );

  ledger = gov.repeal(ledger, 'decree.curfew');
  assert.deepStrictEqual(ledger.decrees, []);
  ledger = gov.enact(ledger, 'decree.open-admission-day');
  assert.deepStrictEqual(ledger.decrees, ['decree.open-admission-day']);
  assert.throws(
    () => gov.repeal(ledger, 'decree.curfew'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.DECREE_INACTIVE,
  );
});

test('detain and release are legal-status flags, not a justice sim', () => {
  const gov = createGovernmentRules();
  let ledger = gov.createLedger({
    residents: [{ id: 'res.a' }, { id: 'res.b', legalStatus: 'free' }],
  });
  assert.strictEqual(ledger.residents[0].legalStatus, 'free');

  ledger = gov.detain(ledger, 'res.a');
  assert.strictEqual(ledger.residents[0].legalStatus, 'prisoner');
  assert.strictEqual(ledger.residents[1].legalStatus, 'free');
  assert.throws(
    () => gov.detain(ledger, 'res.a'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.ALREADY_PRISONER,
  );

  ledger = gov.release(ledger, 'res.a');
  assert.strictEqual(ledger.residents[0].legalStatus, 'free');
  assert.throws(
    () => gov.release(ledger, 'res.a'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.NOT_PRISONER,
  );
  assert.throws(
    () => gov.detain(ledger, 'res.missing'),
    (error) => error instanceof GovernmentError && error.code === ERROR_CODES.UNKNOWN_RESIDENT,
  );
});

test('government sources stay free of kernel and host builtins', () => {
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
