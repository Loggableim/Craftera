'use strict';

const { runBridgeSmoke } = require('../games/the-last-100/host/smoke');

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseArgs(argv) {
  const out = {
    seed: 1,
    help: false,
    skipSidecar: false,
    skipFile: false,
    tryGodot: true,
    requireGodot: false,
  };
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
    } else if (arg === '--skip-sidecar') out.skipSidecar = true;
    else if (arg === '--skip-file') out.skipFile = true;
    else if (arg === '--skip-godot') out.tryGodot = false;
    else if (arg === '--require-godot') out.requireGodot = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/smoke-last100-bridge.js [--seed 1] [--skip-godot]

Node host↔presentation bridge smoke for The Last 100.
Starts an ephemeral sidecar (or skips with --skip-sidecar), writes the file
bridge export (or --skip-file), asserts HUD chips are positive, posts
resume/advance/accept-crew, and checks the tick moved.

Optional: headless-load the Godot project when a binary exists under
%USERPROFILE%\\craftera-tools\\godot\\ or GODOT_BIN. That step does not fail
the smoke unless --require-godot is set.

This is not a playable UI proof. meets365DaySurvivalGate stays false.
Android cannot run the sidecar. Godot does not spawn Node.`);
}

async function main() {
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
    const report = await runBridgeSmoke(args);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 1;
  } catch (err) {
    process.stdout.write(`${JSON.stringify({
      ok: false,
      smoke: 'last100-bridge',
      playable: false,
      meets365DaySurvivalGate: false,
      error: { name: err.name, code: err.code || null, message: err.message },
    }, null, 2)}\n`);
    console.error(err.message);
    process.exitCode = 1;
  }
}

main();
