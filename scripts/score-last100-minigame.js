'use strict';

const fs = require('node:fs');
const { scoreMinigameLog, writeMinigameResult } = require('../games/the-last-100/host/scoreMinigameLog');

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} needs a value`);
  }
  return value;
}

function parseArgs(argv) {
  const out = { help: false, write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--in') {
      out.inPath = takeValue(argv, i, arg);
      i += 1;
    } else if (arg === '--out') {
      out.outDir = takeValue(argv, i, arg);
      i += 1;
    } else if (arg === '--write') out.write = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/score-last100-minigame.js --in path/to/input-log.json [--write] [--out DIR]

Reads a mini-game input log JSON:
  { "gameId": "scavenge-sweep", "seed": "11", "inputs": [ { "type": "sweep", "lane": 0, "step": 0 }, ... ] }

Scores it with the JavaScript createGame/applyInput/finish stubs.
Does not touch the kernel. appliedToKernel stays false.
With --write, also writes scavenge_result.json under the Godot data/live folder (or --out).`);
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
  if (!args.inPath) {
    console.error('--in is required');
    process.exitCode = 2;
    return;
  }
  try {
    const log = JSON.parse(fs.readFileSync(args.inPath, 'utf8'));
    const scored = args.write
      ? writeMinigameResult(log, { outDir: args.outDir })
      : scoreMinigameLog(log);
    console.log(JSON.stringify({
      ok: true,
      playable: false,
      appliedToKernel: false,
      gameId: scored.gameId,
      seed: scored.seed,
      score: scored.score,
      rewards: scored.rewards,
      transcriptDigest: scored.transcriptDigest,
      resultDigest: scored.resultDigest,
      outPath: scored.outPath || null,
    }, null, 2));
  } catch (err) {
    console.log(JSON.stringify({
      ok: false,
      playable: false,
      appliedToKernel: false,
      error: { name: err.name, code: err.code || null, message: err.message },
    }, null, 2));
    console.error(err.message);
    process.exitCode = 1;
  }
}

main();
