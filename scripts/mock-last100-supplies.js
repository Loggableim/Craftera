'use strict';
// Isolated HTTP fixture for the Godot desktop supply dialog. Never starts the game host.
const http = require('node:http');
const port = Number(process.env.CRAFTERA_SUPPLY_MOCK_PORT || 18871);
let enabled = false;
let requests = 0;
let upgradeRequests = 0;
let level = 1;
let showUpgrades = false;
function snapshot(command) {
  const value = {
    ok: true, bridge: 'sidecar', live: true, tick: 10, paused: true,
    materials: { food: 1, water: 2, power: 1 },
    supplies: { enabled, upkeep: 4, stations: [
      { roomId:'room.water-treatment', jobId:'job.treat-water', resource:'water', output:12, power:2, built:true, staffed:true },
      { roomId:'room.hydroponics', jobId:'job.grow-food', resource:'food', output:12, power:2, built:false, staffed:false },
    ] },
  };
  if (showUpgrades) {
    const [water, food] = value.supplies.stations;
    Object.assign(water, {level, slots:level === 1 ? 1 : 3, workers:1,
      nextUpgrade:level === 1
        ? {level:2, slots:3, cost:{metal:8, 'construction-material':4}, affordable:true}
        : {level:3, slots:6, cost:{metal:16, 'construction-material':8}, affordable:true}});
    Object.assign(food, {level:1, slots:1, workers:0,
      nextUpgrade:{level:2, slots:3, cost:{metal:8, 'construction-material':4}, affordable:false}});
  }
  if (command) value.command = command;
  return value;
}
function reply(res, status, value) {
  res.writeHead(status, {'content-type':'application/json'});
  res.end(JSON.stringify(value));
}
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/snapshot') return reply(res, 200, snapshot());
  if (req.method === 'GET' && req.url === '/mock-dispatch') {
    const ready = {ready:true, reason:null, potentialPower:42, fuelCost:1, wear:1, powerDemand:4, powerReserve:0, workerId:'operator-1'};
    return reply(res, 200, {
      ready,
      insufficientFuel:{...ready, ready:false, reason:'insufficient-fuel'},
      reserveSufficient:{...ready, ready:false, reason:'reserve-sufficient', powerReserve:4},
      unknown:{...ready, potentialPower:null},
      confirmed:{...ready},
    });
  }
  if (req.method === 'GET' && req.url === '/mock-stats') return reply(res, 200, {requests, upgradeRequests, enabled, level});
  if (req.method !== 'POST' || req.url !== '/command') return reply(res, 404, {ok:false, error:{message:'not found'}});
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    let input;
    try { input = JSON.parse(body); } catch { return reply(res, 400, {ok:false, error:{message:'invalid JSON'}}); }
    if (input.type === 'upgrade-supply') {
      upgradeRequests += 1;
      if (input.roomId !== 'room.water-treatment' || input.expectedLevel !== level) {
        return reply(res, 400, {ok:false, error:{message:'stale or invalid upgrade'}});
      }
      if (upgradeRequests === 1) {
        level = 2;
        return setTimeout(() => reply(res, 200, snapshot({type:'upgrade-supply', ok:true, detail:{roomId:input.roomId, level, cost:{metal:8, 'construction-material':4}, appliedToKernel:true}})), 150);
      }
      // A stale/mismatched acknowledgement must never be treated as confirmed.
      return setTimeout(() => reply(res, 200, snapshot({type:'upgrade-supply', ok:true, detail:{roomId:'room.hydroponics', level:3}})), 150);
    }
    if (input.type !== 'configure-supply-shifts' || typeof input.enabled !== 'boolean') {
      return reply(res, 400, {ok:false, error:{message:'unexpected command'}});
    }
    requests += 1;
    if (requests === 1 && input.enabled === true) {
      enabled = true;
      showUpgrades = true;
      return setTimeout(() => reply(res, 200, snapshot({type:'configure-supply-shifts', ok:true, detail:{enabled:true}})), 150);
    }
    // Deliberately omit the matching acknowledgement: UI must not claim success.
    return setTimeout(() => reply(res, 200, snapshot({type:'other-command', ok:true, detail:{enabled:false}})), 150);
  });
});
server.listen(port, '127.0.0.1', () => process.stdout.write(`supply mock listening ${port}\n`));
