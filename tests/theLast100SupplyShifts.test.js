'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { planDay } = require('../games/the-last-100/host/sidecar/supplyShifts');

test('regular desktop advance produces supplies before upkeep and replays the same stocks', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  session.command({ type: 'resume' });
  const initial = session.snapshot();
  assert.equal(initial.supplies.enabled, false);
  assert.equal(initial.supplies.stations.every((station) => station.built && station.staffed), true);
  const ticks = 24 - initial.tick % 24;
  const advance = { type: 'advance', ticks, drawEvent: false };
  const start = session.saveCheckpoint();

  const withoutShifts = session.command(advance);
  assert.deepEqual(withoutShifts.command.detail.supplyShifts, []);
  session.loadCheckpoint(start);
  assert.throws(() => session.command({ type: 'configure-supply-shifts', enabled: 'yes' }),
    { code: 'invalid-supply-setting' });
  const enabled = session.command({ type: 'configure-supply-shifts', enabled: true });
  assert.equal(enabled.supplies.enabled, true);
  assert.equal(enabled.tick, initial.tick);

  const saved = session.saveCheckpoint();
  const day = session.command(advance);
  const { supplyShifts, foodConsumed, waterConsumed } = day.command.detail;
  assert.deepEqual(supplyShifts, [
    { resource: 'water', produced: 12, powerSpent: 2 },
    { resource: 'food', produced: 12, powerSpent: 2 },
  ]);
  assert.equal(foodConsumed, initial.supplies.upkeep);
  assert.equal(waterConsumed, initial.supplies.upkeep);
  for (const resource of ['food', 'water']) {
    assert.equal(day.materials[resource], initial.materials[resource] + 12 - initial.supplies.upkeep);
  }
  assert.equal(day.materials.power, initial.materials.power - 4);
  session.loadCheckpoint(saved);
  assert.equal(session.snapshot().supplies.enabled, true);
  assert.equal(session.command(advance).stateHash, day.stateHash);
});

test('staffing, construction, and actual power constrain the production batch', () => {
  const state = {
    entities: {
      bunker: { components: { supplyShiftsEnabled: true } },
      grower: { components: { job: 'job.grow-food' } },
      plumber: { components: { job: 'job.treat-water' } },
    },
    lives: { grower: { alive: true }, plumber: { alive: true } },
    inventories: { bunker: { power: 2 } },
  };
  const rooms = ['room.hydroponics', 'room.water-treatment'];
  assert.deepEqual(planDay(state, 'bunker', rooms).completed,
    [{ resource: 'water', produced: 12, powerSpent: 2 }]);
  assert.deepEqual(planDay(state, 'bunker', ['room.hydroponics']).completed,
    [{ resource: 'food', produced: 12, powerSpent: 2 }]);
  state.lives.plumber.alive = false;
  assert.deepEqual(planDay(state, 'bunker', rooms).completed,
    [{ resource: 'food', produced: 12, powerSpent: 2 }]);
  state.inventories.bunker.power = 1;
  assert.deepEqual(planDay(state, 'bunker', rooms), { commands: [], completed: [] });
});

test('the storage detail salvages with spare power after both supply stations', () => {
  const state = {
    entities: {
      bunker: { components: { supplyShiftsEnabled: true } },
      grower: { components: { job: 'job.grow-food' } },
      plumber: { components: { job: 'job.treat-water' } },
      hauler: { components: { job: 'job.store-goods' } },
      injured: { components: { job: 'job.store-goods' } },
    },
    lives: { grower: { alive: true }, plumber: { alive: true }, hauler: { alive: true }, injured: { alive: false } },
    inventories: { bunker: { power: 5 } },
  };
  const rooms = ['room.hydroponics', 'room.water-treatment', 'room.storage'];
  const plan = planDay(state, 'bunker', rooms);
  assert.deepEqual(plan.salvage, { workers: 1, powerSpent: 1, metal: 2, constructionMaterial: 1 });
  assert.deepEqual(plan.completed, [
    { resource: 'water', produced: 12, powerSpent: 2 },
    { resource: 'food', produced: 12, powerSpent: 2 },
  ]);
  assert.equal(planDay(state, 'bunker', rooms.slice(0, 2)).salvage, undefined);
  state.inventories.bunker.power = 4;
  assert.equal(planDay(state, 'bunker', rooms).salvage, undefined);
});

