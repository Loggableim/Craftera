'use strict';

const path = require('node:path');
const { exportHostSnapshots } = require('../games/the-last-100/host/exportSnapshot');
const { writeSeededHostReport } = require('../simulation/harness');

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseArgs(argv) {
  const out = { seed: 1, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--seed') {
      out.seed = Number(takeValue(argv, i, arg));
      i += 1;
    } else if (arg === '--out') {
      out.outDir = takeValue(argv, i, arg);
      i += 1;
    } else if (arg === '--template') {
      out.templateId = takeValue(argv, i, arg);
      i += 1;
    } else if (arg === '--difficulty') {
      out.difficultyId = takeValue(argv, i, arg);
      i += 1;
    } else throw new Error(`unknown argument ${arg}`);
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/export-last100-host.js [--seed 1] [--out DIR] [--template crew.shape.mixed] [--difficulty standard]

Writes slice_a_host_report.json, intro_flow.json, and sim_accept_report.json.
Default directory: games/the-last-100/godot/data/live/
The bunker HUD prefers sim_accept_report.json, then the Slice A host file.
Godot reads those files. It does not spawn Node.
meets365DaySurvivalGate stays false. This does not run on Android and does not make the game playable.`);
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    printHelp();
    return;
  }
  try {
    const written = exportHostSnapshots(args);
    const sim = writeSeededHostReport({ seed: args.seed, outDir: path.dirname(written.hostPath) });
    console.log(JSON.stringify({
      ok: true,
      playable: false,
      godotCallsNode: false,
      meets365DaySurvivalGate: false,
      hostPath: written.hostPath,
      crewPath: written.crewPath,
      simAcceptPath: sim.filePath,
      seed: written.hostDoc.seed,
      tick: written.hostDoc.tick,
      stateHash: written.hostDoc.stateHash,
      simStateHash: sim.report.stateHash,
      crewSize: written.crewDoc.crewSize,
    }, null, 2));
  } catch (err) {
    console.log(JSON.stringify({
      ok: false,
      playable: false,
      error: { name: err.name, code: err.code || null, message: err.message },
    }, null, 2));
    console.error(err.message);
    process.exitCode = 1;
  }
}

main();
