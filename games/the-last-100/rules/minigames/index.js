'use strict';

/**
 * The Last 100 optional mini-game rules.
 *
 * Hosts score a session with createGame / applyInput / finish, then apply
 * rewards themselves. Gold finds go through gold.credit. Other stocks are
 * host grants. Damage tags are maintenance.repair and, when an edge id is
 * present, infrastructure.repairEdge at the call site.
 * This module does not import those rules or the kernel.
 */

const games = require('../../minigames');

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_RESULT: 'invalid-result',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
  MANDATORY_FORBIDDEN: 'mandatory-forbidden',
  REWARD_FORBIDDEN: 'reward-forbidden',
  UNKNOWN_RESOURCE: 'unknown-resource',
});

const ALLOWED_RESOURCES = Object.freeze([
  'food',
  'water',
  'oxygen',
  'power',
  'metal',
  'wood',
  'sand',
  'construction-material',
  'gold',
  'silver',
  'electronics',
  'spare-parts',
  'medicine',
  'fuel',
  'ammunition',
  'trade-goods',
  'research-materials',
]);

const FORBIDDEN_RESOURCES = Object.freeze([
  'credits',
  'credit',
  'salary',
  'salaries',
  'wages',
]);

const FORBIDDEN_KINDS = Object.freeze([
  'salary',
  'salaries',
  'credits',
  'credit',
  'iap',
  'store',
  'real-money',
  'speed',
]);

class MinigameRulesError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MinigameRulesError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new MinigameRulesError(code, message, details);
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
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

function normalizeTable(table) {
  if (table === undefined) {
    return { includedInSliceA: false, mandatoryForSurvival: false };
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'mini-games are not in Slice A');
  }
  if (table.mandatoryForSurvival === true) {
    fail(ERROR_CODES.MANDATORY_FORBIDDEN, 'mini-games must stay optional bonuses');
  }
  if (table.leaderboardPolicy !== undefined && table.leaderboardPolicy !== 'offline-bonus-only') {
    fail(ERROR_CODES.INVALID_TABLE, 'leaderboardPolicy must be offline-bonus-only');
  }
  return { includedInSliceA: false, mandatoryForSurvival: false };
}

function requirePositiveInt(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    fail(ERROR_CODES.INVALID_RESULT, `${label} must be a positive integer`);
  }
  return value;
}

function optionalId(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    fail(ERROR_CODES.INVALID_RESULT, `${label} must be a non-empty string or null`);
  }
  return value;
}

function planResource(reward, gameId) {
  if (typeof reward.resource !== 'string' || reward.resource.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_RESOURCE, 'reward.resource must be a non-empty string');
  }
  if (FORBIDDEN_RESOURCES.indexOf(reward.resource) !== -1) {
    fail(ERROR_CODES.REWARD_FORBIDDEN, `${reward.resource} is not a mini-game reward`, {
      resource: reward.resource,
    });
  }
  if (ALLOWED_RESOURCES.indexOf(reward.resource) === -1) {
    fail(ERROR_CODES.UNKNOWN_RESOURCE, `unknown resource ${reward.resource}`, {
      resource: reward.resource,
    });
  }
  const amount = requirePositiveInt(reward.amount, 'reward.amount');
  if (reward.resource === 'gold') {
    return {
      api: 'gold.credit',
      amount,
      reason: `minigame:${gameId}`,
      note: 'One-time find on the single Gold stock. Do not pay salaries and do not sell Gold for real money.',
    };
  }
  return {
    api: 'host-resource-grant',
    resource: reward.resource,
    amount,
    label: typeof reward.label === 'string' ? reward.label : reward.resource,
    reason: `minigame:${gameId}`,
    note: 'No rules ledger exists for this stock. The host adds it, then mirrors the stock. This plan does not import the kernel.',
  };
}

function planInfra(reward, gameId) {
  if (typeof reward.tag !== 'string' || reward.tag.trim() === '') {
    fail(ERROR_CODES.INVALID_RESULT, 'infra reward.tag must be a non-empty string');
  }
  const reduction = requirePositiveInt(reward.reduction, 'reward.reduction');
  return {
    api: 'maintenance.repair',
    assetId: optionalId(reward.assetId, 'assetId'),
    amount: reduction,
    tag: reward.tag,
    edgeId: optionalId(reward.edgeId, 'edgeId'),
    reason: `minigame:${gameId}`,
    note: 'Call maintenance.repair at the host when assetId is set and the asset is not intact. Skip the call when assetId is null until the host fills it. This plan does not import maintenance.',
  };
}

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(ERROR_CODES.INVALID_RESULT, `${label} must be a non-empty string`);
  }
  return value;
}

function planItemGrant(drop, gameId, label) {
  return {
    api: 'host-item-grant',
    itemId: requireNonEmptyString(drop.itemId, `${label}.itemId`),
    conditionId: requireNonEmptyString(drop.conditionId, `${label}.conditionId`),
    instanceId: requireNonEmptyString(drop.instanceId, `${label}.instanceId`),
    name: typeof drop.name === 'string' ? drop.name : null,
    sprite: drop.sprite === undefined ? null : drop.sprite,
    tradeValue: Number.isFinite(drop.tradeValue) ? drop.tradeValue : null,
    reason: `minigame:${gameId}`,
    note: 'Compose inventory at the call site. Does not import loot-item rules or the kernel.',
  };
}

