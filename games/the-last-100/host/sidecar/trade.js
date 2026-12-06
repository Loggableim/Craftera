'use strict';

// First contact only. Purchase packages mirror rules/trade default templates.
// The four-parts buyback for 20 Gold is a prototype at half the purchase price.
const OFFERS = Object.freeze([
  Object.freeze({id:'buy-spare-parts', direction:'buy', resource:'spare-parts', quantity:4, gold:40}),
  Object.freeze({id:'buy-medicine', direction:'buy', resource:'medicine', quantity:2, gold:25}),
  Object.freeze({id:'buy-food', direction:'buy', resource:'food', quantity:8, gold:20}),
  Object.freeze({id:'sell-spare-parts', direction:'sell', resource:'spare-parts', quantity:4, gold:20}),
]);
const COMPONENT = 'rivalTradeFirstContact';
const GATE = 'flag.rival-trade-active';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function read(state, stockId) {
  const entity = state?.entities?.[stockId];
  const inventory = state?.inventories?.[stockId];
  if (!entity || !inventory) fail('invalid-stock', 'Bunker inventory not found.');
  const ledger = entity.components?.[COMPONENT];
  if (ledger === undefined) return {inventory, completed:[]};
  if (!ledger || ledger.version !== 1 || !Array.isArray(ledger.completed)) {
    fail('invalid-trade-ledger', 'Saved trade state is invalid.');
  }
  return {inventory, completed: ledger.completed};
}

function quotes(state, {stockId, flags}) {
  const {completed} = read(state, stockId);
  if (flags?.[GATE] !== true) return [];
  return OFFERS.filter(offer => !completed.some(row => row.offerId === offer.id))
    .map(offer => ({...offer}));
}

function plan(state, {stockId, flags}, {offerId, transactionId}) {
  const {inventory, completed} = read(state, stockId);
  if (typeof transactionId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(transactionId)) {
    fail('invalid-transaction', 'Transaction ID must contain 1–80 letters, digits, underscores or hyphens.');
  }
  const prior = completed.find(row => row.transactionId === transactionId);
  if (prior) {
    if (prior.offerId !== offerId) fail('transaction-conflict', 'Transaction ID belongs to another offer.');
    return {commands:[], result:{...prior}, replayed:true};
  }
  if (flags?.[GATE] !== true) fail('trade-locked', 'The trade channel is not active.');
  const offer = OFFERS.find(row => row.id === offerId);
  if (!offer) fail('unknown-offer', 'Offer not found.');
  if (completed.some(row => row.offerId === offerId)) fail('offer-completed', 'Offer already completed.');
  const debit = offer.direction === 'buy' ? 'gold' : offer.resource;
  const debitAmount = offer.direction === 'buy' ? offer.gold : offer.quantity;
  const credit = offer.direction === 'buy' ? offer.resource : 'gold';
  const creditAmount = offer.direction === 'buy' ? offer.quantity : offer.gold;
  if ((inventory[debit] || 0) < debitAmount) {
    fail(offer.direction === 'buy' ? 'insufficient-gold' : 'insufficient-goods', 'Insufficient inventory.');
  }
  const result = {...offer, offerId, transactionId};
  const commands = [{ type: 'consume', payload: { id: stockId, resource: debit, amount: debitAmount } }];
  if (!Object.hasOwn(state.resources, credit)) {
    // Match minigame stock units while keeping registration in the trade batch.
    commands.push({ type: 'define-resource', payload: { name: credit, unit: 'count' } });
  }
  commands.push(
    { type: 'produce', payload: { id: stockId, resource: credit, amount: creditAmount } },
    { type: 'set-component', payload: { id: stockId, name: COMPONENT, value: { version: 1, completed: [...completed, result] } } },
  );
  return { result, replayed: false, commands };
}

function receipt(state, stockId, transactionId, offerId) {
  const { completed } = read(state, stockId);
  const found = completed.find(row => row.transactionId === transactionId && row.offerId === offerId);
  return found ? { ...found } : null;
}

module.exports = { OFFERS, COMPONENT, GATE, quotes, plan, receipt };
