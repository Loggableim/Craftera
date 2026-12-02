'use strict';

/**
 * Intro host flow. Not playable.
 *
 * Cinematic path strings, founding-crew template accept, optional crew
 * snapshot. Does not import the kernel and does not load video or mockup
 * bytes.
 */

const foundingCrewTable = require('../../content/founding-crew.json');
const { createFoundingCrewRules } = require('../../rules/founding-crew');
const { projectCrewSnapshot } = require('../../presentation');

const DEFAULT_TEMPLATE = 'crew.shape.mixed';
const ALLOWED_TEMPLATES = Object.freeze([
  'crew.shape.mixed',
  'crew.shape.expert-heavy',
]);
const CINEMATIC_INTRO_VIDEO = 'games/the-last-100/design/cinematics/intro-bunker.mp4';
const MOCKUP_CUTAWAY = 'games/the-last-100/design/mockups/concept-bunker-cutaway.jpg';
const MOCKUP_ROOM = 'games/the-last-100/design/mockups/concept-room-closeup.jpg';
const MOCKUP_HUD = 'games/the-last-100/design/mockups/concept-hud-resource-bar.jpg';

class IntroHostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'IntroHostError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new IntroHostError(code, message);
}

function crewLines(crew) {
  const lines = Array.isArray(crew.members) ? crew.members : [];
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || typeof line.archetype !== 'string' || !Number.isInteger(line.count)) continue;
    out.push({ archetype: line.archetype, count: line.count });
  }
  return out;
}

/**
 * @param {{seed?: number|string, templateId?: string}} [options]
 */
function runIntroFlow(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const templateId = opts.templateId || DEFAULT_TEMPLATE;
  if (ALLOWED_TEMPLATES.indexOf(templateId) === -1) {
    fail('unknown-template', 'intro flow accepts mixed or expert-heavy');
  }

  const rules = createFoundingCrewRules(foundingCrewTable);
  const crew = rules.fromTemplate(templateId);
  const snapshot = projectCrewSnapshot(crew);

  return {
    playable: false,
    godot: false,
    kernelBound: false,
    kernelStepsWorld: false,
    scenarioId: 'the-last-100.intro',
    seed,
    cinematic: {
      introVideo: CINEMATIC_INTRO_VIDEO,
      mockupCutaway: MOCKUP_CUTAWAY,
      mockupRoom: MOCKUP_ROOM,
      mockupHud: MOCKUP_HUD,
      videoLoaded: false,
      stillLoaded: false,
    },
    crew: {
      templateId: crew.templateId,
      ok: crew.ok === true,
      size: crew.size,
      cost: crew.cost,
      remainingPoints: crew.remainingPoints,
      capacity: rules.capacity,
      budget: rules.budget,
      creationPointsAreNotGold: rules.creationPointsAreNotGold === true,
      members: crewLines(crew),
    },
    crewSnapshot: snapshot,
  };
}

module.exports = {
  DEFAULT_TEMPLATE,
  ALLOWED_TEMPLATES,
  CINEMATIC_INTRO_VIDEO,
  MOCKUP_CUTAWAY,
  MOCKUP_ROOM,
  MOCKUP_HUD,
  runIntroFlow,
};
