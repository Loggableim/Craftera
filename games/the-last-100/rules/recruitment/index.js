'use strict';

/**
 * The Last 100 clan recruitment stubs (after Slice A).
 *
 * openOffer / acceptHire validate Gold cost and bunker capacity as data.
 * Gold is not debited here — a host calls gold.purchase at the call site.
 * Hidden risk tags stay off the public preview. Not real-money residents.
 * Does not import gold rules or the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_BOARD: 'invalid-board',
  INVALID_GOLD: 'invalid-gold',
  INVALID_CAPACITY: 'invalid-capacity',
  UNKNOWN_OFFER: 'unknown-offer',
  DUPLICATE_OFFER: 'duplicate-offer',
  UNKNOWN_CLAN: 'unknown-clan',
  UNKNOWN_RISK: 'unknown-risk',
  ALREADY_DECIDED: 'already-decided',
  INSUFFICIENT_GOLD: 'insufficient-gold',
  OVER_CAPACITY: 'over-capacity',
  RISK_LOCKED: 'risk-locked',
  REAL_MONEY_FORBIDDEN: 'real-money-forbidden',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const FORBIDDEN_PREVIEW_KEYS = Object.freeze([
  'risk',
  'riskId',
  'hiddenRisk',
  'tags',
  'canSabotage',
  'intent',
]);

const DEFAULT_CLANS = Object.freeze([
  { id: 'clan.dust-walkers', name: 'Dust Walkers' },
  { id: 'clan.pump-covenant', name: 'Pump Covenant' },
  { id: 'clan.salt-road', name: 'Salt Road' },
]);

const DEFAULT_RISKS = Object.freeze([
  { id: 'risk.clean', tags: Object.freeze([]) },
  { id: 'risk.spy', tags: Object.freeze(['hidden-risk.spy']) },
  { id: 'risk.saboteur', tags: Object.freeze(['hidden-risk.saboteur']) },
  { id: 'risk.deserter', tags: Object.freeze(['hidden-risk.deserter']) },
]);

class RecruitmentError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RecruitmentError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new RecruitmentError(code, message, details);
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

function requireId(value, label, code) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(code || ERROR_CODES.INVALID_BOARD, `${label} must be a non-empty string`);
  }
  return value;
}

function normalizeNamed(raw, index, label) {
  assertPlainObject(raw, `${label}[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${label}[${index}].id must be a non-empty string`);
  }
  return raw;
}

function normalizeRisk(raw, index) {
  const risk = normalizeNamed(raw, index, 'risks');
  const tags = Array.isArray(raw.tags) ? raw.tags.slice() : [];
  for (let i = 0; i < tags.length; i += 1) {
    if (typeof tags[i] !== 'string' || tags[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${risk.id}.tags must be string tags`);
    }
  }
  return { id: risk.id, tags };
}

function normalizeClan(raw, index) {
  const clan = normalizeNamed(raw, index, 'clans');
  const name = typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name : raw.id;
  return { id: clan.id, name };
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
  if (table === undefined) {
    return normalizeTable({
      includedInSliceA: false,
      capacity: 100,
    });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'recruitment stubs are not in Slice A');
  }
  if (table.purchasableForRealMoney === true) {
    fail(ERROR_CODES.REAL_MONEY_FORBIDDEN, 'residents are not purchasable for real money');
  }
  const capacity = table.capacity === undefined ? 100 : table.capacity;
  if (!Number.isInteger(capacity) || capacity < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'capacity must be a positive integer');
  }
  const rawClans = Array.isArray(table.clans) && table.clans.length > 0 ? table.clans : DEFAULT_CLANS;
  const clans = [];
  for (let i = 0; i < rawClans.length; i += 1) clans.push(normalizeClan(rawClans[i], i));
  const rawRisks = Array.isArray(table.risks) && table.risks.length > 0 ? table.risks : DEFAULT_RISKS;
  const risks = [];
  for (let i = 0; i < rawRisks.length; i += 1) risks.push(normalizeRisk(rawRisks[i], i));
  return {
    capacity,
    clans,
    clansById: indexById(clans, 'clan'),
    risks,
    risksById: indexById(risks, 'risk'),
  };
}

function copyBoard(board) {
  assertPlainObject(board, 'board', ERROR_CODES.INVALID_BOARD);
  if (!Array.isArray(board.offers)) {
    fail(ERROR_CODES.INVALID_BOARD, 'board.offers must be an array');
  }
  if (!Array.isArray(board.hiredIds)) {
    fail(ERROR_CODES.INVALID_BOARD, 'board.hiredIds must be an array');
  }
  return {
    offers: clonePlain(board.offers),
    hiredIds: clonePlain(board.hiredIds),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    offers: clonePlain(next.offers),
    hiredIds: clonePlain(next.hiredIds),
    events: clonePlain(next.events),
  });
}

function findOffer(offers, offerId) {
  for (let i = 0; i < offers.length; i += 1) {
    if (offers[i].id === offerId) return offers[i];
  }
  return null;
}

function requireOffer(next, offerId) {
  requireId(offerId, 'offerId', ERROR_CODES.UNKNOWN_OFFER);
  const offer = findOffer(next.offers, offerId);
  if (!offer) fail(ERROR_CODES.UNKNOWN_OFFER, `unknown offer ${offerId}`, { offerId });
  return offer;
}

function publicPreview(offer) {
  return freezeDeep({
    offerId: offer.id,
    clanId: offer.clanId,
    clanName: offer.clanName,
    recruitId: offer.recruitId,
    goldCost: offer.goldCost,
  });
}

function assertPreviewClean(preview) {
  const keys = Object.keys(preview);
  for (let i = 0; i < keys.length; i += 1) {
    if (FORBIDDEN_PREVIEW_KEYS.indexOf(keys[i]) !== -1) {
      fail(ERROR_CODES.INVALID_BOARD, `preview must not include ${keys[i]}`);
    }
  }
}

/**
 * @param {object} [table] optional clan / capacity table
 */
