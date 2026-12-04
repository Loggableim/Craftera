'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSidecarServer } = require('../games/the-last-100/host/sidecar/server');

test('HTTP trade receipt lookup is exact, read-only and reflects the restored checkpoint', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-trade-receipt-'));
  const checkpointPath = path.join(dir, 'run.json');
  const host = createSidecarServer({ seed: 11, checkpointPath, writeLiveEvent: false, port: 0 });
  const { url } = await host.listen();
  let hostOpen = true;
  t.after(async () => { if (hostOpen) await host.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const send = async (command) => {
    const response = await fetch(url + '/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  };
  const getReceipt = async (query) => {
    const response = await fetch(url + '/trade-receipt?' + new URLSearchParams(query));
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

  // Existing normal event path; no inventory fixture or fabricated receipts.
  const drawn = await send({ type: 'event-draw', eventId: 'event.rival-radio' });
  await send({ type: 'event-choose', occurrenceId: drawn.pendingEvent.occurrenceId, choiceId: 'open-trade' });
  await send({ type: 'event-advance-day', days: 4 });
  const opened = host.session.snapshot();
  assert.equal(opened.trade.active, true);
  const query = { bunkerId: opened.bunkerId, transactionId: 'receipt-test-1', offerId: 'buy-spare-parts' };
  await send({ type: 'save-checkpoint', name: 'before-trade' });
  let baseline = host.session.snapshot();
  let bytes = fs.readFileSync(checkpointPath);
  let result = await getReceipt(query);
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, { ok: true, ...query, sessionEpoch: baseline.sessionEpoch, receipt: null });
  unchanged(baseline, bytes);

  const purchased = await send({ type: 'trade-rival', expectedBunkerId: query.bunkerId, transactionId: query.transactionId, offerId: query.offerId });
  assert.equal(purchased.command.ok, true);
  await send({ type: 'save-checkpoint', name: 'after-trade' });
  baseline = host.session.snapshot();
  bytes = fs.readFileSync(checkpointPath);
  result = await getReceipt(query);
  assert.equal(result.status, 200);
  assert.equal(result.data.ok, true);
  assert.equal(result.data.bunkerId, query.bunkerId);
  assert.equal(result.data.sessionEpoch, baseline.sessionEpoch);
  assert.equal(result.data.transactionId, query.transactionId);
  assert.equal(result.data.offerId, query.offerId);
  assert.deepEqual(result.data.receipt, purchased.command.detail);
  unchanged(baseline, bytes);

  for (const mismatch of [{ transactionId: 'other-transaction' }, { offerId: 'buy-food' }]) {
    const missing = await getReceipt({ ...query, ...mismatch });
    assert.equal(missing.status, 200);
    assert.equal(missing.data.receipt, null);
    unchanged(baseline, bytes);
  }
  const foreign = await getReceipt({ ...query, bunkerId: 'foreign-bunker' });
  assert.equal(foreign.status, 400);
  assert.equal(foreign.data.error.code, 'trade-bunker-mismatch');
  unchanged(baseline, bytes);
  for (const invalid of [{ transactionId: '' }, { offerId: '../bad' }, { bunkerId: '' }]) {
    const bad = await getReceipt({ ...query, ...invalid });
    assert.equal(bad.status, 400);
    assert.equal(bad.data.error.code, 'invalid-trade-receipt');
    unchanged(baseline, bytes);
  }

  for (const [name, expected] of [['before-trade', null], ['after-trade', purchased.command.detail]]) {
    const restored = await send({ type: 'restore-checkpoint', name });
    assert.equal(restored.bunkerId, query.bunkerId);
    assert.notEqual(restored.sessionEpoch, baseline.sessionEpoch);
    baseline = host.session.snapshot();
    bytes = fs.readFileSync(checkpointPath);
    result = await getReceipt(query);
    assert.equal(result.status, 200);
    assert.equal(result.data.sessionEpoch, baseline.sessionEpoch);
    assert.deepEqual(result.data.receipt, expected);
    unchanged(baseline, bytes);
  }

  // Stop the original server before starting an entirely separate Node process
  // on the same saved bunker. The child serves and queries the real HTTP route.
  await host.close();
  hostOpen = false;
  const childScript = `
    const { createSidecarServer } = require('./games/the-last-100/host/sidecar/server');
    (async () => {
      const server = createSidecarServer({ checkpointPath: process.argv[1], writeLiveEvent: false, port: 0 });
      const { url } = await server.listen();
      const before = server.session.snapshot();
      const query = JSON.parse(process.argv[2]);
      const response = await fetch(url + '/trade-receipt?' + new URLSearchParams(query));
      const receipt = await response.json();
      const after = server.session.snapshot();
      await server.close();
      process.stdout.write(JSON.stringify({status:response.status, before, after, receipt}));
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const child = spawnSync(process.execPath, ['-e', childScript, checkpointPath, JSON.stringify(query)], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 20000,
  });
  assert.equal(child.status, 0, child.stderr);
  const restarted = JSON.parse(child.stdout);
  assert.equal(restarted.status, 200);
  assert.equal(restarted.before.bunkerId, baseline.bunkerId);
  assert.notEqual(restarted.before.sessionEpoch, baseline.sessionEpoch);
  assert.equal(restarted.receipt.sessionEpoch, restarted.before.sessionEpoch);
  assert.deepEqual(restarted.receipt.receipt, purchased.command.detail);
  for (const snapshot of [restarted.before, restarted.after]) {
    assert.equal(snapshot.stateHash, baseline.stateHash);
    assert.equal(snapshot.tick, baseline.tick);
    assert.equal(snapshot.commandCount, baseline.commandCount);
    assert.deepEqual(snapshot.materials, baseline.materials);
  }
  assert.deepEqual(fs.readFileSync(checkpointPath), bytes);
});
