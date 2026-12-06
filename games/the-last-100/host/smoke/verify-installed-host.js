'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSidecarServer } = require('./game/host/sidecar/server');
(async () => {
  const checkpointPath = path.join(__dirname, 'run.json');
  const options = { seed: 11, checkpointPath, port: 0, writeLiveEvent: false };
  let host = createSidecarServer(options), open = false;
  try {
    let { url } = await host.listen(); open = true;
    async function request(route, body) {
      const response = await fetch(url + route, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return { status: response.status, data: await response.json() };
    }
    async function command(type, payload = {}) {
      const r = await request('/command', { type, ...payload });
      assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.command.type, type); assert.equal(r.data.command.ok, true); return r.data;
    }
    const initial = (await request('/snapshot')).data;
    assert.ok(initial.bunkerId && initial.sessionEpoch);
    const saved = await command('save-checkpoint', { name: 'before', expectedSessionEpoch: initial.sessionEpoch });
    const requestBody = { residentId: 'e5', jobId: 'job.circulate-air', expectedBunkerId: initial.bunkerId };
    const first = await command('assign-job', { ...requestBody, expectedSessionEpoch: initial.sessionEpoch });
    assert.equal(first.work.residents.find(r => r.id === 'e5').jobId, requestBody.jobId);
    const restored = await command('restore-checkpoint', { name: 'before', expectedSessionEpoch: initial.sessionEpoch });
    assert.equal(restored.bunkerId, initial.bunkerId); assert.notEqual(restored.sessionEpoch, initial.sessionEpoch); assert.equal(restored.stateHash, saved.stateHash);
    const stale = await request('/command', { type: 'assign-job', ...requestBody, expectedSessionEpoch: initial.sessionEpoch });
    assert.equal(stale.data.error.code, 'session-epoch-mismatch');
    const checked = (await request('/snapshot')).data;
    assert.equal(checked.stateHash, restored.stateHash); assert.equal(checked.commandCount, restored.commandCount); assert.deepEqual(checked.work, restored.work);
    const replay = await command('assign-job', { ...requestBody, expectedSessionEpoch: restored.sessionEpoch });
    assert.equal(replay.stateHash, first.stateHash); assert.deepEqual(replay.work, first.work);
    await host.close(); open = false;
    host = createSidecarServer(options); ({ url } = await host.listen()); open = true;
    const reopened = (await request('/snapshot')).data;
    assert.equal(reopened.bunkerId, initial.bunkerId); assert.notEqual(reopened.sessionEpoch, replay.sessionEpoch); assert.equal(reopened.stateHash, replay.stateHash);
    const proof = { result: 'PASS', bunkerId: initial.bunkerId, oldEpoch: initial.sessionEpoch, restoredEpoch: restored.sessionEpoch, reopenedEpoch: reopened.sessionEpoch, savedHash: saved.stateHash, firstHash: first.stateHash, replayHash: replay.stateHash, reopenedHash: reopened.stateHash, staleStatus: stale.status, staleCode: stale.data.error.code, checkpointPath };
    fs.writeFileSync(path.join(__dirname, 'evidence.json'), JSON.stringify(proof, null, 2)); console.log(JSON.stringify(proof));
  } finally { if (open) await host.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
