'use strict';

/**
 * The Last 100 Slice B refugee admit-preview rules.
 * Hidden intent before the choice. No kernel. Not in Slice A.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const table = require('../games/the-last-100/content/refugees.json');
const {
  ERROR_CODES,
  SLICE,
  FORBIDDEN_PREVIEW_KEYS,
  RefugeeError,
  createRefugeeRules,
} = require('../games/the-last-100/rules/refugees');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'refugees');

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
  return createRefugeeRules(table);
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

function arrival(desk, id) {
  return desk.arrivals.find((item) => item.id === id);
}

test('pack is Slice B only and the factory refuses a Slice A bind', () => {
  assert.strictEqual(table.slice, 'B');
  assert.strictEqual(table.includedInSliceA, false);
  assert.strictEqual(table.hiddenIntentRolledBeforeDecision, true);
  assert.strictEqual(table.preview.interviewSentencesMax, 2);
  assert.strictEqual(table.preview.medicalCheckScope, 'health-only');
  assert.strictEqual(table.preview.suspicionMeter, false);

  const refugees = rules();
  assert.strictEqual(SLICE, 'B');
  assert.strictEqual(refugees.slice, 'B');
  assert.strictEqual(refugees.sliceBOnly, true);
  assert.strictEqual(refugees.includedInSliceA, false);
  assert.strictEqual(refugees.suspicionMeter, false);
  assert.strictEqual(refugees.interviewSentencesMax, 2);
  assert.strictEqual(refugees.medicalCheckScope, 'health-only');
  assert.strictEqual(refugees.refugeeStatusDoesNotImplyHostility, true);

  assert.throws(
    () => createRefugeeRules({ ...table, includedInSliceA: true }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
  assert.throws(
    () => createRefugeeRules({ ...table, preview: { ...table.preview, suspicionMeter: true } }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.SUSPICION_FORBIDDEN,
  );
});

test('hidden intent is rolled before admit or deny and cannot be passed in', () => {
  const refugees = rules();
  const rng = scripted([0, 0, 1]);
  let desk = refugees.createDesk();
  desk = refugees.arrive(desk, { id: 'ref-1', rng });
  assert.strictEqual(refugees.intentOf(desk, 'ref-1'), 'intent.survivor');
  assert.strictEqual(arrival(desk, 'ref-1').decision, null);
  assert.strictEqual(arrival(desk, 'ref-1').hostile, false);

  assert.throws(
    () => refugees.arrive(refugees.createDesk(), {
      id: 'ref-forced',
      seed: 1,
      intentId: 'intent.saboteur',
    }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.INTENT_LOCKED,
  );

  const sameA = refugees.arrive(refugees.createDesk(), { id: 'ref-seed', seed: 42 });
  const sameB = refugees.arrive(refugees.createDesk(), { id: 'ref-seed', seed: 42 });
  assert.strictEqual(refugees.intentOf(sameA, 'ref-seed'), refugees.intentOf(sameB, 'ref-seed'));
});

test('preview is two sentences plus health-only medical and never raw intent', () => {
  const refugees = rules();
  const desk = refugees.arrive(refugees.createDesk(), {
    id: 'ref-preview',
    rng: scripted([90, 0, 1]),
    health: { band: 'injured' },
  });
  assert.strictEqual(refugees.intentOf(desk, 'ref-preview'), 'intent.saboteur');

  const shown = refugees.preview(desk, 'ref-preview');
  assert.deepStrictEqual(Object.keys(shown).sort(), ['interviewSentences', 'medical']);
  assert.ok(shown.interviewSentences.length >= 1);
  assert.ok(shown.interviewSentences.length <= 2);
  for (const sentence of shown.interviewSentences) {
    assert.deepStrictEqual(Object.keys(sentence).sort(), ['id', 'text']);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(sentence, 'false'), false);
  }
  assert.strictEqual(shown.medical.scope, 'health-only');
  assert.deepStrictEqual(shown.medical.health, { band: 'injured' });
  assert.deepStrictEqual(Object.keys(shown.medical).sort(), ['health', 'scope']);

  const encoded = JSON.stringify(shown);
  for (const key of FORBIDDEN_PREVIEW_KEYS) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(shown, key), false, key);
    assert.strictEqual(encoded.includes(key), false, key);
  }
  assert.strictEqual(encoded.includes('intent.saboteur'), false);
  assert.strictEqual(encoded.includes('suspicion'), false);

  assert.throws(
    () => refugees.arrive(refugees.createDesk(), {
      id: 'ref-bad-med',
      seed: 1,
      health: { band: 'stable', suspicion: 3 },
    }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.MEDICAL_SCOPE,
  );
});

test('a saboteur can pass the preview and still be admitted', () => {
  const refugees = rules();
  let desk = refugees.arrive(refugees.createDesk(), {
    id: 'ref-spy',
    rng: scripted([90, 0, 1]),
  });
  assert.strictEqual(arrival(desk, 'ref-spy').canSabotage, true);
  const shown = refugees.preview(desk, 'ref-spy');
  assert.strictEqual(shown.interviewSentences.length, 2);
  assert.ok(shown.interviewSentences.every((sentence) => typeof sentence.text === 'string'));

  desk = refugees.admit(desk, { arrivalId: 'ref-spy' });
  assert.strictEqual(arrival(desk, 'ref-spy').decision, 'admitted');
  assert.strictEqual(arrival(desk, 'ref-spy').intentId, 'intent.saboteur');
  assert.strictEqual(desk.events[0].type, 'refugee-admitted');
});

test('deny and admit are one-shot; intent cannot be rewritten at the door', () => {
  const refugees = rules();
  let desk = refugees.arrive(refugees.createDesk(), { id: 'ref-deny', seed: 7 });
  desk = refugees.deny(desk, { arrivalId: 'ref-deny' });
  assert.strictEqual(arrival(desk, 'ref-deny').decision, 'denied');
  assert.throws(
    () => refugees.admit(desk, { arrivalId: 'ref-deny' }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.ALREADY_DECIDED,
  );
  assert.throws(
    () => refugees.admit(desk, { arrivalId: 'ref-deny', intentId: 'intent.saboteur' }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.ALREADY_DECIDED,
  );

  let open = refugees.arrive(refugees.createDesk(), { id: 'ref-open', seed: 3 });
  assert.throws(
    () => refugees.admit(open, { arrivalId: 'ref-open', intentId: 'intent.spy' }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.INTENT_LOCKED,
  );
  open = refugees.admit(open, { arrivalId: 'ref-open' });
  assert.strictEqual(arrival(open, 'ref-open').decision, 'admitted');
});

test('after sabotage the journal quotes a false interview sentence', () => {
  const refugees = rules();
  let desk = refugees.arrive(refugees.createDesk(), {
    id: 'ref-bomb',
    rng: scripted([90, 0, 1]),
  });
  const quoted = refugees.falseSentenceQuote(desk, 'ref-bomb');
  assert.strictEqual(quoted.source, 'interview');
  assert.ok(quoted.quote.length > 0);
  assert.ok(arrival(desk, 'ref-bomb').interview.sentences.some((sentence) => (
    sentence.false === true && sentence.text === quoted.quote
  )));

  assert.throws(
    () => refugees.recordSabotage(desk, { arrivalId: 'ref-bomb' }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.NOT_ADMITTED,
  );

  desk = refugees.admit(desk, { arrivalId: 'ref-bomb' });
  desk = refugees.recordSabotage(desk, { arrivalId: 'ref-bomb' });
  assert.strictEqual(arrival(desk, 'ref-bomb').sabotaged, true);
  assert.strictEqual(desk.events[0].type, 'sabotage-journal');
  assert.strictEqual(desk.events[0].quote, quoted.quote);
  assert.strictEqual(desk.events[0].sentenceId, quoted.sentenceId);

  const survivor = refugees.arrive(refugees.createDesk(), {
    id: 'ref-true',
    rng: scripted([0, 0, 1]),
  });
  assert.strictEqual(refugees.intentOf(survivor, 'ref-true'), 'intent.survivor');
  assert.throws(
    () => refugees.falseSentenceQuote(survivor, 'ref-true'),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.NO_FALSE_SENTENCE,
  );
  const admitted = refugees.admit(survivor, { arrivalId: 'ref-true' });
  assert.throws(
    () => refugees.recordSabotage(admitted, { arrivalId: 'ref-true' }),
    (error) => error instanceof RefugeeError && error.code === ERROR_CODES.CANNOT_SABOTAGE,
  );
});

test('refugee sources stay free of kernel and host builtins', () => {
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