function createRecruitmentRules(table) {
  const catalog = normalizeTable(table);

  function requireClan(clanId) {
    requireId(clanId, 'clanId', ERROR_CODES.UNKNOWN_CLAN);
    const clan = catalog.clansById[clanId];
    if (!clan) fail(ERROR_CODES.UNKNOWN_CLAN, `unknown clan ${clanId}`, { clanId });
    return clan;
  }

  function requireRisk(riskId) {
    requireId(riskId, 'riskId', ERROR_CODES.UNKNOWN_RISK);
    const risk = catalog.risksById[riskId];
    if (!risk) fail(ERROR_CODES.UNKNOWN_RISK, `unknown risk ${riskId}`, { riskId });
    return risk;
  }

  function createBoard() {
    return snapshot({
      offers: [],
      hiredIds: [],
      events: [],
    });
  }

  function openOffer(board, input) {
    const next = copyBoard(board);
    assertPlainObject(input, 'offer', ERROR_CODES.INVALID_BOARD);
    const id = requireId(input.id, 'offer.id', ERROR_CODES.UNKNOWN_OFFER);
    if (findOffer(next.offers, id)) {
      fail(ERROR_CODES.DUPLICATE_OFFER, `duplicate offer ${id}`, { offerId: id });
    }
    const clan = requireClan(input.clanId);
    const recruitId = requireId(input.recruitId, 'recruitId', ERROR_CODES.INVALID_BOARD);
    const goldCost = input.goldCost === undefined ? 0 : input.goldCost;
    if (!Number.isInteger(goldCost) || goldCost < 0) {
      fail(ERROR_CODES.INVALID_GOLD, 'goldCost must be a non-negative integer');
    }
    const risk = input.riskId === undefined
      ? (catalog.risksById['risk.clean'] || catalog.risks[0])
      : requireRisk(input.riskId);
    next.offers.push({
      id,
      clanId: clan.id,
      clanName: clan.name,
      recruitId,
      goldCost,
      riskId: risk.id,
      riskTags: risk.tags.slice(),
      decision: null,
    });
    next.events = [{
      type: 'offer-opened',
      offerId: id,
      clanId: clan.id,
      recruitId,
      goldCost,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function preview(board, offerId) {
    const next = copyBoard(board);
    const shown = publicPreview(requireOffer(next, offerId));
    assertPreviewClean(shown);
    return shown;
  }

  function acceptHire(board, input) {
    const next = copyBoard(board);
    assertPlainObject(input, 'hire', ERROR_CODES.INVALID_BOARD);
    const offer = requireOffer(next, input.offerId);
    if (offer.decision) {
      fail(ERROR_CODES.ALREADY_DECIDED, `offer ${offer.id} is already ${offer.decision}`, {
        offerId: offer.id,
        decision: offer.decision,
      });
    }
    if (Object.prototype.hasOwnProperty.call(input, 'riskId')
      || Object.prototype.hasOwnProperty.call(input, 'risk')) {
      fail(ERROR_CODES.RISK_LOCKED, 'hidden risk cannot be passed at hire', {
        offerId: offer.id,
      });
    }
    const gold = input.gold;
    if (!Number.isInteger(gold) || gold < 0) {
      fail(ERROR_CODES.INVALID_GOLD, 'gold must be a non-negative integer');
    }
    if (gold < offer.goldCost) {
      fail(ERROR_CODES.INSUFFICIENT_GOLD, `gold ${gold} cannot cover hire ${offer.goldCost}`, {
        gold,
        goldCost: offer.goldCost,
        offerId: offer.id,
      });
    }
    const occupied = input.occupied;
    if (!Number.isInteger(occupied) || occupied < 0) {
      fail(ERROR_CODES.INVALID_CAPACITY, 'occupied must be a non-negative integer');
    }
    const capacity = input.capacity === undefined ? catalog.capacity : input.capacity;
    if (!Number.isInteger(capacity) || capacity < 1) {
      fail(ERROR_CODES.INVALID_CAPACITY, 'capacity must be a positive integer');
    }
    const nextOccupied = occupied + next.hiredIds.length + 1;
    if (nextOccupied > capacity) {
      fail(ERROR_CODES.OVER_CAPACITY, `hire would occupy ${nextOccupied} of capacity ${capacity}`, {
        occupied,
        hired: next.hiredIds.length,
        capacity,
        offerId: offer.id,
      });
    }
    offer.decision = 'accepted';
    next.hiredIds.push(offer.recruitId);
    next.events = [{
      type: 'hire-accepted',
      offerId: offer.id,
      recruitId: offer.recruitId,
      clanId: offer.clanId,
      goldCost: offer.goldCost,
      goldDebited: false,
      occupiedAfter: nextOccupied,
      tags: offer.riskTags.slice(),
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function offerOf(board, offerId) {
    const next = copyBoard(board);
    const offer = requireOffer(next, offerId);
    return freezeDeep({
      id: offer.id,
      clanId: offer.clanId,
      recruitId: offer.recruitId,
      goldCost: offer.goldCost,
      decision: offer.decision,
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    goldDebitedHere: false,
    realMoneyResidents: false,
    capacity: catalog.capacity,
    clanIds: catalog.clans.map((item) => item.id),
    riskIds: catalog.risks.map((item) => item.id),
    createBoard,
    openOffer,
    preview,
    acceptHire,
    offerOf,
  });
}

module.exports = {
  ERROR_CODES,
  FORBIDDEN_PREVIEW_KEYS,
  DEFAULT_CLANS,
  DEFAULT_RISKS,
  RecruitmentError,
  createRecruitmentRules,
};
