'use strict';

/**
 * Host adapter for optional minigame rewards.
 *
 * Maps a scavenge score onto resource and Gold stocks. Rewards are
 * leaderboard-safe: they are not copied into scoreFromRun inputs.
 * This is not a playable UI and does not import the kernel.
 */

const scavengeTable = require('./scavenge.json');
const raidTable = require('./raid.json');
const pipePatchTable = require('./pipe-patch.json');
const powerBalanceTable = require('./power-balance.json');
const ruinCrawlTable = require('./ruin-crawl.json');
const cacheCrackTable = require('./cache-crack.json');
const convoyRunTable = require('./convoy-run.json');

const SCORE_INPUT_KEYS = Object.freeze([
  'schemaVersion',
  'seed',
  'ticksSurvived',
  'dayLengthTicks',
]);

const TABLES = Object.freeze({
  [scavengeTable.id]: scavengeTable,
  [raidTable.id]: raidTable,
  [pipePatchTable.id]: pipePatchTable,
  [powerBalanceTable.id]: powerBalanceTable,
  [ruinCrawlTable.id]: ruinCrawlTable,
  [cacheCrackTable.id]: cacheCrackTable,
  [convoyRunTable.id]: convoyRunTable,
});

class MinigameHostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MinigameHostError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new MinigameHostError(code, message);
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail('invalid-input', `${label} must be a plain object`);
  }
}

function copyBag(source) {
  const next = {};
  if (!source) return next;
  assertPlainObject(source, 'resources');
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    const name = keys[i];
    const amount = source[name];
    if (!Number.isInteger(amount) || amount < 0) {
      fail('invalid-stock', `resources.${name} must be a non-negative integer`);
    }
    next[name] = amount;
  }
  return next;
}

function copyLedger(ledger) {
  if (ledger === undefined || ledger === null) return { gold: 0 };
  assertPlainObject(ledger, 'ledger');
  const gold = ledger.gold === undefined ? 0 : ledger.gold;
  if (!Number.isInteger(gold) || gold < 0) {
    fail('invalid-ledger', 'ledger.gold must be a non-negative integer');
  }
  return { gold };
}

function addAmount(bag, name, amount) {
  const current = Object.hasOwn(bag, name) ? bag[name] : 0;
  const next = current + amount;
  if (!Number.isSafeInteger(next)) {
    fail('amount-overflow', `adding ${name} would overflow`);
  }
  bag[name] = next;
}

function findTier(table, score) {
  for (let i = 0; i < table.tiers.length; i += 1) {
    const tier = table.tiers[i];
    if (score >= tier.minScore && score <= tier.maxScore) return tier;
  }
  fail('unknown-tier', `no reward tier for score ${score}`);
  return null;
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

/**
 * Copy only survival-ranking fields. Drops minigame score, rewards, stocks.
 * @param {object} [run]
 */
function scoreInputsFromRun(run) {
  if (run === undefined || run === null) return null;
  assertPlainObject(run, 'run');
  const out = {};
  for (let i = 0; i < SCORE_INPUT_KEYS.length; i += 1) {
    const key = SCORE_INPUT_KEYS[i];
    if (Object.prototype.hasOwnProperty.call(run, key)) out[key] = run[key];
  }
  return freezeDeep(out);
}

/**
 * @param {{ledger?: {gold?: number}, resources?: object, result: {minigameId: string, score: number}, run?: object}} input
 */
function applyMinigameResult(input) {
  assertPlainObject(input, 'input');
  const result = input.result;
  assertPlainObject(result, 'result');
  if (typeof result.minigameId !== 'string' || result.minigameId.trim() === '') {
    fail('unknown-minigame', 'result.minigameId must be a non-empty string');
  }
  const table = TABLES[result.minigameId];
  if (!table) fail('unknown-minigame', `unknown minigame ${result.minigameId}`);
  if (!Number.isInteger(result.score) || result.score < table.scoreMin || result.score > table.scoreMax) {
    fail('invalid-score', `score must be an integer from ${table.scoreMin} to ${table.scoreMax}`);
  }

  const tier = findTier(table, result.score);
  const resources = copyBag(input.resources);
  const granted = {};
  const resourceIds = Object.keys(tier.resources || {});
  for (let i = 0; i < resourceIds.length; i += 1) {
    const name = resourceIds[i];
    const amount = tier.resources[name];
    addAmount(resources, name, amount);
    granted[name] = amount;
  }

  const goldDelta = Number.isInteger(tier.gold) ? tier.gold : 0;
  const ledger = copyLedger(input.ledger);
  if (goldDelta > 0) {
    addAmount(ledger, 'gold', goldDelta);
    granted.gold = goldDelta;
  }

  return freezeDeep({
    playable: false,
    godot: false,
    product: false,
    leaderboardSafe: table.leaderboardSafe === true,
    minigameId: table.id,
    score: result.score,
    rewards: granted,
    ledger,
    resources,
    scoreInputs: scoreInputsFromRun(input.run),
  });
}

module.exports = {
  MinigameHostError,
  SCORE_INPUT_KEYS,
  SCAVENGE_TABLE: scavengeTable,
  RAID_TABLE: raidTable,
  PIPE_PATCH_TABLE: pipePatchTable,
  POWER_BALANCE_TABLE: powerBalanceTable,
  RUIN_CRAWL_TABLE: ruinCrawlTable,
  CACHE_CRACK_TABLE: cacheCrackTable,
  CONVOY_RUN_TABLE: convoyRunTable,
  scoreInputsFromRun,
  applyMinigameResult,
};
