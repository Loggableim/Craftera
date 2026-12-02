'use strict';

const { fail } = require('./errors');
const { isPlainObject } = require('./canonical');
const { assertIdentifier } = require('./names');
const { assertCanAct } = require('./lifecycle');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { transfer } = require('./resources');

/**
 * Factions, trust, deals, and arrivals.
 * A faction holds a treasury and a member list. The tick does not collect.
 * A deal stores an intention and whether the second bundle moves.
 * Those two fields stay out of the journal until a reveal command.
 * Settlement always moves the pay bundle. The other bundle moves only when
 * the deal says so. An arrival stores an intention the same way.
 * Trust changes only through its commands or a deal settlement.
 */

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function emptyExchange() {
  return {
    factions: {},
    trustKinds: {},
    trust: {},
    deals: {},
    nextDealSeq: 1,
    arrivals: {},
  };
}

function readExchange(state) {
  const exchange = state.exchange && isPlainObject(state.exchange) ? state.exchange : emptyExchange();
  return {
    factions: exchange.factions || {},
    trustKinds: exchange.trustKinds || {},
    trust: exchange.trust || {},
    deals: exchange.deals || {},
    nextDealSeq: exchange.nextDealSeq || 1,
    arrivals: exchange.arrivals || {},
  };
}

function copyExchange(exchange, patch) {
  return {
    factions: Object.hasOwn(patch, 'factions') ? patch.factions : exchange.factions,
    trustKinds: Object.hasOwn(patch, 'trustKinds') ? patch.trustKinds : exchange.trustKinds,
    trust: Object.hasOwn(patch, 'trust') ? patch.trust : exchange.trust,
    deals: Object.hasOwn(patch, 'deals') ? patch.deals : exchange.deals,
    nextDealSeq: Object.hasOwn(patch, 'nextDealSeq') ? patch.nextDealSeq : exchange.nextDealSeq,
    arrivals: Object.hasOwn(patch, 'arrivals') ? patch.arrivals : exchange.arrivals,
  };
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function requireInventory(state, id) {
  requireEntity(state, id);
  if (!Object.hasOwn(state.inventories, id)) {
    fail('unknown-inventory', `entity ${id} has no inventory`);
  }
}

function requireFaction(exchange, id) {
  if (!Object.hasOwn(exchange.factions, id)) {
    fail('unknown-faction', `unknown faction ${id}`);
  }
  return exchange.factions[id];
}

function copyFaction(faction) {
  return {
    treasury: faction.treasury,
    capacity: faction.capacity,
    members: faction.members.slice(),
  };
}

function writeFaction(exchange, id, faction) {
  const factions = copyMap(exchange.factions);
  factions[id] = faction;
  return copyExchange(exchange, { factions });
}

function memberIndex(faction, id) {
  return faction.members.indexOf(id);
}

function entityInExchange(state, id) {
  const exchange = readExchange(state);
  if (Object.hasOwn(exchange.factions, id)) return true;
  const factionIds = Object.keys(exchange.factions);
  for (let i = 0; i < factionIds.length; i += 1) {
    const faction = exchange.factions[factionIds[i]];
    if (faction.treasury === id) return true;
    if (faction.members.indexOf(id) !== -1) return true;
  }
  const sources = Object.keys(exchange.trust);
  for (let i = 0; i < sources.length; i += 1) {
    if (sources[i] === id) return true;
    const kinds = exchange.trust[sources[i]];
    const names = Object.keys(kinds);
    for (let j = 0; j < names.length; j += 1) {
      if (Object.hasOwn(kinds[names[j]], id)) return true;
    }
  }
  const dealIds = Object.keys(exchange.deals);
  for (let i = 0; i < dealIds.length; i += 1) {
    const deal = exchange.deals[dealIds[i]];
    if (deal.payer === id || deal.seller === id) return true;
    if (deal.payStock === id || deal.deliverStock === id) return true;
    if (deal.trust && (deal.trust.from === id || deal.trust.to === id)) return true;
  }
  if (Object.hasOwn(exchange.arrivals, id)) return true;
  const arrivalIds = Object.keys(exchange.arrivals);
  for (let i = 0; i < arrivalIds.length; i += 1) {
    if (exchange.arrivals[arrivalIds[i]].gate === id) return true;
  }
  return false;
}

function foundFaction(state, id, treasury, capacity) {
  requireEntity(state, id);
  requireInventory(state, treasury);
  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    fail('invalid-payload', 'capacity must be a positive safe integer');
  }
  const exchange = readExchange(state);
  if (Object.hasOwn(exchange.factions, id)) {
    fail('duplicate-faction', `faction ${id} already exists`);
  }
  const faction = { treasury, capacity, members: [] };
  return appendEvent(copyState(state, { exchange: writeFaction(exchange, id, faction) }), {
    type: 'faction-founded',
    entityId: id,
    treasury,
    capacity,
  });
}

