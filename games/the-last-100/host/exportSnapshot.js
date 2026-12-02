'use strict';

/**
 * Writes Slice A and intro-flow snapshots as JSON for the Godot file bridge.
 * Godot reads the files. This module does not start Godot and does not
 * mark the game playable.
 */

const fs = require('node:fs');
const path = require('node:path');

const { runSliceAScenario } = require('./index');
const { runIntroFlow } = require('./intro');
const { projectHostReport } = require('../presentation');

const DEFAULT_OUT = path.join(__dirname, '..', 'godot', 'data', 'live');
const HOST_FILE = 'slice_a_host_report.json';
const CREW_FILE = 'intro_flow.json';

function exportHostSnapshots(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const templateId = opts.templateId || 'crew.shape.mixed';
  const difficultyId = opts.difficultyId || 'standard';
  const outDir = opts.outDir || DEFAULT_OUT;

  const scenario = runSliceAScenario({ seed, templateId, difficultyId });
  const projected = projectHostReport(scenario);
  const intro = runIntroFlow({ seed, templateId });
  const overlay = projected.overlay && projected.overlay.snapshot
    ? projected.overlay.snapshot
    : { edges: [] };

  const hostDoc = {
    bridge: 'file',
    playable: false,
    godotCallsNode: false,
    live: true,
    seed: scenario.seed,
    tick: scenario.tick,
    stateHash: scenario.stateHash,
    note: 'Written by the Node host. Godot only reads this file. Not a playable game.',
    hud: projected.hud.snapshot,
    overlay,
  };
  const crewDoc = {
    bridge: 'file',
    playable: false,
    godotCallsNode: false,
    live: true,
    seed: intro.seed,
    templateId: intro.crew.templateId,
    ok: intro.crew.ok === true,
    pointsRemaining: intro.crew.remainingPoints,
    crewSize: intro.crew.size,
    members: intro.crew.members,
    note: 'Written by the intro host. Godot only reads this file. Not a live accept inside Godot.',
  };

  fs.mkdirSync(outDir, { recursive: true });
  const hostPath = path.join(outDir, HOST_FILE);
  const crewPath = path.join(outDir, CREW_FILE);
  fs.writeFileSync(hostPath, `${JSON.stringify(hostDoc, null, 2)}\n`);
  fs.writeFileSync(crewPath, `${JSON.stringify(crewDoc, null, 2)}\n`);
  return {
    playable: false,
    godotCallsNode: false,
    hostPath,
    crewPath,
    hostDoc,
    crewDoc,
  };
}

module.exports = {
  DEFAULT_OUT,
  HOST_FILE,
  CREW_FILE,
  exportHostSnapshots,
};
