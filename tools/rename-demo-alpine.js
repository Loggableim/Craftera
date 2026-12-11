'use strict';

// One-shot MCP-16 helper: makes the demo-alpine clone a genuinely separate pack
// (own export names, own room ids).
const fs = require('node:fs');

const HOST = 'games/demo-alpine/host/index.js';
let host = fs.readFileSync(HOST, 'utf8');
host = host
  .split('runDemoOutpostScenario')
  .join('runDemoAlpineScenario')
  .split('runDemoOutpostSoak')
  .join('runDemoAlpineSoak');
fs.writeFileSync(HOST, host);

const ROOMS = 'games/demo-alpine/content/rooms.json';
let rooms = fs.readFileSync(ROOMS, 'utf8');
for (const [from, to] of [
  ['room.shed', 'room.alpine-shed'],
  ['room.well', 'room.alpine-well'],
  ['room.solar-shed', 'room.alpine-solar'],
  ['room.bunkhouse', 'room.alpine-bunkhouse'],
  ['room.radio-hut', 'room.alpine-radio'],
]) {
  rooms = rooms.split(`"${from}"`).join(`"${to}"`);
}
fs.writeFileSync(ROOMS, rooms);

console.log('renamed exports and rooms');