function enlist(state, factionId, id, resource, amount) {
  if (factionId === id) fail('same-entity', 'a faction member is a different entity');
  requireEntity(state, id);
  assertCanAct(state, id);
  const exchange = readExchange(state);
  const current = requireFaction(exchange, factionId);
  if (memberIndex(current, id) !== -1) {
    fail('already-enlisted', `${id} is already in ${factionId}`);
  }
  if (current.members.length >= current.capacity) {
    fail('faction-full', `faction ${factionId} has no open seat`);
  }
  const paid = resource !== null;
  if (paid) {
    assertIdentifier(resource, 'invalid-payload', 'fee resource must be an identifier');
    if (!Number.isSafeInteger(amount) || amount < 1) {
      fail('invalid-payload', 'fee amount must be a positive safe integer');
    }
    requireInventory(state, id);
  }
  let next = state;
  if (paid) next = transfer(next, current.treasury, id, resource, amount);
  const faction = copyFaction(requireFaction(readExchange(next), factionId));
  faction.members = faction.members.concat([id]).sort();
  const event = {
    type: 'member-enlisted',
    entityId: factionId,
    memberId: id,
  };
  if (paid) {
    event.resource = resource;
    event.amount = amount;
  }
  return appendEvent(copyState(next, {
    exchange: writeFaction(readExchange(next), factionId, faction),
  }), event);
}

function dismiss(state, factionId, id) {
  const exchange = readExchange(state);
  const current = requireFaction(exchange, factionId);
  if (memberIndex(current, id) === -1) {
    fail('not-enlisted', `${id} is not in ${factionId}`);
  }
  const faction = copyFaction(current);
  faction.members = [];
  for (let i = 0; i < current.members.length; i += 1) {
    if (current.members[i] !== id) faction.members.push(current.members[i]);
  }
  return appendEvent(copyState(state, { exchange: writeFaction(exchange, factionId, faction) }), {
    type: 'member-dismissed',
    entityId: factionId,
    memberId: id,
  });
}

function moveMemberStock(state, factionId, id, resource, amount, toTreasury) {
  assertIdentifier(resource, 'invalid-payload', 'resource must be an identifier');
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-payload', 'amount must be a positive safe integer');
  }
  const exchange = readExchange(state);
  const faction = requireFaction(exchange, factionId);
  if (memberIndex(faction, id) === -1) {
    fail('not-enlisted', `${id} is not in ${factionId}`);
  }
  const from = toTreasury ? id : faction.treasury;
  const to = toTreasury ? faction.treasury : id;
  const moved = transfer(state, from, to, resource, amount);
  return appendEvent(moved, {
    type: toTreasury ? 'dues-collected' : 'treasury-paid',
    entityId: factionId,
    memberId: id,
    resource,
    amount,
  });
}

function collect(state, factionId, id, resource, amount) {
  return moveMemberStock(state, factionId, id, resource, amount, true);
}

function disburse(state, factionId, id, resource, amount) {
  return moveMemberStock(state, factionId, id, resource, amount, false);
}

