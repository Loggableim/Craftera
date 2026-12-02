'use strict';

/**
 * Ruin Crawl scoring stub.
 *
 * Six site picks. Enter a site or skip/pass. Seeded kinds include
 * construction loot, medicine, hazard, and empty. Score maps through a
 * grant table favoring construction materials. No kernel writes.
 */

const {
  ERROR_CODES,
  fail,
  freezeDeep,
  normalizeSeed,
  rngFor,
  readOptions,
  rejectForbiddenInputKeys,
  canonicalInput,
  transcriptDigest,
  resultDigest,
  rationale,
  copyState,
  clampInt,
} = require('./shared');

const ID = 'ruin-crawl';
const TIME_LIMIT = 6;
const SITE_COUNT = 6;
const KINDS = Object.freeze([
  'metal',
  'wood',
  'construction-material',
  'medicine',
  'hazard',
  'empty',
]);

const GRANT_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 19, resources: Object.freeze([]) }),
  Object.freeze({
    minScore: 20,
    maxScore: 49,
    resources: Object.freeze([
      Object.freeze({ resource: 'construction-material', amount: 1, label: 'construction-material' }),
    ]),
  }),
  Object.freeze({
    minScore: 50,
    maxScore: 79,
    resources: Object.freeze([
      Object.freeze({ resource: 'construction-material', amount: 1, label: 'construction-material' }),
      Object.freeze({ resource: 'metal', amount: 1, label: 'metal' }),
      Object.freeze({ resource: 'wood', amount: 1, label: 'wood' }),
    ]),
  }),
  Object.freeze({
    minScore: 80,
    maxScore: 100,
    resources: Object.freeze([
      Object.freeze({ resource: 'construction-material', amount: 2, label: 'construction-material' }),
      Object.freeze({ resource: 'metal', amount: 1, label: 'metal' }),
      Object.freeze({ resource: 'wood', amount: 1, label: 'wood' }),
      Object.freeze({ resource: 'medicine', amount: 1, label: 'medicine' }),
    ]),
  }),
]);

const RATIONALE = rationale(
  'Ruin Crawl maps six site picks onto construction-material, metal, wood, and medicine.',
);

function sitesFromSeed(seed) {
  const next = rngFor('ruin', seed);
  const sites = [];
  for (let site = 0; site < SITE_COUNT; site += 1) {
    sites.push({
      site,
      kind: KINDS[next() % KINDS.length],
    });
  }
  return sites;
}

function copyResources(resources) {
  const copy = [];
  for (let i = 0; i < resources.length; i += 1) {
    copy.push({
      resource: resources[i].resource,
      amount: resources[i].amount,
      label: resources[i].label,
    });
  }
  return copy;
}

function readSites(options, seed) {
  if (options.sites === undefined) {
    return { sites: sitesFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.sites) || options.sites.length !== SITE_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, `sites must be an array of ${SITE_COUNT}`);
  }
  const sites = [];
  for (let i = 0; i < options.sites.length; i += 1) {
    const row = options.sites[i];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail(ERROR_CODES.INVALID_INPUT, `sites[${i}] must be a plain object`);
    }
    if (row.site !== i) fail(ERROR_CODES.INVALID_INPUT, `sites[${i}].site must be ${i}`);
    if (KINDS.indexOf(row.kind) === -1) {
      fail(ERROR_CODES.INVALID_INPUT, `sites[${i}].kind is not a ruin site`);
    }
    sites.push({ site: i, kind: row.kind });
  }
  return { sites, boardSource: 'override' };
}

function pointsFor(kind, entered) {
  if (!entered) return { points: 0, outcome: 'skip' };
  if (kind === 'hazard') return { points: -15, outcome: 'hazard' };
  if (kind === 'empty') return { points: 0, outcome: 'empty' };
  if (kind === 'metal') return { points: 20, outcome: 'metal' };
  if (kind === 'wood') return { points: 15, outcome: 'wood' };
  if (kind === 'medicine') return { points: 15, outcome: 'medicine' };
  return { points: 25, outcome: 'construction-material' };
}

