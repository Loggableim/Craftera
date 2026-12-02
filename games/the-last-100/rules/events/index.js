'use strict';

/**
 * The Last 100 random-event rules (after Slice A).
 *
 * Weighted draw, schedule, choice resolution, flags, and delayed
 * consequences. Tags/flags are data for the host — not applied to the
 * kernel. Not a narrative AI generator.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_JOURNAL: 'invalid-journal',
  UNKNOWN_EVENT: 'unknown-event',
  UNKNOWN_CHOICE: 'unknown-choice',
  EVENT_NOT_PENDING: 'event-not-pending',
  CHOICE_REQUIRED: 'choice-required',
  INVALID_SEED: 'invalid-seed',
  INVALID_RNG: 'invalid-rng',
  INVALID_DAYS: 'invalid-days',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const SEVERITY = Object.freeze(['mild', 'moderate', 'severe']);
const POLARITY = Object.freeze(['positive', 'negative', 'mixed']);

function autoChoiceFromEffects(effects) {
  return {
    id: 'accept',
    label: 'Acknowledge',
    hint: 'Accept the listed effects',
    immediate: {
      tags: effects.slice(),
      flagSet: [],
      flagClear: [],
      attractionDelta: 0,
      moraleDelta: 0,
    },
    delayed: [],
  };
}

const DEFAULT_EVENTS = Object.freeze([
  {
    id: 'event.pipe-burst',
    title: 'Pipe burst',
    prompt: 'A main water line splits. Patch it now with scrap, or jury-rig a bypass and keep the scavengers moving?',
    severity: 'severe',
    polarity: 'negative',
    weight: 3,
    effects: Object.freeze(['infrastructure-damage', 'water-loss']),
    choices: Object.freeze([
      Object.freeze({
        id: 'patch-now',
        label: 'Patch now',
        hint: 'Spend spare-parts; water recovers; loot delayed',
        immediate: Object.freeze({
          tags: Object.freeze(['infrastructure-damage', 'spare-parts-spend', 'water-stabilize']),
          flagSet: Object.freeze(['flag.patched-main']),
          flagClear: Object.freeze([]),
          attractionDelta: 0,
          moraleDelta: 2,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'bypass-loot',
        label: 'Bypass — keep looting',
        hint: 'Water stays thin; more scrap today; rupture risk later',
        immediate: Object.freeze({
          tags: Object.freeze(['water-loss', 'scrap-gain', 'labor-to-scavenge']),
          flagSet: Object.freeze(['flag.water-bypass']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.02,
          moraleDelta: -4,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 2,
            tags: Object.freeze(['infrastructure-damage', 'water-loss']),
            flagSet: Object.freeze(['flag.pipe-crisis']),
            attractionDelta: 0.03,
          }),
        ]),
      }),
    ]),
  },
  {
    id: 'event.raid-warning',
    title: 'Dust on the ridge',
    prompt: 'Scouts report movement. Spend ammunition on a deterrent volley, bribe a clan runner, or go dark and hope they pass?',
    severity: 'severe',
    polarity: 'negative',
    weight: 2,
    effects: Object.freeze(['defense-alert']),
    choices: Object.freeze([
      Object.freeze({
        id: 'deterrent',
        label: 'Deterrent volley',
        hint: 'Ammo down; lower immediate raid chance; louder beacon',
        immediate: Object.freeze({
          tags: Object.freeze(['defense-alert', 'ammunition-spend']),
          flagSet: Object.freeze(['flag.showed-teeth']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.04,
          moraleDelta: 3,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'bribe',
        label: 'Bribe the runner',
        hint: 'Gold out; quiet week; they remember you pay',
        immediate: Object.freeze({
          tags: Object.freeze(['gold-spend', 'defense-alert']),
          flagSet: Object.freeze(['flag.clan-bribed']),
          flagClear: Object.freeze([]),
          attractionDelta: -0.02,
          moraleDelta: -1,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 5,
            tags: Object.freeze(['clan-returns-for-more']),
            flagSet: Object.freeze(['flag.extortion-mark']),
            attractionDelta: 0.05,
          }),
        ]),
      }),
      Object.freeze({
        id: 'go-dark',
        label: 'Go dark',
        hint: 'No spend; if they find you anyway, it hits harder',
        immediate: Object.freeze({
          tags: Object.freeze(['defense-alert', 'lights-out']),
          flagSet: Object.freeze(['flag.went-dark']),
          flagClear: Object.freeze([]),
          attractionDelta: -0.03,
          moraleDelta: -3,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 1,
            tags: Object.freeze(['raid-probe-risk']),
            flagSet: Object.freeze([]),
            attractionDelta: 0.06,
          }),
        ]),
      }),
    ]),
  },
  {
    id: 'event.morale-dip',
    title: 'Quiet canteen',
    prompt: 'The crew eats in silence. Open a feast kit, tighten rations and speeches, or ignore it and push shifts?',
    severity: 'moderate',
    polarity: 'negative',
    weight: 3,
    effects: Object.freeze(['morale-down']),
    choices: Object.freeze([
      Object.freeze({
        id: 'feast',
        label: 'Open a feast',
        hint: 'Food down; morale up; rumor of plenty spreads',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-up', 'food-spend']),
          flagSet: Object.freeze(['flag.held-feast']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.03,
          moraleDelta: 12,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'speech',
        label: 'Ration speech',
        hint: 'Small morale bump; flag as austere leadership',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-down', 'leadership-austere']),
          flagSet: Object.freeze(['flag.austere']),
          flagClear: Object.freeze([]),
          attractionDelta: 0,
          moraleDelta: 4,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'push-shifts',
        label: 'Push shifts',
        hint: 'Scrap now; deeper morale debt later',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-down', 'scrap-gain', 'overwork']),
          flagSet: Object.freeze(['flag.overworked']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.01,
          moraleDelta: -8,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 3,
            tags: Object.freeze(['morale-down', 'desertion-risk']),
            flagSet: Object.freeze(['flag.desertion-watch']),
            attractionDelta: 0,
          }),
        ]),
      }),
    ]),
  },
  {
    id: 'event.scrap-find',
    title: 'Glint in the ash',
    prompt: 'A sealed crate under rubble. Crack it loud and fast, haul it home closed, or leave a marker for a second trip?',
    severity: 'mild',
    polarity: 'positive',
    weight: 2,
    effects: Object.freeze(['scrap-gain']),
    choices: Object.freeze([
      Object.freeze({
        id: 'crack-loud',
        label: 'Crack it open',
        hint: 'Best scrap now; noise may draw eyes',
        immediate: Object.freeze({
          tags: Object.freeze(['scrap-gain', 'noise']),
          flagSet: Object.freeze(['flag.loud-scavenge']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.04,
          moraleDelta: 2,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'haul-closed',
        label: 'Haul it sealed',
        hint: 'Safer; slower; maybe less yield',
        immediate: Object.freeze({
          tags: Object.freeze(['scrap-gain']),
          flagSet: Object.freeze([]),
          flagClear: Object.freeze([]),
          attractionDelta: 0.01,
          moraleDelta: 1,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'mark-return',
        label: 'Mark and return',
        hint: 'No haul today; claim flag; others may loot it',
        immediate: Object.freeze({
          tags: Object.freeze(['cache-marked']),
          flagSet: Object.freeze(['flag.marked-cache']),
          flagClear: Object.freeze([]),
          attractionDelta: 0,
          moraleDelta: -1,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 2,
            tags: Object.freeze(['scrap-gain', 'cache-contested-risk']),
            flagSet: Object.freeze([]),
            attractionDelta: 0.02,
          }),
        ]),
      }),
    ]),
  },
  {
    id: 'event.filter-clog',
    title: 'Filter clog',
    prompt: 'Air pressure dips. Burn emergency power to purge filters, ration air and slow work, or cannibalize a spare cartridge from storage plans?',
    severity: 'moderate',
    polarity: 'negative',
    weight: 2,
    effects: Object.freeze(['air-pressure']),
    choices: Object.freeze([
      Object.freeze({
        id: 'purge-power',
        label: 'Emergency purge',
        hint: 'Fuel/power down; air recovers',
        immediate: Object.freeze({
          tags: Object.freeze(['air-pressure', 'fuel-spend', 'power-spike']),
          flagSet: Object.freeze(['flag.filter-purged']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.01,
          moraleDelta: 1,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'ration-air',
        label: 'Ration air',
        hint: 'No spend; slower labor; morale hit',
        immediate: Object.freeze({
          tags: Object.freeze(['air-pressure', 'labor-slow']),
          flagSet: Object.freeze(['flag.air-ration']),
          flagClear: Object.freeze([]),
          attractionDelta: 0,
          moraleDelta: -5,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'cannibalize',
        label: 'Cannibalize cartridge',
        hint: 'Air now; expansion storage delayed',
        immediate: Object.freeze({
          tags: Object.freeze(['air-pressure', 'construction-material-delay']),
          flagSet: Object.freeze(['flag.used-expansion-parts']),
          flagClear: Object.freeze([]),
          attractionDelta: 0,
          moraleDelta: 0,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 4,
            tags: Object.freeze(['expand-bay-delayed']),
            flagSet: Object.freeze([]),
            attractionDelta: 0,
          }),
        ]),
      }),
    ]),
  },
  {
    id: 'event.holiday-cheer',
    title: 'Ashfall anniversary',
    prompt: 'Someone chalks a feast day. Celebrate small, make it a recruiting signal, or ban gatherings to stay quiet?',
    severity: 'mild',
    polarity: 'positive',
    weight: 1,
    effects: Object.freeze(['morale-up']),
    choices: Object.freeze([
      Object.freeze({
        id: 'quiet-toast',
        label: 'Quiet toast',
        hint: 'Morale up; little noise',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-up']),
          flagSet: Object.freeze(['flag.quiet-holiday']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.01,
          moraleDelta: 6,
        }),
        delayed: Object.freeze([]),
      }),
      Object.freeze({
        id: 'signal-recruit',
        label: 'Signal for recruits',
        hint: 'Morale + beacon; arrivals may follow',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-up', 'recruit-signal']),
          flagSet: Object.freeze(['flag.recruit-beacon']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.06,
          moraleDelta: 8,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 3,
            tags: Object.freeze(['refugee-arrival-chance']),
            flagSet: Object.freeze(['flag.expecting-arrivals']),
            attractionDelta: 0.04,
          }),
        ]),
      }),
      Object.freeze({
        id: 'ban-gather',
        label: 'Ban gatherings',
        hint: 'Stay quiet; crew resents it',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-down']),
          flagSet: Object.freeze(['flag.no-gather']),
          flagClear: Object.freeze([]),
          attractionDelta: -0.02,
          moraleDelta: -6,
        }),
        delayed: Object.freeze([]),
      }),
    ]),
  },
  {
    id: 'event.refugee-at-door',
    title: 'Knock at the seal',
    prompt: 'Three figures at the hatch. Admit them, quarantine first, or turn them away into the ash?',
    severity: 'moderate',
    polarity: 'mixed',
    weight: 2,
    effects: Object.freeze(['refugee-decision']),
    phaseHints: Object.freeze(['scavenge', 'expand']),
    choices: Object.freeze([
      Object.freeze({
        id: 'admit',
        label: 'Admit them',
        hint: 'Labor + mouths; loyalty unknown',
        immediate: Object.freeze({
          tags: Object.freeze(['population-up', 'food-pressure', 'labor-up']),
          flagSet: Object.freeze(['flag.admitted-unknowns']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.05,
          moraleDelta: 2,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 4,
            tags: Object.freeze(['loyalty-reveal-risk', 'sabotage-risk']),
            flagSet: Object.freeze(['flag.probation-ended']),
            attractionDelta: 0.02,
          }),
        ]),
      }),
      Object.freeze({
        id: 'quarantine',
        label: 'Quarantine first',
        hint: 'Safer; costs medicine/space; slower labor',
        immediate: Object.freeze({
          tags: Object.freeze(['quarantine-cost', 'medicine-spend']),
          flagSet: Object.freeze(['flag.quarantine-active']),
          flagClear: Object.freeze([]),
          attractionDelta: 0.02,
          moraleDelta: 1,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 2,
            tags: Object.freeze(['population-up', 'labor-up']),
            flagSet: Object.freeze(['flag.cleared-arrivals']),
            attractionDelta: 0.03,
          }),
        ]),
      }),
      Object.freeze({
        id: 'turn-away',
        label: 'Turn them away',
        hint: 'Capacity safe; morale bruise; rumor of closed hatch',
        immediate: Object.freeze({
          tags: Object.freeze(['morale-down', 'reputation-closed']),
          flagSet: Object.freeze(['flag.closed-hatch']),
          flagClear: Object.freeze([]),
          attractionDelta: -0.01,
          moraleDelta: -7,
        }),
        delayed: Object.freeze([
          Object.freeze({
            afterDays: 5,
            tags: Object.freeze(['clan-hostility-rumor']),
            flagSet: Object.freeze([]),
            attractionDelta: 0.04,
          }),
        ]),
      }),
    ]),
  },
]);

class EventError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'EventError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new EventError(code, message, details);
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

function fnv1a32(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unitFromSeed(seed, drawCount) {
  return fnv1a32(`${seed}:${drawCount}`) / 4294967296;
}

function normalizeStringList(raw, label) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(ERROR_CODES.INVALID_TABLE, `${label} must be an array`);
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (typeof raw[i] !== 'string' || raw[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${label} must be string tags`);
    }
    out.push(raw[i]);
  }
  return out;
}

function normalizeImmediate(raw, label) {
  if (raw === undefined || raw === null) {
    return {
      tags: [],
      flagSet: [],
      flagClear: [],
      attractionDelta: 0,
      moraleDelta: 0,
    };
  }
  assertPlainObject(raw, label);
  const attractionDelta = raw.attractionDelta === undefined ? 0 : raw.attractionDelta;
  const moraleDelta = raw.moraleDelta === undefined ? 0 : raw.moraleDelta;
  if (typeof attractionDelta !== 'number' || !Number.isFinite(attractionDelta)) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.attractionDelta must be finite`);
  }
  if (typeof moraleDelta !== 'number' || !Number.isFinite(moraleDelta)) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.moraleDelta must be finite`);
  }
  return {
    tags: normalizeStringList(raw.tags, `${label}.tags`),
    flagSet: normalizeStringList(raw.flagSet, `${label}.flagSet`),
    flagClear: normalizeStringList(raw.flagClear, `${label}.flagClear`),
    attractionDelta,
    moraleDelta,
  };
}

function normalizeDelayed(raw, label) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(ERROR_CODES.INVALID_TABLE, `${label} must be an array`);
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    assertPlainObject(raw[i], `${label}[${i}]`);
    if (!Number.isInteger(raw[i].afterDays) || raw[i].afterDays < 1) {
      fail(ERROR_CODES.INVALID_TABLE, `${label}[${i}].afterDays must be a positive integer`);
    }
    const attractionDelta = raw[i].attractionDelta === undefined ? 0 : raw[i].attractionDelta;
    if (typeof attractionDelta !== 'number' || !Number.isFinite(attractionDelta)) {
      fail(ERROR_CODES.INVALID_TABLE, `${label}[${i}].attractionDelta must be finite`);
    }
    out.push({
      afterDays: raw[i].afterDays,
      tags: normalizeStringList(raw[i].tags, `${label}[${i}].tags`),
      flagSet: normalizeStringList(raw[i].flagSet, `${label}[${i}].flagSet`),
      flagClear: normalizeStringList(raw[i].flagClear, `${label}[${i}].flagClear`),
      attractionDelta,
    });
  }
  return out;
}

function normalizeChoice(raw, index, eventId) {
  assertPlainObject(raw, `${eventId}.choices[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${eventId}.choices[${index}].id required`);
  }
  if (typeof raw.label !== 'string' || raw.label.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${eventId}.choices[${index}].label required`);
  }
  return {
    id: raw.id,
    label: raw.label,
    hint: typeof raw.hint === 'string' ? raw.hint : '',
    immediate: normalizeImmediate(raw.immediate, `${eventId}.choices[${index}].immediate`),
    delayed: normalizeDelayed(raw.delayed, `${eventId}.choices[${index}].delayed`),
  };
}

function normalizeEvent(raw, index) {
  assertPlainObject(raw, `events[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `events[${index}].id must be a non-empty string`);
  }
  if (SEVERITY.indexOf(raw.severity) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.severity must be mild, moderate, or severe`);
  }
  const polarity = raw.polarity === undefined ? 'mixed' : raw.polarity;
  if (POLARITY.indexOf(polarity) === -1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.polarity must be positive, negative, or mixed`);
  }
  if (!Number.isInteger(raw.weight) || raw.weight < 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.weight must be a positive integer`);
  }
  const effects = normalizeStringList(raw.effects, `${raw.id}.effects`);
  let choices;
  if (Array.isArray(raw.choices) && raw.choices.length > 0) {
    choices = [];
    const seen = {};
    for (let i = 0; i < raw.choices.length; i += 1) {
      const choice = normalizeChoice(raw.choices[i], i, raw.id);
      if (seen[choice.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate choice ${choice.id} on ${raw.id}`);
      seen[choice.id] = true;
      choices.push(choice);
    }
  } else {
    choices = [autoChoiceFromEffects(effects)];
  }
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : raw.id,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    severity: raw.severity,
    polarity,
    weight: raw.weight,
    effects,
    phaseHints: normalizeStringList(raw.phaseHints, `${raw.id}.phaseHints`),
    requiresFlags: normalizeStringList(raw.requiresFlags, `${raw.id}.requiresFlags`),
    blocksIfFlags: normalizeStringList(raw.blocksIfFlags, `${raw.id}.blocksIfFlags`),
    choices,
  };
}

function normalizeTable(table) {
  if (table === undefined) return normalizeTable({});
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'event stubs are not in Slice A');
  }
  const raw = Array.isArray(table.events) && table.events.length > 0
    ? table.events
    : DEFAULT_EVENTS;
  const events = [];
  const eventsById = {};
  for (let i = 0; i < raw.length; i += 1) {
    const event = normalizeEvent(raw[i], i);
    if (eventsById[event.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate event ${event.id}`);
    events.push(event);
    eventsById[event.id] = event;
  }
  return { events, eventsById };
}

function copyPending(raw) {
  const pending = [];
  const seen = {};
  const list = Array.isArray(raw) ? raw : [];
  for (let i = 0; i < list.length; i += 1) {
    assertPlainObject(list[i], `pending[${i}]`, ERROR_CODES.INVALID_JOURNAL);
    const occurrenceId = list[i].occurrenceId;
    const eventId = list[i].eventId;
    if (typeof occurrenceId !== 'string' || occurrenceId.trim() === '') {
      fail(ERROR_CODES.INVALID_JOURNAL, `pending[${i}].occurrenceId must be a non-empty string`);
    }
    if (seen[occurrenceId]) fail(ERROR_CODES.INVALID_JOURNAL, `duplicate occurrence ${occurrenceId}`);
    seen[occurrenceId] = true;
    pending.push({
      occurrenceId,
      eventId,
      drawIndex: list[i].drawIndex,
    });
  }
  return pending;
}

function copyFlags(raw) {
  const flags = {};
  if (raw === undefined || raw === null) return flags;
  assertPlainObject(raw, 'journal.flags', ERROR_CODES.INVALID_JOURNAL);
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i += 1) {
    if (raw[keys[i]] === true) flags[keys[i]] = true;
  }
  return flags;
}

function copyConsequences(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    assertPlainObject(list[i], `pendingConsequences[${i}]`, ERROR_CODES.INVALID_JOURNAL);
    out.push({
      id: list[i].id,
      dueDay: list[i].dueDay,
      eventId: list[i].eventId,
      choiceId: list[i].choiceId,
      tags: normalizeStringList(list[i].tags, `pendingConsequences[${i}].tags`),
      flagSet: normalizeStringList(list[i].flagSet, `pendingConsequences[${i}].flagSet`),
      flagClear: normalizeStringList(list[i].flagClear, `pendingConsequences[${i}].flagClear`),
      attractionDelta: typeof list[i].attractionDelta === 'number' ? list[i].attractionDelta : 0,
      appliedToKernel: false,
    });
  }
  return out;
}

function copyJournal(journal) {
  assertPlainObject(journal, 'journal', ERROR_CODES.INVALID_JOURNAL);
  if (journal.seed !== null && (typeof journal.seed !== 'string' || journal.seed.trim() === '')) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.seed must be a non-empty string or null');
  }
  if (!Number.isInteger(journal.drawCount) || journal.drawCount < 0) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.drawCount must be a non-negative integer');
  }
  const day = journal.day === undefined ? 0 : journal.day;
  if (!Number.isInteger(day) || day < 0) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.day must be a non-negative integer');
  }
  const attraction = journal.attraction === undefined ? 0 : journal.attraction;
  if (typeof attraction !== 'number' || !Number.isFinite(attraction)) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.attraction must be finite');
  }
  const morale = journal.morale === undefined ? 50 : journal.morale;
  if (typeof morale !== 'number' || !Number.isFinite(morale)) {
    fail(ERROR_CODES.INVALID_JOURNAL, 'journal.morale must be finite');
  }
  return {
    seed: journal.seed,
    pending: copyPending(journal.pending),
    resolved: Array.isArray(journal.resolved) ? clonePlain(journal.resolved) : [],
    dismissed: Array.isArray(journal.dismissed) ? clonePlain(journal.dismissed) : [],
    pendingConsequences: copyConsequences(journal.pendingConsequences),
    flags: copyFlags(journal.flags),
    day,
    attraction,
    morale,
    drawCount: journal.drawCount,
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    seed: next.seed,
    pending: clonePlain(next.pending),
    resolved: clonePlain(next.resolved),
    dismissed: clonePlain(next.dismissed),
    pendingConsequences: clonePlain(next.pendingConsequences),
    flags: clonePlain(next.flags),
    day: next.day,
    attraction: next.attraction,
    morale: next.morale,
    drawCount: next.drawCount,
    events: clonePlain(next.events),
  });
}

function hasAllFlags(flags, required) {
  for (let i = 0; i < required.length; i += 1) {
    if (flags[required[i]] !== true) return false;
  }
  return true;
}

function hasAnyFlag(flags, blocked) {
  for (let i = 0; i < blocked.length; i += 1) {
    if (flags[blocked[i]] === true) return true;
  }
  return false;
}

function eligibleEvents(catalog, flags) {
  const list = [];
  let totalWeight = 0;
  for (let i = 0; i < catalog.events.length; i += 1) {
    const event = catalog.events[i];
    if (!hasAllFlags(flags, event.requiresFlags)) continue;
    if (hasAnyFlag(flags, event.blocksIfFlags)) continue;
    list.push(event);
    totalWeight += event.weight;
  }
  if (list.length === 0) {
    // Fall back to full catalog so draws never soft-lock.
    for (let i = 0; i < catalog.events.length; i += 1) {
      list.push(catalog.events[i]);
      totalWeight += catalog.events[i].weight;
    }
  }
  return { list, totalWeight };
}

function pickWeighted(pool, unit) {
  let cursor = unit * pool.totalWeight;
  for (let i = 0; i < pool.list.length; i += 1) {
    cursor -= pool.list[i].weight;
    if (cursor < 0) return pool.list[i];
  }
  return pool.list[pool.list.length - 1];
}

function readUnit(rng, seed, drawCount) {
  if (rng !== undefined) {
    if (typeof rng !== 'function') {
      fail(ERROR_CODES.INVALID_RNG, 'rng must be a function that returns [0, 1)');
    }
    const value = rng();
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
      fail(ERROR_CODES.INVALID_RNG, 'rng must return a number in [0, 1)', { value });
    }
    return value;
  }
  if (typeof seed !== 'string' || seed.trim() === '') {
    fail(ERROR_CODES.INVALID_SEED, 'draw requires a seed string or an injected rng');
  }
  return unitFromSeed(seed, drawCount);
}

function findPendingIndex(pending, id) {
  let byOccurrence = -1;
  let byEvent = -1;
  for (let i = 0; i < pending.length; i += 1) {
    if (byOccurrence === -1 && pending[i].occurrenceId === id) byOccurrence = i;
    // FIFO: first eventId match (matches Godot pending[0] when ids collide).
    if (byEvent === -1 && pending[i].eventId === id) byEvent = i;
  }
  if (byOccurrence !== -1) return byOccurrence;
  return byEvent;
}

function applyFlagLists(flags, flagSet, flagClear) {
  for (let i = 0; i < flagClear.length; i += 1) delete flags[flagClear[i]];
  for (let i = 0; i < flagSet.length; i += 1) flags[flagSet[i]] = true;
}

function clampMorale(value) {
  if (value < 0) return 0;
  if (value > 100) return 100;
  return Math.round(value * 10) / 10;
}

function clampAttraction(value) {
  if (value < 0) return 0;
  return Math.round(value * 10000) / 10000;
}

/**
 * @param {object} [table] optional event table (content/events.json shape)
 */
