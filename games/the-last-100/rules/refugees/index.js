'use strict';

/**
 * The Last 100 refugee admit-preview rules (Slice B).
 *
 * Hidden intent is rolled before the player chooses. The preview is at most
 * two interview sentences plus a health-only medical report. Raw intent
 * never appears on the preview. Not in Slice A. No kernel import.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_DESK: 'invalid-desk',
  INVALID_RNG: 'invalid-rng',
  UNKNOWN_ARRIVAL: 'unknown-arrival',
  DUPLICATE_ARRIVAL: 'duplicate-arrival',
  ALREADY_DECIDED: 'already-decided',
  NOT_ADMITTED: 'not-admitted',
  CANNOT_SABOTAGE: 'cannot-sabotage',
  ALREADY_SABOTAGED: 'already-sabotaged',
  NO_FALSE_SENTENCE: 'no-false-sentence',
  INTENT_LOCKED: 'intent-locked',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
  SUSPICION_FORBIDDEN: 'suspicion-forbidden',
  MEDICAL_SCOPE: 'medical-scope',
});

const SLICE = 'B';

const FORBIDDEN_PREVIEW_KEYS = Object.freeze([
  'intent',
  'intentId',
  'hostile',
  'canSabotage',
  'background',
  'suspicion',
  'loyalty',
]);

const FORBIDDEN_MEDICAL_KEYS = Object.freeze([
  'intent',
  'intentId',
  'hostile',
  'suspicion',
  'loyalty',
  'background',
]);

const DEFAULT_INTENTS = Object.freeze([
  { id: 'intent.survivor', hostile: false, canSabotage: false, weight: 40 },
  { id: 'intent.hidden-talent', hostile: false, canSabotage: false, weight: 20 },
  { id: 'intent.defector', hostile: false, canSabotage: false, weight: 15 },
  { id: 'intent.spy', hostile: true, canSabotage: false, weight: 15 },
  { id: 'intent.saboteur', hostile: true, canSabotage: true, weight: 10 },
]);

const DEFAULT_SENTENCES = Object.freeze([
  {
    id: 'line.hungry',
    text: 'I have not eaten since yesterday.',
    false: false,
    intents: [
      'intent.survivor',
      'intent.hidden-talent',
      'intent.defector',
      'intent.spy',
      'intent.saboteur',
    ],
  },
  {
    id: 'line.walked',
    text: 'We walked for two weeks after the pumps failed.',
    false: false,
    intents: ['intent.survivor', 'intent.defector'],
  },
  {
    id: 'line.haul-water',
    text: 'I can haul water if you have a spare bunk.',
    false: false,
    intents: ['intent.survivor'],
  },
  {
    id: 'line.clinic-filters',
    text: 'I used to keep a clinic\'s filters running.',
    false: false,
    intents: ['intent.hidden-talent'],
  },
  {
    id: 'line.medic',
    text: 'I am a medic, not a fighter.',
    false: false,
    intents: ['intent.hidden-talent'],
  },
  {
    id: 'line.left-clan',
    text: 'I left my clan. I will not go back.',
    false: false,
    intents: ['intent.defector'],
  },
  {
    id: 'line.safe-room',
    text: 'I am only looking for a safe room.',
    false: true,
    intents: ['intent.spy', 'intent.saboteur'],
  },
  {
    id: 'line.no-orders',
    text: 'I never took orders from any clan.',
    false: true,
    intents: ['intent.spy', 'intent.saboteur'],
  },
  {
    id: 'line.nearest-light',
    text: 'Your bunker was the nearest light. That is all.',
    false: true,
    intents: ['intent.saboteur'],
  },
]);

class RefugeeError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RefugeeError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new RefugeeError(code, message, details);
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

function normalizeIntent(raw, index) {
  assertPlainObject(raw, `intents[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `intents[${index}].id must be a non-empty string`);
  }
  if (!Number.isInteger(raw.weight) || raw.weight < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.weight must be a positive integer`);
  }
  return {
    id: raw.id,
    hostile: raw.hostile === true,
    canSabotage: raw.canSabotage === true,
    weight: raw.weight,
  };
}

function normalizeSentence(raw, index, intentIds) {
  assertPlainObject(raw, `sentences[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `sentences[${index}].id must be a non-empty string`);
  }
  if (typeof raw.text !== 'string' || raw.text.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.text must be a non-empty string`);
  }
  if (!Array.isArray(raw.intents) || raw.intents.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.intents must be a non-empty array`);
  }
  const intents = [];
  for (let i = 0; i < raw.intents.length; i += 1) {
    const id = raw.intents[i];
    if (!intentIds[id]) {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id} references unknown intent ${id}`);
    }
    intents.push(id);
  }
  return {
    id: raw.id,
    text: raw.text,
    false: raw.false === true,
    intents,
  };
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'refugee admit-preview is not in Slice A');
  }
  if (table.slice != null && table.slice !== SLICE) {
    fail(ERROR_CODES.INVALID_TABLE, `refugees.slice must be ${SLICE}`);
  }
  if (table.hiddenIntentRolledBeforeDecision !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'hiddenIntentRolledBeforeDecision must be true');
  }
  if (table.refugeeStatusDoesNotImplyHostility !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'refugeeStatusDoesNotImplyHostility must be true');
  }
  const preview = table.preview;
  assertPlainObject(preview, 'table.preview');
  if (preview.suspicionMeter === true) {
    fail(ERROR_CODES.SUSPICION_FORBIDDEN, 'preview must not include a suspicion meter');
  }
  if (preview.medicalCheck !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'preview.medicalCheck must be true');
  }
  if (preview.medicalCheckScope !== 'health-only') {
    fail(ERROR_CODES.MEDICAL_SCOPE, 'medical check is health-only');
  }
  if (!Number.isInteger(preview.interviewSentencesMax) || preview.interviewSentencesMax < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'interviewSentencesMax must be a positive integer');
  }
  if (preview.interviewSentencesMax > 2) {
    fail(ERROR_CODES.INVALID_TABLE, 'interviewSentencesMax must be at most 2');
  }
  if (preview.interviewMayContainLies !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'interviewMayContainLies must be true');
  }

  const rawIntents = Array.isArray(table.intents) && table.intents.length > 0
    ? table.intents
    : DEFAULT_INTENTS;
  const intents = [];
  const intentsById = {};
  for (let i = 0; i < rawIntents.length; i += 1) {
    const intent = normalizeIntent(rawIntents[i], i);
    if (intentsById[intent.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate intent ${intent.id}`);
    intents.push(intent);
    intentsById[intent.id] = intent;
  }
  if (!intentsById['intent.survivor']) {
    fail(ERROR_CODES.INVALID_TABLE, 'catalog must include a non-hostile survivor intent');
  }
  if (!intentsById['intent.saboteur']) {
    fail(ERROR_CODES.INVALID_TABLE, 'catalog must include intent.saboteur');
  }
  if (intentsById['intent.survivor'].hostile === true) {
    fail(ERROR_CODES.INVALID_TABLE, 'survivor intent must not be hostile');
  }
  if (intentsById['intent.saboteur'].canSabotage !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'intent.saboteur must be able to sabotage');
  }

  const rawSentences = Array.isArray(table.sentences) && table.sentences.length > 0
    ? table.sentences
    : DEFAULT_SENTENCES;
  const sentences = [];
  const sentencesById = {};
  for (let i = 0; i < rawSentences.length; i += 1) {
    const sentence = normalizeSentence(rawSentences[i], i, intentsById);
    if (sentencesById[sentence.id]) {
      fail(ERROR_CODES.INVALID_TABLE, `duplicate sentence ${sentence.id}`);
    }
    sentences.push(sentence);
    sentencesById[sentence.id] = sentence;
  }

  return {
    interviewSentencesMax: preview.interviewSentencesMax,
    medicalCheckScope: preview.medicalCheckScope,
    suspicionMeter: false,
    includedInSliceA: false,
    sliceBOnly: true,
    intents,
    intentsById,
    sentences,
    sentencesById,
  };
}

function emptyDesk() {
  return {
    arrivals: [],
    events: [],
  };
}

function copyDesk(desk) {
  assertPlainObject(desk, 'desk', ERROR_CODES.INVALID_DESK);
  if (!Array.isArray(desk.arrivals)) {
    fail(ERROR_CODES.INVALID_DESK, 'desk.arrivals must be an array');
  }
  return {
    arrivals: clonePlain(desk.arrivals),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    arrivals: clonePlain(next.arrivals),
    events: clonePlain(next.events),
  });
}

function findArrival(next, arrivalId) {
  for (let i = 0; i < next.arrivals.length; i += 1) {
    if (next.arrivals[i].id === arrivalId) return next.arrivals[i];
  }
  return null;
}

function requireArrival(next, arrivalId) {
  if (typeof arrivalId !== 'string' || arrivalId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_ARRIVAL, 'arrivalId must be a non-empty string');
  }
  const arrival = findArrival(next, arrivalId);
  if (!arrival) {
    fail(ERROR_CODES.UNKNOWN_ARRIVAL, `unknown arrival ${arrivalId}`, { arrivalId });
  }
  return arrival;
}

function makeDraw(input) {
  assertPlainObject(input, 'arrival', ERROR_CODES.INVALID_DESK);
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

function pickWeighted(intents, n) {
  let total = 0;
  for (let i = 0; i < intents.length; i += 1) total += intents[i].weight;
  let cursor = n % total;
  for (let i = 0; i < intents.length; i += 1) {
    if (cursor < intents[i].weight) return intents[i];
    cursor -= intents[i].weight;
  }
  return intents[intents.length - 1];
}

function pickFrom(list, n) {
  return list[n % list.length];
}

function sentencesFor(catalog, intentId) {
  const pool = [];
  for (let i = 0; i < catalog.sentences.length; i += 1) {
    const sentence = catalog.sentences[i];
    if (sentence.intents.indexOf(intentId) !== -1) pool.push(sentence);
  }
  return pool;
}

function pickSentences(catalog, intent, draw) {
  const pool = sentencesFor(catalog, intent.id);
  if (pool.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `no interview sentences for ${intent.id}`, {
      intentId: intent.id,
    });
  }
  const chosen = [];
  const used = {};
  if (intent.canSabotage) {
    const lies = [];
    for (let i = 0; i < pool.length; i += 1) {
      if (pool[i].false) lies.push(pool[i]);
    }
    if (lies.length === 0) {
      fail(ERROR_CODES.INVALID_TABLE, `${intent.id} needs at least one false sentence`);
    }
    const lie = pickFrom(lies, draw());
    chosen.push(lie);
    used[lie.id] = true;
  }
  const max = catalog.interviewSentencesMax;
  while (chosen.length < max) {
    const remaining = [];
    for (let i = 0; i < pool.length; i += 1) {
      if (!used[pool[i].id]) remaining.push(pool[i]);
    }
    if (remaining.length === 0) break;
    const next = pickFrom(remaining, draw());
    chosen.push(next);
    used[next.id] = true;
  }
  return chosen;
}

function normalizeHealth(input) {
  const health = input && input.health !== undefined ? input.health : { band: 'stable' };
  assertPlainObject(health, 'health', ERROR_CODES.MEDICAL_SCOPE);
  const keys = Object.keys(health);
  for (let i = 0; i < keys.length; i += 1) {
    if (FORBIDDEN_MEDICAL_KEYS.indexOf(keys[i]) !== -1) {
      fail(ERROR_CODES.MEDICAL_SCOPE, `medical report must not include ${keys[i]}`, {
        key: keys[i],
      });
    }
  }
  if (typeof health.band !== 'string' || health.band.trim() === '') {
    fail(ERROR_CODES.MEDICAL_SCOPE, 'health.band must be a non-empty string');
  }
  return { band: health.band };
}

function publicPreview(arrival) {
  const sentences = [];
  for (let i = 0; i < arrival.interview.sentences.length; i += 1) {
    const sentence = arrival.interview.sentences[i];
    sentences.push({ id: sentence.id, text: sentence.text });
  }
  return freezeDeep({
    interviewSentences: sentences,
    medical: {
      scope: 'health-only',
      health: clonePlain(arrival.medical.health),
    },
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

function firstFalseSentence(arrival) {
  for (let i = 0; i < arrival.interview.sentences.length; i += 1) {
    if (arrival.interview.sentences[i].false === true) {
      return arrival.interview.sentences[i];
    }
  }
  return null;
}

function quoteFrom(arrival) {
  const lied = firstFalseSentence(arrival);
  if (!lied) {
    fail(ERROR_CODES.NO_FALSE_SENTENCE, `arrival ${arrival.id} has no false interview sentence`, {
      arrivalId: arrival.id,
    });
  }
  return freezeDeep({
    arrivalId: arrival.id,
    sentenceId: lied.id,
    quote: lied.text,
    source: 'interview',
  });
}

/**
 * @param {object} table refugees content module
 */
