'use strict';

/**
 * Headless tower-defense smoke. Descriptor only.
 *
 * Starts Dust Gate and records an explicit victory or defeat.
 * Does not simulate combat, does not import the kernel, and does not
 * load cinematic video or still bytes.
 */

const table = require('../../content/tower-defense.json');
const { createTowerDefenseRules, OUTCOMES } = require('../../rules/tower-defense');

const DUST_GATE = 'td.level.dust-gate';
const ATTACK_APPROACH_STILL = 'res://assets/cinematics/attack-approach.jpg';

class TdSmokeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TdSmokeError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new TdSmokeError(code, message);
}

/**
 * @param {{outcome?: 'victory'|'defeat'}} [options]
 */
function runTdSmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const outcome = opts.outcome === undefined ? OUTCOMES.VICTORY : opts.outcome;
  if (outcome !== OUTCOMES.VICTORY && outcome !== OUTCOMES.DEFEAT) {
    fail('unknown-outcome', 'outcome must be victory or defeat');
  }

  const td = createTowerDefenseRules(table);
  const level = td.levelOf(DUST_GATE);
  let campaign = td.createCampaign();
  campaign = td.startLevel(campaign, { levelId: DUST_GATE });
  const started = campaign.active;
  campaign = td.resolveLevel(campaign, { levelId: DUST_GATE, outcome });
  const result = campaign.results[0];

  return {
    playable: false,
    godot: false,
    kernelBound: false,
    kernelStepsWorld: false,
    playableCombat: td.playableCombat,
    combatSimulated: td.combatSimulated,
    notInSliceA: td.notInSliceA === true,
    includedInSliceA: td.includedInSliceA,
    separateLevels: td.separateLevels,
    inBunkerTickOnly: td.inBunkerTickOnly,
    scenarioId: 'the-last-100.td.dust-gate.smoke',
    levelId: DUST_GATE,
    levelName: level.name,
    waves: level.waves.slice(),
    entryCost: {
      ammunition: level.entryCost.ammunition,
      power: level.entryCost.power,
      gold: level.entryCost.gold,
    },
    started: {
      levelId: started.levelId,
      status: started.status,
      combatSimulated: started.combatSimulated,
    },
    outcome: result.outcome,
    combatSimulatedOnResult: result.combatSimulated,
    cinematic: {
      attackApproachStill: ATTACK_APPROACH_STILL,
      videoLoaded: false,
      stillLoaded: false,
    },
  };
}

module.exports = {
  DUST_GATE,
  ATTACK_APPROACH_STILL,
  runTdSmoke,
};
