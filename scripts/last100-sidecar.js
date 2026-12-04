'use strict';

const { createSidecarServer, DEFAULT_HOST, DEFAULT_PORT } = require('../games/the-last-100/host/sidecar');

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
    port: DEFAULT_PORT,
    host: DEFAULT_HOST,
    templateId: 'crew.shape.mixed',
    difficultyId: 'standard',
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      out.help = true;
      continue;
    }
    if (arg === '--seed') out.seed = Number(takeValue(argv, i, arg));
    else if (arg === '--port') out.port = Number(takeValue(argv, i, arg));
    else if (arg === '--host') out.host = takeValue(argv, i, arg);
    else if (arg === '--template') out.templateId = takeValue(argv, i, arg);
    else if (arg === '--difficulty') out.difficultyId = takeValue(argv, i, arg);
    else if (arg === '--checkpoint-file') out.checkpointPath = takeValue(argv, i, arg);
    else throw new Error(`unknown argument ${arg}`);
    i += 1;
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/last100-sidecar.js [--port ${DEFAULT_PORT}] [--seed 1] [--checkpoint-file run.json]

Desktop-only localhost sidecar for The Last 100.
Binds 127.0.0.1. Android cannot run this.
Use --checkpoint-file to save after each successful gameplay command, restore on next launch,
and enable named checkpoint controls in the desktop bunker.

Endpoints:
  GET  /health
  GET  /snapshot
  GET  /event
  POST /snapshot
  POST /command   { "type": "advance"|"pause"|"resume"|"accept-crew"|"minigame-reward"|"event-draw"|"event-choose"|"event-advance-day", ... }

Advance responses include day-cycle consume/age detail, chipDeltas, and a feedback string
for the Godot bridge label. Accept-crew rebuilds Slice A and refreshes HUD chips.
Event commands drive the consequential journal (flags/attraction/morale/delayed); appliedToKernel false.

Then open the Godot project on desktop. Pause / 1x talk to this process.`);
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
    const sidecar = createSidecarServer({
      seed: args.seed,
      port: args.port,
      host: args.host,
      templateId: args.templateId,
      difficultyId: args.difficultyId,
      checkpointPath: args.checkpointPath,
    });
    const info = await sidecar.listen();
    const snap = sidecar.session.snapshot();
    console.log(JSON.stringify({
      ok: true,
      bridge: 'sidecar',
      playable: true,
      playableScope: 'desktop-sidecar',
      completeGame: false,
      androidSidecar: false,
      url: info.url,
      host: info.host,
      port: info.port,
      tick: snap.tick,
      stateHash: snap.stateHash,
      paused: snap.paused,
      note: 'Desktop sidecar listening. Open Godot on this machine. Android cannot use this.',
    }, null, 2));

    const shutdown = async () => {
      try {
        await sidecar.close();
      } finally {
        process.exit(0);
      }
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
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
