'use strict';

/**
 * The Last 100 clan trade offer rules (Slice B).
 *
 * Honesty is rolled before the player accepts. The preview never reveals
 * that flag. Inspection is an optional stub that does not expose honesty
 * and does not eliminate betrayal risk. Gold is a plain integer at the
 * call site — this module does not import gold rules or the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_DESK: 'invalid-desk',
  INVALID_RNG: 'invalid-rng',
  INVALID_GOLD: 'invalid-gold',
  UNKNOWN_OFFER: 'unknown-offer',
  DUPLICATE_OFFER: 'duplicate-offer',
  ALREADY_DECIDED: 'already-decided',
  NOT_ACCEPTED: 'not-accepted',
  CANNOT_BETRAY: 'cannot-betray',
  ALREADY_BETRAYED: 'already-betrayed',
  HONESTY_LOCKED: 'honesty-locked',
  INSUFFICIENT_GOLD: 'insufficient-gold',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
  INSPECTION_REVEALS: 'inspection-reveals',
});

const SLICE = 'B';

const FORBIDDEN_PREVIEW_KEYS = Object.freeze([
  'honesty',
  'honest',
  'kind',
  'kindId',
  'canBetray',
  'betrayed',
  'ambush',
  'fraudulent',
  'defective',
  'overpriced',
]);

const DEFAULT_TABLE = Object.freeze({
  schemaVersion: 1,
  slice: SLICE,
  includedInSliceA: false,
  honestyRolledBeforeAccept: true,
  inspection: Object.freeze({
    optional: true,
    revealsHonesty: false,
    eliminatesRisk: false,
  }),
});

const DEFAULT_KINDS = Object.freeze([
  { id: 'kind.honest', honest: true, canBetray: false, weight: 50 },
  { id: 'kind.overpriced', honest: false, canBetray: true, weight: 20 },
  { id: 'kind.defective', honest: false, canBetray: true, weight: 15 },
  { id: 'kind.fraudulent', honest: false, canBetray: true, weight: 10 },
  { id: 'kind.ambush', honest: false, canBetray: true, weight: 5 },
]);

const DEFAULT_CLANS = Object.freeze([
  { id: 'clan.dust-walkers', name: 'Dust Walkers' },
  { id: 'clan.pump-covenant', name: 'Pump Covenant' },
  { id: 'clan.salt-road', name: 'Salt Road' },
]);

const DEFAULT_TEMPLATES = Object.freeze([
  {
    id: 'offer.spare-parts',
    askingGold: 40,
    offering: Object.freeze([{ resourceId: 'spare-parts', quantity: 4 }]),
    terms: 'Four crates of spare parts for forty Gold.',
  },
  {
    id: 'offer.medicine',
    askingGold: 25,
    offering: Object.freeze([{ resourceId: 'medicine', quantity: 2 }]),
    terms: 'Two satchels of medicine for twenty-five Gold.',
  },
  {
    id: 'offer.food',
    askingGold: 20,
    offering: Object.freeze([{ resourceId: 'food', quantity: 8 }]),
    terms: 'Eight sacks of food for twenty Gold.',
  },
]);

class TradeError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'TradeError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new TradeError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function mix32(a, b) {
  let h = a >>> 0;
  h = Math.imul(h ^ (b >>> 0), 0x9e3779b1);
  h ^= h >>> 16;
  return h >>> 0;
}

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function normalizeKind(raw, index) {
  assertPlainObject(raw, `kinds[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `kinds[${index}].id must be a non-empty string`);
  }
  if (!Number.isInteger(raw.weight) || raw.weight < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.weight must be a positive integer`);
  }
  const honest = raw.honest === true;
  return {
    id: raw.id,
    honest,
    canBetray: honest ? false : raw.canBetray !== false,
    weight: raw.weight,
  };
}

function normalizeClan(raw, index) {
  assertPlainObject(raw, `clans[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `clans[${index}].id must be a non-empty string`);
  }
  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.name must be a non-empty string`);
  }
  return { id: raw.id, name: raw.name };
}

function normalizeTemplate(raw, index) {
  assertPlainObject(raw, `templates[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `templates[${index}].id must be a non-empty string`);
  }
  if (!Number.isInteger(raw.askingGold) || raw.askingGold < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.askingGold must be a positive integer`);
  }
  if (!Array.isArray(raw.offering) || raw.offering.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.offering must be a non-empty array`);
  }
  if (typeof raw.terms !== 'string' || raw.terms.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.terms must be a non-empty string`);
  }
  const offering = [];
  for (let i = 0; i < raw.offering.length; i += 1) {
    const line = raw.offering[i];
    assertPlainObject(line, `${raw.id}.offering[${i}]`);
    if (typeof line.resourceId !== 'string' || line.resourceId.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.offering[${i}].resourceId must be a non-empty string`);
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.offering[${i}].quantity must be a positive integer`);
    }
    offering.push({ resourceId: line.resourceId, quantity: line.quantity });
  }
  return {
    id: raw.id,
    askingGold: raw.askingGold,
    offering,
    terms: raw.terms,
  };
}

function indexById(list, label) {
  const byId = {};
  for (let i = 0; i < list.length; i += 1) {
    if (byId[list[i].id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate ${label} ${list[i].id}`);
    byId[list[i].id] = list[i];
  }
  return byId;
}

function normalizeTable(table) {
  const source = table === undefined ? DEFAULT_TABLE : table;
  assertPlainObject(source, 'table');
  if (source.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'clan trade is not in Slice A');
  }
  if (source.slice != null && source.slice !== SLICE) {
    fail(ERROR_CODES.INVALID_TABLE, `trade.slice must be ${SLICE}`);
  }
  if (source.honestyRolledBeforeAccept !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'honestyRolledBeforeAccept must be true');
  }
  const inspection = source.inspection;
  assertPlainObject(inspection, 'table.inspection');
  if (inspection.revealsHonesty === true) {
    fail(ERROR_CODES.INSPECTION_REVEALS, 'inspection must not reveal honesty');
  }
  if (inspection.eliminatesRisk === true) {
    fail(ERROR_CODES.INVALID_TABLE, 'inspection must not eliminate risk');
  }
  if (inspection.optional !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'inspection.optional must be true');
  }

  const rawKinds = Array.isArray(source.kinds) && source.kinds.length > 0
    ? source.kinds
    : DEFAULT_KINDS;
  const kinds = [];
  for (let i = 0; i < rawKinds.length; i += 1) kinds.push(normalizeKind(rawKinds[i], i));
  const kindsById = indexById(kinds, 'kind');
  if (!kindsById['kind.honest'] || kindsById['kind.honest'].honest !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'catalog must include an honest kind');
  }

  const rawClans = Array.isArray(source.clans) && source.clans.length > 0
    ? source.clans
    : DEFAULT_CLANS;
  const clans = [];
  for (let i = 0; i < rawClans.length; i += 1) clans.push(normalizeClan(rawClans[i], i));
  const clansById = indexById(clans, 'clan');

  const rawTemplates = Array.isArray(source.templates) && source.templates.length > 0
    ? source.templates
    : DEFAULT_TEMPLATES;
  const templates = [];
  for (let i = 0; i < rawTemplates.length; i += 1) {
    templates.push(normalizeTemplate(rawTemplates[i], i));
  }
  indexById(templates, 'template');

  return {
    includedInSliceA: false,
    sliceBOnly: true,
    honestyRolledBeforeAccept: true,
    inspectionRevealsHonesty: false,
    inspectionEliminatesRisk: false,
    kinds,
    kindsById,
    clans,
    clansById,
    templates,
  };
}

function emptyDesk() {
  return { offers: [], events: [] };
}

function copyDesk(desk) {
  assertPlainObject(desk, 'desk', ERROR_CODES.INVALID_DESK);
  if (!Array.isArray(desk.offers)) {
    fail(ERROR_CODES.INVALID_DESK, 'desk.offers must be an array');
  }
  return {
    offers: clonePlain(desk.offers),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    offers: clonePlain(next.offers),
    events: clonePlain(next.events),
  });
}

function findOffer(next, offerId) {
  for (let i = 0; i < next.offers.length; i += 1) {
    if (next.offers[i].id === offerId) return next.offers[i];
  }
  return null;
}

function requireOffer(next, offerId) {
  if (typeof offerId !== 'string' || offerId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_OFFER, 'offerId must be a non-empty string');
  }
  const offer = findOffer(next, offerId);
  if (!offer) fail(ERROR_CODES.UNKNOWN_OFFER, `unknown offer ${offerId}`, { offerId });
  return offer;
}

function makeDraw(input) {
  assertPlainObject(input, 'offer', ERROR_CODES.INVALID_DESK);
  if (input.rng && typeof input.rng.nextUint32 === 'function') {
    return function draw() {
      return input.rng.nextUint32() >>> 0;
    };
  }
  if (!Number.isInteger(input.seed)) {
    fail(ERROR_CODES.INVALID_RNG, 'pass rng.nextUint32 or an integer seed');
  }
  const salt = typeof input.id === 'string' ? hashString(input.id) : 0;
  let step = 0;
  return function draw() {
    step += 1;
    return mix32(mix32(input.seed >>> 0, salt), step);
  };
}

function pickWeighted(list, n) {
  let total = 0;
  for (let i = 0; i < list.length; i += 1) total += list[i].weight;
  let cursor = n % total;
  for (let i = 0; i < list.length; i += 1) {
    if (cursor < list[i].weight) return list[i];
    cursor -= list[i].weight;
  }
  return list[list.length - 1];
}

function pickFrom(list, n) {
  return list[n % list.length];
}

function publicPreview(offer) {
  return freezeDeep({
    clanId: offer.clanId,
    clanName: offer.clanName,
    askingGold: offer.askingGold,
    offering: clonePlain(offer.offering),
    terms: offer.terms,
    inspected: offer.inspected === true,
  });
}

function assertPreviewClean(preview) {
  const keys = Object.keys(preview);
  for (let i = 0; i < keys.length; i += 1) {
    if (FORBIDDEN_PREVIEW_KEYS.indexOf(keys[i]) !== -1) {
      fail(ERROR_CODES.INVALID_DESK, `preview must not include ${keys[i]}`);
    }
  }
}

function privateEvaluation(offer) {
  return freezeDeep({
    offerId: offer.id,
    honesty: offer.honesty,
    kindId: offer.kindId,
    canBetray: offer.canBetray === true,
  });
}

function debitGold(input, askingGold) {
  if (typeof input.debitGold === 'function') {
    const remaining = input.debitGold(askingGold);
    if (!Number.isInteger(remaining) || remaining < 0) {
      fail(ERROR_CODES.INVALID_GOLD, 'debitGold must return a non-negative integer');
    }
    return remaining;
  }
  if (!Number.isInteger(input.gold) || input.gold < 0) {
    fail(ERROR_CODES.INVALID_GOLD, 'pass gold as a non-negative integer or debitGold');
  }
  if (input.gold < askingGold) {
    fail(ERROR_CODES.INSUFFICIENT_GOLD, `need ${askingGold} Gold, have ${input.gold}`, {
      askingGold,
      gold: input.gold,
    });
  }
  return input.gold - askingGold;
}

/**
 * @param {object} [table] optional Slice B trade table
 */
