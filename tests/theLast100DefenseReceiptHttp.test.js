'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSidecarServer } = require('../games/the-last-100/host/sidecar/server');
const inputs = Array.from({ length: 5 }, (_, i) => ({ type: 'hold_fire', step: i, wave: i }));

test('HTTP defense receipt is exact and read-only across restore and separate process restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-defense-receipt-http-'));
  const checkpointPath = path.join(dir, 'run.json');
  const host = createSidecarServer({ seed: 11, checkpointPath, writeLiveEvent: false, port: 0 });
  const { url } = await host.listen();
  let open = true;
  t.after(async () => { if (open) await host.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const send = async (command) => {
    const response = await fetch(url + '/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  };
  const get = async (query) => {
    const response = await fetch(url + '/defense-receipt?' + new URLSearchParams(query));
    return { status: response.status, data: await response.json() };
  };
  const unchanged = (before, bytes) => {
    const after = host.session.snapshot();
    assert.equal(after.stateHash, before.stateHash);
    assert.equal(after.tick, before.tick);
    assert.equal(after.commandCount, before.commandCount);
    assert.deepEqual(after.materials, before.materials);
    assert.deepEqual(fs.readFileSync(checkpointPath), bytes);
  };
  const read = async (query, status = 200) => {
    const before = host.session.snapshot();
    const bytes = fs.readFileSync(checkpointPath);
    const result = await get(query);
    assert.equal(result.status, status, JSON.stringify(result.data));
    unchanged(before, bytes);
    return result.data;
  };
  const before = host.session.snapshot();
  const bunkerId = before.defense.bunkerId;
  const requestId = 'http-receipt-start';
  await send({ type: 'save-checkpoint', name: 'before' });
  let value = await read({ bunkerId, requestId });
  assert.equal(value.ok, true);
  assert.equal(value.bunkerId, bunkerId);
  assert.equal(value.sessionEpoch, before.sessionEpoch);
  assert.equal(value.start, null);
  assert.equal(value.finish, null);
  assert.equal(value.unanswered, null);
  const start = await send({ type: 'start-defense', expectedBunkerId: bunkerId, requestId });
  const waveId = start.defense.pending.waveId;
  await send({ type: 'save-checkpoint', name: 'started' });
  value = await read({ bunkerId, requestId, waveId });
  assert.equal(value.start.waveId, waveId);
  assert.equal(value.finish, null);
  const finished = await send({ type: 'finish-defense', expectedBunkerId: bunkerId, waveId, inputs });
  const result = finished.defense.lastResult;
  const query = { bunkerId, requestId, waveId, inputHash: result.inputHash };
  await send({ type: 'save-checkpoint', name: 'finished' });
  value = await read(query);
  assert.deepEqual(value.finish, { waveId, inputHash: result.inputHash, result });
  assert.equal(value.unanswered, null);
  for (const mismatch of [{ requestId: 'other' }, { waveId: 'w999' }]) {
    value = await read({ ...query, ...mismatch });
    assert.equal(value.start, null);
    assert.equal(value.finish, null);
    assert.equal(value.unanswered, null);
  }
  assert.equal((await read({ ...query, inputHash: '0'.repeat(64) })).finish, null);
  assert.equal((await read({ ...query, bunkerId: 'foreign-bunker' }, 400)).error.code, 'defense-bunker-mismatch');
  for (const bad of [{ bunkerId }, { bunkerId, requestId: '' }, { bunkerId, inputHash: result.inputHash }, { ...query, inputHash: 'A'.repeat(64) }, { ...query, waveId: '../bad' }]) {
    assert.equal((await read(bad, 400)).error.code, 'invalid-defense-receipt');
  }
  assert.equal((await read({ ...query, unexpected: 'x' }, 400)).error.code, 'invalid-defense-receipt');
  {
    const baseline = host.session.snapshot();
    const bytes = fs.readFileSync(checkpointPath);
    const params = new URLSearchParams(query);
    params.append('requestId', requestId);
    const response = await fetch(url + '/defense-receipt?' + params);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid-defense-receipt');
    unchanged(baseline, bytes);
  }
  let previousEpoch = value.sessionEpoch;
  for (const [name, hasStart, hasFinish] of [['before', false, false], ['started', true, false], ['finished', true, true]]) {
    const restored = await send({ type: 'restore-checkpoint', name });
    assert.notEqual(restored.sessionEpoch, previousEpoch);
    value = await read(query);
    assert.equal(value.sessionEpoch, restored.sessionEpoch);
    assert.equal(value.start !== null, hasStart);
    assert.equal(value.finish !== null, hasFinish);
    previousEpoch = restored.sessionEpoch;
  }
  const baseline = host.session.snapshot();
  const bytes = fs.readFileSync(checkpointPath);
  await host.close();
  open = false;
  const childScript = `
    const {createSidecarServer}=require('./games/the-last-100/host/sidecar/server');
    (async()=>{
      const server=createSidecarServer({checkpointPath:process.argv[1],writeLiveEvent:false,port:0});
      const {url}=await server.listen();
      const before=server.session.snapshot();
      const response=await fetch(url+'/defense-receipt?'+new URLSearchParams(JSON.parse(process.argv[2])));
      const receipt=await response.json();
      const after=server.session.snapshot();
      await server.close();
      process.stdout.write(JSON.stringify({status:response.status,before,after,receipt}));
    })().catch(error=>{console.error(error);process.exitCode=1;});
  `;
  const child = spawnSync(process.execPath, ['-e', childScript, checkpointPath, JSON.stringify(query)], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 20000 });
  assert.equal(child.status, 0, child.stderr);
  const restarted = JSON.parse(child.stdout);
  assert.equal(restarted.status, 200);
  assert.notEqual(restarted.before.sessionEpoch, baseline.sessionEpoch);
  assert.equal(restarted.receipt.sessionEpoch, restarted.before.sessionEpoch);
  assert.deepEqual(restarted.receipt.finish, { waveId, inputHash: result.inputHash, result });
  for (const snapshot of [restarted.before, restarted.after]) {
    assert.equal(snapshot.stateHash, baseline.stateHash);
    assert.equal(snapshot.tick, baseline.tick);
    assert.equal(snapshot.commandCount, baseline.commandCount);
    assert.deepEqual(snapshot.materials, baseline.materials);
  }
  assert.deepEqual(fs.readFileSync(checkpointPath), bytes);
});
