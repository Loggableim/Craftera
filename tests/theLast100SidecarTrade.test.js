'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createKernel, loadKernel } = require('../simulation/kernel');
const trade = require('../games/the-last-100/host/sidecar/trade');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

function fixture() {
  const kernel = createKernel({seed: 11});
  kernel.apply([
    {type:'create-entity',payload:{}},
    ...['gold','spare-parts','medicine','food'].map(name => ({type:'define-resource',payload:{name,unit:'count'}})),
    {type:'open-inventory',payload:{id:'e1'}},
    {type:'produce',payload:{id:'e1',resource:'gold',amount:100}},
  ]);
  return kernel;
}
const active = {'flag.rival-trade-active':true};
const opts = {stockId:'e1', flags:active};

test('rival contact enables a persisted trade and idempotent restart retry', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-trade-test-'));
  t.after(() => fs.rmSync(directory, { recursive:true, force:true }));
  const checkpointPath = path.join(directory, 'run.json');
  const session = createSidecarSession({seed:11, checkpointPath, writeLiveEvent:false});
  const before = session.snapshot();
  const buy = {type:'trade-rival',expectedBunkerId:before.trade.bunkerId,offerId:'buy-spare-parts',transactionId:'buy-1'};
  assert.throws(() => session.command(buy), {code:'trade-locked'});
  const drawn = session.command({type:'event-draw',eventId:'event.rival-radio'});
  session.command({type:'event-choose',occurrenceId:drawn.pendingEvent.occurrenceId,choiceId:'open-trade'});
  session.command({type:'event-advance-day',days:3});
  assert.equal(session.snapshot().trade.active,false);
  session.command({type:'event-advance-day',days:1});
  const opened = session.snapshot();
  assert.equal(opened.trade.active,true);
  const purchased = session.command(buy);
  assert.equal(purchased.trade.gold,opened.trade.gold - 40);
  assert.equal(purchased.trade.materials['spare-parts'],opened.trade.materials['spare-parts'] + 4);
  const sold = session.command({type:'trade-rival',expectedBunkerId:buy.expectedBunkerId,offerId:'sell-spare-parts',transactionId:'sell-1'});
  assert.equal(sold.trade.gold,purchased.trade.gold + 20);
  assert.equal(sold.trade.materials['spare-parts'],opened.trade.materials['spare-parts']);
  const reopened = createSidecarSession({checkpointPath,writeLiveEvent:false});
  const replay = reopened.command(buy);
  assert.deepEqual(replay.command.detail,purchased.command.detail);
  assert.equal(replay.stateHash,sold.stateHash);
  assert.equal(replay.commandCount,sold.commandCount);
  assert.throws(() => reopened.command({...buy,expectedBunkerId:'wrong'}), {code:'trade-bunker-mismatch'});
});

test('fixed offers, channel gate, atomic purchase and retry after reload', () => {
  const k=fixture();
  assert.deepEqual(trade.quotes(k.exportState(), {...opts, flags:{}}), []);
  const quotes=trade.quotes(k.exportState(), opts);
  assert.deepEqual(quotes.map(q=>[q.id,q.gold,q.resource,q.quantity]),[
    ['buy-spare-parts',40,'spare-parts',4],['buy-medicine',25,'medicine',2],
    ['buy-food',20,'food',8],['sell-spare-parts',20,'spare-parts',4],
  ]);
  const input={offerId:'buy-spare-parts',transactionId:'transaction-1'};
  const plan=trade.plan(k.exportState(),opts,input);
  k.apply(plan.commands);
  const state=k.exportState();
  assert.equal(state.inventories.e1.gold,60);
  assert.equal(state.inventories.e1['spare-parts'],4);
  const resumed=loadKernel(k.save());
  const retry=trade.plan(resumed.exportState(),{...opts,flags:{}},input);
  assert.deepEqual(retry.result,plan.result);
  assert.deepEqual(retry.commands,[]);
  assert.equal(resumed.stateHash(),k.stateHash());
  assert.throws(()=>trade.plan(state,opts,{...input,transactionId:'transaction-2'}),{code:'offer-completed'});
  assert.throws(()=>trade.plan(state,opts,{offerId:'buy-food',transactionId:'transaction-1'}),{code:'transaction-conflict'});
  const sell=trade.plan(state,opts,{offerId:'sell-spare-parts',transactionId:'transaction-3'});
  k.apply(sell.commands);
  assert.equal(k.exportState().inventories.e1.gold,80);
  assert.equal(k.exportState().inventories.e1['spare-parts'] || 0,0);
  assert.equal(sell.result.gold,20); // Prototype buyback at half the 40-Gold purchase.
});

test('purchase packages match existing trade templates', () => {
  const rules = require('../games/the-last-100/rules/trade').createTradeRules();
  for (const [seed, resource] of [[2,'spare-parts'],[1,'medicine'],[0,'food']]) {
    const desk = rules.generate(rules.createDesk(), {id:'quote',seed});
    const preview = rules.preview(desk, 'quote');
    const offer = trade.OFFERS.find(row => row.id === 'buy-' + resource);
    assert.deepEqual([offer.gold,offer.resource,offer.quantity], [
      preview.askingGold,preview.offering[0].resourceId,preview.offering[0].quantity,
    ]);
  }
});