function requireKind(exchange, name) {
  if (!Object.hasOwn(exchange.trustKinds, name)) {
    fail('unknown-trust', `unknown trust ${name}`);
  }
  return exchange.trustKinds[name];
}

function readBond(exchange, from, name, to) {
  if (!Object.hasOwn(exchange.trust, from)) return null;
  if (!Object.hasOwn(exchange.trust[from], name)) return null;
  if (!Object.hasOwn(exchange.trust[from][name], to)) return null;
  return exchange.trust[from][name][to];
}

function writeBond(exchange, from, name, to, value) {
  const trust = copyMap(exchange.trust);
  const fromMap = Object.hasOwn(exchange.trust, from) ? copyMap(exchange.trust[from]) : {};
  const kindMap = Object.hasOwn(fromMap, name) ? copyMap(fromMap[name]) : {};
  kindMap[to] = value;
  fromMap[name] = kindMap;
  trust[from] = fromMap;
  return copyExchange(exchange, { trust });
}

function clearBond(exchange, from, name, to) {
  const trust = copyMap(exchange.trust);
  const fromMap = copyMap(exchange.trust[from]);
  const kindMap = copyMap(fromMap[name]);
  delete kindMap[to];
  if (Object.keys(kindMap).length === 0) delete fromMap[name];
  else fromMap[name] = kindMap;
  if (Object.keys(fromMap).length === 0) delete trust[from];
  else trust[from] = fromMap;
  return copyExchange(exchange, { trust });
}

function assertRange(min, max, value) {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || !Number.isSafeInteger(value)) {
    fail('invalid-payload', 'trust bounds and value must be safe integers');
  }
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  if (value < min || value > max) {
    fail('invalid-payload', 'value must lie between min and max');
  }
}

function defineTrust(state, name, min, max) {
  assertIdentifier(name, 'invalid-payload', 'trust name must be an identifier');
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
    fail('invalid-payload', 'trust bounds must be safe integers');
  }
  if (min > max) fail('invalid-payload', 'min must not exceed max');
  const exchange = readExchange(state);
  if (Object.hasOwn(exchange.trustKinds, name)) {
    fail('duplicate-trust', `trust ${name} is already defined`);
  }
  const trustKinds = copyMap(exchange.trustKinds);
  trustKinds[name] = { min, max };
  return appendEvent(copyState(state, { exchange: copyExchange(exchange, { trustKinds }) }), {
    type: 'trust-defined',
    name,
    min,
    max,
  });
}