function createTradeRules(table) {
  const catalog = normalizeTable(table);

  function createDesk() {
    return snapshot(emptyDesk());
  }

  function generate(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'offer', ERROR_CODES.INVALID_DESK);
    if (typeof input.id !== 'string' || input.id.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_OFFER, 'offer.id must be a non-empty string');
    }
    if (findOffer(next, input.id)) {
      fail(ERROR_CODES.DUPLICATE_OFFER, `duplicate offer ${input.id}`, { offerId: input.id });
    }
    if (Object.prototype.hasOwnProperty.call(input, 'honesty')
      || Object.prototype.hasOwnProperty.call(input, 'kindId')) {
      fail(ERROR_CODES.HONESTY_LOCKED, 'honesty is rolled before accept, not passed in');
    }

    const draw = makeDraw(input);
    const kind = pickWeighted(catalog.kinds, draw());
    let clan;
    if (typeof input.clanId === 'string' && input.clanId.trim() !== '') {
      clan = catalog.clansById[input.clanId];
      if (!clan) fail(ERROR_CODES.INVALID_DESK, `unknown clan ${input.clanId}`, { clanId: input.clanId });
    } else {
      clan = pickFrom(catalog.clans, draw());
    }
    const template = pickFrom(catalog.templates, draw());

    const offer = {
      id: input.id,
      clanId: clan.id,
      clanName: clan.name,
      templateId: template.id,
      askingGold: template.askingGold,
      offering: clonePlain(template.offering),
      terms: template.terms,
      honesty: kind.honest,
      kindId: kind.id,
      canBetray: kind.canBetray === true,
      decision: null,
      inspected: false,
      betrayed: false,
    };
    next.offers.push(offer);
    const preview = publicPreview(offer);
    assertPreviewClean(preview);
    next.events = [{
      type: 'offer-generated',
      offerId: offer.id,
      preview,
    }];
    return snapshot(next);
  }

  function preview(desk, offerId) {
    const next = copyDesk(desk);
    const offer = requireOffer(next, offerId);
    const shown = publicPreview(offer);
    assertPreviewClean(shown);
    return shown;
  }

  function evaluate(desk, offerId) {
    const next = copyDesk(desk);
    return privateEvaluation(requireOffer(next, offerId));
  }

  function inspect(desk, offerId) {
    const next = copyDesk(desk);
    const offer = requireOffer(next, offerId);
    offer.inspected = true;
    const shown = publicPreview(offer);
    assertPreviewClean(shown);
    next.events = [{
      type: 'offer-inspected',
      offerId: offer.id,
      revealsHonesty: false,
      eliminatesRisk: false,
    }];
    return snapshot(next);
  }

  function reject(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'decision', ERROR_CODES.INVALID_DESK);
    const offer = requireOffer(next, input.offerId);
    if (offer.decision) {
      fail(ERROR_CODES.ALREADY_DECIDED, `offer ${offer.id} is already ${offer.decision}`, {
        offerId: offer.id,
        decision: offer.decision,
      });
    }
    if (Object.prototype.hasOwnProperty.call(input, 'honesty')
      || Object.prototype.hasOwnProperty.call(input, 'kindId')) {
      fail(ERROR_CODES.HONESTY_LOCKED, 'honesty cannot be passed at the decision');
    }
    offer.decision = 'rejected';
    next.events = [{ type: 'offer-rejected', offerId: offer.id }];
    return snapshot(next);
  }

  function accept(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'decision', ERROR_CODES.INVALID_DESK);
    const offer = requireOffer(next, input.offerId);
    if (offer.decision) {
      fail(ERROR_CODES.ALREADY_DECIDED, `offer ${offer.id} is already ${offer.decision}`, {
        offerId: offer.id,
        decision: offer.decision,
      });
    }
    if (Object.prototype.hasOwnProperty.call(input, 'honesty')
      || Object.prototype.hasOwnProperty.call(input, 'kindId')) {
      fail(ERROR_CODES.HONESTY_LOCKED, 'honesty cannot be passed at the decision');
    }
    const remaining = debitGold(input, offer.askingGold);
    offer.decision = 'accepted';
    next.events = [{
      type: 'offer-accepted',
      offerId: offer.id,
      askingGold: offer.askingGold,
      gold: remaining,
    }];
    return freezeDeep({
      desk: snapshot(next),
      gold: remaining,
    });
  }

  function recordBetrayal(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'betrayal', ERROR_CODES.INVALID_DESK);
    const offer = requireOffer(next, input.offerId);
    if (offer.decision !== 'accepted') {
      fail(ERROR_CODES.NOT_ACCEPTED, `offer ${offer.id} was not accepted`, {
        offerId: offer.id,
        decision: offer.decision,
      });
    }
    if (offer.canBetray !== true || offer.honesty === true) {
      fail(ERROR_CODES.CANNOT_BETRAY, `offer ${offer.id} cannot betray`, {
        offerId: offer.id,
        kindId: offer.kindId,
      });
    }
    if (offer.betrayed === true) {
      fail(ERROR_CODES.ALREADY_BETRAYED, `offer ${offer.id} already betrayed`, {
        offerId: offer.id,
      });
    }
    offer.betrayed = true;
    next.events = [{
      type: 'trade-betrayal',
      offerId: offer.id,
      kindId: offer.kindId,
      clanId: offer.clanId,
    }];
    return snapshot(next);
  }

  return freezeDeep({
    slice: SLICE,
    sliceBOnly: true,
    includedInSliceA: false,
    honestyRolledBeforeAccept: true,
    inspectionRevealsHonesty: false,
    inspectionEliminatesRisk: false,
    typicalAskingGold: catalog.templates[0].askingGold,
    createDesk,
    generate,
    preview,
    evaluate,
    inspect,
    accept,
    reject,
    recordBetrayal,
  });
}

module.exports = {
  ERROR_CODES,
  SLICE,
  FORBIDDEN_PREVIEW_KEYS,
  DEFAULT_TABLE,
  TradeError,
  createTradeRules,
};
