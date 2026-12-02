'use strict';

const {
  soak,
  CI_EXTRA_TICKS,
  CI_SEEDS,
  MAX_EXTRA_TICKS,
  MAX_SEEDS,
} = require('../games/the-last-100/soak');

function printHelp() {
  console.log(`Usage: node scripts/soak-last100.js [--ticks N] [--seeds 1,2,7] [--no-save-load] [--template ID] [--difficulty ID]

Default is the CI profile: ${CI_EXTRA_TICKS} extra hour-ticks after Slice A, seeds ${CI_SEEDS.join(',')}, mid-run save/load.
N is an integer from 1 to ${MAX_EXTRA_TICKS} (one content-year of empty hour-ticks). At most ${MAX_SEEDS} seeds.
The mixed template is the Slice A path. Slice A may debit food, water, oxygen, or power once.
Extra ticks only call kernel advance, so those stocks, needs, health, and age do not keep moving.
This is not the 365-day survival gate.`);
}

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseSeeds(text) {
  if (!text) return [];
  const parts = text.split(',');
  const seeds = [];
  for (let i = 0; i < parts.length; i += 1) {
    const trimmed = parts[i].trim();
    if (!trimmed) continue;
    if (/^-?\d+$/.test(trimmed)) {
      const value = Number(trimmed);
      seeds.push(Number.isSafeInteger(value) ? value : trimmed);
    } else {
      seeds.push(trimmed);
    }
  }
  return seeds;
}

function parseArgs(argv) {
  const out = {
    extraTicks: CI_EXTRA_TICKS,
    seeds: CI_SEEDS.slice(),
    saveLoad: true,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else if (arg === '--ticks') {
      out.extraTicks = Number(takeValue(argv, i, arg));
      i += 1;
    } else if (arg === '--seeds') {
      out.seeds = parseSeeds(takeValue(argv, i, arg));
      i += 1;
    } else if (arg === '--no-save-load') {
      out.saveLoad = false;
    } else if (arg === '--template') {
      out.templateId = takeValue(argv, i, arg);
      i += 1;
    } else if (arg === '--difficulty') {
      out.difficultyId = takeValue(argv, i, arg);
      i += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  return out;
}

function environment() {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  };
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
  const started = Date.now();
  try {
    const report = soak(args);
    console.log(JSON.stringify({
      ok: report.ok,
      threw: report.threw,
      env: environment(),
      command: process.argv.slice(2),
      elapsedMs: Date.now() - started,
      report,
    }, null, 2));
    process.exitCode = 0;
  } catch (err) {
    console.log(JSON.stringify({
      ok: false,
      threw: true,
      env: environment(),
      command: process.argv.slice(2),
      elapsedMs: Date.now() - started,
      error: {
        name: err.name,
        code: err.code || null,
        message: err.message,
      },
    }, null, 2));
    console.error(err.message);
    process.exitCode = 1;
  }
}

main();
