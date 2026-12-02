'use strict';

/**
 * The Last 100 loot-item catalog helpers.
 *
 * Rolls conditioned item instances from content/loot-items.json.
 * Does not import the kernel or mutate stocks.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  UNKNOWN_ITEM: 'unknown-item',
  UNKNOWN_CONDITION: 'unknown-condition',
  UNKNOWN_CATEGORY: 'unknown-category',
  INVALID_SEED: 'invalid-seed',
});

class LootItemsError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'LootItemsError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new LootItemsError(code, message, details);
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isInteger(seed)) return String(seed);
  if (typeof seed === 'string' && seed.trim() !== '') return seed;
  fail(ERROR_CODES.INVALID_SEED, 'seed must be an integer or non-empty string');
  return '';
}

function hashSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rngFor(label, seed) {
  let a = hashSeed(`${label}:${seed}`) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  if (!Array.isArray(table.conditions) || table.conditions.length !== 4) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.conditions must list poor/good/top/ultrarare');
  }
  if (!Array.isArray(table.categories) || table.categories.length !== 8) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.categories must contain 8 categories');
  }
  if (!Array.isArray(table.items) || table.items.length !== 80) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.items must contain 80 items (8×10)');
  }

  const conditions = {};
  const conditionOrder = [];
  for (let i = 0; i < table.conditions.length; i += 1) {
    const row = table.conditions[i];
    assertPlainObject(row, `conditions[${i}]`);
    if (typeof row.id !== 'string' || !row.id) {
      fail(ERROR_CODES.INVALID_TABLE, `conditions[${i}].id required`);
    }
    conditions[row.id] = {
      id: row.id,
      label: row.label,
      statMultiplier: row.statMultiplier,
      tradeValueMultiplier: row.tradeValueMultiplier,
      breakChance: row.breakChance,
      lootWeight: row.lootWeight,
      tags: Array.isArray(row.tags) ? row.tags.slice() : [],
    };
    conditionOrder.push(row.id);
  }
  for (const required of ['poor', 'good', 'top', 'ultrarare']) {
    if (!conditions[required]) {
      fail(ERROR_CODES.INVALID_TABLE, `missing condition ${required}`);
    }
  }

  const categories = {};
  for (let i = 0; i < table.categories.length; i += 1) {
    const row = table.categories[i];
    assertPlainObject(row, `categories[${i}]`);
    categories[row.id] = {
      id: row.id,
      label: row.label,
      statKeys: Array.isArray(row.statKeys) ? row.statKeys.slice() : [],
      accent: row.accent,
    };
  }

  const items = {};
  const byCategory = {};
  for (let i = 0; i < table.items.length; i += 1) {
    const row = table.items[i];
    assertPlainObject(row, `items[${i}]`);
    if (!categories[row.category]) {
      fail(ERROR_CODES.UNKNOWN_CATEGORY, `unknown category ${row.category}`);
    }
    if (items[row.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate item ${row.id}`);
    assertPlainObject(row.baseStats, `${row.id}.baseStats`);
    items[row.id] = {
      id: row.id,
      category: row.category,
      name: row.name,
      baseStats: clonePlain(row.baseStats),
      baseTradeValue: row.baseTradeValue,
      sprite: row.sprite,
      grantsResource: row.grantsResource ? clonePlain(row.grantsResource) : null,
    };
    if (!byCategory[row.category]) byCategory[row.category] = [];
    byCategory[row.category].push(row.id);
  }
  const catIds = Object.keys(byCategory);
  for (let i = 0; i < catIds.length; i += 1) {
    if (byCategory[catIds[i]].length !== 10) {
      fail(ERROR_CODES.INVALID_TABLE, `${catIds[i]} must have exactly 10 items`);
    }
  }

  return { conditions, conditionOrder, categories, items, byCategory };
}

function scaleStats(baseStats, multiplier) {
  const out = {};
  const keys = Object.keys(baseStats);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const raw = baseStats[key];
    if (typeof raw !== 'number') {
      out[key] = raw;
      continue;
    }
    // spoilDays / doses stay integer-ish after scale
    if (key === 'spoilDays' || key === 'doses' || key === 'bulk') {
      out[key] = Math.max(1, Math.round(raw * multiplier));
    } else {
      out[key] = round1(raw * multiplier);
    }
  }
  return out;
}

function spriteFor(item, conditionId) {
  const rel = String(item.sprite || '');
  const slash = rel.lastIndexOf('/');
  const dir = slash === -1 ? '' : rel.slice(0, slash);
  const file = slash === -1 ? rel : rel.slice(slash + 1);
  const stem = file.replace(/\.png$/i, '');
  const prefix = dir ? `${dir}/` : '';
  return {
    base: rel,
    conditioned: `${prefix}conditions/${stem}__${conditionId}.png`,
  };
}

/**
 * @param {object} table content/loot-items.json
 */