/**
 * @param {object} [table]
 */
function createMinigameRules(table) {
  normalizeTable(table);

  function createGame(gameId, seed, options) {
    return games.createGame(gameId, seed, options);
  }

  function applyInput(state, input) {
    return games.applyInput(state, input);
  }

  function finish(state) {
    return games.finish(state);
  }

  function planHostRewards(result) {
    assertPlainObject(result, 'result');
    if (typeof result.gameId !== 'string' || result.gameId.trim() === '') {
      fail(ERROR_CODES.INVALID_RESULT, 'result.gameId must be a non-empty string');
    }
    if (!Number.isInteger(result.score) || result.score < 0) {
      fail(ERROR_CODES.INVALID_RESULT, 'result.score must be a non-negative integer');
    }
    if (result.leaderboardSafe !== true && result.leaderboardSafe !== false) {
      fail(ERROR_CODES.INVALID_RESULT, 'result.leaderboardSafe must be a boolean');
    }
    if (typeof result.rationale !== 'string' || result.rationale.trim() === '') {
      fail(ERROR_CODES.INVALID_RESULT, 'result.rationale must explain leaderboard use');
    }
    if (result.leaderboardSafe === true && result.deterministic !== true) {
      fail(ERROR_CODES.REWARD_FORBIDDEN, 'leaderboardSafe requires a deterministic result');
    }
    if (!Array.isArray(result.rewards)) {
      fail(ERROR_CODES.INVALID_RESULT, 'result.rewards must be an array');
    }
    const calls = [];
    const edgeIds = [];
    for (let i = 0; i < result.rewards.length; i += 1) {
      const reward = result.rewards[i];
      if (reward === null || typeof reward !== 'object' || Array.isArray(reward)) {
        fail(ERROR_CODES.INVALID_RESULT, `rewards[${i}] must be a plain object`);
      }
      if (FORBIDDEN_KINDS.indexOf(reward.kind) !== -1) {
        fail(ERROR_CODES.REWARD_FORBIDDEN, `${reward.kind} rewards are forbidden`, { kind: reward.kind });
      }
      if (reward.kind === 'resource') {
        calls.push(planResource(reward, result.gameId));
      } else if (reward.kind === 'infra-damage') {
        const call = planInfra(reward, result.gameId);
        calls.push(call);
        if (call.edgeId && edgeIds.indexOf(call.edgeId) === -1) edgeIds.push(call.edgeId);
      } else if (reward.kind === 'item') {
        calls.push(planItemGrant(reward, result.gameId, `rewards[${i}]`));
      } else {
        fail(ERROR_CODES.REWARD_FORBIDDEN, `unsupported reward kind ${reward.kind}`, { kind: reward.kind });
      }
    }
    for (let i = 0; i < edgeIds.length; i += 1) {
      calls.push({
        api: 'infrastructure.repairEdge',
        edgeId: edgeIds[i],
        when: 'only if that edge is still broken after maintenance.repair',
        reason: `minigame:${result.gameId}`,
        note: 'Compose at the call site. This plan does not import infrastructure.',
      });
    }
    if (result.itemDrops !== undefined && result.itemDrops !== null && !Array.isArray(result.itemDrops)) {
      fail(ERROR_CODES.INVALID_RESULT, 'result.itemDrops must be an array when present');
    }
    const itemDrops = Array.isArray(result.itemDrops) ? result.itemDrops : [];
    for (let i = 0; i < itemDrops.length; i += 1) {
      const drop = itemDrops[i];
      if (drop === null || typeof drop !== 'object' || Array.isArray(drop)) {
        fail(ERROR_CODES.INVALID_RESULT, `itemDrops[${i}] must be a plain object`);
      }
      calls.push(planItemGrant(drop, result.gameId, `itemDrops[${i}]`));
    }
    return freezeDeep({
      gameId: result.gameId,
      score: result.score,
      appliedToKernel: false,
      leaderboardSafe: result.leaderboardSafe,
      excludeFromLeaderboardScore: result.leaderboardSafe !== true,
      rankedUse: result.leaderboardSafe === true
        ? 'only when the published ruleset accepts this input log'
        : 'do-not-submit',
      rationale: result.rationale,
      calls,
    });
  }

  // Alias used by hosts that phrase the planner as grant planning.
  const planMinigameGrants = planHostRewards;

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optional: true,
    optionalSlice: true,
    mandatoryForSurvival: false,
    appliedToKernel: false,
    playable: false,
    leaderboardPolicy: 'offline-bonus-only',
    gameIds: games.GAME_IDS.slice(),
    createGame,
    applyInput,
    finish,
    planHostRewards,
    planMinigameGrants,
  });
}

module.exports = {
  ERROR_CODES,
  ALLOWED_RESOURCES,
  MinigameRulesError,
  createMinigameRules,
};
