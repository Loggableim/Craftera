'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarServer } = require('../games/the-last-100/host/sidecar/server');

test('localhost crew assignment, clock and restore expose only confirmed host state', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-crew-clock-http-'));
  const host = createSidecarServer({ seed: 11, checkpointPath: path.join(dir, 'run.json'), writeLiveEvent: false, port: 0 });
  t.after(async () => { await host.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { url } = await host.listen();
  const request = async (route, body) => {
    const response = await fetch(url + route, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const value = await response.json();
    assert.equal(response.status, 200, JSON.stringify(value));
    return value;
  };
  const send = async (type, fields = {}) => {
    const value = await request('/command', { type, ...fields });
    assert.equal(value.command.type, type);
    assert.equal(value.command.ok, true);
    return value;
  };
  const residents = [
    { id: 'mira', displayName: 'Mira', archetype: 'generalist' },
    { id: 'holt', displayName: 'Holt', archetype: 'generalist' },
    { id: 'ivy', displayName: 'Ivy', archetype: 'generalist' },
    { id: 'rook', displayName: 'Rook', archetype: 'expert' },
  ];
  const crew = await send('accept-crew', { residents });
  const person = crew.work.residents.find(row => row.clientResidentId === 'holt');
  assert.ok(person);
  assert.equal(crew.paused, true);
  const before = await send('save-checkpoint', { name: 'before' });
  const assignment = await send('assign-job', { residentId: person.id, jobId: 'job.circulate-air', expectedBunkerId: before.bunkerId, expectedSessionEpoch: before.sessionEpoch });
  const selected = snapshot => snapshot.work.residents.find(row => row.id === person.id);
  assert.equal(selected(assignment).jobId, 'job.circulate-air');
  assert.equal(assignment.paused, true);
  assert.equal(assignment.tick, before.tick);
  assert.notEqual(assignment.stateHash, before.stateHash);
  assert.equal(Object.hasOwn(selected(assignment), 'lastShift'), false, 'a current assignment is not an individual work receipt');
  await send('save-checkpoint', { name: 'assigned' });
  const running = await send('resume');
  assert.equal(running.paused, false);
  assert.equal(running.tick, assignment.tick);
  assert.equal(running.stateHash, assignment.stateHash);
  assert.equal(selected(running).jobId, 'job.circulate-air');
  const advanced = await send('advance', { ticks: 1 });
  assert.equal(advanced.tick, running.tick + 1);
  assert.equal(advanced.paused, false);
  assert.equal(selected(advanced).jobId, 'job.circulate-air');
  assert.notEqual(advanced.stateHash, running.stateHash);
  const paused = await send('pause');
  assert.equal(paused.paused, true);
  assert.equal(paused.stateHash, advanced.stateHash);
  assert.equal(selected(paused).jobId, 'job.circulate-air');
  const restored = await send('restore-checkpoint', { name: 'before' });
  assert.equal(restored.bunkerId, before.bunkerId);
  assert.notEqual(restored.sessionEpoch, before.sessionEpoch);
  assert.equal(restored.tick, before.tick);
  assert.equal(restored.paused, true);
  assert.equal(restored.stateHash, before.stateHash);
  assert.equal(selected(restored).jobId, selected(before).jobId);
  const savedAssignment = await send('restore-checkpoint', { name: 'assigned' });
  assert.equal(savedAssignment.stateHash, assignment.stateHash);
  assert.equal(savedAssignment.paused, true);
  assert.equal(selected(savedAssignment).jobId, 'job.circulate-air');
  const fetched = await request('/snapshot');
  assert.equal(fetched.sessionEpoch, savedAssignment.sessionEpoch);
  assert.equal(fetched.stateHash, savedAssignment.stateHash);
  assert.deepEqual(selected(fetched), selected(savedAssignment));
  assert.equal(fetched.paused, savedAssignment.paused);
});
