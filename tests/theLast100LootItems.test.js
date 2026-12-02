'use strict';

/**
 * Loot item catalog: 8×10 items, condition tiers, deterministic rolls.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const pack = require('../games/the-last-100/content/loot-items.json');
const {
  createLootItemRules,
  ERROR_CODES,
  LootItemsError,
} = require('../games/the-last-100/rules/loot-items');

const ROOT = path.resolve(__dirname, '..');
const SPRITE_ROOT = path.join(ROOT, 'games', 'the-last-100', 'godot', 'assets', 'loot', 'items');
const SHARED_ROOT = path.join(ROOT, 'runtime', 'assets', 'sprites', 'loot-items');

test('loot catalog is 8 categories times 10 items with four conditions', () => {
  assert.strictEqual(pack.categories.length, 8);
  assert.strictEqual(pack.items.length, 80);
  assert.strictEqual(pack.conditions.length, 4);
  const byCat = {};
  for (const item of pack.items) {
    byCat[item.category] = (byCat[item.category] || 0) + 1;
    assert.ok(item.baseStats && typeof item.baseStats === 'object');
    assert.ok(item.sprite.endsWith('.png'));
  }
  for (const cat of pack.categories) {
    assert.strictEqual(byCat[cat.id], 10, cat.id);
  }
  const ids = pack.conditions.map((c) => c.id).sort();
  assert.deepStrictEqual(ids, ['good', 'poor', 'top', 'ultrarare']);
});

test('condition tiers scale stats and ultrarare beats poor', () => {
  const rules = createLootItemRules(pack);
  const poor = rules.instantiate('item.weapon.pipe-spear', 'poor');
  const good = rules.instantiate('item.weapon.pipe-spear', 'good');
  const top = rules.instantiate('item.weapon.pipe-spear', 'top');
  const ultra = rules.instantiate('item.weapon.pipe-spear', 'ultrarare');
  assert.ok(poor.stats.damage < good.stats.damage);
  assert.ok(good.stats.damage < top.stats.damage);
  assert.ok(top.stats.damage < ultra.stats.damage);
  assert.ok(poor.tradeValue < ultra.tradeValue);
  assert.ok(ultra.tags.includes('ultrarare'));
  assert.match(ultra.sprite, /__ultrarare\.png$/);
  assert.strictEqual(ultra.appliedToKernel, false);
});

test('seeded rolls are deterministic and lucky boosts high tiers', () => {
  const rules = createLootItemRules(pack);
  const a = rules.rollDrop(42);
  const b = rules.rollDrop(42);
  assert.deepStrictEqual(a, b);
  assert.notDeepStrictEqual(rules.rollDrop(42), rules.rollDrop(43));

  const cache = rules.rollCache('cache-1', 5);
  assert.strictEqual(cache.drops.length, 5);

  let ultra = 0;
  let poor = 0;
  for (let i = 0; i < 200; i += 1) {
    const lucky = rules.rollDrop(`lucky:${i}`, { lucky: true }).drop.conditionId;
    const normal = rules.rollDrop(`normal:${i}`).drop.conditionId;
    if (lucky === 'ultrarare' || lucky === 'top') ultra += 1;
    if (normal === 'poor') poor += 1;
  }
  assert.ok(ultra > 20);
  assert.ok(poor > 10);

  assert.throws(
    () => rules.instantiate('item.missing', 'good'),
    (error) => error instanceof LootItemsError && error.code === ERROR_CODES.UNKNOWN_ITEM,
  );
});

test('generated sprites exist for every item and condition', () => {
  for (const item of pack.items) {
    const base = path.join(SPRITE_ROOT, item.sprite);
    assert.ok(fs.existsSync(base), base);
    const stem = path.basename(item.sprite, '.png');
    const dir = path.dirname(item.sprite);
    for (const condition of pack.conditions) {
      const conditioned = path.join(
        SPRITE_ROOT,
        dir,
        'conditions',
        `${stem}__${condition.id}.png`,
      );
      assert.ok(fs.existsSync(conditioned), conditioned);
    }
  }
  assert.ok(fs.existsSync(path.join(SHARED_ROOT, 'SOURCE.md')));
  assert.ok(fs.existsSync(path.join(SHARED_ROOT, 'weapons', 'pipe_spear.png')));
});
