'use strict';

/**
 * The Last 100 Gold economy rules.
 *
 * One authoritative Gold stock for trade and electronics craft.
 * No salaries, no second currency. Does not import the simulation kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_LEDGER: 'invalid-ledger',
  INSUFFICIENT_GOLD: 'insufficient-gold',
  UNKNOWN_RECIPE: 'unknown-recipe',
  RECIPE_NOT_IN_SLICE: 'recipe-not-in-slice',
  INVALID_AMOUNT: 'invalid-amount',
  SALARIES_FORBIDDEN: 'salaries-forbidden',
  SECOND_CURRENCY_FORBIDDEN: 'second-currency-forbidden',
  REAL_MONEY_FORBIDDEN: 'real-money-forbidden',
});

const FORBIDDEN_LEDGER_KEYS = Object.freeze([
  'credits',
  'credit',
  'salary',
  'salaries',
  'wages',
]);

class GoldError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'GoldError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new GoldError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function assertNonNegativeInteger(value, label, code) {
  if (!Number.isInteger(value) || value < 0) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a non-negative integer`);
  }
}

function assertPositiveInteger(value, label, code) {
  if (!Number.isInteger(value) || value < 1) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a positive integer`);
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

function rejectForbiddenKeys(object, label, code) {
  const keys = Object.keys(object);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (FORBIDDEN_LEDGER_KEYS.indexOf(key) !== -1) {
      fail(code || ERROR_CODES.SECOND_CURRENCY_FORBIDDEN, `${label} must not include ${key}`, {
        key,
      });
    }
  }
}

function recipeGoldCost(recipe) {
  if (Number.isInteger(recipe.goldCost)) return recipe.goldCost;
  if (recipe.inputs && Number.isInteger(recipe.inputs.gold)) return recipe.inputs.gold;
  fail(ERROR_CODES.INVALID_TABLE, `${recipe.id} is missing a gold cost`);
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  const resources = table.resources;
  assertPlainObject(resources, 'table.resources');
  assertPlainObject(resources.gold, 'table.resources.gold');
  if (resources.gold.id !== 'gold') fail(ERROR_CODES.INVALID_TABLE, 'gold.id must be gold');
  if (resources.gold.singleAuthoritativeStock !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'gold must be a single authoritative stock');
  }
  if (resources.gold.recurringSalaries !== false) {
    fail(ERROR_CODES.INVALID_TABLE, 'recurring salaries must be false');
  }
  if (resources.gold.soldForRealMoney === true) {
    fail(ERROR_CODES.INVALID_TABLE, 'gold must not be sold for real money');
  }
  const roles = resources.gold.roles;
  if (!Array.isArray(roles) || roles.indexOf('trade-currency') === -1 || roles.indexOf('electronics-input') === -1) {
    fail(ERROR_CODES.INVALID_TABLE, 'gold must be trade-currency and electronics-input');
  }
  assertNonNegativeInteger(resources.startingGold, 'resources.startingGold');
  const relative = resources.relativeCosts;
  assertPlainObject(relative, 'resources.relativeCosts');
  assertPositiveInteger(relative.typicalClanPurchaseGold, 'typicalClanPurchaseGold');
  assertPositiveInteger(relative.electronicsCraftGold, 'electronicsCraftGold');
  if (relative.electronicsCraftGold * 2 !== relative.typicalClanPurchaseGold) {
    fail(ERROR_CODES.INVALID_TABLE, 'electronics craft must cost half a typical clan purchase');
  }
  if (relative.electronicsCraftRelativeToClanPurchase !== 0.5) {
    fail(ERROR_CODES.INVALID_TABLE, 'electronicsCraftRelativeToClanPurchase must be 0.5');
  }

  const recipesModule = table.recipes;
  assertPlainObject(recipesModule, 'table.recipes');
  if (recipesModule.goldDebitsSameStockAsTrade !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'craft gold must debit the same stock as trade');
  }
  if (!Array.isArray(recipesModule.recipes) || recipesModule.recipes.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.recipes.recipes must be a non-empty array');
  }

  const recipes = {};
  for (let i = 0; i < recipesModule.recipes.length; i += 1) {
    const recipe = recipesModule.recipes[i];
    assertPlainObject(recipe, `recipes[${i}]`);
    if (typeof recipe.id !== 'string' || recipe.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `recipes[${i}].id must be a non-empty string`);
    }
    if (recipes[recipe.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate recipe ${recipe.id}`);
    const goldCost = recipeGoldCost(recipe);
    assertNonNegativeInteger(goldCost, `${recipe.id}.goldCost`);
    if (recipe.inputs && recipe.inputs.gold !== undefined && recipe.inputs.gold !== goldCost) {
      fail(ERROR_CODES.INVALID_TABLE, `${recipe.id} goldCost must match inputs.gold`);
    }
    recipes[recipe.id] = {
      id: recipe.id,
      goldCost,
      includedInSliceA: recipe.includedInSliceA !== false,
      category: typeof recipe.category === 'string' ? recipe.category : '',
      outputItemId: typeof recipe.outputItemId === 'string' ? recipe.outputItemId : '',
      goldCostRelativeToClanPurchase: recipe.goldCostRelativeToClanPurchase,
    };
  }

  const electronicsRecipeId = resources.electronicsRecipeId;
  if (typeof electronicsRecipeId !== 'string' || !recipes[electronicsRecipeId]) {
    fail(ERROR_CODES.INVALID_TABLE, 'electronicsRecipeId must name a recipe');
  }
  if (recipes[electronicsRecipeId].goldCost !== relative.electronicsCraftGold) {
    fail(ERROR_CODES.INVALID_TABLE, 'electronics recipe goldCost must match relativeCosts');
  }

  return {
    startingGold: resources.startingGold,
    typicalClanPurchaseGold: relative.typicalClanPurchaseGold,
    electronicsCraftGold: relative.electronicsCraftGold,
    electronicsCraftRelativeToClanPurchase: relative.electronicsCraftRelativeToClanPurchase,
    electronicsRecipeId,
    recipes,
    recurringSalaries: false,
    singleAuthoritativeStock: true,
  };
}

function copyLedger(ledger) {
  assertPlainObject(ledger, 'ledger', ERROR_CODES.INVALID_LEDGER);
  rejectForbiddenKeys(ledger, 'ledger', ERROR_CODES.SECOND_CURRENCY_FORBIDDEN);
  assertNonNegativeInteger(ledger.gold, 'ledger.gold', ERROR_CODES.INVALID_LEDGER);
  return {
    gold: ledger.gold,
    events: Array.isArray(ledger.events) ? clonePlain(ledger.events) : [],
  };
}

function snapshot(next) {
  return freezeDeep({
    gold: next.gold,
    events: clonePlain(next.events),
  });
}

function debit(next, amount, event) {
  if (amount > next.gold) {
    fail(ERROR_CODES.INSUFFICIENT_GOLD, `gold ${next.gold} cannot cover ${amount}`, {
      gold: next.gold,
      amount,
    });
  }
  next.gold -= amount;
  next.events = [event];
}

/**
 * @param {{resources: object, recipes: object}} table
 */