function createEventRules(table) {
  const catalog = normalizeTable(table);

  function requireEvent(eventId) {
    if (typeof eventId !== 'string' || eventId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_EVENT, 'eventId must be a non-empty string');
    }
    const event = catalog.eventsById[eventId];
    if (!event) fail(ERROR_CODES.UNKNOWN_EVENT, `unknown event ${eventId}`, { eventId });
    return event;
  }

  function createJournal(input) {
    const source = input === undefined ? {} : input;
    assertPlainObject(source, 'journal', ERROR_CODES.INVALID_JOURNAL);
    const seed = source.seed === undefined ? null : source.seed;
    if (seed !== null && (typeof seed !== 'string' || seed.trim() === '')) {
      fail(ERROR_CODES.INVALID_SEED, 'seed must be a non-empty string');
    }
    return snapshot({
      seed,
      pending: [],
      resolved: [],
      dismissed: [],
      pendingConsequences: [],
      flags: copyFlags(source.flags),
      day: source.day === undefined ? 0 : source.day,
      attraction: source.attraction === undefined ? 0 : source.attraction,
      morale: source.morale === undefined ? 50 : source.morale,
      drawCount: 0,
      events: [],
    });
  }

  function enqueue(next, event, kind) {
    const occurrenceId = `${kind}-${next.drawCount}`;
    const entry = {
      occurrenceId,
      eventId: event.id,
      drawIndex: next.drawCount,
      title: event.title,
      prompt: event.prompt,
      severity: event.severity,
      polarity: event.polarity,
      effects: event.effects.slice(),
      choices: event.choices.map((choice) => ({
        id: choice.id,
        label: choice.label,
        hint: choice.hint,
      })),
      appliedToKernel: false,
    };
    next.pending.push({
      occurrenceId,
      eventId: event.id,
      drawIndex: next.drawCount,
    });
    next.drawCount += 1;
    next.events = [{ type: kind, ...entry }];
    return next;
  }

  function schedule(journal, eventId) {
    const next = copyJournal(journal);
    const event = requireEvent(eventId);
    return snapshot(enqueue(next, event, 'event-scheduled'));
  }

  function draw(journal, rng) {
    const next = copyJournal(journal);
    const pool = eligibleEvents(catalog, next.flags);
    const unit = readUnit(rng, next.seed, next.drawCount);
    const event = pickWeighted(pool, unit);
    return snapshot(enqueue(next, event, 'event-drawn'));
  }

  function resolveChoice(journal, id, choiceId) {
    const next = copyJournal(journal);
    const index = findPendingIndex(next.pending, id);
    if (index === -1) {
      fail(ERROR_CODES.EVENT_NOT_PENDING, `${id} is not pending`, { id });
    }
    const pending = next.pending.splice(index, 1)[0];
    const event = requireEvent(pending.eventId);
    let choice = null;
    for (let i = 0; i < event.choices.length; i += 1) {
      if (event.choices[i].id === choiceId) {
        choice = event.choices[i];
        break;
      }
    }
    if (!choice) {
      fail(ERROR_CODES.UNKNOWN_CHOICE, `unknown choice ${choiceId} for ${event.id}`, {
        eventId: event.id,
        choiceId,
      });
    }

    applyFlagLists(next.flags, choice.immediate.flagSet, choice.immediate.flagClear);
    next.attraction = clampAttraction(next.attraction + choice.immediate.attractionDelta);
    next.morale = clampMorale(next.morale + choice.immediate.moraleDelta);

    for (let i = 0; i < choice.delayed.length; i += 1) {
      const delayed = choice.delayed[i];
      next.pendingConsequences.push({
        id: `${pending.occurrenceId}:delay:${i}`,
        dueDay: next.day + delayed.afterDays,
        eventId: event.id,
        choiceId: choice.id,
        tags: delayed.tags.slice(),
        flagSet: delayed.flagSet.slice(),
        flagClear: delayed.flagClear.slice(),
        attractionDelta: delayed.attractionDelta,
        appliedToKernel: false,
      });
    }

    const record = {
      occurrenceId: pending.occurrenceId,
      eventId: event.id,
      choiceId: choice.id,
      choiceLabel: choice.label,
      severity: event.severity,
      polarity: event.polarity,
      effects: choice.immediate.tags.slice(),
      immediate: clonePlain(choice.immediate),
      delayedQueued: choice.delayed.length,
      attraction: next.attraction,
      morale: next.morale,
      flags: clonePlain(next.flags),
      appliedToKernel: false,
    };
    next.resolved.push(record);
    next.events = [{ type: 'event-choice-resolved', ...record }];
    return snapshot(next);
  }

  function resolve(journal, id) {
    const next = copyJournal(journal);
    const index = findPendingIndex(next.pending, id);
    if (index === -1) {
      fail(ERROR_CODES.EVENT_NOT_PENDING, `${id} is not pending`, { id });
    }
    const event = requireEvent(next.pending[index].eventId);
    if (event.choices.length !== 1) {
      fail(ERROR_CODES.CHOICE_REQUIRED, `${event.id} requires resolveChoice`, {
        eventId: event.id,
        choices: event.choices.map((row) => row.id),
      });
    }
    return resolveChoice(journal, id, event.choices[0].id);
  }

  function dismiss(journal, id) {
    const next = copyJournal(journal);
    const index = findPendingIndex(next.pending, id);
    if (index === -1) {
      fail(ERROR_CODES.EVENT_NOT_PENDING, `${id} is not pending`, { id });
    }
    const pending = next.pending.splice(index, 1)[0];
    const record = {
      occurrenceId: pending.occurrenceId,
      eventId: pending.eventId,
      appliedToKernel: false,
    };
    next.dismissed.push(record);
    next.events = [{ type: 'event-dismissed', ...record }];
    return snapshot(next);
  }

  function advanceDay(journal, days) {
    if (!Number.isInteger(days) || days < 1) {
      fail(ERROR_CODES.INVALID_DAYS, 'days must be a positive integer', { days });
    }
    const next = copyJournal(journal);
    const fired = [];
    next.day += days;
    const remain = [];
    for (let i = 0; i < next.pendingConsequences.length; i += 1) {
      const row = next.pendingConsequences[i];
      if (row.dueDay > next.day) {
        remain.push(row);
        continue;
      }
      applyFlagLists(next.flags, row.flagSet, row.flagClear);
      next.attraction = clampAttraction(next.attraction + row.attractionDelta);
      const entry = {
        id: row.id,
        eventId: row.eventId,
        choiceId: row.choiceId,
        dueDay: row.dueDay,
        day: next.day,
        tags: row.tags.slice(),
        flagSet: row.flagSet.slice(),
        flagClear: row.flagClear.slice(),
        attractionDelta: row.attractionDelta,
        attraction: next.attraction,
        appliedToKernel: false,
      };
      fired.push(entry);
    }
    next.pendingConsequences = remain;
    next.events = [{
      type: 'event-day-advanced',
      days,
      day: next.day,
      fired,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    narrativeAi: false,
    consequentialChoices: true,
    eventIds: catalog.events.map((item) => item.id),
    createJournal,
    schedule,
    draw,
    resolve,
    resolveChoice,
    dismiss,
    advanceDay,
    eventOf(eventId) {
      return freezeDeep(clonePlain(requireEvent(eventId)));
    },
  });
}

module.exports = {
  ERROR_CODES,
  SEVERITY,
  POLARITY,
  DEFAULT_EVENTS,
  EventError,
  createEventRules,
};
