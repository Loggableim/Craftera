'use strict';

/**
 * The Last 100 family / household stubs.
 * Household, child-link, and succession tags only. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  FamilyError,
  createFamilyRules,
} = require('../games/the-last-100/rules/families');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'families');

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
  return createFamilyRules();
}

test('families are not Slice A and do not apply to the kernel', () => {
  const families = rules();
  assert.strictEqual(families.notInSliceA, true);
  assert.strictEqual(families.includedInSliceA, false);
  assert.strictEqual(families.optionalSlice, true);
  assert.strictEqual(families.appliedToKernel, false);
  assert.strictEqual(families.explicitContent, false);
  assert.strictEqual(families.childLabor, false);
  assert.strictEqual(families.kernelLifecycle, false);
  assert.strictEqual(families.maxAdults, 2);
  assert.throws(
    () => createFamilyRules({ includedInSliceA: true }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('formHousehold and addChild emit link tags without kernel birth', () => {
  const families = rules();
  let census = families.formHousehold(families.createCensus(), {
    id: 'house.alpha',
    adultIds: ['res.a', 'res.b'],
  });
  assert.strictEqual(census.events[0].type, 'household-formed');
  assert.strictEqual(census.events[0].appliedToKernel, false);
  assert.ok(census.events[0].tags.includes('household.formed'));
  assert.ok(census.events[0].tags.includes('partnership.consensual'));

  const shown = families.householdOf(census, 'house.alpha');
  assert.deepStrictEqual(shown.adultIds, ['res.a', 'res.b']);
  assert.strictEqual(shown.appliedToKernel, false);

  census = families.addChild(census, {
    householdId: 'house.alpha',
    childId: 'res.c',
    parentIds: ['res.a', 'res.b'],
  });
  assert.strictEqual(census.events[0].type, 'child-linked');
  assert.strictEqual(census.events[0].childId, 'res.c');
  assert.deepStrictEqual(census.events[0].parentIds, ['res.a', 'res.b']);
  assert.ok(census.events[0].tags.includes('child-link'));
  assert.ok(census.events[0].tags.includes('caregiving'));
  assert.ok(census.events[0].tags.includes('lifecycle.give-birth'));
  assert.strictEqual(census.events[0].appliedToKernel, false);
  assert.deepStrictEqual(families.householdOf(census, 'house.alpha').childIds, ['res.c']);
});

test('succession preference tags stay off the kernel; errors are typed', () => {
  const families = rules();
  let census = families.formHousehold(families.createCensus(), {
    id: 'house.beta',
    adultIds: ['res.m', 'res.n'],
  });
  census = families.addChild(census, {
    householdId: 'house.beta',
    childId: 'res.kid',
    parentIds: ['res.m'],
  });
  assert.throws(
    () => families.successionOf(census, 'house.beta'),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.SUCCESSION_UNSET,
  );

  census = families.setSuccessionPreference(census, {
    householdId: 'house.beta',
    successorId: 'res.kid',
    role: 'bunker-lead',
  });
  assert.strictEqual(census.events[0].type, 'succession-preferred');
  assert.ok(census.events[0].tags.includes('succession.preferred'));
  assert.ok(census.events[0].tags.includes('lifecycle.succeed'));
  assert.strictEqual(census.events[0].appliedToKernel, false);

  const preferred = families.successionOf(census, 'house.beta');
  assert.strictEqual(preferred.successorId, 'res.kid');
  assert.strictEqual(preferred.role, 'bunker-lead');
  assert.strictEqual(preferred.appliedToKernel, false);

  assert.throws(
    () => families.formHousehold(census, { id: 'house.beta', adultIds: ['res.x'] }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.DUPLICATE_HOUSEHOLD,
  );
  assert.throws(
    () => families.formHousehold(families.createCensus(), { id: 'house.dup', adultIds: ['res.m', 'res.m'] }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.INVALID_ADULTS,
  );
  assert.throws(
    () => families.addChild(census, {
      householdId: 'house.beta',
      childId: 'res.other',
      parentIds: ['res.stranger'],
    }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.PARENT_NOT_IN_HOUSEHOLD,
  );
  assert.throws(
    () => families.setSuccessionPreference(census, {
      householdId: 'house.beta',
      successorId: 'res.stranger',
    }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.UNKNOWN_CHILD,
  );
  assert.throws(
    () => families.formHousehold(census, { id: 'house.taken', adultIds: ['res.m'] }),
    (error) => error instanceof FamilyError && error.code === ERROR_CODES.ALREADY_HOUSED,
  );
});

test('family sources stay free of kernel and host builtins', () => {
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
    assert.strictEqual(source.includes('giveBirth'), false, label);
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
