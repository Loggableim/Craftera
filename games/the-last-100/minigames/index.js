'use strict';

/**
 * Last 100 mini-game scoring stubs.
 *
 * createGame(seed) / applyInput / finish. Rewards are data for the host.
 * Not a playable session and not the simulation kernel.
 */

const { ERROR_CODES, MinigameError, fail } = require('./shared');
const scavengeSweep = require('./scavengeSweep');
const pipePatch = require('./pipePatch');
const powerBalance = require('./powerBalance');
const ruinCrawl = require('./ruinCrawl');
const cacheCrack = require('./cacheCrack');
const raidHold = require('./raidHold');
const convoyRun = require('./convoyRun');

const GAMES = Object.freeze({
  [scavengeSweep.id]: scavengeSweep,
  [pipePatch.id]: pipePatch,
  [powerBalance.id]: powerBalance,
  [ruinCrawl.id]: ruinCrawl,
  [cacheCrack.id]: cacheCrack,
  [raidHold.id]: raidHold,
  [convoyRun.id]: convoyRun,
});

const GAME_IDS = Object.freeze([
  scavengeSweep.id,
  pipePatch.id,
  powerBalance.id,
  ruinCrawl.id,
  cacheCrack.id,
  raidHold.id,
  convoyRun.id,
]);

function requireGame(gameId) {
  if (typeof gameId !== 'string' || !GAMES[gameId]) {
    fail(ERROR_CODES.UNKNOWN_GAME, `unknown mini-game ${gameId}`, { gameId });
  }
  return GAMES[gameId];
}

function createGame(gameId, seed, options) {
  return requireGame(gameId).createGame(seed, options);
}

function applyInput(state, input) {
  if (state === null || typeof state !== 'object' || Array.isArray(state) || typeof state.gameId !== 'string') {
    fail(ERROR_CODES.INVALID_STATE, 'state.gameId is required');
  }
  return requireGame(state.gameId).applyInput(state, input);
}

function finish(state) {
  if (state === null || typeof state !== 'object' || Array.isArray(state) || typeof state.gameId !== 'string') {
    fail(ERROR_CODES.INVALID_STATE, 'state.gameId is required');
  }
  return requireGame(state.gameId).finish(state);
}

module.exports = {
  GAME_IDS,
  ERROR_CODES,
  MinigameError,
  scavengeSweep,
  pipePatch,
  powerBalance,
  ruinCrawl,
  cacheCrack,
  raidHold,
  convoyRun,
  createGame,
  applyInput,
  finish,
};
