'use strict';

/**
 * End-to-end Last 100 sidecar gameflow smoke (headless, no Godot GUI).
 *
 * Loop: crew baseline -> trade -> refugee interview -> saboteur -> advance ->
 * defense raid -> minigame reward -> repair -> save -> spot advance -> load ->
 * day-cycle consume/age. Every step asserts the live kernel changed.
 */

const fs = require('node:fs');

const { createSidecarSession } = require('../sidecar');
const { savePathFor } = require('../sidecar/council');

const SEED = 7;

function assert(condition, message, details) {
  if (!condition) {
    const error = new Error(message);
    error.name = 'GameflowSmokeError';
    error.details = details || {};
    throw error;
  }
}

function snapshotStep(session, name) {
  const snap = session.snapshot();
  return {
    name,
    tick: snap.tick,
    stateHash: snap.stateHash,
    chips: snap.hud.chips,
    paused: snap.paused,
    council: {
      trade: snap.council.trade,
      refugees: snap.council.refugees,
      defense: snap.council.defense,
    },
  };
}

/**
 * @param {{seed?: number|string, slot?: string}} [options]
 */
function runGameflowSmoke(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? SEED : opts.seed;
  const slot = opts.slot || `gameflow-${process.pid}`;
  const startedAt = Date.now();
  const steps = [];
  const filePath = savePathFor(slot);
  let session = null;

  try {
    session = createSidecarSession({ seed, writeLiveEvent: false });
    const initial = session.snapshot();
    assert(initial.council && initial.council.live === true, 'council is not live');
    assert(initial.council.trade.trust === 0, 'initial clan trust must be 0');
    assert(initial.council.defense.integrity.value === 100, 'initial integrity must be 100');
    steps.push(snapshotStep(session, 'baseline'));

    // 0) A real day boundary with only the founding crew: consume food/water
    // and age the living. Run before refugee admissions so the stock is known.
    session.command({ type: 'resume', payload: {} });
    const baselineTick = session.snapshot().tick;
    const ticksToDay = 24 - (baselineTick % 24);
    const day = session.command({
      type: 'advance',
      payload: { ticks: ticksToDay === 24 ? 1 : ticksToDay },
    }).command.detail;
    assert(day.daysApplied === 1, 'did not complete exactly one day');
    assert(day.foodConsumed > 0, 'day cycle consumed no food');
    assert(day.waterConsumed > 0, 'day cycle consumed no water');
    assert(day.aged > 0, 'day cycle aged nobody');
    steps.push({
      name: 'day-cycle',
      daysApplied: day.daysApplied,
      foodConsumed: day.foodConsumed,
      waterConsumed: day.waterConsumed,
      aged: day.aged,
      struck: day.struck,
      shortages: day.shortages,
    });

    // 1) Trade: preview must not leak honesty; accept must settle one kernel deal.
    const goldBefore = session.snapshot().hud.resources.gold;
    const offer = session.command({ type: 'trade-offer', payload: {} }).command.detail;
    const previewKeys = Object.keys(offer.preview);
    for (const forbidden of ['honesty', 'kindId', 'canBetray', 'betrayed']) {
      assert(previewKeys.indexOf(forbidden) === -1, `trade preview leaked ${forbidden}`);
    }
    const trade = session.command({ type: 'trade-accept', payload: {} }).command.detail;
    assert(trade.accepted === true, 'trade was not accepted');
    assert(trade.appliedToKernel === true, 'trade did not report kernel application');
    assert(trade.dealId === 'd1', 'trade did not settle deal d1');
    const afterTrade = session.snapshot();
    assert(afterTrade.hud.resources.gold === goldBefore - trade.askingGold, 'gold debit mismatch');
    assert(trade.betrayed === !trade.delivered, 'betrayal flag is inconsistent');
    steps.push({
      name: 'trade',
      offerId: offer.offerId,
      askingGold: trade.askingGold,
      delivered: trade.delivered,
      betrayed: trade.betrayed,
      kindId: trade.kindId,
      trust: afterTrade.council.trade.trust,
      appliedToKernel: true,
    });

    // 2) Refugees: interview hides intent. Deny safe arrivals, admit a saboteur.
    let saboteur = null;
    for (let i = 0; i < 40 && !saboteur; i += 1) {
      const arrived = session.command({ type: 'refugee-arrive', payload: {} }).command.detail;
      assert(arrived.preview && Array.isArray(arrived.preview.interviewSentences), 'refugee preview missing');
      assert(arrived.preview.medical.scope === 'health-only', 'refugee medical scope leaked');
      assert(!Object.prototype.hasOwnProperty.call(arrived.preview, 'intentId'), 'refugee preview leaked intent');
      const decided = session.command({
        type: 'refugee-decide',
        payload: { decision: 'admit' },
      }).command.detail;
      if (decided.intentId === 'intent.saboteur') {
        saboteur = decided;
      } else {
        const state = session.snapshot();
        assert(state.council.refugees.admitted >= 1, 'refugee admission not visible');
      }
    }
    assert(saboteur, 'no saboteur surfaced within 40 arrivals');
    assert(saboteur.sabotageScheduled === true, 'saboteur did not schedule sabotage');
    steps.push({
      name: 'refugee-saboteur',
      arrivalId: saboteur.arrivalId,
      hostile: saboteur.hostile,
      sabotageScheduled: saboteur.sabotageScheduled,
    });

    // 3) Advance to resolve the delayed sabotage.
    const preSabotage = session.snapshot();
    assert(preSabotage.council.defense.integrity.value === 100, 'integrity changed before sabotage');
    const firstAdvance = session.command({ type: 'advance', payload: { ticks: 1 } }).command.detail;
    assert(firstAdvance.sabotage === null, 'sabotage fired before its delay');
    const secondAdvance = session.command({ type: 'advance', payload: { ticks: 1 } }).command.detail;
    assert(secondAdvance.sabotage && secondAdvance.sabotage.resolved.length === 1, 'sabotage did not resolve');
    const sabotage = secondAdvance.sabotage.resolved[0];
    assert(sabotage.appliedToKernel === true, 'sabotage was not applied to the kernel');
    assert(sabotage.integrity.value === 88, 'sabotage damage mismatch');
    steps.push({
      name: 'sabotage',
      attemptId: sabotage.attemptId,
      integrity: sabotage.integrity,
      effects: sabotage.effects,
    });

    // 4) Defense raid -> kernel wave hit.
    const raid = session.command({
      type: 'defense-raid',
      payload: { pressure: 20 },
    }).command.detail;
    assert(raid.appliedToKernel === true, 'raid was not applied to the kernel');
    assert(raid.integrity.value < sabotage.integrity.value, 'raid did not reduce integrity');
    steps.push({
      name: 'raid',
      waveId: raid.waveId,
      pressure: raid.pressure,
      directorLevel: raid.directorLevel,
      integrity: raid.integrity,
    });

    // 5) Loot -> repair spends spare-parts in the kernel.
    const reward = session.command({
      type: 'minigame-reward',
      result: { minigameId: 'minigame.cache-crack', score: 80 },
    }).command.detail;
    const spareParts = reward.rewards['spare-parts'] || 0;
    assert(spareParts >= 2, 'cache-crack reward did not grant spare-parts');
    const beforeRepair = session.snapshot().council.defense.integrity.value;
    const repair = session.command({
      type: 'defense-repair',
      payload: { amount: 2 },
    }).command.detail;
    assert(repair.repaired === true, 'repair did not run');
    assert(repair.applied === 2, 'repair applied the wrong amount');
    assert(repair.integrity.value === beforeRepair + 2, 'repair integrity mismatch');
    steps.push({
      name: 'repair',
      rewardSpareParts: spareParts,
      applied: repair.applied,
      integrity: repair.integrity,
    });

    // 6) Save, mutate, load, and prove the hash/tick restore.
    const saved = session.command({ type: 'save', payload: { slot } }).command.detail;
    assert(saved.saved === true, 'save failed');
    const savedSnap = session.snapshot();
    assert(saved.stateHash === savedSnap.stateHash, 'save hash mismatch');
    const advanced = session.command({ type: 'advance', payload: { ticks: 1 } });
    assert(advanced.tick === savedSnap.tick + 1, 'advance after save did not move the tick');
    const loaded = session.command({ type: 'load', payload: { slot } }).command.detail;
    assert(loaded.loaded === true, 'load failed');
    assert(loaded.tick === savedSnap.tick, 'load did not restore the tick');
    assert(loaded.stateHash === savedSnap.stateHash, 'load did not restore the hash');
    assert(session.snapshot().council.defense.integrity.value === repair.integrity.value, 'load lost integrity');
    steps.push({
      name: 'save-load',
      path: loaded.path,
      tick: loaded.tick,
      stateHash: loaded.stateHash,
    });

    // 7) Reload must continue from the saved tick, not a fresh world.
    const continued = session.command({ type: 'advance', payload: { ticks: 1 } });
    assert(continued.tick === loaded.tick + 1, 'loaded session did not continue');
    assert(continued.stateHash !== loaded.stateHash, 'continued state hash did not change');
    steps.push({
      name: 'continue-after-load',
      tick: continued.tick,
      stateHash: continued.stateHash,
    });

    const final = session.snapshot();
    return {
      ok: true,
      smoke: 'last100-gameflow',
      seed,
      playableScope: 'desktop-sidecar',
      completeGame: false,
      androidSidecar: false,
      steps,
      finalTick: final.tick,
      finalStateHash: final.stateHash,
      savePath: filePath,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (_err) {
      // Cleanup is best-effort.
    }
  }
}

function main() {
  const report = runGameflowSmoke();
  console.log(JSON.stringify(report, null, 2));
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`FAIL: ${err.message}`);
    if (err.details) console.error(JSON.stringify(err.details, null, 2));
    process.exit(1);
  }
}

module.exports = {
  SEED,
  runGameflowSmoke,
};
