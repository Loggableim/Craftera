'use strict';

/**
 * The Last 100 Slice B clan trade offers.
 * Honesty before accept. No kernel. Not in Slice A.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const resources = require('../games/the-last-100/content/resources.json');
const recipes = require('../games/the-last-100/content/recipes.json');
const { createGoldRules } = require('../games/the-last-100/rules/gold');
const {
  ERROR_CODES,
  SLICE,
  FORBIDDEN_PREVIEW_KEYS,
  DEFAULT_TABLE,
  TradeError,
  createTradeRules,
} = require('../games/the-last-100/rules/trade');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'trade');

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
  return createTradeRules(DEFAULT_TABLE);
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

function offer(desk, id) {
  return desk.offers.find((item) => item.id === id);
}

test('pack flags are Slice B only and the factory refuses a Slice A bind', () => {
  assert.strictEqual(DEFAULT_TABLE.slice, 'B');
  assert.strictEqual(DEFAULT_TABLE.includedInSliceA, false);
  assert.strictEqual(DEFAULT_TABLE.honestyRolledBeforeAccept, true);
  assert.strictEqual(DEFAULT_TABLE.inspection.revealsHonesty, false);

  const trade = rules();
  assert.strictEqual(SLICE, 'B');
  assert.strictEqual(trade.slice, 'B');
  assert.strictEqual(trade.sliceBOnly, true);
  assert.strictEqual(trade.includedInSliceA, false);
  assert.strictEqual(trade.honestyRolledBeforeAccept, true);
  assert.strictEqual(trade.inspectionRevealsHonesty, false);
  assert.strictEqual(trade.inspectionEliminatesRisk, false);
  assert.strictEqual(trade.typicalAskingGold, 40);

  assert.throws(
    () => createTradeRules({ ...DEFAULT_TABLE, includedInSliceA: true }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
  assert.throws(
    () => createTradeRules({
      ...DEFAULT_TABLE,
      inspection: { ...DEFAULT_TABLE.inspection, revealsHonesty: true },
    }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.INSPECTION_REVEALS,
  );
});

test('honesty is rolled before accept and cannot be passed in', () => {
  const trade = rules();
  let desk = trade.createDesk();
  desk = trade.generate(desk, { id: 'offer-1', rng: scripted([0, 0, 0]) });
  assert.strictEqual(trade.evaluate(desk, 'offer-1').honesty, true);
  assert.strictEqual(trade.evaluate(desk, 'offer-1').kindId, 'kind.honest');
  assert.strictEqual(offer(desk, 'offer-1').decision, null);

  assert.throws(
    () => trade.generate(trade.createDesk(), {
      id: 'offer-forced',
      seed: 1,
      honesty: false,
    }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.HONESTY_LOCKED,
  );

  const sameA = trade.generate(trade.createDesk(), { id: 'offer-seed', seed: 42 });
  const sameB = trade.generate(trade.createDesk(), { id: 'offer-seed', seed: 42 });
  assert.deepStrictEqual(
    trade.evaluate(sameA, 'offer-seed'),
    trade.evaluate(sameB, 'offer-seed'),
  );
});

test('preview never reveals honesty; inspection is a stub that still hides it', () => {
  const trade = rules();
  let desk = trade.generate(trade.createDesk(), {
    id: 'offer-lie',
    rng: scripted([50, 0, 0]),
  });
  assert.strictEqual(trade.evaluate(desk, 'offer-lie').honesty, false);
  assert.strictEqual(trade.evaluate(desk, 'offer-lie').kindId, 'kind.overpriced');

  const shown = trade.preview(desk, 'offer-lie');
  assert.deepStrictEqual(Object.keys(shown).sort(), [
    'askingGold',
    'clanId',
    'clanName',
    'inspected',
    'offering',
    'terms',
  ]);
  assert.strictEqual(shown.inspected, false);
  assert.ok(shown.askingGold >= 1);
  assert.ok(Array.isArray(shown.offering) && shown.offering.length >= 1);

  const encoded = JSON.stringify(shown);
  for (const key of FORBIDDEN_PREVIEW_KEYS) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(shown, key), false, key);
    assert.strictEqual(encoded.includes(key), false, key);
  }

  desk = trade.inspect(desk, 'offer-lie');
  const after = trade.preview(desk, 'offer-lie');
  assert.strictEqual(after.inspected, true);
  assert.strictEqual(desk.events[0].revealsHonesty, false);
  assert.strictEqual(JSON.stringify(after).includes('honesty'), false);
  assert.strictEqual(trade.evaluate(desk, 'offer-lie').honesty, false);
});

test('accept debits a plain Gold number; overspend leaves the desk unchanged', () => {
  const trade = rules();
  const desk = trade.generate(trade.createDesk(), {
    id: 'offer-buy',
    rng: scripted([0, 0, 0]),
  });
  const asking = trade.preview(desk, 'offer-buy').askingGold;
  assert.strictEqual(asking, 40);

  const accepted = trade.accept(desk, { offerId: 'offer-buy', gold: 80 });
  assert.strictEqual(accepted.gold, 40);
  assert.strictEqual(offer(accepted.desk, 'offer-buy').decision, 'accepted');
  assert.strictEqual(offer(desk, 'offer-buy').decision, null);

  assert.throws(
    () => trade.accept(desk, { offerId: 'offer-buy', gold: 39 }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.INSUFFICIENT_GOLD,
  );
  assert.strictEqual(offer(desk, 'offer-buy').decision, null);
});

test('hosts compose Gold debit with gold rules at the call site', () => {
  const trade = rules();
  const goldRules = createGoldRules({ resources, recipes });
  let ledger = goldRules.createLedger();
  assert.strictEqual(goldRules.balance(ledger), 80);

  const desk = trade.generate(trade.createDesk(), {
    id: 'offer-compose',
    rng: scripted([0, 0, 0]),
  });
  const asking = trade.preview(desk, 'offer-compose').askingGold;
  const accepted = trade.accept(desk, {
    offerId: 'offer-compose',
    debitGold(amount) {
      ledger = goldRules.purchase(ledger, { amount });
      return goldRules.balance(ledger);
    },
  });
  assert.strictEqual(asking, goldRules.typicalClanPurchaseGold);
  assert.strictEqual(accepted.gold, 40);
  assert.strictEqual(goldRules.balance(ledger), 40);
});

test('dishonest accept can later flag betrayal; honest and rejected offers cannot', () => {
  const trade = rules();
  let desk = trade.generate(trade.createDesk(), {
    id: 'offer-ambush',
    rng: scripted([95, 1, 1]),
  });
  assert.strictEqual(trade.evaluate(desk, 'offer-ambush').honesty, false);
  assert.strictEqual(trade.evaluate(desk, 'offer-ambush').canBetray, true);

  assert.throws(
    () => trade.recordBetrayal(desk, { offerId: 'offer-ambush' }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.NOT_ACCEPTED,
  );

  const paid = trade.accept(desk, { offerId: 'offer-ambush', gold: 80 });
  desk = paid.desk;
  desk = trade.recordBetrayal(desk, { offerId: 'offer-ambush' });
  assert.strictEqual(offer(desk, 'offer-ambush').betrayed, true);
  assert.strictEqual(desk.events[0].type, 'trade-betrayal');

  const honest = trade.generate(trade.createDesk(), {
    id: 'offer-true',
    rng: scripted([0, 0, 0]),
  });
  const honestPaid = trade.accept(honest, { offerId: 'offer-true', gold: 80 });
  assert.throws(
    () => trade.recordBetrayal(honestPaid.desk, { offerId: 'offer-true' }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.CANNOT_BETRAY,
  );

  let denied = trade.generate(trade.createDesk(), {
    id: 'offer-no',
    rng: scripted([95, 0, 0]),
  });
  denied = trade.reject(denied, { offerId: 'offer-no' });
  assert.strictEqual(offer(denied, 'offer-no').decision, 'rejected');
  assert.throws(
    () => trade.accept(denied, { offerId: 'offer-no', gold: 80 }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.ALREADY_DECIDED,
  );
  assert.throws(
    () => trade.recordBetrayal(denied, { offerId: 'offer-no' }),
    (error) => error instanceof TradeError && error.code === ERROR_CODES.NOT_ACCEPTED,
  );
});

test('trade sources stay free of kernel, gold imports, and host builtins', () => {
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
    assert.strictEqual(source.includes("require('../gold')"), false, label);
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
