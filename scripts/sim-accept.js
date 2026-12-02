'use strict';

const { runSeededHostReport } = require('../simulation/harness');

const seedArg = process.argv[2];
const seed = seedArg === undefined ? 1 : seedArg;
const report = runSeededHostReport({ seed: /^-?\d+$/.test(String(seed)) ? Number(seed) : seed });
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exit(report.playable === false && report.stateHash === report.replayHash ? 0 : 1);
