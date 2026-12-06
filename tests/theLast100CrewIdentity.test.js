'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runSliceAScenario, loadKernel, replay } = require('../games/the-last-100/host');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');


function scenario(residents) {
  return runSliceAScenario({ seed: 17, interactiveTeaching: true, crewSelection: { residents } });
}

function identities(kernel) {
  const state = kernel.exportState();
  return Object.entries(state.lives).filter(([, life]) => life.alive).map(([id]) => {
    const { archetype, clientResidentId, clientResidentName } = state.entities[id].components;
    return { id, archetype, clientResidentId, clientResidentName };
  });
}

function roster(first = 'ash', second = 'mira') {
  const names = { ash: 'Ash', mira: 'Mira' };
  return [
    { id: first, displayName: names[first], archetype: 'generalist' },
    { id: 'rook', displayName: 'Rook', archetype: 'expert' },
    { id: second, displayName: names[second], archetype: 'generalist' },
    { id: 'holt', displayName: 'Holt', archetype: 'generalist' },
  ];
}

test('host binds each client ID to its own name across archetype grouping and teaching reorder', () => {
  for (const [first, second] of [['ash', 'mira'], ['mira', 'ash']]) {
    const result = scenario(roster(first, second));
    const actual = identities(replay(result.seed, result.batches));
    assert.deepEqual(actual, [
      { id: 'e2', archetype: 'expert', clientResidentId: 'rook', clientResidentName: 'Rook' },
      { id: 'e3', archetype: 'generalist', clientResidentId: first, clientResidentName: first === 'ash' ? 'Ash' : 'Mira' },
      { id: 'e4', archetype: 'generalist', clientResidentId: second, clientResidentName: second === 'ash' ? 'Ash' : 'Mira' },
      { id: 'e5', archetype: 'generalist', clientResidentId: 'holt', clientResidentName: 'Holt' },
    ]);
  }
});

test('duplicate and missing IDs never assign ambiguous names or identities', () => {
  const result = scenario([
    { id: 'duplicate', displayName: 'First', archetype: 'generalist' },
    { id: 'duplicate', displayName: 'Second', archetype: 'expert' },
    { id: '  ', displayName: 'Missing', archetype: 'generalist' },
    { id: 'unique', displayName: 'Unique', archetype: 'generalist' },
  ]);
  const people = identities(replay(result.seed, result.batches));
  const mapped = people.filter(row => row.clientResidentId !== undefined || row.clientResidentName !== undefined);
  assert.deepEqual(mapped, [{ id: 'e5', archetype: 'generalist', clientResidentId: 'unique', clientResidentName: 'Unique' }]);
});

test('conflicting ID aliases cannot let another resident claim either ambiguous ID', () => {
  const result = scenario([
    { id: 'alpha', clientResidentId: 'beta', displayName: 'Conflict', archetype: 'generalist' },
    { id: 'alpha', displayName: 'Alpha', archetype: 'expert' },
    { id: 'beta', displayName: 'Beta', archetype: 'generalist' },
    { id: 'unique', displayName: 'Unique', archetype: 'generalist' },
  ]);
  const ids = identities(replay(result.seed, result.batches)).map(row => row.clientResidentId).filter(Boolean);
  assert.deepEqual(ids, ['unique']);
});

test('template and members-only legacy rosters have no inferred client identity', () => {
  for (const options of [{ templateId: 'crew.shape.mixed' }, { crewSelection: { members: [{ archetype: 'generalist', count: 4 }] } }]) {
    const result = runSliceAScenario({ seed: 17, interactiveTeaching: true, ...options });
    for (const row of identities(replay(result.seed, result.batches))) {
      assert.equal(row.clientResidentId, undefined);
      assert.equal(row.clientResidentName, undefined);
    }
  }
});

test('identity components survive actual checkpoint save, restore and command replay', () => {
  const result = scenario(roster());
  const loaded = loadKernel(result.checkpoint.json);
  const atCheckpoint = identities(loaded);
  assert.equal(atCheckpoint.find(row => row.clientResidentId === 'ash')?.clientResidentName, 'Ash');
  for (const batch of result.batches.slice(result.checkpoint.batchCount)) loaded.apply(batch);
  const replayed = replay(result.seed, result.batches);
  assert.deepEqual(identities(loaded), identities(replayed));
  assert.equal(loaded.stateHash(), result.stateHash);
  const reloaded = loadKernel(loaded.saveJson());
  assert.deepEqual(identities(reloaded), identities(replayed));
  assert.equal(reloaded.stateHash(), replayed.stateHash());
});

test('desktop work snapshot identifies a resident through assignment and checkpoint replay', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  assert.ok(session.snapshot().work.residents.every(row => !Object.hasOwn(row, 'clientResidentId')));

  const accepted = session.command({ type: 'accept-crew', residents: roster() });
  assert.deepEqual(accepted.work.residents.map(row => row.clientResidentId).sort(), ['ash', 'holt', 'mira', 'rook']);
  const resident = accepted.work.residents.find(row => row.clientResidentId === 'holt');
  const checkpoint = session.saveCheckpoint();
  const request = { type: 'assign-job', residentId: resident.id, jobId: 'job.circulate-air' };
  const changed = session.command(request);
  assert.notEqual(changed.stateHash, accepted.stateHash);
  assert.equal(changed.work.residents.find(row => row.clientResidentId === 'holt').jobId, request.jobId);

  session.loadCheckpoint(checkpoint);
  assert.deepEqual(session.snapshot().work.residents.find(row => row.clientResidentId === 'holt'), resident);
  const replayed = session.command(request);
  assert.equal(replayed.stateHash, changed.stateHash);
  assert.deepEqual(replayed.work.residents, changed.work.residents);
});

test('desktop work snapshot leaves residents with duplicate client IDs unlinked', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const result = session.command({ type: 'accept-crew', residents: roster('ash', 'ash') });
  const ids = result.work.residents.map(row => row.clientResidentId).filter(Boolean).sort();
  assert.deepEqual(ids, ['holt', 'rook']);
});