function createRefugeeRules(table) {
  const catalog = normalizeTable(table);

  function createDesk() {
    return snapshot(emptyDesk());
  }

  function arrive(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'arrival', ERROR_CODES.INVALID_DESK);
    if (typeof input.id !== 'string' || input.id.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_ARRIVAL, 'arrival.id must be a non-empty string');
    }
    if (findArrival(next, input.id)) {
      fail(ERROR_CODES.DUPLICATE_ARRIVAL, `duplicate arrival ${input.id}`, { arrivalId: input.id });
    }
    if (input.intentId) {
      fail(ERROR_CODES.INTENT_LOCKED, 'intent is rolled before the player chooses, not passed in');
    }

    const draw = makeDraw(input);
    const intent = pickWeighted(catalog.intents, draw());
    const interview = pickSentences(catalog, intent, draw);
    const health = normalizeHealth(input);

    const arrival = {
      id: input.id,
      intentId: intent.id,
      hostile: intent.hostile,
      canSabotage: intent.canSabotage,
      decision: null,
      sabotaged: false,
      interview: {
        sentences: interview.map((sentence) => ({
          id: sentence.id,
          text: sentence.text,
          false: sentence.false,
        })),
      },
      medical: {
        scope: 'health-only',
        health,
      },
    };
    next.arrivals.push(arrival);
    const preview = publicPreview(arrival);
    assertPreviewClean(preview);
    next.events = [{
      type: 'refugee-arrived',
      arrivalId: arrival.id,
      preview,
    }];
    return snapshot(next);
  }

  function preview(desk, arrivalId) {
    const next = copyDesk(desk);
    const arrival = requireArrival(next, arrivalId);
    const shown = publicPreview(arrival);
    assertPreviewClean(shown);
    return shown;
  }

  function decide(desk, input, decision) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'decision', ERROR_CODES.INVALID_DESK);
    const arrival = requireArrival(next, input.arrivalId);
    if (arrival.decision) {
      fail(ERROR_CODES.ALREADY_DECIDED, `arrival ${arrival.id} is already ${arrival.decision}`, {
        arrivalId: arrival.id,
        decision: arrival.decision,
      });
    }
    if (Object.prototype.hasOwnProperty.call(input, 'intentId')) {
      fail(ERROR_CODES.INTENT_LOCKED, 'hidden intent cannot be passed at the decision', {
        arrivalId: arrival.id,
      });
    }
    arrival.decision = decision;
    next.events = [{
      type: decision === 'admitted' ? 'refugee-admitted' : 'refugee-denied',
      arrivalId: arrival.id,
    }];
    return snapshot(next);
  }

  function admit(desk, input) {
    return decide(desk, input, 'admitted');
  }

  function deny(desk, input) {
    return decide(desk, input, 'denied');
  }

  function falseSentenceQuote(desk, arrivalId) {
    const next = copyDesk(desk);
    const arrival = requireArrival(next, arrivalId);
    return quoteFrom(arrival);
  }

  function recordSabotage(desk, input) {
    const next = copyDesk(desk);
    assertPlainObject(input, 'sabotage', ERROR_CODES.INVALID_DESK);
    const arrival = requireArrival(next, input.arrivalId);
    if (arrival.decision !== 'admitted') {
      fail(ERROR_CODES.NOT_ADMITTED, `arrival ${arrival.id} was not admitted`, {
        arrivalId: arrival.id,
        decision: arrival.decision,
      });
    }
    if (arrival.canSabotage !== true) {
      fail(ERROR_CODES.CANNOT_SABOTAGE, `arrival ${arrival.id} cannot sabotage`, {
        arrivalId: arrival.id,
        intentId: arrival.intentId,
      });
    }
    if (arrival.sabotaged === true) {
      fail(ERROR_CODES.ALREADY_SABOTAGED, `arrival ${arrival.id} already sabotaged`, {
        arrivalId: arrival.id,
      });
    }
    const quoted = quoteFrom(arrival);
    arrival.sabotaged = true;
    next.events = [{
      type: 'sabotage-journal',
      arrivalId: arrival.id,
      sentenceId: quoted.sentenceId,
      quote: quoted.quote,
      source: quoted.source,
    }];
    return snapshot(next);
  }

  function intentOf(desk, arrivalId) {
    const next = copyDesk(desk);
    return requireArrival(next, arrivalId).intentId;
  }

  return freezeDeep({
    slice: SLICE,
    sliceBOnly: true,
    includedInSliceA: false,
    interviewSentencesMax: catalog.interviewSentencesMax,
    medicalCheckScope: catalog.medicalCheckScope,
    suspicionMeter: false,
    hiddenIntentRolledBeforeDecision: true,
    refugeeStatusDoesNotImplyHostility: true,
    createDesk,
    arrive,
    preview,
    admit,
    deny,
    recordSabotage,
    falseSentenceQuote,
    intentOf,
  });
}

module.exports = {
  ERROR_CODES,
  SLICE,
  FORBIDDEN_PREVIEW_KEYS,
  RefugeeError,
  createRefugeeRules,
};
