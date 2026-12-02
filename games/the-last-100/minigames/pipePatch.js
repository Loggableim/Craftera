'use strict';

/**
 * Pipe Patch scoring stub.
 *
 * Connect the seeded inlet-to-outlet chain before the attempt budget
 * runs out. Success emits infrastructure damage-tag reductions for the
 * host. This module does not call maintenance or infrastructure.
 */

const {
  ERROR_CODES,
  fail,
  freezeDeep,
  normalizeSeed,
  rngFor,
  readOptions,
  optionalId,
  rejectForbiddenInputKeys,
  canonicalInput,
  transcriptDigest,
  resultDigest,
  rationale,
  copyState,
} = require('./shared');

const ID = 'pipe-patch';
const TIME_LIMIT = 6;
const NODES = Object.freeze(['inlet', 'n0', 'n1', 'n2', 'outlet']);

const RATIONALE = rationale('Pipe Patch maps a timed connection puzzle onto infrastructure damage-tag reductions. The game does not call maintenance.repair or infrastructure.repairEdge.');

function linkKey(from, to) {
  return from < to ? `${from}|${to}` : `${to}|${from}`;
}

function shuffle(items, next) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function chainFromSeed(seed) {
  const next = rngFor('pipe', seed);
  const mids = shuffle(['n0', 'n1', 'n2'], next);
  const chain = ['inlet', mids[0], mids[1], mids[2], 'outlet'];
  const links = [];
  for (let i = 0; i < chain.length - 1; i += 1) {
    links.push({ from: chain[i], to: chain[i + 1] });
  }
  return links;
}

function decoyFor(correct) {
  const candidates = [
    { from: 'n0', to: 'n1' },
    { from: 'n0', to: 'n2' },
    { from: 'n1', to: 'n2' },
    { from: 'n0', to: 'outlet' },
    { from: 'n1', to: 'inlet' },
    { from: 'n2', to: 'inlet' },
  ];
  for (let i = 0; i < candidates.length; i += 1) {
    if (!correct[linkKey(candidates[i].from, candidates[i].to)]) return candidates[i];
  }
  return { from: 'n0', to: 'outlet' };
}

function keysFor(links) {
  const correct = {};
  const keys = [];
  for (let i = 0; i < links.length; i += 1) {
    const key = linkKey(links[i].from, links[i].to);
    if (correct[key]) fail(ERROR_CODES.INVALID_INPUT, 'pipe links must be unique');
    correct[key] = true;
    keys.push(key);
  }
  return { correct, keys };
}

function readLinks(options, seed) {
  if (options.links === undefined) {
    const links = chainFromSeed(seed);
    const keyed = keysFor(links);
    return {
      links,
      correctKeys: keyed.keys,
      decoys: [decoyFor(keyed.correct)],
      boardSource: 'seed',
    };
  }
  if (!Array.isArray(options.links) || options.links.length !== 4) {
    fail(ERROR_CODES.INVALID_INPUT, 'links must be four connections');
  }
  const links = [];
  for (let i = 0; i < options.links.length; i += 1) {
    const row = options.links[i];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail(ERROR_CODES.INVALID_INPUT, `links[${i}] must be a plain object`);
    }
    if (typeof row.from !== 'string' || NODES.indexOf(row.from) === -1) {
      fail(ERROR_CODES.UNKNOWN_NODE, `links[${i}].from is not a pipe node`);
    }
    if (typeof row.to !== 'string' || NODES.indexOf(row.to) === -1) {
      fail(ERROR_CODES.UNKNOWN_NODE, `links[${i}].to is not a pipe node`);
    }
    if (row.from === row.to) fail(ERROR_CODES.INVALID_INPUT, 'a pipe link needs two nodes');
    links.push({ from: row.from, to: row.to });
  }
  const keyed = keysFor(links);
  let decoys = [decoyFor(keyed.correct)];
  if (options.decoys !== undefined) {
    if (!Array.isArray(options.decoys)) fail(ERROR_CODES.INVALID_INPUT, 'decoys must be an array');
    decoys = [];
    for (let i = 0; i < options.decoys.length; i += 1) {
      const row = options.decoys[i];
      if (typeof row.from !== 'string' || typeof row.to !== 'string') {
        fail(ERROR_CODES.INVALID_INPUT, `decoys[${i}] needs from and to`);
      }
      decoys.push({ from: row.from, to: row.to });
    }
  }
  return {
    links,
    correctKeys: keyed.keys,
    decoys,
    boardSource: 'override',
  };
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readLinks(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    attempts: 0,
    wrongAttempts: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'attempts',
    boardSource: board.boardSource,
    assetId: optionalId(opts.assetId, 'assetId'),
    edgeId: optionalId(opts.edgeId, 'edgeId'),
    board: {
      nodes: NODES.slice(),
      links: board.links,
      correctKeys: board.correctKeys,
      decoys: board.decoys,
    },
    connectedKeys: [],
    attemptedKeys: [],
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.attempts >= next.timeLimit) {
    fail(ERROR_CODES.TIME_EXPIRED, 'pipe attempt budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  if (input.type !== 'connect') {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be connect');
  }
  if (typeof input.from !== 'string' || typeof input.to !== 'string') {
    fail(ERROR_CODES.INVALID_INPUT, 'connect requires from and to strings');
  }
  if (input.from === input.to) fail(ERROR_CODES.INVALID_INPUT, 'a pipe link needs two nodes');
  if (NODES.indexOf(input.from) === -1 || NODES.indexOf(input.to) === -1) {
    fail(ERROR_CODES.UNKNOWN_NODE, 'connect nodes must be on the pipe board');
  }
  const key = linkKey(input.from, input.to);
  if (next.attemptedKeys.indexOf(key) !== -1) {
    fail(ERROR_CODES.DUPLICATE_LINK, 'that pipe link was already attempted', { key });
  }
  const correct = next.board.correctKeys.indexOf(key) !== -1;
  next.attemptedKeys.push(key);
  next.attempts += 1;
  if (correct) next.connectedKeys.push(key);
  else next.wrongAttempts += 1;
  next.inputs.push({ type: 'connect', from: input.from, to: input.to });
  next.transcript.push(canonicalInput(input));
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  if (!Array.isArray(next.connectedKeys) || !Number.isInteger(next.wrongAttempts)) {
    fail(ERROR_CODES.INVALID_STATE, 'pipe state is missing connection records');
  }
  const success = next.connectedKeys.length === next.board.links.length;
  const perfect = success && next.wrongAttempts === 0;
  const score = success ? Math.max(25, 100 - (next.wrongAttempts * 15)) : 0;
  const rewards = [];
  if (success) {
    rewards.push({
      kind: 'infra-damage',
      tag: 'wear.damaged',
      reduction: 25,
      assetId: next.assetId,
      edgeId: next.edgeId,
    });
    if (perfect) {
      rewards.push({
        kind: 'infra-damage',
        tag: 'infrastructure-fault',
        reduction: 25,
        assetId: next.assetId,
        edgeId: null,
      });
    }
  }
  const transcript = transcriptDigest(ID, next.seed, next.transcript);
  return freezeDeep({
    gameId: ID,
    seed: next.seed,
    score,
    scoreScale: 'points-0-100',
    success,
    perfect,
    rewards,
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
    stepsResolved: next.attempts,
    transcriptDigest: transcript,
    resultDigest: resultDigest(ID, next.seed, score, rewards, transcript),
  });
}

module.exports = {
  id: ID,
  TIME_LIMIT,
  NODES,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