function openTrust(state, from, to, name, value) {
  if (from === to) fail('same-entity', 'trust needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  const exchange = readExchange(state);
  const kind = requireKind(exchange, name);
  assertRange(kind.min, kind.max, value);
  if (readBond(exchange, from, name, to) !== null) {
    fail('already-trusted', `${from} already has ${name} toward ${to}`);
  }
  return appendEvent(copyState(state, { exchange: writeBond(exchange, from, name, to, value) }), {
    type: 'trust-opened',
    from,
    to,
    name,
    value,
    min: kind.min,
    max: kind.max,
  });
}

function changeTrust(state, from, to, name, delta) {
  if (from === to) fail('same-entity', 'trust needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    fail('invalid-payload', 'trust delta must be a non-zero safe integer');
  }
  const exchange = readExchange(state);
  const kind = requireKind(exchange, name);
  const previous = readBond(exchange, from, name, to);
  if (previous === null) {
    fail('unknown-trust', `${from} has no ${name} toward ${to}`);
  }
  const value = previous + delta;
  if (!Number.isSafeInteger(value)) {
    fail('amount-overflow', `trust ${name} would overflow`);
  }
  if (value < kind.min || value > kind.max) {
    fail('out-of-bounds', `trust ${name} would leave ${kind.min}..${kind.max}`);
  }
  return appendEvent(copyState(state, { exchange: writeBond(exchange, from, name, to, value) }), {
    type: 'trust-changed',
    from,
    to,
    name,
    delta,
    previous,
    value,
    min: kind.min,
    max: kind.max,
  });
}

function closeTrust(state, from, to, name) {
  if (from === to) fail('same-entity', 'trust needs two entities');
  requireEntity(state, from);
  requireEntity(state, to);
  const exchange = readExchange(state);
  const kind = requireKind(exchange, name);
  const value = readBond(exchange, from, name, to);
  if (value === null) {
    fail('unknown-trust', `${from} has no ${name} toward ${to}`);
  }
  return appendEvent(copyState(state, { exchange: clearBond(exchange, from, name, to) }), {
    type: 'trust-closed',
    from,
    to,
    name,
    value,
    min: kind.min,
    max: kind.max,
  });
}

function normalizeBundle(state, bundle, label) {
  if (!Array.isArray(bundle) || bundle.length === 0) {
    fail('invalid-payload', `${label} must be a non-empty array`);
  }
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < bundle.length; i += 1) {
    if (!Object.hasOwn(bundle, i) || !isPlainObject(bundle[i])) {
      fail('invalid-payload', `${label}[${i}] must be an object`);
    }
    const item = bundle[i];
    const keys = Object.keys(item);
    for (let k = 0; k < keys.length; k += 1) {
      if (keys[k] !== 'resource' && keys[k] !== 'amount') {
        fail('invalid-payload', `${label}[${i}] has unknown field ${keys[k]}`);
      }
    }
    assertIdentifier(item.resource, 'invalid-payload', `${label} resource must be an identifier`);
    if (!Object.hasOwn(state.resources, item.resource)) {
      fail('unknown-resource', `unknown resource ${item.resource}`);
    }
    if (!Number.isSafeInteger(item.amount) || item.amount < 1) {
      fail('invalid-payload', `${label} amount must be a positive safe integer`);
    }
    if (seen.has(item.resource)) {
      fail('invalid-payload', `${label} resource ${item.resource} is repeated`);
    }
    seen.add(item.resource);
    normalized.push({ resource: item.resource, amount: item.amount });
  }
  normalized.sort((a, b) => {
    if (a.resource < b.resource) return -1;
    if (a.resource > b.resource) return 1;
    return 0;
  });
  return normalized;
}

function copyBundle(bundle) {
  const copy = [];
  for (let i = 0; i < bundle.length; i += 1) {
    copy.push({ resource: bundle[i].resource, amount: bundle[i].amount });
  }
  return copy;
}

function readTrustSpec(exchange, trust) {
  if (trust === null) return null;
  assertIdentifier(trust.name, 'invalid-payload', 'trust name must be an identifier');
  if (trust.from === trust.to) fail('same-entity', 'trust needs two entities');
  requireKind(exchange, trust.name);
  if (readBond(exchange, trust.from, trust.name, trust.to) === null) {
    fail('unknown-trust', `${trust.from} has no ${trust.name} toward ${trust.to}`);
  }
  if (!Number.isSafeInteger(trust.deliverStep) || !Number.isSafeInteger(trust.withholdStep)) {
    fail('invalid-payload', 'trust steps must be safe integers');
  }
  return {
    name: trust.name,
    from: trust.from,
    to: trust.to,
    deliverStep: trust.deliverStep,
    withholdStep: trust.withholdStep,
  };
}