test('a paid storage bay accepts three salvage workers and replays its saved delivery', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const assign = { type: 'assign-job', jobId: 'job.store-goods' };
  assert.throws(() => session.command({ ...assign, residentId: 'e5' }), { code: 'room-not-built' });
  for (let run = 0; run < 8; run += 1) {
    session.command({ type: 'minigame-reward', result: { minigameId: 'minigame.ruin-crawl', score: 80 } });
  }
  session.command({ type: 'expand-spend', roomId: 'room.storage' });
  for (const residentId of ['e5', 'e6', 'e7']) session.command({ ...assign, residentId });
  assert.throws(() => session.command({ ...assign, residentId: 'e8' }), { code: 'post-full' });
  session.command({ type: 'configure-supply-shifts', enabled: true });
  session.command({ type: 'resume' });
  const start = session.snapshot();
  const checkpoint = session.saveCheckpoint();
  const advance = { type: 'advance', ticks: 24 - start.tick % 24, drawEvent: false };
  const after = session.command(advance);
  const receipt = { day: 2, workers: 3, powerSpent: 3, metal: 6, constructionMaterial: 3 };
  assert.deepEqual(after.command.detail.salvageShifts, [receipt]);
  assert.deepEqual(after.supplies.salvage.lastShift, receipt);
  assert.equal(after.materials.metal, (start.materials.metal ?? 0) + 6);
  assert.equal(after.materials['construction-material'], start.materials['construction-material'] + 3);
  assert.equal(after.materials.power, start.materials.power - 7);
  session.loadCheckpoint(checkpoint);
  assert.equal(session.command(advance).stateHash, after.stateHash);
});

test('a naturally admitted group increases upkeep against the same staffed production', () => {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  session.command({ type: 'resume' });
  session.command({ type: 'configure-supply-shifts', enabled: true });
  const drawn = session.command({ type: 'advance', ticks: 8 });
  assert.equal(drawn.pendingEvent.eventId, 'event.refugee-at-door');
  const before = drawn.supplies.upkeep;
  const admitted = session.command({
    type: 'event-choose', occurrenceId: drawn.pendingEvent.occurrenceId, choiceId: 'admit',
  });
  assert.equal(admitted.supplies.upkeep, before + 3);
  const after = session.command({ type: 'advance', ticks: 24 });
  assert.equal(after.command.detail.foodConsumed, before + 3);
  assert.equal(after.command.detail.waterConsumed, before + 3);
  assert.equal(after.materials.food - admitted.materials.food, 12 - (before + 3));
  assert.equal(after.materials.water - admitted.materials.water, 12 - (before + 3));
});

test('paid upgrades expose and enforce worker slots, persist and replay', () => {
  const session = createSidecarSession({seed:11,writeLiveEvent:false});
  let snap = session.snapshot();
  const base = snap.supplies.stations.find(s=>s.resource==='water');
  assert.equal(base.level,1);
  assert.equal(base.slots,1);
  assert.deepEqual(base.nextUpgrade.cost,{metal:8,'construction-material':4});
  assert.equal(base.nextUpgrade.affordable,false);
  assert.throws(()=>session.command({type:'upgrade-supply',roomId:base.roomId,expectedLevel:1}),{code:'insufficient-materials'});
  assert.equal(session.snapshot().stateHash,snap.stateHash);
  for(let i=0;i<3;i++) session.command({type:'minigame-reward',minigameId:'minigame.scavenge',score:100});
  for(let i=0;i<2;i++) session.command({type:'minigame-reward',minigameId:'minigame.ruin-crawl',score:100});
  const before=session.snapshot();
  const checkpoint=session.saveCheckpoint();
  const upgraded=session.command({type:'upgrade-supply',roomId:base.roomId,expectedLevel:1});
  assert.equal(upgraded.materials.metal,before.materials.metal-8);
  assert.equal(upgraded.materials['construction-material'],before.materials['construction-material']-4);
  assert.equal(upgraded.supplies.stations.find(s=>s.resource==='water').slots,3);
  assert.throws(()=>session.command({type:'upgrade-supply',roomId:base.roomId,expectedLevel:1}),{code:'stale-supply-level'});
  const assigned=session.command({type:'assign-job',residentId:'e5',jobId:'job.treat-water'});
  assert.equal(assigned.supplies.stations.find(s=>s.resource==='water').workers,2);
  session.command({type:'assign-job',residentId:'e6',jobId:'job.treat-water'});
  const full=session.snapshot();
  assert.throws(()=>session.command({type:'assign-job',residentId:'e7',jobId:'job.treat-water'}),{code:'post-full'});
  assert.equal(session.snapshot().stateHash,full.stateHash);
  session.loadCheckpoint(checkpoint);
  assert.equal(session.command({type:'upgrade-supply',roomId:base.roomId,expectedLevel:1}).stateHash,upgraded.stateHash);
});

