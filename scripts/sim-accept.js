'use strict';

const { runSeededHostReport, writeSeededHostReport } = require('../simulation/harness');

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseArgs(argv) {
  const out = { seed: 1, write: false, help: false, seedSet: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--write') out.write = true;
    else if (arg === '--seed') {
      out.seed = takeValue(argv, i, arg);
      out.seedSet = true;
      i += 1;
    } else if (arg === '--out') {
      out.outDir = takeValue(argv, i, arg);
      i += 1;
    } else if (!arg.startsWith('-') && out.seedSet === false) {
      out.seed = arg;
      out.seedSet = true;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  if (/^-?\d+$/.test(String(out.seed))) out.seed = Number(out.seed);
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/sim-accept.js [seed] [--seed N] [--write] [--out DIR]

Prints the seeded HUD and overlay report.
playable is false. meets365DaySurvivalGate is false. This is not a 365-day survival run.
--write stores sim_accept_report.json for the Godot file bridge.
Default directory: games/the-last-100/godot/data/live/
Godot reads that file. It does not spawn Node.`);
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
  let report;
  try {
    if (args.write) {
      const written = writeSeededHostReport({ seed: args.seed, outDir: args.outDir });
      report = written.report;
      console.error(written.filePath);
    } else {
      report = runSeededHostReport({ seed: args.seed });
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(report.playable === false && report.stateHash === report.replayHash ? 0 : 1);
}

main();
