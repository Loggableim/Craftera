'use strict';

/**
 * Live Last 100 council layer for the desktop sidecar.
 *
 * Trade, refugee arrivals, sabotage, and defense are composed from the
 * existing game-rules modules and recorded in the generic kernel. Hidden
 * intentions are rolled before the player decides and stay out of public
 * previews. All state changes go through kernel commands; this module does
 * not keep a second stock ledger.
 *
 * Desktop sidecar only. Godot never runs this module.
 */

const path = require('node:path');

const { createTradeRules, TradeError } = require('../../rules/trade');
const { createRefugeeRules, RefugeeError } = require('../../rules/refugees');
const { createSabotageRules, SabotageError } = require('../../rules/sabotage');
const refugeesTable = require('../../content/refugees.json');

const SAVE_FORMAT = 1;
const SAVE_DIR = path.join(__dirname, '..', '..', 'godot', 'data', 'live');
const DEFAULT_SAVE_FILE = 'sidecar_save.json';
const TRUST_NAME = 'standing';
const TRUST_MIN = -5;
const TRUST_MAX = 5;
const ALERT_NAME = 'alert';
const ALERT_MIN = 0;
const ALERT_MAX = 3;
const BUNKER_INTEGRITY = 100;
const CLAN_STOCK_PER_RESOURCE = 200;
const SABOTAGE_DELAY_TICKS = 2;
const SABOTAGE_DAMAGE = 12;
const TRADE_RESOURCES = Object.freeze(['spare-parts', 'medicine', 'food']);
const REPAIR_RESOURCE = 'spare-parts';

class CouncilError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'CouncilError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new CouncilError(code, message, details);
}

function wrapRuleError(err) {
  if (err instanceof CouncilError) return err;
  if (err instanceof TradeError || err instanceof RefugeeError || err instanceof SabotageError) {
    return new CouncilError(err.code || 'council-rule', err.message, err.details || {});
  }
  return err;
}

function hashText(text, start = 2166136261) {
  let hash = start >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Integer seed for a rules roll. The kernel owns gameplay determinism; this
 * only makes host-side hidden-intent rolls reproducible for a given run.
 */
function seedInt(seed, label, sequence, tick) {
  const value = hashText(`${String(seed)}:${label}:${sequence}:${tick}`);
  return value === 0 ? 1 : value;
}

function safeToken(value, fallback) {
  const text = typeof value === 'string' ? value.replace(/[^A-Za-z0-9_-]/g, '-') : '';
  if (!text) return fallback;
  return /^[A-Za-z]/.test(text) ? text : `x-${text}`;
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.prototype.hasOwnProperty.call(slot, resource)) return 0;
  return slot[resource];
}

function trustOf(state, from, to, name) {
  const exchange = state.exchange || {};
  const trust = exchange.trust || {};
  if (!trust[from] || !trust[from][name]) return null;
  const value = trust[from][name][to];
  return value === undefined ? null : value;
}

function integrityOf(state, id) {
  const defense = state.defense || {};
  const row = (defense.integrity || {})[id];
  return row ? { max: row.max, value: row.value } : null;
}

function directorOf(state) {
  const defense = state.defense || {};
  const director = defense.director || {};
  return {
    armed: director.armed === true,
    level: director.level || 0,
    step: director.step || 1,
    ceiling: director.ceiling || 0,
  };
}

function alertOf(state, name) {
  const defense = state.defense || {};
  const row = (defense.alerts || {})[name];
  return row ? { min: row.min, max: row.max, value: row.value } : null;
}

function findEvent(events, type) {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i] && events[i].type === type) return events[i];
  }
  return null;
}

function createEntity(kernel, components) {
  const events = kernel.apply([{ type: 'create-entity', payload: { components } }]);
  const event = findEvent(events, 'entity-created');
  if (!event || typeof event.entityId !== 'string') {
    fail('council-setup', 'kernel did not return a created entity id');
  }
  return event.entityId;
}

