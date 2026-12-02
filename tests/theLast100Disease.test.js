'use strict';

/**
 * The Last 100 disease stubs.
 * Flag operations only. Not SEIR. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  CONTAGION,
  SEVERITY,
  DiseaseError,
  createDiseaseRules,
} = require('../games/the-last-100/rules/disease');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'disease');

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
  return createDiseaseRules();
}

function resident(ward, id) {
  return ward.residents.find((item) => item.id === id);
}

test('catalog is not Slice A and is not a SEIR model', () => {
  const disease = rules();
  assert.strictEqual(disease.notInSliceA, true);
  assert.strictEqual(disease.includedInSliceA, false);
  assert.strictEqual(disease.seirModel, false);
  assert.strictEqual(disease.clinicalRealism, false);
  assert.deepStrictEqual(disease.diseaseIds, [
    'disease.dust-cough',
    'disease.pump-fever',
    'disease.deep-chill',
  ]);
  assert.deepStrictEqual(CONTAGION.slice(), ['contact', 'shared-room', 'crowding']);
  assert.deepStrictEqual(SEVERITY.slice(), ['mild', 'moderate', 'severe']);

  const fever = disease.diseaseOf('disease.pump-fever');
  assert.strictEqual(fever.contagion, 'shared-room');
  assert.strictEqual(fever.severity, 'moderate');
  assert.strictEqual(fever.epidemicRatio, 0.3);

  assert.throws(
    () => createDiseaseRules({ includedInSliceA: true }),
    (error) => error instanceof DiseaseError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('expose, infect, recover, and quarantine are plain resident flags', () => {
  const disease = rules();
  let ward = disease.createWard({
    residents: [{ id: 'r-a' }, { id: 'r-b' }],
  });
  ward = disease.expose(ward, { residentId: 'r-a', diseaseId: 'disease.dust-cough' });
  assert.strictEqual(resident(ward, 'r-a').exposed, true);
  assert.strictEqual(resident(ward, 'r-a').infected, false);
  assert.strictEqual(resident(ward, 'r-a').diseaseId, 'disease.dust-cough');

  ward = disease.infect(ward, { residentId: 'r-a', diseaseId: 'disease.dust-cough' });
  assert.strictEqual(resident(ward, 'r-a').infected, true);
  assert.throws(
    () => disease.infect(ward, { residentId: 'r-a', diseaseId: 'disease.dust-cough' }),
    (error) => error instanceof DiseaseError && error.code === ERROR_CODES.ALREADY_INFECTED,
  );

  ward = disease.quarantine(ward, { residentId: 'r-a' });
  assert.strictEqual(resident(ward, 'r-a').quarantined, true);
  ward = disease.recover(ward, { residentId: 'r-a' });
  assert.strictEqual(resident(ward, 'r-a').infected, false);
  assert.strictEqual(resident(ward, 'r-a').recovered, true);
  assert.strictEqual(resident(ward, 'r-a').quarantined, true);

  ward = disease.releaseQuarantine(ward, { residentId: 'r-a' });
  assert.strictEqual(resident(ward, 'r-a').quarantined, false);

  assert.throws(
    () => disease.infect(ward, { residentId: 'r-a', diseaseId: 'disease.dust-cough' }),
    (error) => error instanceof DiseaseError && error.code === ERROR_CODES.ALREADY_RECOVERED,
  );
  assert.throws(
    () => disease.infect(ward, { residentId: 'r-missing', diseaseId: 'disease.dust-cough' }),
    (error) => error instanceof DiseaseError && error.code === ERROR_CODES.UNKNOWN_RESIDENT,
  );
  assert.throws(
    () => disease.infect(ward, { residentId: 'r-b', diseaseId: 'disease.plague' }),
    (error) => error instanceof DiseaseError && error.code === ERROR_CODES.UNKNOWN_DISEASE,
  );
});

test('epidemicThreshold compares infected ratio without claiming SEIR', () => {
  const disease = rules();
  let ward = disease.createWard({
    residents: [{ id: 'r-1' }, { id: 'r-2' }, { id: 'r-3' }],
  });
  const quiet = disease.epidemicThreshold(ward, { diseaseId: 'disease.pump-fever' });
  assert.strictEqual(quiet.epidemic, false);
  assert.strictEqual(quiet.infected, 0);
  assert.strictEqual(quiet.seirModel, false);
  assert.strictEqual(quiet.threshold, 0.3);

  ward = disease.infect(ward, { residentId: 'r-1', diseaseId: 'disease.pump-fever' });
  const one = disease.epidemicThreshold(ward, { diseaseId: 'disease.pump-fever' });
  assert.strictEqual(one.epidemic, true);
  assert.strictEqual(one.infected, 1);
  assert.strictEqual(one.ratio, 1 / 3);

  const strict = disease.epidemicThreshold(ward, { threshold: 0.5 });
  assert.strictEqual(strict.epidemic, false);
});

test('disease sources stay free of kernel and host builtins', () => {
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
    assert.match(source, /seirModel: false/);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
