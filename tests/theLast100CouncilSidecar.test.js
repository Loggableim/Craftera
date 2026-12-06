'use strict';

/**
 * PG-04 / PG-05: live sidecar council.
 * Trade, refugee, sabotage, defense, and save/load must write the kernel,
 * keep hidden intentions out of previews, and reload to the same hash.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');

const {
  createSidecarSession,
  createSidecarServer,
  savePathFor,
} = require('../games/the-last-100/host/sidecar');
const { seedInt } = require('../games/the-last-100/host/sidecar/council');
const { createTradeRules } = require('../games/the-last-100/rules/trade');

function requestJson(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, json: text.trim() ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function withoutSaveSlot(slot, fn) {
  const file = savePathFor(slot);
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch (_err) {
    // ignore cleanup errors before the test
  }
  try {
    return fn(file);
  } finally {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (_err) {
      // ignore cleanup errors after the test
    }
  }
}

test('trade preview hides honesty and accept settles a kernel deal', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const before = session.snapshot();
  const offer = session.command({ type: 'trade-offer' }).command.detail;
  const preview = offer.preview;
  for (const key of ['honesty', 'honest', 'kindId', 'canBetray', 'betrayed', 'delivery']) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(preview, key), false, `preview leaked ${key}`);
  }
  assert.ok(preview.askingGold > 0);
  assert.ok(Array.isArray(preview.offering) && preview.offering.length > 0);

  // Same host seed, offer sequence, and tick must reproduce the hidden roll.
  const rules = createTradeRules();
  let desk = rules.createDesk();
  desk = rules.generate(desk, {
    id: 'offer.1',
    seed: seedInt(7, 'trade', 1, session.tick),
  });
  const evaluation = rules.evaluate(desk, 'offer.1');

  const accepted = session.command({ type: 'trade-accept' }).command.detail;
  assert.strictEqual(accepted.accepted, true);
  assert.strictEqual(accepted.dealId, 'd1');
  assert.strictEqual(accepted.betrayed, evaluation.honesty !== true);
  assert.strictEqual(accepted.delivered, evaluation.honesty === true);
  assert.strictEqual(accepted.appliedToKernel, true);
  assert.strictEqual(accepted.chipDeltas.gold, -preview.askingGold);

  const after = session.snapshot();
  assert.strictEqual(after.council.trade.lastResult.dealId, 'd1');
  assert.strictEqual(after.council.trade.lastResult.betrayed, evaluation.honesty !== true);
  assert.strictEqual(
    after.council.trade.trust,
    evaluation.honesty === true ? before.council.trade.trust + 1 : before.council.trade.trust - 2,
  );
  for (const line of preview.offering) {
    const beforeStock = before.materials[line.resourceId] || 0;
    const afterStock = after.materials[line.resourceId] || 0;
    if (evaluation.honesty === true) {
      assert.strictEqual(afterStock, beforeStock + line.quantity, `${line.resourceId} delivery`);
    } else {
      assert.strictEqual(afterStock, beforeStock, `${line.resourceId} must not arrive on betrayal`);
    }
  }
});

test('refugee preview hides intent and a saboteur damages kernel integrity', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  let saboteur = null;
  for (let i = 0; i < 40; i += 1) {
    const arrived = session.command({ type: 'refugee-arrive' }).command.detail;
    const preview = arrived.preview;
    for (const key of Object.keys(preview)) {
      assert.notStrictEqual(key, 'intentId');
      assert.notStrictEqual(key, 'hostile');
      assert.notStrictEqual(key, 'canSabotage');
    }
    assert.strictEqual(preview.medical.scope, 'health-only');
    const decided = session.command({
      type: 'refugee-decide',
      payload: { decision: 'admit' },
    }).command.detail;
    if (decided.intentId === 'intent.saboteur') {
      saboteur = decided;
      break;
    }
  }
  assert.ok(saboteur, 'seed 7 should surface a saboteur within 40 arrivals');
  assert.strictEqual(saboteur.sabotageScheduled, true);
  assert.strictEqual(saboteur.appliedToKernel, true);

  const start = session.snapshot();
  assert.strictEqual(start.council.defense.integrity.value, 100);
  assert.strictEqual(start.council.defense.pendingSabotage.length, 1);
  session.command({ type: 'resume' });
  const first = session.command({ type: 'advance', payload: { ticks: 1 } }).command.detail;
  assert.strictEqual(first.sabotage, null);
  assert.strictEqual(session.snapshot().council.defense.integrity.value, 100);
  const second = session.command({ type: 'advance', payload: { ticks: 1 } }).command.detail;
  assert.ok(second.sabotage && second.sabotage.resolved.length === 1);
  const resolved = second.sabotage.resolved[0];
  assert.strictEqual(resolved.appliedToKernel, true);
  assert.strictEqual(resolved.integrity.value, 88);
  assert.strictEqual(session.snapshot().council.defense.integrity.value, 88);
  assert.strictEqual(session.snapshot().council.defense.pendingSabotage.length, 0);
});

test('defense raid, repair, save, and load keep kernel state', () => {
  const slot = `pg04-${process.pid}`;
  withoutSaveSlot(slot, () => {
    const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
    const raid = session.command({ type: 'defense-raid', payload: { pressure: 20 } }).command.detail;
    assert.strictEqual(raid.appliedToKernel, true);
    assert.strictEqual(raid.integrity.value, 80);
    assert.strictEqual(raid.directorLevel, 1);

    const reward = session.command({
      type: 'minigame-reward',
      result: { minigameId: 'minigame.cache-crack', score: 80 },
    }).command.detail;
    assert.ok((reward.rewards['spare-parts'] || 0) >= 2);

    const repair = session.command({
      type: 'defense-repair',
      payload: { amount: 2 },
    }).command.detail;
    assert.strictEqual(repair.repaired, true);
    assert.strictEqual(repair.applied, 2);
    assert.strictEqual(repair.integrity.value, 82);

    const saved = session.command({ type: 'save', payload: { slot } }).command.detail;
    assert.strictEqual(saved.saved, true);
    const before = session.snapshot();
    assert.strictEqual(saved.tick, before.tick);
    assert.strictEqual(saved.stateHash, before.stateHash);

    session.command({ type: 'resume' });
    const advanced = session.command({ type: 'advance', payload: { ticks: 1 } });
    assert.strictEqual(advanced.tick, before.tick + 1);

    const loaded = session.command({ type: 'load', payload: { slot } }).command.detail;
    assert.strictEqual(loaded.loaded, true);
    assert.strictEqual(loaded.tick, before.tick);
    assert.strictEqual(loaded.stateHash, before.stateHash);
    const after = session.snapshot();
    assert.strictEqual(after.council.defense.integrity.value, 82);
    assert.strictEqual(after.council.defense.director.level, 1);
    assert.strictEqual(after.tick, before.tick);
  });
});

test('sidecar HTTP route exposes council commands', async () => {
  const server = createSidecarServer({ seed: 7 });
  const address = await server.listen(0);
  try {
    const res = await requestJson(address.port, 'POST', '/command', {
      type: 'trade-offer',
      payload: {},
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.command.type, 'trade-offer');
    assert.ok(res.json.command.detail.preview.askingGold > 0);
    assert.strictEqual(res.json.council.live, true);
  } finally {
    await server.close();
  }
});
