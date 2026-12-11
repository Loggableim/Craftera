'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { runSeededHostReport } = require('./demoReport');

/**
 * Writes the seeded HUD report beside the Godot project.
 * Godot reads the file. This does not start Godot and does not
 * mark the 365-day survival gate.
 */

const SIM_ACCEPT_FILE = 'sim_accept_report.json';
// Neutral engine-side default (was `games/the-last-100/godot/data/live`; that// game now lives in Loggableim/the-last-100 and passes an explicit `outDir`).
const DEFAULT_OUT = path.join('data', 'reports');

function writeSeededHostReport(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const report = runSeededHostReport({ seed: opts.seed === undefined ? 1 : opts.seed });
  if (report.playable !== false || report.godotCallsNode !== false || report.meets365DaySurvivalGate !== false) {
    throw new Error('seeded host report must stay unplayable and off the 365-day gate');
  }
  const outDir = opts.outDir || DEFAULT_OUT;
  fs.mkdirSync(outDir, { recursive: true });
  const filePath = path.join(outDir, SIM_ACCEPT_FILE);
  fs.writeFileSync(filePath, `${JSON.stringify(report, null, 2)}\n`);
  return {
    filePath,
    fileName: SIM_ACCEPT_FILE,
    report,
    playable: false,
    godotCallsNode: false,
    meets365DaySurvivalGate: false,
  };
}

module.exports = {
  SIM_ACCEPT_FILE,
  DEFAULT_OUT,
  writeSeededHostReport,
};