function proposeDeal(state, payer, seller, payStock, deliverStock, pay, deliver, intention, delivers, trust) {
  if (payer === seller) fail('same-entity', 'a deal needs two parties');
  if (payStock === deliverStock) fail('same-inventory', 'pay stock and deliver stock must differ');
  requireEntity(state, payer);
  requireEntity(state, seller);
  assertCanAct(state, payer);
  assertCanAct(state, seller);
  requireInventory(state, payStock);
  requireInventory(state, deliverStock);
  assertIdentifier(intention, 'invalid-payload', 'intention must be an identifier');
  if (typeof delivers !== 'boolean') {
    fail('invalid-payload', 'delivers must be a boolean');
  }
  const exchange = readExchange(state);
  const trustSpec = readTrustSpec(exchange, trust);
  const seq = exchange.nextDealSeq;
  if (!Number.isSafeInteger(seq) || seq < 1) {
    fail('invalid-id', 'deal sequence must be a positive safe integer');
  }
  const nextDealSeq = seq + 1;
  if (!Number.isSafeInteger(nextDealSeq)) fail('amount-overflow', 'deal sequence is exhausted');
  const id = `d${seq}`;
  const deal = {
    status: 'open',
    payer,
    seller,
    payStock,
    deliverStock,
    pay: normalizeBundle(state, pay, 'pay'),
    deliver: normalizeBundle(state, deliver, 'deliver'),
    intention,
    delivers,
    revealed: false,
    trust: trustSpec,
  };
  const event = {
    type: 'deal-proposed',
    dealId: id,
    payer,
    seller,
    payStock,
    deliverStock,
    pay: copyBundle(deal.pay),
    deliver: copyBundle(deal.deliver),
  };
  if (trustSpec) {
    event.trustName = trustSpec.name;
    event.trustFrom = trustSpec.from;
    event.trustTo = trustSpec.to;
    event.deliverStep = trustSpec.deliverStep;
    event.withholdStep = trustSpec.withholdStep;
  }
  const deals = copyMap(exchange.deals);
  deals[id] = deal;
  return appendEvent(copyState(state, {
    exchange: copyExchange(exchange, { deals, nextDealSeq }),
  }), event);
}

function requireDeal(exchange, id) {
  if (!Object.hasOwn(exchange.deals, id)) fail('unknown-deal', `unknown deal ${id}`);
  return exchange.deals[id];
}

function copyDeal(deal) {
  return {
    status: deal.status,
    payer: deal.payer,
    seller: deal.seller,
    payStock: deal.payStock,
    deliverStock: deal.deliverStock,
    pay: copyBundle(deal.pay),
    deliver: copyBundle(deal.deliver),
    intention: deal.intention,
    delivers: deal.delivers,
    revealed: deal.revealed === true,
    trust: deal.trust ? {
      name: deal.trust.name,
      from: deal.trust.from,
      to: deal.trust.to,
      deliverStep: deal.trust.deliverStep,
      withholdStep: deal.trust.withholdStep,
    } : null,
  };
}

function writeDeal(exchange, id, deal) {
  const deals = copyMap(exchange.deals);
  deals[id] = deal;
  return copyExchange(exchange, { deals });
}

function moveBundle(state, from, to, bundle) {
  let next = state;
  for (let i = 0; i < bundle.length; i += 1) {
    next = transfer(next, from, to, bundle[i].resource, bundle[i].amount);
  }
  return next;
}

function settleDeal(state, id) {
  const exchange = readExchange(state);
  const current = requireDeal(exchange, id);
  if (current.status !== 'open') fail('deal-closed', `deal ${id} is ${current.status}`);
  assertCanAct(state, current.payer);
  assertCanAct(state, current.seller);
  let next = moveBundle(state, current.payStock, current.deliverStock, current.pay);
  if (current.delivers) {
    next = moveBundle(next, current.deliverStock, current.payStock, current.deliver);
  }
  const step = current.trust
    ? (current.delivers ? current.trust.deliverStep : current.trust.withholdStep)
    : 0;
  if (current.trust && step !== 0) {
    next = changeTrust(next, current.trust.from, current.trust.to, current.trust.name, step);
  }
  const deal = copyDeal(requireDeal(readExchange(next), id));
  deal.status = 'settled';
  return appendEvent(copyState(next, { exchange: writeDeal(readExchange(next), id, deal) }), {
    type: 'deal-settled',
    dealId: id,
    delivered: current.delivers === true,
  });
}

