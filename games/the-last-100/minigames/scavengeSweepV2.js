'use strict';

// Scavenge v2 is isolated from v1: the original seed board and reward tiers
// remain unchanged, while two expedition tools allow a risky search.
const v1 = require('./scavengeSweep');
const {
  ERROR_CODES, fail, freezeDeep, clonePlain, assertPlainObject, canonicalInput,
  rngFor, transcriptDigest, resultDigest,
} = require('./shared');

const VERSION = 2;
const TOOL_BUDGET = 2;
const DIGEST_ID = 'scavenge-sweep:v2:tools:2';
const TRANSCRIPT_ID = 'scavenge-sweep|v2|tools:2';

function createGame(seed, options) {
  if (options !== undefined) {
    assertPlainObject(options, 'options');
    if (Object.keys(options).length) fail(ERROR_CODES.INVALID_INPUT, 'v2 does not accept board overrides');
  }
  return freezeDeep({ ...clonePlain(v1.createGame(seed)), rulesVersion: VERSION, toolsRemaining: TOOL_BUDGET });
}

function applyInput(state, input) {
  assertPlainObject(state, 'state', ERROR_CODES.INVALID_STATE);
  if (state.gameId !== v1.id || state.rulesVersion !== VERSION || !Number.isInteger(state.toolsRemaining)
      || state.toolsRemaining < 0 || state.toolsRemaining > TOOL_BUDGET) {
    fail(ERROR_CODES.INVALID_STATE, 'invalid scavenge v2 state');
  }
  assertPlainObject(input, 'input');
  const allowed = input.type === 'pass' ? ['type', 'step', 'lane'] : ['type', 'step', 'lane'];
  if (Object.keys(input).some((key) => !allowed.includes(key))) fail(ERROR_CODES.INVALID_INPUT, 'unexpected input key');
  if (!['sweep', 'drag', 'risk', 'pass'].includes(input.type)) fail(ERROR_CODES.INVALID_INPUT, 'invalid action');
  if (!Number.isInteger(input.step) || input.step !== state.step) fail(ERROR_CODES.STEP_OUT_OF_ORDER, 'step must be the next search');
  if (state.step >= state.timeLimit) fail(ERROR_CODES.TIME_EXPIRED, 'search budget spent');
  if (input.type === 'pass') {
    if (input.lane !== undefined && input.lane !== null) fail(ERROR_CODES.INVALID_INPUT, 'pass has no lane');
    return v1.applyInput(state, { type: 'pass', step: input.step });
  }
  if (!Number.isInteger(input.lane) || input.lane < 0 || input.lane > 2) fail(ERROR_CODES.INVALID_INPUT, 'invalid lane');
  const canonical = { type: input.type, step: input.step, lane: input.lane };
  if (input.type !== 'risk') return v1.applyInput(state, canonical);
  const spawn = state.board.spawns[state.step];
  if (state.toolsRemaining <= 0 || spawn.kind === 'hazard' || spawn.lane !== input.lane) {
    fail(ERROR_CODES.INVALID_INPUT, 'risk requires a tool and a matching safe find');
  }
  const success = rngFor('scavenge-risk-v2', `${state.seed}:${state.step}`)() % 100 < 50;
  const next = clonePlain(state);
  next.toolsRemaining -= 1;
  next.resolutions.push({step: state.step, type: 'risk', lane: input.lane,
    outcome: success ? 'risk-success' : 'risk-fail', points: success ? 25 : -5});
  next.inputs.push(canonical);
  next.transcript.push(canonicalInput(canonical));
  next.step += 1;
  return freezeDeep(next);
}

function finish(state) {
  if (state.rulesVersion !== VERSION) fail(ERROR_CODES.INVALID_STATE, 'not a scavenge v2 state');
  const original = v1.finish(state);
  const transcript = transcriptDigest(TRANSCRIPT_ID, state.seed, state.transcript);
  return freezeDeep({ ...original, rulesVersion: VERSION, transcriptDigest: transcript,
    resultDigest: resultDigest(DIGEST_ID, state.seed, original.score, original.rewards, transcript) });
}

module.exports = { VERSION, TOOL_BUDGET, createGame, applyInput, finish };