test('tier four produces for nine actual living workers and consumes power per slot', () => {
  const entities={bunker:{components:{supplyShiftsEnabled:true,supplyStationLevels:{'room.water-treatment':4}}}};
  const lives={};
  for(let i=0;i<10;i++){entities['w'+i]={components:{job:'job.treat-water'}};lives['w'+i]={alive:i!==9};}
  const state={entities,lives,inventories:{bunker:{power:18}}};
  assert.deepEqual(planDay(state,'bunker',['room.water-treatment']).completed,
    [{resource:'water',produced:108,powerSpent:18}]);
  state.inventories.bunker.power=4;
  assert.deepEqual(planDay(state,'bunker',['room.water-treatment']).completed,
    [{resource:'water',produced:24,powerSpent:4}]);
});

test('fourteen actual residents are supplied after paid staffing upgrades', () => {
  const session=createSidecarSession({seed:975,writeLiveEvent:false});
  session.command({type:'resume'});
  let snap=session.command({type:'advance',ticks:8});
  assert.equal(snap.pendingEvent.eventId,'event.refugee-at-door');
  snap=session.command({type:'event-choose',occurrenceId:snap.pendingEvent.occurrenceId,choiceId:'admit'});
  assert.equal(snap.supplies.upkeep,11);
  snap=session.command({type:'event-draw'});
  assert.equal(snap.pendingEvent.eventId,'event.refugee-at-door');
  snap=session.command({type:'event-choose',occurrenceId:snap.pendingEvent.occurrenceId,choiceId:'admit'});
  assert.equal(snap.supplies.upkeep,14);
  // Host reward requests simulate successful minigame scores; no Godot play is claimed.
  for(let i=0;i<6;i++) session.command({type:'minigame-reward',minigameId:'minigame.scavenge',score:100});
  for(let i=0;i<4;i++) session.command({type:'minigame-reward',minigameId:'minigame.ruin-crawl',score:100});
  for(const roomId of ['room.water-treatment','room.hydroponics'])
    session.command({type:'upgrade-supply',roomId,expectedLevel:1});
  session.command({type:'assign-job',residentId:'e5',jobId:'job.treat-water'});
  session.command({type:'assign-job',residentId:'e6',jobId:'job.grow-food'});
  session.command({type:'configure-supply-shifts',enabled:true});
  const before=session.snapshot();
  const checkpoint=session.saveCheckpoint();
  const day=session.command({type:'advance',ticks:24-before.tick%24,drawEvent:false});
  assert.equal(day.command.detail.waterConsumed,14);
  assert.equal(day.command.detail.foodConsumed,14);
  assert.deepEqual(day.command.detail.supplyShifts,[
    {resource:'water',produced:24,powerSpent:4},
    {resource:'food',produced:24,powerSpent:4},
  ]);
  assert.equal(day.materials.water,before.materials.water+10);
  assert.equal(day.materials.food,before.materials.food+10);
  session.loadCheckpoint(checkpoint);
  assert.equal(session.command({type:'advance',ticks:24-before.tick%24,drawEvent:false}).stateHash,day.stateHash);
});
