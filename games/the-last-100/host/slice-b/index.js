'use strict';

/**
 * Headless Slice B smoke. Not Slice B complete.
 *
 * Composes trade, refugees, sabotage, and Gold at the call site.
 * Does not import the simulation kernel, does not apply sabotage tags
 * to a world, and is not playable.
 */

const refugeesTable = require('../../content/refugees.json');
const resources = require('../../content/resources.json');
const recipes = require('../../content/recipes.json');

const { createTradeRules, DEFAULT_TABLE } = require('../../rules/trade');
const { createRefugeeRules } = require('../../rules/refugees');
const { createSabotageRules } = require('../../rules/sabotage');
const { createGoldRules } = require('../../rules/gold');

const OFFER_ID = 'offer.smoke-lie';
const ARRIVAL_ID = 'ref.smoke-saboteur';
const TARGET = Object.freeze({
  kind: 'edge',
  id: 'edge.power.main',
  network: 'power',
});

function scripted(values) {
  let index = 0;
  return {
    nextUint32() {
      if (index >= values.length) {
        const error = new Error('scripted rng exhausted');
        error.name = 'SliceBSmokeError';
        throw error;
      }
      const value = values[index];
      index += 1;
      return value;
    },
  };
}

function findOffer(desk, id) {
  for (let i = 0; i < desk.offers.length; i += 1) {
    if (desk.offers[i].id === id) return desk.offers[i];
  }
  return null;
}

function findArrival(desk, id) {
  for (let i = 0; i < desk.arrivals.length; i += 1) {
    if (desk.arrivals[i].id === id) return desk.arrivals[i];
  }
  return null;
}

/**
 * Dishonest clan trade plus an admitted saboteur whose delay then
 * resolves to tags. Tags stay off the kernel.
 */
function runSliceBSmoke() {
  const trade = createTradeRules(DEFAULT_TABLE);
  const refugees = createRefugeeRules(refugeesTable);
  const sabotage = createSabotageRules();
  const goldRules = createGoldRules({ resources, recipes });

  let ledger = goldRules.createLedger();
  const goldStart = goldRules.balance(ledger);

  let tradeDesk = trade.generate(trade.createDesk(), {
    id: OFFER_ID,
    rng: scripted([50, 0, 0]),
  });
  const tradePreview = trade.preview(tradeDesk, OFFER_ID);
  tradeDesk = trade.inspect(tradeDesk, OFFER_ID);
  const evaluation = trade.evaluate(tradeDesk, OFFER_ID);
  const accepted = trade.accept(tradeDesk, {
    offerId: OFFER_ID,
    debitGold(amount) {
      ledger = goldRules.purchase(ledger, { amount });
      return goldRules.balance(ledger);
    },
  });
  tradeDesk = accepted.desk;
  tradeDesk = trade.recordBetrayal(tradeDesk, { offerId: OFFER_ID });
  const offer = findOffer(tradeDesk, OFFER_ID);

  let refugeeDesk = refugees.arrive(refugees.createDesk(), {
    id: ARRIVAL_ID,
    rng: scripted([90, 0, 1]),
  });
  const refugeePreview = refugees.preview(refugeeDesk, ARRIVAL_ID);
  refugeeDesk = refugees.admit(refugeeDesk, { arrivalId: ARRIVAL_ID });
  const arrival = findArrival(refugeeDesk, ARRIVAL_ID);
  const quote = refugees.falseSentenceQuote(refugeeDesk, ARRIVAL_ID);

  let plot = sabotage.scheduleAttempt(sabotage.createPlot(), {
    arrivalId: ARRIVAL_ID,
    admitted: arrival.decision === 'admitted',
    canSabotage: arrival.canSabotage === true,
    delayTicks: sabotage.delayTicks,
    target: TARGET,
    quote,
  });
  const attemptId = plot.pending[0].attemptId;
  plot = sabotage.advancePlot(plot, { ticks: sabotage.delayTicks });
  plot = sabotage.resolveAttempt(plot, attemptId);
  const resolved = plot.resolved[0];
  refugeeDesk = refugees.recordSabotage(refugeeDesk, { arrivalId: ARRIVAL_ID });

  return {
    playable: false,
    godot: false,
    kernelBound: false,
    kernelStepsWorld: false,
    sliceBComplete: false,
    networkSubmit: false,
    scenarioId: 'the-last-100.slice-b.smoke',
    features: {
      trade: true,
      refugees: true,
      sabotage: true,
      tdLevels: false,
      speed2x: false,
      speed5x: false,
      leaderboard: false,
      networkSubmit: false,
    },
    notInSliceA: {
      trade: trade.includedInSliceA === false,
      refugees: refugees.includedInSliceA === false,
      sabotage: sabotage.notInSliceA === true,
    },
    gold: {
      starting: goldStart,
      spent: goldStart - accepted.gold,
      remaining: accepted.gold,
      salaryDebits: 0,
    },
    trade: {
      offerId: OFFER_ID,
      honesty: evaluation.honesty,
      canBetray: evaluation.canBetray,
      betrayed: offer.betrayed === true,
      askingGold: tradePreview.askingGold,
      kindId: evaluation.kindId,
      preview: tradePreview,
    },
    refugees: {
      arrivalId: ARRIVAL_ID,
      admitted: arrival.decision === 'admitted',
      canSabotage: arrival.canSabotage === true,
      intentId: arrival.intentId,
      preview: refugeePreview,
    },
    sabotage: {
      attemptId: resolved.attemptId,
      delayTicks: sabotage.delayTicks,
      appliedToKernel: resolved.appliedToKernel === true,
      effects: resolved.effects.slice(),
      target: {
        kind: resolved.target.kind,
        id: resolved.target.id,
        network: resolved.target.network,
      },
      quote: resolved.quote,
    },
  };
}

module.exports = {
  runSliceBSmoke,
};