function ensureResource(kernel, name) {
  const state = kernel.exportState();
  if (state.resources && Object.prototype.hasOwnProperty.call(state.resources, name)) return;
  kernel.apply([{ type: 'define-resource', payload: { name, unit: 'count' } }]);
}

function ensureArray(value) {
  return Array.isArray(value) ? value.slice() : [];
}

function savePathFor(slot) {
  if (slot === undefined || slot === null || slot === '') return path.join(SAVE_DIR, DEFAULT_SAVE_FILE);
  if (typeof slot !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(slot)) {
    fail('invalid-slot', 'slot must match [A-Za-z0-9_-]{1,40}');
  }
  return path.join(SAVE_DIR, `sidecar_save_${slot}.json`);
}

/**
 * @param {{kernel: object, scenario: object, seed: number|string, state?: object}} options
 */
function createCouncil(options) {
  const opts = options && typeof options === 'object' ? options : {};
  let kernel = opts.kernel;
  const scenario = opts.scenario;
  const seed = opts.seed === undefined ? (scenario ? scenario.seed : 1) : opts.seed;
  if (!kernel || typeof kernel.apply !== 'function') fail('council-setup', 'kernel is required');
  if (!scenario || typeof scenario.stockId !== 'string') fail('council-setup', 'scenario is required');

  const trade = createTradeRules();
  const refugees = createRefugeeRules(refugeesTable);
  const sabotage = createSabotageRules();

  let initialized = false;
  let ids = { clan: null, clanStock: null, gate: null, bunker: null };
  let tradeDesk = trade.createDesk();
  let refugeeDesk = refugees.createDesk();
  let sabotagePlot = sabotage.createPlot();
  let tradeSeq = 0;
  let refugeeSeq = 0;
  let raidSeq = 0;
  let lastTrade = null;
  let lastRefugee = null;
  let lastRaid = null;
  let lastSabotage = null;
  let arrivals = {};
  let admittedRefugees = 0;
  let deniedRefugees = 0;

  function ensureSetup() {
    if (initialized) return;
    for (let i = 0; i < TRADE_RESOURCES.length; i += 1) ensureResource(kernel, TRADE_RESOURCES[i]);
    ensureResource(kernel, REPAIR_RESOURCE);

    ids.clan = createEntity(kernel, { role: 'clan', label: 'clan' });
    ids.clanStock = createEntity(kernel, { role: 'clan-stock', label: 'clan-stock' });
    ids.gate = createEntity(kernel, { role: 'gate', label: 'gate' });
    ids.bunker = createEntity(kernel, { role: 'bunker', label: 'bunker' });

    const commands = [
      { type: 'open-inventory', payload: { id: ids.clanStock } },
      { type: 'open-integrity', payload: { id: ids.bunker, max: BUNKER_INTEGRITY } },
      { type: 'define-alert', payload: { name: ALERT_NAME, min: ALERT_MIN, max: ALERT_MAX, value: 1 } },
      { type: 'arm-director', payload: { level: 0, step: 1, ceiling: 6 } },
      { type: 'define-trust', payload: { name: TRUST_NAME, min: TRUST_MIN, max: TRUST_MAX } },
      {
        type: 'open-trust',
        payload: { from: ids.clan, to: scenario.stockId, name: TRUST_NAME, value: 0 },
      },
    ];
    for (let i = 0; i < TRADE_RESOURCES.length; i += 1) {
      commands.push({
        type: 'produce',
        payload: {
          id: ids.clanStock,
          resource: TRADE_RESOURCES[i],
          amount: CLAN_STOCK_PER_RESOURCE,
        },
      });
    }
    kernel.apply(commands);
    initialized = true;
  }

  function assertIdsPresent() {
    const state = kernel.exportState();
    const keys = Object.keys(ids);
    for (let i = 0; i < keys.length; i += 1) {
      const id = ids[keys[i]];
      if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(state.entities, id)) {
        fail('invalid-council-state', `saved council entity ${keys[i]} is missing from the kernel`);
      }
    }
  }

  function restore(saved) {
    if (!saved || typeof saved !== 'object') fail('invalid-council-state', 'council state must be an object');
    ids = {
      clan: (saved.ids && saved.ids.clan) || null,
      clanStock: (saved.ids && saved.ids.clanStock) || null,
      gate: (saved.ids && saved.ids.gate) || null,
      bunker: (saved.ids && saved.ids.bunker) || null,
    };
    const hasIds = Object.values(ids).some((id) => typeof id === 'string' && id.length > 0);
    initialized = saved.initialized === undefined ? hasIds : saved.initialized === true;
    if (initialized) {
      assertIdsPresent();
    }
    tradeDesk = saved.tradeDesk || trade.createDesk();
    refugeeDesk = saved.refugeeDesk || refugees.createDesk();
    sabotagePlot = saved.sabotagePlot || sabotage.createPlot();
    tradeSeq = Number.isInteger(saved.tradeSeq) ? saved.tradeSeq : 0;
    refugeeSeq = Number.isInteger(saved.refugeeSeq) ? saved.refugeeSeq : 0;
    raidSeq = Number.isInteger(saved.raidSeq) ? saved.raidSeq : 0;
    lastTrade = saved.lastTrade || null;
    lastRefugee = saved.lastRefugee || null;
    lastRaid = saved.lastRaid || null;
    lastSabotage = saved.lastSabotage || null;
    arrivals = saved.arrivals && typeof saved.arrivals === 'object' ? saved.arrivals : {};
    admittedRefugees = Number.isInteger(saved.admittedRefugees) ? saved.admittedRefugees : 0;
    deniedRefugees = Number.isInteger(saved.deniedRefugees) ? saved.deniedRefugees : 0;
  }

  if (opts.state) {
    restore(opts.state);
  }

  function saveState() {
    return clone({
      initialized,
      ids,
      tradeDesk,
      refugeeDesk,
      sabotagePlot,
      tradeSeq,
      refugeeSeq,
      raidSeq,
      lastTrade,
      lastRefugee,
      lastRaid,
      lastSabotage,
      arrivals,
      admittedRefugees,
      deniedRefugees,
    });
  }

  function trustValue() {
    if (!initialized) return 0;
    return trustOf(kernel.exportState(), ids.clan, scenario.stockId, TRUST_NAME);
  }

  function councilSnapshot() {
    const state = kernel.exportState();
    return {
      live: true,
      bridge: 'sidecar',
      appliedToKernel: true,
      entities: { ...ids },
      trade: {
        lastOffer: lastTrade && lastTrade.preview ? lastTrade.preview : null,
        lastResult: lastTrade && lastTrade.result ? lastTrade.result : null,
        offersGenerated: tradeSeq,
        trust: trustValue(),
      },
      refugees: {
        pending: lastRefugee && lastRefugee.pending ? lastRefugee.pending : null,
        lastResult: lastRefugee && lastRefugee.result ? lastRefugee.result : null,
        admitted: admittedRefugees,
        denied: deniedRefugees,
      },
      defense: {
        integrity: initialized ? integrityOf(state, ids.bunker) : { max: BUNKER_INTEGRITY, value: BUNKER_INTEGRITY },
        director: directorOf(state),
        alert: initialized ? alertOf(state, ALERT_NAME) : { min: ALERT_MIN, max: ALERT_MAX, value: 1 },
        lastRaid: lastRaid,
        lastSabotage: lastSabotage,
        pendingSabotage: sabotagePlot.pending.map((row) => ({
          attemptId: row.attemptId,
          arrivalId: row.arrivalId,
          readyTick: row.readyTick,
          appliedToKernel: false,
        })),
      },
      note: 'Live desktop council. Hidden intentions are rolled before the decision and withheld from previews.',
    };
  }

  function generateTradeOffer() {
    tradeSeq += 1;
    const offerId = `offer.${tradeSeq}`;
    const rollSeed = seedInt(seed, 'trade', tradeSeq, kernel.tick);
    tradeDesk = trade.generate(tradeDesk, { id: offerId, seed: rollSeed });
    const preview = trade.preview(tradeDesk, offerId);
    lastTrade = {
      offerId,
      preview,
      result: null,
      appliedToKernel: false,
    };
    return {
      generated: true,
      offerId,
      preview,
      appliedToKernel: false,
      note: 'Offer preview hides honesty; accept posts a kernel deal.',
    };
  }

  function findHostOffer(offerId) {
    if (typeof offerId === 'string' && offerId.trim() !== '') return offerId.trim();
    if (lastTrade && lastTrade.offerId && (!lastTrade.result || lastTrade.result.rejected === true)) {
      return lastTrade.offerId;
    }
    return null;
  }

  function acceptTrade(body) {
    const offerId = findHostOffer(body && body.offerId);
    if (!offerId) fail('missing-offer', 'offerId is required');
    const preview = trade.preview(tradeDesk, offerId);
    const evaluation = trade.evaluate(tradeDesk, offerId);
    const stateBefore = kernel.exportState();
    const gold = stockOf(stateBefore, scenario.stockId, 'gold');
    if (gold < preview.askingGold) {
      fail('insufficient-gold', `need ${preview.askingGold} Gold, have ${gold}`, {
        offerId,
        askingGold: preview.askingGold,
        gold,
      });
    }

    // Host rules decide the public desk state first; kernel commits after.
    const accepted = trade.accept(tradeDesk, { offerId, gold });
    let nextDesk = accepted.desk;
    if (evaluation.honesty !== true) {
      nextDesk = trade.recordBetrayal(nextDesk, { offerId });
    }

    const deliver = preview.offering.map((line) => ({
      resource: line.resourceId,
      amount: line.quantity,
    }));
    const intention = safeToken(`trade-${evaluation.kindId}`, 'trade-unknown');
    const exchange = stateBefore.exchange || {};
    const dealSeq = Number.isSafeInteger(exchange.nextDealSeq) ? exchange.nextDealSeq : 1;
    const dealId = `d${dealSeq}`;
    // One atomic apply: proposal, settlement, and reveal. A failure leaves
    // no half-open deal and no player stock moved.
    const tradeEvents = kernel.apply([
      {
        type: 'propose-deal',
        payload: {
          payer: scenario.stockId,
          seller: ids.clan,
          payStock: scenario.stockId,
          deliverStock: ids.clanStock,
          pay: [{ resource: 'gold', amount: preview.askingGold }],
          deliver,
          intention,
          delivers: evaluation.honesty === true,
        },
      },
      { type: 'settle-deal', payload: { id: dealId } },
      { type: 'reveal-deal', payload: { id: dealId } },
    ]);
    const settled = findEvent(tradeEvents, 'deal-settled');
    tradeDesk = nextDesk;
    const delivered = evaluation.honesty === true;

    // Trust is a directional bond from the clan to the bunker. Clamp so a
    // repeated run cannot roll back a settled deal on an out-of-bounds step.
    const currentTrust = trustValue();
    let nextTrust = currentTrust;
    if (currentTrust !== null) {
      const delta = delivered ? 1 : -2;
      const wanted = currentTrust + delta;
      nextTrust = wanted > TRUST_MAX ? TRUST_MAX : (wanted < TRUST_MIN ? TRUST_MIN : wanted);
      if (nextTrust !== currentTrust) {
        kernel.apply([{
          type: 'change-trust',
          payload: {
            from: ids.clan,
            to: scenario.stockId,
            name: TRUST_NAME,
            delta: nextTrust - currentTrust,
          },
        }]);
      }
    }

    lastTrade = {
      offerId,
      preview,
      result: {
        accepted: true,
        betrayed: !delivered,
        delivered,
        kindId: evaluation.kindId,
        askingGold: preview.askingGold,
        offering: preview.offering,
        dealId,
        trust: nextTrust,
        appliedToKernel: true,
      },
      appliedToKernel: true,
    };
    return {
      accepted: true,
      ...lastTrade.result,
      preview,
      appliedToKernel: true,
      settled: settled !== null,
    };
  }

  function rejectTrade(body) {
    const offerId = findHostOffer(body && body.offerId);
    if (!offerId) fail('missing-offer', 'offerId is required');
    tradeDesk = trade.reject(tradeDesk, { offerId });
    lastTrade = {
      offerId,
      preview: trade.preview(tradeDesk, offerId),
      result: { rejected: true, appliedToKernel: false },
      appliedToKernel: false,
    };
    return { rejected: true, offerId, appliedToKernel: false };
  }

  function arriveRefugee() {
    refugeeSeq += 1;
    const arrivalId = `arrival.${refugeeSeq}`;
    const rollSeed = seedInt(seed, 'refugee', refugeeSeq, kernel.tick);
    refugeeDesk = refugees.arrive(refugeeDesk, { id: arrivalId, seed: rollSeed });
    const preview = refugees.preview(refugeeDesk, arrivalId);
    const intentId = refugees.intentOf(refugeeDesk, arrivalId);

    const kernelId = createEntity(kernel, { role: 'refugee', arrival: arrivalId });
    kernel.apply([
      {
        type: 'begin-life',
        payload: { id: kernelId, age: 24, lifespan: 70 },
      },
      {
        type: 'record-arrival',
        payload: {
          id: kernelId,
          gate: ids.gate,
          face: 'refugee',
          intention: safeToken(intentId, 'intent-unknown'),
        },
      },
    ]);
    arrivals[arrivalId] = {
      arrivalId,
      kernelId,
      intentId,
      admitted: false,
      denied: false,
      sabotaged: false,
      createdAtTick: kernel.tick,
    };
    lastRefugee = {
      arrivalId,
      pending: preview,
      result: null,
      appliedToKernel: false,
    };
    return {
      arrived: true,
      arrivalId,
      preview,
      appliedToKernel: false,
      note: 'Interview and health only. Hidden intent is already rolled.',
    };
  }

  function pendingRefugeeId(body) {
    if (body && typeof body.arrivalId === 'string' && body.arrivalId.trim()) {
      return body.arrivalId.trim();
    }
    if (lastRefugee && lastRefugee.arrivalId && !lastRefugee.result) return lastRefugee.arrivalId;
    return null;
  }

  function decideRefugee(body, decision) {
    const arrivalId = pendingRefugeeId(body);
    if (!arrivalId) fail('missing-arrival', 'arrivalId is required');
    const row = arrivals[arrivalId];
    if (!row) fail('unknown-arrival', `unknown arrival ${arrivalId}`);
    if (row.admitted || row.denied) fail('already-decided', `${arrivalId} is already decided`);
    const nextDesk = decision === 'admitted'
      ? refugees.admit(refugeeDesk, { arrivalId })
      : refugees.deny(refugeeDesk, { arrivalId });
    const intentId = row.intentId;
    const hostile = intentId === 'intent.spy' || intentId === 'intent.saboteur';
    const commands = [{
      type: decision === 'admitted' ? 'admit' : 'deny',
      payload: { id: row.kernelId },
    }];
    if (decision === 'denied') {
      // A denied arrival must not keep consuming daily food/water.
      commands.push({ type: 'end-life', payload: { id: row.kernelId, cause: 'denied' } });
    }

    let plot = sabotagePlot;
    let sabotageScheduled = false;
    if (decision === 'admitted' && intentId === 'intent.saboteur') {
      const quote = refugees.falseSentenceQuote(refugeeDesk, arrivalId);
      plot = sabotage.scheduleAttempt(plot, {
        arrivalId,
        admitted: true,
        canSabotage: true,
        delayTicks: SABOTAGE_DELAY_TICKS,
        target: { kind: 'room', id: 'bunker' },
        quote,
      });
      sabotageScheduled = true;
    } else {
      // Non-hostile or denied arrivals can be revealed immediately.
      commands.push({ type: 'reveal-arrival', payload: { id: row.kernelId } });
    }

    kernel.apply(commands);
    refugeeDesk = nextDesk;
    sabotagePlot = plot;
    if (decision === 'admitted') admittedRefugees += 1;
    else deniedRefugees += 1;
    arrivals[arrivalId] = {
      ...row,
      admitted: decision === 'admitted',
      denied: decision === 'denied',
    };
    const result = {
      arrivalId,
      decision,
      admitted: decision === 'admitted',
      hostile,
      intentId,
      sabotageScheduled,
      appliedToKernel: true,
    };
    lastRefugee = {
      arrivalId,
      pending: null,
      result,
      appliedToKernel: true,
    };
    return result;
  }

  function resolveDueSabotage() {
    if (!sabotagePlot.pending || sabotagePlot.pending.length === 0) return null;
    const due = sabotagePlot.pending
      .filter((row) => row.readyTick <= sabotagePlot.tick)
      .map((row) => row.attemptId);
    if (due.length === 0) return null;
    const resolved = [];
    for (let i = 0; i < due.length; i += 1) {
      const attemptId = due[i];
      const row = sabotagePlot.pending.find((item) => item.attemptId === attemptId);
      if (!row) continue;
      const arrival = arrivals[row.arrivalId];
      if (!arrival || !arrival.admitted) continue;
      try {
        kernel.apply([
          {
            type: 'sabotage',
            payload: {
              actor: arrival.kernelId,
              target: ids.bunker,
              amount: SABOTAGE_DAMAGE,
            },
          },
          { type: 'reveal-arrival', payload: { id: arrival.kernelId } },
        ]);
      } catch (err) {
        lastSabotage = {
          attemptId,
          appliedToKernel: false,
          error: { code: err.code || 'sabotage-failed', message: err.message },
        };
        continue;
      }
      sabotagePlot = sabotage.resolveAttempt(sabotagePlot, attemptId);
      const record = sabotagePlot.resolved[sabotagePlot.resolved.length - 1];
      arrivals[row.arrivalId] = { ...arrival, sabotaged: true };
      lastSabotage = {
        attemptId,
        arrivalId: row.arrivalId,
        integrity: integrityOf(kernel.exportState(), ids.bunker),
        effects: record.effects.slice(),
        appliedToKernel: true,
      };
      resolved.push(lastSabotage);
    }
    return resolved.length > 0 ? { resolved } : null;
  }

  function onAdvance(ticks) {
    if (!Number.isInteger(ticks) || ticks < 1) return null;
    sabotagePlot = sabotage.advancePlot(sabotagePlot, { ticks });
    return resolveDueSabotage();
  }

  function defenseStatus() {
    const state = kernel.exportState();
    return {
      integrity: integrityOf(state, ids.bunker),
      director: directorOf(state),
      alert: alertOf(state, ALERT_NAME),
      trust: trustValue(),
      pendingSabotage: sabotagePlot.pending.length,
      appliedToKernel: true,
    };
  }

  function raiseAlert(body) {
    const delta = body && Number.isInteger(body.delta) ? body.delta : 1;
    if (delta === 0) fail('invalid-delta', 'delta must be a non-zero integer');
    const current = alertOf(kernel.exportState(), ALERT_NAME);
    if (!current) fail('defense-not-ready', 'alert is not defined');
    const target = Math.max(current.min, Math.min(current.max, current.value + delta));
    const applied = target - current.value;
    if (applied === 0) {
      return { alert: current, applied: 0, appliedToKernel: true };
    }
    kernel.apply([{ type: 'raise-alert', payload: { name: ALERT_NAME, delta: applied } }]);
    return {
      alert: alertOf(kernel.exportState(), ALERT_NAME),
      applied,
      appliedToKernel: true,
    };
  }

  function raid(body) {
    const stateBefore = kernel.exportState();
    const director = directorOf(stateBefore);
    let level = director.level;
    if (director.armed && director.level < director.ceiling) {
      const events = kernel.apply([{ type: 'escalate', payload: {} }]);
      const escalated = findEvent(events, 'director-escalated');
      if (escalated && Number.isInteger(escalated.level)) level = escalated.level;
    }
    const requested = body && Number.isInteger(body.pressure) ? body.pressure : null;
    const pressure = requested && requested > 0 ? requested : 12 + level * 2;
    raidSeq += 1;
    const armEvents = kernel.apply([{
      type: 'arm-wave',
      payload: {
        name: safeToken(`raid-${raidSeq}`, 'raid'),
        pressure,
        alert: ALERT_NAME,
        targets: [ids.bunker],
      },
    }]);
    const armed = findEvent(armEvents, 'wave-armed');
    if (!armed || typeof armed.waveId !== 'string') fail('raid-failed', 'kernel did not arm a wave');
    const strikeEvents = kernel.apply([{ type: 'strike-wave', payload: { id: armed.waveId } }]);
    const struck = findEvent(strikeEvents, 'wave-struck');
    const integrity = integrityOf(kernel.exportState(), ids.bunker);
    lastRaid = {
      waveId: armed.waveId,
      pressure,
      directorLevel: level,
      alert: alertOf(kernel.exportState(), ALERT_NAME),
      hits: struck && Array.isArray(struck.targets) ? struck.targets : [],
      integrity,
      appliedToKernel: true,
    };
    return lastRaid;
  }

  function repair(body) {
    const amount = body && Number.isInteger(body.amount) && body.amount > 0 ? body.amount : 10;
    const state = kernel.exportState();
    const current = integrityOf(state, ids.bunker);
    if (!current) fail('defense-not-ready', 'bunker integrity is not opened');
    if (current.value >= current.max) fail('integrity-full', 'bunker integrity is already full');
    const stock = stockOf(state, scenario.stockId, REPAIR_RESOURCE);
    if (stock < amount) {
      fail('insufficient-materials', `need ${amount} ${REPAIR_RESOURCE}, have ${stock}`, {
        resource: REPAIR_RESOURCE,
        required: amount,
        available: stock,
      });
    }
    const events = kernel.apply([{
      type: 'repair',
      payload: {
        id: ids.bunker,
        stock: scenario.stockId,
        resource: REPAIR_RESOURCE,
        amount,
      },
    }]);
    const repaired = findEvent(events, 'integrity-repaired');
    return {
      repaired: true,
      applied: repaired ? repaired.applied : null,
      integrity: integrityOf(kernel.exportState(), ids.bunker),
      appliedToKernel: true,
    };
  }

  return {
    SAVE_FORMAT,
    savePathFor,
    snapshot: councilSnapshot,
    saveState,
    command(type, body) {
      try {
        ensureSetup();
        switch (type) {
          case 'trade-offer':
          case 'trade-generate':
            return generateTradeOffer();
          case 'trade-accept':
            return acceptTrade(body);
          case 'trade-reject':
            return rejectTrade(body);
          case 'refugee-arrive':
            return arriveRefugee();
          case 'refugee-admit':
            return decideRefugee(body, 'admitted');
          case 'refugee-deny':
            return decideRefugee(body, 'denied');
          case 'refugee-decide': {
            const decision = body && body.decision === 'deny' ? 'denied' : 'admitted';
            return decideRefugee(body, decision);
          }
          case 'defense-status':
            return defenseStatus();
          case 'defense-alert':
            return raiseAlert(body);
          case 'defense-raid':
            return raid(body);
          case 'defense-repair':
            return repair(body);
          default:
            fail('unknown-council-command', `unknown council command ${type}`);
        }
      } catch (err) {
        throw wrapRuleError(err);
      }
    },
    onAdvance,
    pendingSabotage: () => sabotagePlot.pending.map((row) => ({
      attemptId: row.attemptId,
      arrivalId: row.arrivalId,
      readyTick: row.readyTick,
    })),
  };
}

module.exports = {
  CouncilError,
  SAVE_FORMAT,
  SAVE_DIR,
  DEFAULT_SAVE_FILE,
  TRUST_NAME,
  ALERT_NAME,
  BUNKER_INTEGRITY,
  REPAIR_RESOURCE,
  seedInt,
  savePathFor,
  createCouncil,
};