function createGoldRules(table) {
  const config = normalizeTable(table);

  function createLedger(input) {
    if (input === undefined) {
      return snapshot({ gold: config.startingGold, events: [] });
    }
    assertPlainObject(input, 'ledger', ERROR_CODES.INVALID_LEDGER);
    rejectForbiddenKeys(input, 'ledger', ERROR_CODES.SECOND_CURRENCY_FORBIDDEN);
    const gold = input.gold === undefined ? config.startingGold : input.gold;
    assertNonNegativeInteger(gold, 'ledger.gold', ERROR_CODES.INVALID_LEDGER);
    return snapshot({ gold, events: [] });
  }

  function balance(ledger) {
    return copyLedger(ledger).gold;
  }

  function requireRecipe(recipeId) {
    if (typeof recipeId !== 'string' || recipeId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_RECIPE, 'recipeId must be a non-empty string');
    }
    const recipe = config.recipes[recipeId];
    if (!recipe) {
      fail(ERROR_CODES.UNKNOWN_RECIPE, `unknown recipe ${recipeId}`, { recipeId });
    }
    if (!recipe.includedInSliceA) {
      fail(ERROR_CODES.RECIPE_NOT_IN_SLICE, `recipe ${recipeId} is not in Slice A`, { recipeId });
    }
    return recipe;
  }

  function craft(ledger, recipeId) {
    const next = copyLedger(ledger);
    const recipe = requireRecipe(recipeId);
    const before = next.gold;
    debit(next, recipe.goldCost, {
      type: 'gold-debited',
      reason: 'craft',
      recipeId: recipe.id,
      amount: recipe.goldCost,
    });
    if (before - next.gold !== recipe.goldCost) {
      fail(ERROR_CODES.INVALID_LEDGER, 'craft debit was not atomic');
    }
    return snapshot(next);
  }

  function purchase(ledger, input) {
    const next = copyLedger(ledger);
    const amount = typeof input === 'number' ? input : input && input.amount;
    assertPositiveInteger(amount, 'purchase amount', ERROR_CODES.INVALID_AMOUNT);
    debit(next, amount, {
      type: 'gold-debited',
      reason: 'clan-purchase',
      amount,
    });
    return snapshot(next);
  }

  function purchaseTypical(ledger) {
    return purchase(ledger, { amount: config.typicalClanPurchaseGold });
  }

  function credit(ledger, amount) {
    const next = copyLedger(ledger);
    assertPositiveInteger(amount, 'credit amount', ERROR_CODES.INVALID_AMOUNT);
    next.gold += amount;
    next.events = [{ type: 'gold-credited', reason: 'trade', amount }];
    return snapshot(next);
  }

  function paySalary() {
    fail(ERROR_CODES.SALARIES_FORBIDDEN, 'residents receive no recurring Gold salaries');
  }

  function buyForRealMoney() {
    fail(ERROR_CODES.REAL_MONEY_FORBIDDEN, 'Gold is not sold for real money');
  }

  function craftCost(recipeId) {
    return requireRecipe(recipeId).goldCost;
  }

  function compareCraftToPurchase(recipeId) {
    const recipe = recipeId === undefined
      ? requireRecipe(config.electronicsRecipeId)
      : requireRecipe(recipeId);
    const craftGold = recipe.goldCost;
    const purchaseGold = config.typicalClanPurchaseGold;
    return freezeDeep({
      recipeId: recipe.id,
      craftGold,
      purchaseGold,
      ratio: craftGold / purchaseGold,
      craftIsHalfPurchase: craftGold * 2 === purchaseGold,
    });
  }

  return freezeDeep({
    startingGold: config.startingGold,
    typicalClanPurchaseGold: config.typicalClanPurchaseGold,
    electronicsCraftGold: config.electronicsCraftGold,
    electronicsRecipeId: config.electronicsRecipeId,
    recurringSalaries: false,
    singleAuthoritativeStock: true,
    createLedger,
    balance,
    craft,
    purchase,
    purchaseTypical,
    credit,
    paySalary,
    buyForRealMoney,
    craftCost,
    compareCraftToPurchase,
  });
}

module.exports = {
  ERROR_CODES,
  FORBIDDEN_LEDGER_KEYS,
  GoldError,
  createGoldRules,
};
