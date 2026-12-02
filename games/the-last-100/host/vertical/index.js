'use strict';

/**
 * Vertical narrative host. Chains existing flows. Not Godot-playable.
 *
 * Intro crew accept, Slice A kernel scenario, attack interstitial, then
 * a presentation projection of the Slice A report. Not a finished bunker.
 */

const { runIntroFlow } = require('../intro');
const { runSliceAScenario } = require('../index');
const { runAttackInterstitial } = require('../attack');
const { projectHostReport } = require('../../presentation');

/**
 * @param {{seed?: number|string, templateId?: string, outcome?: 'victory'|'defeat'}} [options]
 */
function runVerticalNarrative(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const outcome = opts.outcome === undefined ? 'victory' : opts.outcome;

  const intro = runIntroFlow({ seed, templateId: opts.templateId });
  const sliceA = runSliceAScenario({
    seed,
    templateId: intro.crew.templateId,
  });
  const attack = runAttackInterstitial({ seed, outcome });
  const presentation = projectHostReport(sliceA);

  return {
    playable: false,
    godot: false,
    kernelBound: sliceA.kernelBound === true,
    kernelStepsWorld: true,
    scenarioId: 'the-last-100.vertical-narrative',
    seed,
    intro,
    sliceA,
    attack,
    presentation,
  };
}

module.exports = {
  runVerticalNarrative,
};
