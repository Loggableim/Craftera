'use strict';

/**
 * Attack interstitial host flow. Not playable combat.
 *
 * Optional cinematic path strings, Dust Gate TD smoke, then a raid-scare
 * morale tag. Does not import the kernel and does not load still or video
 * bytes.
 */

const { runTdSmoke } = require('../tower-defense');
const { createMoraleRules } = require('../../rules/morale');

const RAID_SCARE = 'raid-scare';
const CINEMATIC_STILL = 'games/the-last-100/design/cinematics/attack-approach.jpg';
const CINEMATIC_VIDEO = 'games/the-last-100/design/cinematics/ASSET_CINEMATIC_ATTACK.mp4';
const CINEMATIC_INTRO_VIDEO = 'games/the-last-100/design/cinematics/intro-bunker.mp4';
const CINEMATIC_INTRO_STILL = 'games/the-last-100/design/cinematics/ASSET_CINEMATIC_ATTACK_STILL.jpg';

/**
 * @param {{seed?: number|string, outcome?: 'victory'|'defeat', cinematicAsset?: string}} [options]
 */
function runAttackInterstitial(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const outcome = opts.outcome === undefined ? 'victory' : opts.outcome;
  const still = typeof opts.cinematicAsset === 'string' && opts.cinematicAsset.trim() !== ''
    ? opts.cinematicAsset
    : CINEMATIC_STILL;

  const td = runTdSmoke({ outcome });

  const moraleRules = createMoraleRules();
  const before = moraleRules.createWard();
  const ward = moraleRules.applyEvent(before, { eventId: RAID_SCARE });

  return {
    playable: false,
    godot: false,
    kernelBound: false,
    playableCombat: false,
    scenarioId: 'the-last-100.attack.interstitial',
    seed,
    td,
    morale: {
      notInSliceA: moraleRules.notInSliceA === true,
      appliedToKernel: ward.appliedToKernel === true,
      eventId: RAID_SCARE,
      moodBefore: before.mood,
      mood: ward.mood,
      bandId: ward.bandId,
      tags: ward.events[0].tags.slice(),
    },
    cinematic: {
      still,
      video: CINEMATIC_VIDEO,
      introStill: CINEMATIC_INTRO_STILL,
      introVideo: CINEMATIC_INTRO_VIDEO,
      videoLoaded: false,
      stillLoaded: false,
    },
  };
}

module.exports = {
  RAID_SCARE,
  CINEMATIC_STILL,
  CINEMATIC_VIDEO,
  CINEMATIC_INTRO_STILL,
  CINEMATIC_INTRO_VIDEO,
  runAttackInterstitial,
};