function resourcesForScore(score) {
  for (let i = 0; i < GRANT_TABLE.length; i += 1) {
    const row = GRANT_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return copyResources(row.resources);
  }
  fail(ERROR_CODES.INVALID_STATE, `no ruin grant for score ${score}`);
  return [];
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readSites(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    step: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'steps',
    boardSource: board.boardSource,
    board: { sites: board.sites },
    resolutions: [],
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.step >= next.timeLimit) {
    fail(ERROR_CODES.TIME_EXPIRED, 'ruin step budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  const type = input.type;
  if (type !== 'enter' && type !== 'skip' && type !== 'pass') {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be enter, skip, or pass');
  }
  if (!Number.isInteger(input.step)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.step must be an integer');
  }
  if (input.step !== next.step) {
    fail(ERROR_CODES.STEP_OUT_OF_ORDER, 'input.step must be the next ruin step', {
      expected: next.step,
      step: input.step,
    });
  }
  if (!Number.isInteger(input.site) || input.site < 0 || input.site >= SITE_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, 'site must be 0 through 5');
  }
  if (input.site !== next.step) {
    fail(ERROR_CODES.INVALID_INPUT, 'site must match the current step');
  }
  const site = next.board.sites[next.step];
  const entered = type === 'enter';
  const scored = pointsFor(site.kind, entered);
  next.resolutions.push({
    step: next.step,
    type: type === 'pass' ? 'skip' : type,
    site: input.site,
    kind: site.kind,
    outcome: scored.outcome,
    points: scored.points,
  });
  next.inputs.push({
    type: type === 'pass' ? 'skip' : type,
    step: input.step,
    site: input.site,
  });
  next.transcript.push(canonicalInput(input));
  next.step += 1;
  return freezeDeep(next);
}

function rollItemDrops(seed, score) {
  // Optional conditioned gear from the shared loot catalog. Host applies later.
  if (score < 20) return [];
  let createLootItemRules;
  let pack;
  try {
    createLootItemRules = require('../rules/loot-items').createLootItemRules;
    pack = require('../content/loot-items.json');
  } catch (_err) {
    return [];
  }
  const rules = createLootItemRules(pack);
  const lucky = score >= 80;
  const count = score >= 80 ? 2 : 1;
  const categories = ['materials', 'tools', 'gear', 'weapons', 'electronics'];
  const drops = [];
  for (let i = 0; i < count; i += 1) {
    const category = categories[(hashSeed(`${seed}:item-cat:${i}`) >>> 0) % categories.length];
    drops.push(rules.rollDrop(`${seed}:item:${i}`, { category, lucky }).drop);
  }
  return drops;
}

function hashSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function finish(state) {
  const next = copyState(state, ID);
  if (!Array.isArray(next.resolutions) || next.resolutions.length !== next.step) {
    fail(ERROR_CODES.INVALID_STATE, 'ruin resolutions do not match step');
  }
  let raw = 0;
  for (let i = 0; i < next.resolutions.length; i += 1) raw += next.resolutions[i].points;
  const score = clampInt(raw, 0, 100);
  const resources = resourcesForScore(score);
  const rewards = [];
  for (let i = 0; i < resources.length; i += 1) {
    rewards.push({
      kind: 'resource',
      resource: resources[i].resource,
      amount: resources[i].amount,
      label: resources[i].label,
    });
  }
  // Item drops stay off the resource reward digest so grant tables stay stable.
  const itemDrops = rollItemDrops(next.seed, score);
  const transcript = transcriptDigest(ID, next.seed, next.transcript);
  return freezeDeep({
    gameId: ID,
    seed: next.seed,
    score,
    scoreScale: 'points-0-100',
    rewards,
    itemDrops,
    leaderboardSafe: false,
    rationale: RATIONALE,
    deterministic: true,
    boardSource: next.boardSource,
    optional: true,
    mandatoryForSurvival: false,
    appliedToKernel: false,
    playable: false,
    product: false,
    inputCount: next.inputs.length,
    timeLimit: next.timeLimit,
    timeUnit: next.timeUnit,
    stepsResolved: next.step,
    transcriptDigest: transcript,
    resultDigest: resultDigest(ID, next.seed, score, rewards, transcript),
  });
}

module.exports = {
  id: ID,
  TIME_LIMIT,
  SITE_COUNT,
  KINDS,
  GRANT_TABLE,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
