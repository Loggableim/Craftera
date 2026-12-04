'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createKernel,loadKernel}=require('../simulation/kernel');
const raid=require('../games/the-last-100/host/sidecar/defense');
const rules=require('../games/the-last-100/minigames/raidHold');

function fixture(){
 const k=createKernel({seed:11});
 k.apply([{type:'create-entity',payload:{}},{type:'open-inventory',payload:{id:'e1'}}]);
 return k;
}
function actions(seed,good){
 let game=rules.createGame(seed);
 const out=[];
 for(let i=0;i<5;i++){
  const p=game.board.waves[i].pressure;
  const type=good?({1:'hold_fire',2:'reinforce',3:'place_turret'})[p]:'hold_fire';
  const input={type,step:i,wave:i};
  out.push(input);game=rules.applyInput(game,input);
 }
 return out;
}

test('real wave, deterministic replay, idempotency and mismatch',()=>{
 const k=fixture();const start=raid.start(k.exportState(),{stockId:'e1'});
 k.apply(start.commands);
 assert.equal(k.exportState().defense.waves[start.waveId].status,'armed');
 const saved=k.save();
 const input=actions(start.seed,true);
 const complete=raid.finish(k.exportState(),{stockId:'e1',waveId:start.waveId,inputs:input});
 k.apply(complete.commands);
 assert.equal(k.exportState().defense.waves[start.waveId].status,'struck');
 assert.equal(k.exportState().defense.integrity.e1.value,10);
 assert.equal(complete.result.score,100);
 const again=raid.finish(k.exportState(),{stockId:'e1',waveId:start.waveId,inputs:input});
 assert.deepEqual(again.commands,[]);
 assert.deepEqual(again.result,complete.result);
 assert.throws(()=>raid.finish(k.exportState(),{stockId:'e1',waveId:'w99',inputs:input}),{code:'unknown-raid'});
 assert.throws(()=>raid.finish(k.exportState(),{stockId:'e1',waveId:start.waveId,inputs:actions(start.seed,false)}),{code:'raid-conflict'});
 const replay=loadKernel(saved);
 replay.apply(raid.finish(replay.exportState(),{stockId:'e1',waveId:start.waveId,inputs:input}).commands);
 assert.equal(replay.stateHash(),k.stateHash());
});

test('weak defense damages integrity, rejected input is non-mutating and auto-strike is respected',()=>{
 const k=fixture();const start=raid.start(k.exportState(),{stockId:'e1'});k.apply(start.commands);
 const before=k.stateHash();
 assert.throws(()=>raid.finish(k.exportState(),{stockId:'e1',waveId:start.waveId,inputs:[]}),{code:'invalid-raid-input'});
 assert.equal(k.stateHash(),before);
 const weak=raid.finish(k.exportState(),{stockId:'e1',waveId:start.waveId,inputs:actions(start.seed,false)});
 k.apply(weak.commands);
 assert.ok(k.exportState().defense.integrity.e1.value<10);
 const second=raid.start(k.exportState(),{stockId:'e1'});k.apply(second.commands);
 k.apply([{type:'strike-wave',payload:{id:second.waveId}}]);
 assert.throws(()=>raid.finish(k.exportState(),{stockId:'e1',waveId:second.waveId,inputs:actions(second.seed,true)}),{code:'raid-already-struck'});
 const reconciled=raid.reconcile(k.exportState(),{stockId:'e1',waveId:second.waveId});
 assert.equal(reconciled.result.reason,'unanswered');
 k.apply(reconciled.commands);
 assert.deepEqual(raid.reconcile(k.exportState(),{stockId:'e1',waveId:second.waveId}).commands,[]);
 assert.doesNotThrow(()=>raid.start(k.exportState(),{stockId:'e1'}));
});
