'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createSidecarSession,createSidecarServer} = require('../games/the-last-100/host/sidecar');
const actions = Array.from({length:5},(_,i)=>({type:'hold_fire',step:i,wave:i}));

test('session persists and replays actual defense without score rewards',()=>{
 const session=createSidecarSession({seed:11,writeLiveEvent:false});
 const before=session.snapshot();
 const expectedBunkerId=before.defense.bunkerId;
 assert.throws(()=>session.command({type:'minigame-reward',result:{minigameId:'minigame.raid',score:100}}),{code:'raid-authoritative'});
 assert.equal(session.snapshot().stateHash,before.stateHash);
 const started=session.command({type:'start-defense',requestId:'start1',expectedBunkerId});
 const waveId=started.defense.pending.waveId;
 assert.equal(started.defense.pending.board.waves.length,5);
 assert.equal(session.command({type:'start-defense',requestId:'start1',expectedBunkerId}).stateHash,started.stateHash);
 const checkpoint=session.saveCheckpoint();
 assert.throws(()=>session.command({type:'finish-defense',waveId:'w999',inputs:actions,expectedBunkerId}),{code:'unknown-raid'});
 const command={type:'finish-defense',waveId,inputs:actions,expectedBunkerId};
 const done=session.command(command);
 assert.equal(done.defense.pending,null);
 assert.equal(done.defense.lastResult.waveId,waveId);
 assert.deepEqual(done.materials,before.materials);
 assert.equal(session.command(command).stateHash,done.stateHash);
 assert.equal(session.command({type:'start-defense',requestId:'start1',expectedBunkerId}).stateHash,done.stateHash);
 session.loadCheckpoint(checkpoint);
 assert.equal(session.command(command).stateHash,done.stateHash);
});

test('HTTP day advance records an unanswered strike and permits another raid',async()=>{
 const host=createSidecarServer({seed:11,writeLiveEvent:false});
 const address=await host.listen(0);
 const post=async body=>{const r=await fetch(address.url+'/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,json:await r.json()};};
 try {
  const expectedBunkerId=host.session.snapshot().defense.bunkerId;
  const start=(await post({type:'start-defense',requestId:'http1',expectedBunkerId})).json;
  const waveId=start.defense.pending.waveId;
  await post({type:'resume'});
  const advanced=await post({type:'advance',ticks:24,drawEvent:false});
  assert.equal(advanced.status,200);
  assert.equal(advanced.json.defense.lastResult.waveId,waveId);
  assert.equal(advanced.json.defense.lastResult.reason,'unanswered');
  assert.equal(advanced.json.defense.pending,null);
  const next=await post({type:'start-defense',requestId:'http2',expectedBunkerId});
  assert.equal(next.status,200);
  assert.notEqual(next.json.defense.pending.waveId,waveId);
  const secondId=next.json.defense.pending.waveId;
  const wrong=await post({type:'finish-defense',waveId:'w999',inputs:actions,expectedBunkerId});
  assert.equal(wrong.status,400);
  assert.equal(wrong.json.error.code,'unknown-raid');
  const request={type:'finish-defense',waveId:secondId,inputs:actions,expectedBunkerId};
  const done=await post(request);
  assert.equal(done.status,200);
  assert.equal(done.json.defense.lastResult.waveId,secondId);
  const retry=await post(request);
  assert.equal(retry.json.stateHash,done.json.stateHash);
 } finally {await host.close();}
});

test('checkpoint restart preserves both start and finish retry identity',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'defense-sidecar-'));
 try {
  const options={seed:11,writeLiveEvent:false,checkpointPath:path.join(dir,'state.json')};
  const first=createSidecarSession(options);
  const expectedBunkerId=first.snapshot().defense.bunkerId;
  const waveId=first.command({type:'start-defense',requestId:'stable',expectedBunkerId}).defense.pending.waveId;
  const request={type:'finish-defense',waveId,inputs:actions,expectedBunkerId};
  const done=first.command(request);
  const restored=createSidecarSession(options);
  assert.equal(restored.command(request).stateHash,done.stateHash);
  assert.equal(restored.command({type:'start-defense',requestId:'stable',expectedBunkerId}).stateHash,done.stateHash);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('a stale start or finish cannot affect a different bunker reusing the wave identifier', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const expectedBunkerId = session.snapshot().defense.bunkerId;
  const start = { type: 'start-defense', requestId: 'old', expectedBunkerId };
  const original = session.command(start);
  const waveId = original.defense.pending.waveId;
  const reset = session.command({ type: 'reset' });
  assert.notEqual(reset.defense.bunkerId, expectedBunkerId);
  assert.throws(() => session.command(start), { code: 'defense-bunker-mismatch' });
  const started = session.command({ ...start, expectedBunkerId: reset.defense.bunkerId });
  assert.equal(started.defense.pending.waveId, waveId);
  assert.throws(() => session.command({ type: 'finish-defense', waveId, inputs: actions, expectedBunkerId }),
    { code: 'defense-bunker-mismatch' });
  assert.equal(session.snapshot().stateHash, started.stateHash);
});