test('kernel batch rolls back a failed credit and completion marker', () => {
  const k=fixture();
  const plan=trade.plan(k.exportState(),opts,{offerId:'buy-food',transactionId:'failed-credit'});
  plan.commands[1].payload.resource = 'unknown-resource';
  const before=k.stateHash();
  assert.throws(()=>k.apply(plan.commands));
  assert.equal(k.stateHash(),before);
  assert.equal(trade.quotes(k.exportState(),opts).length,4);
});

test('rejects locked, underfunded and unavailable trades without mutation', () => {
  const k=fixture(); const before=k.stateHash();
  assert.throws(()=>trade.plan(k.exportState(),{...opts,flags:{}},{offerId:'buy-food',transactionId:'x'}),{code:'trade-locked'});
  assert.throws(()=>trade.plan(k.exportState(),opts,{offerId:'sell-spare-parts',transactionId:'y'}),{code:'insufficient-goods'});
  assert.throws(()=>trade.plan(k.exportState(),opts,{offerId:'unknown',transactionId:'z'}),{code:'unknown-offer'});
  assert.equal(k.stateHash(),before);
  k.apply([{type:'consume',payload:{id:'e1',resource:'gold',amount:100}}]);
  const empty=k.stateHash();
  assert.throws(()=>trade.plan(k.exportState(),opts,{offerId:'buy-food',transactionId:'n'}),{code:'insufficient-gold'});
  assert.equal(k.stateHash(),empty);
});

test('first medicine purchase registers the resource atomically and persists a single debit', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-cold-medicine-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const options = { seed: 11, checkpointPath, writeLiveEvent: false };
  const session = createSidecarSession(options);
  const input = {
    type: 'trade-rival',
    expectedBunkerId: session.snapshot().bunkerId,
    offerId: 'buy-medicine',
    transactionId: 'cold-medicine-1',
  };
  const draft = session.command({ type: 'event-draw', eventId: 'event.rival-radio' });
  session.command({ type: 'event-choose', occurrenceId: draft.pendingEvent.occurrenceId, choiceId: 'open-trade' });
  session.command({ type: 'event-advance-day', days: 4 });

  const before = session.snapshot();
  const savedBefore = JSON.parse(fs.readFileSync(checkpointPath, 'utf8')).state;
  const stockId = savedBefore.scenario.stockId;
  const kernelBefore = loadKernel(savedBefore.kernel).exportState();
  assert.equal(Object.hasOwn(kernelBefore.resources, 'medicine'), false);
  assert.equal(Object.hasOwn(kernelBefore.inventories[stockId], 'medicine'), false);
  assert.equal(before.trade.gold, 60);

  const purchased = session.command(input);
  assert.equal(purchased.trade.gold, 35);
  assert.equal(purchased.trade.materials.medicine, 2);
  assert.notEqual(purchased.stateHash, before.stateHash);
  assert.equal(purchased.commandCount, before.commandCount + 1);
  const persisted = fs.readFileSync(checkpointPath, 'utf8');
  const restoredKernel = loadKernel(JSON.parse(persisted).state.kernel);
  assert.equal(restoredKernel.stateHash(), purchased.stateHash);
  assert.deepEqual(restoredKernel.exportState().resources.medicine, { unit: 'count' });

  const reopened = createSidecarSession(options);
  const retry = reopened.command(input);
  assert.deepEqual(retry.command.detail, purchased.command.detail);
  assert.equal(retry.stateHash, purchased.stateHash);
  assert.equal(retry.commandCount, purchased.commandCount);
  assert.equal(retry.trade.gold, 35);
  assert.equal(retry.trade.materials.medicine, 2);
  assert.equal(fs.readFileSync(checkpointPath, 'utf8'), persisted);
});

test('a failed cold purchase leaves the resource unregistered', () => {
  const cold = createKernel({ seed: 11 });
  cold.apply([
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'gold', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'gold', amount: 24 } },
  ]);
  const before = cold.saveJson();
  assert.throws(() => trade.plan(cold.exportState(), opts, {
    offerId: 'buy-medicine', transactionId: 'unaffordable-medicine',
  }), { code: 'insufficient-gold' });
  assert.equal(cold.saveJson(), before);
  assert.equal(Object.hasOwn(cold.exportState().resources, 'medicine'), false);

  cold.apply([{ type: 'produce', payload: { id: 'e1', resource: 'gold', amount: 1 } }]);
  const plan = trade.plan(cold.exportState(), opts, {
    offerId: 'buy-medicine', transactionId: 'failed-medicine-credit',
  });
  const credit = plan.commands.find(({ type }) => type === 'produce');
  credit.payload.resource = 'unknown-resource';
  const afterFunding = cold.saveJson();
  assert.throws(() => cold.apply(plan.commands), { code: 'unknown-resource' });
  assert.equal(cold.saveJson(), afterFunding);
  assert.equal(Object.hasOwn(cold.exportState().resources, 'medicine'), false);
});
