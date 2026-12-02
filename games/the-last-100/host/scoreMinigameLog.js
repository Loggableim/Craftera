'use strict';

/**
 * Scores a Last 100 mini-game from a seed + input log.
 * Reuses minigames createGame / applyInput / finish.
 * Does not touch the simulation kernel. appliedToKernel stays false.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyInput, finish, GAME_IDS } = require('../minigames');

const DEFAULT_OUT = path.join(__dirname, '..', 'godot', 'data', 'live');
const RESULT_FILE = 'scavenge_result.json';

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be a plain object`);
  }
}

/**
 * @param {{gameId?: string, seed: string|number, inputs: object[], options?: object}} log
 */
function scoreMinigameLog(log) {
  assertPlainObject(log, 'log');
  const gameId = log.gameId === undefined ? 'scavenge-sweep' : log.gameId;
  if (typeof gameId !== 'string' || GAME_IDS.indexOf(gameId) === -1) {
    throw new Error(`unknown mini-game ${gameId}`);
  }
  if (!Array.isArray(log.inputs)) {
    throw new Error('log.inputs must be an array');
  }
  let state = createGame(gameId, log.seed, log.options);
  for (let i = 0; i < log.inputs.length; i += 1) {
    state = applyInput(state, log.inputs[i]);
  }
  const result = finish(state);
  return {
    ok: true,
    playable: false,
    appliedToKernel: false,
    godotCallsNode: false,
    presentationOnly: true,
    gameId: result.gameId,
    seed: result.seed,
    score: result.score,
    rewards: result.rewards,
    transcriptDigest: result.transcriptDigest,
    resultDigest: result.resultDigest,
    inputCount: result.inputCount,
    stepsResolved: result.stepsResolved,
    result,
  };
}

/**
 * @param {object} log
 * @param {{outDir?: string, outFile?: string}} [options]
 */
function writeMinigameResult(log, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const outDir = opts.outDir || DEFAULT_OUT;
  const outFile = opts.outFile || RESULT_FILE;
  const scored = scoreMinigameLog(log);
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, outFile);
  const doc = {
    bridge: 'file',
    playable: false,
    appliedToKernel: false,
    godotCallsNode: false,
    presentationOnly: true,
    note: 'Scored by the Node mini-game log helper. Presentation-only. Not a kernel grant.',
    gameId: scored.gameId,
    seed: scored.seed,
    score: scored.score,
    rewards: scored.rewards,
    transcriptDigest: scored.transcriptDigest,
    resultDigest: scored.resultDigest,
    inputCount: scored.inputCount,
    stepsResolved: scored.stepsResolved,
  };
  fs.writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`);
  return { ...scored, outPath, doc };
}

module.exports = {
  DEFAULT_OUT,
  RESULT_FILE,
  scoreMinigameLog,
  writeMinigameResult,
};