function withdrawDeal(state, id) {
  const exchange = readExchange(state);
  const current = requireDeal(exchange, id);
  if (current.status !== 'open') fail('deal-closed', `deal ${id} is ${current.status}`);
  const deal = copyDeal(current);
  deal.status = 'withdrawn';
  return appendEvent(copyState(state, { exchange: writeDeal(exchange, id, deal) }), {
    type: 'deal-withdrawn',
    dealId: id,
  });
}

function revealDeal(state, id) {
  const exchange = readExchange(state);
  const current = requireDeal(exchange, id);
  if (current.revealed === true) fail('already-revealed', `deal ${id} is already revealed`);
  const deal = copyDeal(current);
  deal.revealed = true;
  return appendEvent(copyState(state, { exchange: writeDeal(exchange, id, deal) }), {
    type: 'deal-revealed',
    dealId: id,
    intention: current.intention,
    delivers: current.delivers === true,
  });
}

function recordArrival(state, id, gate, face, intention) {
  if (id === gate) fail('same-entity', 'an arrival and its gate are different entities');
  requireEntity(state, id);
  requireEntity(state, gate);
  assertIdentifier(face, 'invalid-payload', 'face must be an identifier');
  assertIdentifier(intention, 'invalid-payload', 'intention must be an identifier');
  const exchange = readExchange(state);
  if (Object.hasOwn(exchange.arrivals, id)) {
    fail('duplicate-arrival', `entity ${id} already has an arrival`);
  }
  const arrivals = copyMap(exchange.arrivals);
  arrivals[id] = {
    status: 'waiting',
    gate,
    face,
    intention,
    revealed: false,
  };
  return appendEvent(copyState(state, { exchange: copyExchange(exchange, { arrivals }) }), {
    type: 'arrival-recorded',
    entityId: id,
    gate,
    face,
  });
}

function copyArrival(arrival) {
  return {
    status: arrival.status,
    gate: arrival.gate,
    face: arrival.face,
    intention: arrival.intention,
    revealed: arrival.revealed === true,
  };
}

function decideArrival(state, id, status, eventType) {
  const exchange = readExchange(state);
  if (!Object.hasOwn(exchange.arrivals, id)) fail('unknown-arrival', `unknown arrival ${id}`);
  const current = exchange.arrivals[id];
  if (current.status !== 'waiting') fail('arrival-closed', `arrival ${id} is ${current.status}`);
  if (status === 'admitted') assertCanAct(state, id);
  const arrival = copyArrival(current);
  arrival.status = status;
  const arrivals = copyMap(exchange.arrivals);
  arrivals[id] = arrival;
  return appendEvent(copyState(state, { exchange: copyExchange(exchange, { arrivals }) }), {
    type: eventType,
    entityId: id,
    gate: current.gate,
  });
}

function admitArrival(state, id) {
  return decideArrival(state, id, 'admitted', 'arrival-admitted');
}

function denyArrival(state, id) {
  return decideArrival(state, id, 'denied', 'arrival-denied');
}

function revealArrival(state, id) {
  const exchange = readExchange(state);
  if (!Object.hasOwn(exchange.arrivals, id)) fail('unknown-arrival', `unknown arrival ${id}`);
  const current = exchange.arrivals[id];
  if (current.revealed === true) fail('already-revealed', `arrival ${id} is already revealed`);
  const arrival = copyArrival(current);
  arrival.revealed = true;
  const arrivals = copyMap(exchange.arrivals);
  arrivals[id] = arrival;
  return appendEvent(copyState(state, { exchange: copyExchange(exchange, { arrivals }) }), {
    type: 'arrival-revealed',
    entityId: id,
    intention: current.intention,
  });
}

module.exports = {
  emptyExchange,
  entityInExchange,
  foundFaction,
  enlist,
  dismiss,
  collect,
  disburse,
  defineTrust,
  openTrust,
  changeTrust,
  closeTrust,
  proposeDeal,
  settleDeal,
  withdrawDeal,
  revealDeal,
  recordArrival,
  admitArrival,
  denyArrival,
  revealArrival,
};
