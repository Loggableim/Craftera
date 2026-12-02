'use strict';

/**
 * The Last 100 clan recruitment stubs.
 * Gold and capacity checks only. Debit at the gold call site. No kernel.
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
  FORBIDDEN_PREVIEW_KEYS,
  RecruitmentError,
  createRecruitmentRules,
} = require('../games/the-last-100/rules/recruitment');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'recruitment');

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
  return createRecruitmentRules();
}

test('recruitment is not Slice A and does not debit Gold here', () => {
  const recruitment = rules();
  assert.strictEqual(recruitment.notInSliceA, true);
  assert.strictEqual(recruitment.includedInSliceA, false);
  assert.strictEqual(recruitment.optionalSlice, true);
  assert.strictEqual(recruitment.appliedToKernel, false);
  assert.strictEqual(recruitment.goldDebitedHere, false);
  assert.strictEqual(recruitment.realMoneyResidents, false);
  assert.strictEqual(recruitment.capacity, 100);
  assert.ok(recruitment.clanIds.includes('clan.dust-walkers'));
  assert.ok(recruitment.riskIds.includes('risk.saboteur'));
  assert.throws(
    () => createRecruitmentRules({ includedInSliceA: true }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
  assert.throws(
    () => createRecruitmentRules({ purchasableForRealMoney: true }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.REAL_MONEY_FORBIDDEN,
  );
});

test('openOffer hides risk; acceptHire checks gold and capacity without debiting', () => {
  const recruitment = rules();
  let board = recruitment.openOffer(recruitment.createBoard(), {
    id: 'hire.kael',
    clanId: 'clan.dust-walkers',
    recruitId: 'hiree.kael',
    goldCost: 30,
    riskId: 'risk.saboteur',
  });
  assert.strictEqual(board.events[0].type, 'offer-opened');
  assert.strictEqual(board.events[0].appliedToKernel, false);

  const shown = recruitment.preview(board, 'hire.kael');
  assert.strictEqual(shown.clanId, 'clan.dust-walkers');
  assert.strictEqual(shown.goldCost, 30);
  assert.strictEqual(shown.recruitId, 'hiree.kael');
  for (let i = 0; i < FORBIDDEN_PREVIEW_KEYS.length; i += 1) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(shown, FORBIDDEN_PREVIEW_KEYS[i]), false);
  }

  board = recruitment.acceptHire(board, { offerId: 'hire.kael', gold: 80, occupied: 12 });
  assert.strictEqual(board.events[0].type, 'hire-accepted');
  assert.strictEqual(board.events[0].goldCost, 30);
  assert.strictEqual(board.events[0].goldDebited, false);
  assert.strictEqual(board.events[0].occupiedAfter, 13);
  assert.ok(board.events[0].tags.includes('hidden-risk.saboteur'));
  assert.strictEqual(board.events[0].appliedToKernel, false);
  assert.deepStrictEqual(board.hiredIds, ['hiree.kael']);
});

test('call site debits Gold via gold.purchase; typed errors otherwise', () => {
  const recruitment = rules();
  const gold = createGoldRules({ resources, recipes });
  let ledger = gold.createLedger();
  let board = recruitment.openOffer(recruitment.createBoard(), {
    id: 'hire.rin',
    clanId: 'clan.salt-road',
    recruitId: 'hiree.rin',
    goldCost: 40,
    riskId: 'risk.clean',
  });
  board = recruitment.acceptHire(board, {
    offerId: 'hire.rin',
    gold: gold.balance(ledger),
    occupied: 4,
    capacity: 100,
  });
  ledger = gold.purchase(ledger, { amount: board.events[0].goldCost });
  assert.strictEqual(ledger.gold, 40);
  assert.strictEqual(ledger.events[0].reason, 'clan-purchase');
  assert.strictEqual(board.events[0].goldDebited, false);
  assert.deepStrictEqual(board.events[0].tags, []);

  assert.throws(
    () => recruitment.acceptHire(recruitment.openOffer(recruitment.createBoard(), {
      id: 'hire.poor',
      clanId: 'clan.pump-covenant',
      recruitId: 'hiree.poor',
      goldCost: 50,
    }), { offerId: 'hire.poor', gold: 20, occupied: 4 }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.INSUFFICIENT_GOLD,
  );
  assert.throws(
    () => recruitment.acceptHire(recruitment.openOffer(recruitment.createBoard(), {
      id: 'hire.full',
      clanId: 'clan.dust-walkers',
      recruitId: 'hiree.full',
      goldCost: 0,
    }), { offerId: 'hire.full', gold: 80, occupied: 100 }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.OVER_CAPACITY,
  );
  board = recruitment.openOffer(board, {
    id: 'hire.pending',
    clanId: 'clan.dust-walkers',
    recruitId: 'hiree.pending',
    goldCost: 10,
  });
  assert.throws(
    () => recruitment.acceptHire(board, {
      offerId: 'hire.pending',
      gold: 80,
      occupied: 4,
      riskId: 'risk.spy',
    }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.RISK_LOCKED,
  );
  assert.throws(
    () => recruitment.acceptHire(board, { offerId: 'hire.rin', gold: 80, occupied: 4 }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.ALREADY_DECIDED,
  );
  assert.throws(
    () => recruitment.openOffer(recruitment.createBoard(), {
      id: 'hire.x',
      clanId: 'clan.missing',
      recruitId: 'hiree.x',
      goldCost: 1,
    }),
    (error) => error instanceof RecruitmentError && error.code === ERROR_CODES.UNKNOWN_CLAN,
  );
});

test('recruitment sources stay free of kernel, gold, and host builtins', () => {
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
    assert.strictEqual(source.includes("require('./gold')"), false, label);
    assert.strictEqual(source.includes("require('../gold')"), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
