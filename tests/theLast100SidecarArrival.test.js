'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { loadKernel, sha256Hex } = require('../simulation/kernel');

function arrival() {
  const session = createSidecarSession({seed:975, writeLiveEvent:false});
  session.command({type:'resume'});
  const before = session.snapshot();
  const drawn = session.command({type:'advance',ticks:24-before.tick%24});
  assert.equal(drawn.pendingEvent.eventId,'event.refugee-at-door');
  assert.equal(drawn.command.detail.chanceDrawn,true);
  assert.equal(drawn.pendingEvent.arrival.members.length,3);
  return session;
}

function addTestSupplies(session) {
  const saved=JSON.parse(session.saveCheckpoint());
  const kernel=loadKernel(saved.state.kernel);
  for (const resource of ['food','water'])
    kernel.apply([{type:'produce',payload:{id:saved.state.scenario.stockId,resource,amount:50}}]);
  saved.state.kernel=kernel.save();
  saved.digest=sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
}

test('naturally drawn arrival admission and refusal alter real upkeep and replay', () => {
  const session=arrival();
  addTestSupplies(session);
  const checkpoint=session.saveCheckpoint();
  const initial=session.snapshot();
  const event=initial.pendingEvent;
  const decision={type:'event-choose',occurrenceId:event.occurrenceId,choiceId:'admit'};
  const admitted=session.command(decision);
  assert.equal(admitted.command.detail.arrival.livingAfter,event.arrival.living+3);
  assert.equal(admitted.work.residents.length,initial.work.residents.length+3);
  assert.equal(admitted.eventJournal.flags['flag.admitted-unknowns'],true);
  assert.equal(admitted.eventJournal.pendingConsequenceCount,1);
  const next=session.command({type:'advance',ticks:24});
  assert.equal(next.command.detail.foodConsumed,event.arrival.living+3);
  assert.equal(next.command.detail.waterConsumed,event.arrival.living+3);
  const hash=next.stateHash;
  session.loadCheckpoint(checkpoint);
  session.command(decision);
  assert.equal(session.command({type:'advance',ticks:24}).stateHash,hash);
  session.loadCheckpoint(checkpoint);
  const denied=session.command({...decision,choiceId:'turn-away'});
  assert.equal(denied.work.residents.length,initial.work.residents.length);
  assert.equal(denied.eventJournal.flags['flag.closed-hatch'],true);
  const deniedDay=session.command({type:'advance',ticks:24});
  assert.equal(deniedDay.command.detail.foodConsumed,event.arrival.living);
  assert.equal(deniedDay.command.detail.waterConsumed,event.arrival.living);
});

test('failed or duplicate decisions preserve kernel and pending journal', () => {
  const session=arrival();
  const event=session.snapshot().pendingEvent;
  const before=session.snapshot();
  assert.throws(()=>session.command({type:'event-choose',occurrenceId:event.occurrenceId,choiceId:'wrong'}));
  assert.equal(session.snapshot().stateHash,before.stateHash);
  assert.equal(session.snapshot().pendingEvent.occurrenceId,event.occurrenceId);
  session.command({type:'event-choose',occurrenceId:event.occurrenceId,choiceId:'turn-away'});
  const after=session.snapshot();
  assert.throws(()=>session.command({type:'event-choose',occurrenceId:event.occurrenceId,choiceId:'admit'}));
  assert.equal(session.snapshot().stateHash,after.stateHash);
});

test('quarantine costs medicine and resolves once at the second normal day across restore', () => {
  const session=arrival();
  const event=session.snapshot().pendingEvent;
  const command={type:'event-choose',occurrenceId:event.occurrenceId,choiceId:'quarantine'};
  const before=session.snapshot();
  assert.throws(()=>session.command(command),{code:'insufficient-medicine'});
  assert.equal(session.snapshot().stateHash,before.stateHash);
  session.command({type:'minigame-reward',result:{minigameId:'minigame.ruin-crawl',score:80}});
  const medicine=session.snapshot().materials.medicine;
  const selected=session.command(command);
  assert.equal(selected.materials.medicine,medicine-1);
  assert.equal(selected.work.residents.length,before.work.residents.length);
  const saved=session.saveCheckpoint();
  const day1=session.command({type:'advance',ticks:24});
  assert.equal(day1.work.residents.length,before.work.residents.length);
  const day2=session.command({type:'advance',ticks:24});
  assert.equal(day2.work.residents.length,before.work.residents.length+3);
  assert.equal(day2.quarantineArrivals[0].reason,'quarantine-complete');
  assert.equal(day2.quarantineArrivals[0].occurrenceId,event.occurrenceId);
  const hash=day2.stateHash;
  session.loadCheckpoint(saved);
  session.command({type:'advance',ticks:24});
  assert.equal(session.command({type:'advance',ticks:24}).stateHash,hash);
  const later=session.command({type:'advance',ticks:24});
  assert.equal(later.quarantineArrivals.length,1);
});

test('quarantine at capacity records a refusal, without partial admission', () => {
  const session=arrival();
  session.command({type:'minigame-reward',result:{minigameId:'minigame.ruin-crawl',score:80}});
  const pending=session.snapshot().pendingEvent;
  session.command({type:'event-choose',occurrenceId:pending.occurrenceId,choiceId:'quarantine'});
  const saved=JSON.parse(session.saveCheckpoint());
  const kernel=loadKernel(saved.state.kernel);
  while (Object.values(kernel.exportState().lives).filter(row=>row.alive).length<98) {
    const [{entityId:id}]=kernel.apply([{type:'create-entity',payload:{}}]);
    kernel.apply([{type:'begin-life',payload:{id,age:25,lifespan:90}}]);
  }
  saved.state.kernel=kernel.save();
  saved.digest=sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
  session.command({type:'advance',ticks:24});
  const result=session.command({type:'advance',ticks:24});
  assert.equal(result.work.residents.length,98);
  assert.equal(result.quarantineArrivals[0].reason,'capacity-unavailable');
  assert.equal(result.quarantineArrivals[0].decision,'denied');
});

test('legacy pending quarantine without a saved desk reconstructs the same group', () => {
  const session=arrival();
  const original=session.snapshot().pendingEvent;
  session.command({type:'minigame-reward',result:{minigameId:'minigame.ruin-crawl',score:80}});
  session.command({type:'event-choose',occurrenceId:original.occurrenceId,choiceId:'quarantine'});
  const saved=JSON.parse(session.saveCheckpoint());
  const kernel=loadKernel(saved.state.kernel);
  kernel.apply([{type:'remove-component',payload:{id:saved.state.scenario.stockId,name:'refugeeDesk'}}]);
  saved.state.kernel=kernel.save();
  saved.digest=sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
  session.command({type:'advance',ticks:24});
  const completed=session.command({type:'advance',ticks:24});
  const outcome=completed.quarantineArrivals[0];
  assert.equal(outcome.occurrenceId,original.occurrenceId);
  const state=JSON.parse(session.saveCheckpoint()).state;
  const restored=loadKernel(state.kernel).exportState();
  assert.equal(restored.entities[outcome.residentIds[0]].components.refugeeArrivalId,original.arrival.members[0].id);
});
