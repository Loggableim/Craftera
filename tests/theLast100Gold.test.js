'use strict';

/**
 * The Last 100 Gold economy rules.
 * Single stock, atomic debits, no salaries, no second currency.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const resources = require('../games/the-last-100/content/resources.json');
const recipes = require('../games/the-last-100/content/recipes.json');
const {
  ERROR_CODES,
  GoldError,
  createGoldRules,
} = require('../games/the-last-100/rules/gold');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'gold');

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
  return createGoldRules({ resources, recipes });
}

test('single starting Gold stock; craft and purchase debit the same pile', () => {
  const gold = rules();
  const ledger = gold.createLedger();
  assert.strictEqual(ledger.gold, 80);
  assert.strictEqual(gold.singleAuthoritativeStock, true);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(ledger, 'credits'), false);

  const crafted = gold.craft(ledger, 'recipe.pump-controller');
  assert.strictEqual(crafted.gold, 60);
  assert.strictEqual(ledger.gold, 80);
  assert.strictEqual(crafted.events[0].reason, 'craft');
  assert.strictEqual(crafted.events[0].amount, 20);

  const bought = gold.purchaseTypical(crafted);
  assert.strictEqual(bought.gold, 20);
  assert.strictEqual(bought.events[0].reason, 'clan-purchase');
  assert.strictEqual(bought.events[0].amount, 40);
  assert.strictEqual(gold.balance(bought), 20);
});

test('electronics craft is half a typical clan purchase against the same stock', () => {
  const gold = rules();
  const comparison = gold.compareCraftToPurchase();
  assert.strictEqual(comparison.recipeId, 'recipe.pump-controller');
  assert.strictEqual(comparison.craftGold, 20);
  assert.strictEqual(comparison.purchaseGold, 40);
  assert.strictEqual(comparison.ratio, 0.5);
  assert.strictEqual(comparison.craftIsHalfPurchase, true);
  assert.strictEqual(gold.craftCost('recipe.pump-controller') * 2, gold.typicalClanPurchaseGold);
});

test('overspend is rejected atomically and leaves Gold unchanged', () => {
  const gold = rules();
  const ledger = gold.createLedger({ gold: 15 });
  assert.throws(
    () => gold.craft(ledger, 'recipe.pump-controller'),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.INSUFFICIENT_GOLD,
  );
  assert.strictEqual(ledger.gold, 15);

  const tight = gold.createLedger({ gold: 39 });
  assert.throws(
    () => gold.purchaseTypical(tight),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.INSUFFICIENT_GOLD,
  );
  assert.strictEqual(gold.balance(tight), 39);

  const exact = gold.purchase(gold.createLedger({ gold: 40 }), { amount: 40 });
  assert.strictEqual(exact.gold, 0);
});

test('salaries and a second currency are forbidden', () => {
  const gold = rules();
  assert.strictEqual(gold.recurringSalaries, false);
  assert.throws(
    () => gold.paySalary(),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.SALARIES_FORBIDDEN,
  );
  assert.throws(
    () => gold.buyForRealMoney(),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.REAL_MONEY_FORBIDDEN,
  );
  assert.throws(
    () => gold.createLedger({ gold: 10, credits: 5 }),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.SECOND_CURRENCY_FORBIDDEN,
  );
  assert.throws(
    () => gold.craft({ gold: 80, salaries: 1 }, 'recipe.pump-controller'),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.SECOND_CURRENCY_FORBIDDEN,
  );
});

test('unknown recipes and invalid amounts are rejected', () => {
  const gold = rules();
  const ledger = gold.createLedger();
  assert.throws(
    () => gold.craft(ledger, 'recipe.turret-controller'),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.UNKNOWN_RECIPE,
  );
  assert.throws(
    () => gold.purchase(ledger, { amount: 0 }),
    (error) => error instanceof GoldError && error.code === ERROR_CODES.INVALID_AMOUNT,
  );
  const earned = gold.credit(ledger, 10);
  assert.strictEqual(earned.gold, 90);
});

test('gold sources stay free of kernel and host builtins', () => {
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