function createLootItemRules(table) {
  const catalog = normalizeTable(table);

  function requireItem(itemId) {
    const item = catalog.items[itemId];
    if (!item) fail(ERROR_CODES.UNKNOWN_ITEM, `unknown item ${itemId}`, { itemId });
    return item;
  }

  function requireCondition(conditionId) {
    const condition = catalog.conditions[conditionId];
    if (!condition) {
      fail(ERROR_CODES.UNKNOWN_CONDITION, `unknown condition ${conditionId}`, { conditionId });
    }
    return condition;
  }

  function instantiate(itemId, conditionId) {
    const item = requireItem(itemId);
    const condition = requireCondition(conditionId);
    const stats = scaleStats(item.baseStats, condition.statMultiplier);
    const tradeValue = Math.max(1, Math.round(item.baseTradeValue * condition.tradeValueMultiplier));
    const sprites = spriteFor(item, condition.id);
    const grants = item.grantsResource
      ? {
          resource: item.grantsResource.resource,
          amount: Math.max(
            1,
            Math.round(item.grantsResource.amount * (condition.id === 'poor' ? 0.5 : condition.id === 'ultrarare' ? 2 : 1)),
          ),
        }
      : null;
    return freezeDeep({
      instanceId: `${item.id}:${condition.id}`,
      itemId: item.id,
      name: item.name,
      category: item.category,
      conditionId: condition.id,
      conditionLabel: condition.label,
      stats,
      tradeValue,
      breakChance: condition.breakChance,
      tags: condition.tags.slice(),
      sprite: sprites.conditioned,
      spriteBase: sprites.base,
      grantsResource: grants,
      appliedToKernel: false,
    });
  }

  function pickWeighted(next, entries) {
    let total = 0;
    for (let i = 0; i < entries.length; i += 1) total += entries[i].weight;
    let roll = next() % total;
    for (let i = 0; i < entries.length; i += 1) {
      roll -= entries[i].weight;
      if (roll < 0) return entries[i].id;
    }
    return entries[entries.length - 1].id;
  }

  function rollDrop(seed, options) {
    const normalized = normalizeSeed(seed);
    const opts = options && typeof options === 'object' ? options : {};
    const next = rngFor('loot-item', normalized);
    let pool = Object.keys(catalog.items);
    if (typeof opts.category === 'string') {
      if (!catalog.byCategory[opts.category]) {
        fail(ERROR_CODES.UNKNOWN_CATEGORY, `unknown category ${opts.category}`);
      }
      pool = catalog.byCategory[opts.category].slice();
    }
    const itemId = pool[next() % pool.length];
    const conditionEntries = catalog.conditionOrder.map((id) => ({
      id,
      weight: catalog.conditions[id].lootWeight,
    }));
    // Slightly boost ultrarare when host passes lucky:true (loot mission high score).
    if (opts.lucky === true) {
      for (let i = 0; i < conditionEntries.length; i += 1) {
        if (conditionEntries[i].id === 'ultrarare') conditionEntries[i].weight *= 3;
        if (conditionEntries[i].id === 'top') conditionEntries[i].weight *= 2;
        if (conditionEntries[i].id === 'poor') conditionEntries[i].weight = Math.max(1, Math.floor(conditionEntries[i].weight * 0.5));
      }
    }
    const conditionId = pickWeighted(next, conditionEntries);
    const instance = instantiate(itemId, conditionId);
    return freezeDeep({
      seed: normalized,
      drop: instance,
      appliedToKernel: false,
      leaderboardSafe: false,
    });
  }

  function rollCache(seed, count, options) {
    const normalized = normalizeSeed(seed);
    const n = Number.isInteger(count) && count > 0 ? count : 3;
    const drops = [];
    for (let i = 0; i < n; i += 1) {
      drops.push(rollDrop(`${normalized}:slot:${i}`, options).drop);
    }
    return freezeDeep({
      seed: normalized,
      count: n,
      drops,
      appliedToKernel: false,
      leaderboardSafe: false,
    });
  }

  return freezeDeep({
    categoryIds: Object.keys(catalog.categories).sort(),
    conditionIds: catalog.conditionOrder.slice(),
    itemCount: Object.keys(catalog.items).length,
    instantiate,
    rollDrop,
    rollCache,
    listItems(categoryId) {
      if (categoryId == null) return Object.keys(catalog.items).sort();
      if (!catalog.byCategory[categoryId]) {
        fail(ERROR_CODES.UNKNOWN_CATEGORY, `unknown category ${categoryId}`);
      }
      return catalog.byCategory[categoryId].slice().sort();
    },
  });
}

module.exports = {
  ERROR_CODES,
  LootItemsError,
  createLootItemRules,
};
