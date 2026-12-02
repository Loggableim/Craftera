'use strict';

/**
 * Builds the plain dictionary HUD.apply_snapshot expects.
 * Not a playable game and not a simulation tick.
 *
 * Chip ids match content/hud.json and godot/scripts/hud_binder.gd.
 * Oxygen is the Air chip. Gold comes from a gold-rules ledger when
 * one is passed, otherwise from resources.gold. Missing values are
 * omitted so the binder keeps an em dash.
 */

const HUD_CHIP_IDS = Object.freeze({
  food: 'hud.chip.food',
  water: 'hud.chip.water',
  air: 'hud.chip.air',
  power: 'hud.chip.power',
  gold: 'hud.chip.gold',
});

const ALERT_STRIP_ID = 'hud.strip.mini-alerts';

const SEVERITY_RANK = Object.freeze({
  info: 0,
  caution: 1,
  critical: 2,
});

function normalizeHudSeverity(severity) {
  const token = String(severity == null ? '' : severity).trim().toLowerCase();
  if (token === 'caution' || token === 'yellow' || token === 'amber' || token === 'warning') {
    return 'caution';
  }
  if (token === 'critical' || token === 'red' || token === 'emergency') {
    return 'critical';
  }
  return 'info';
}

function rankHudAlertSeverity(severity) {
  return SEVERITY_RANK[normalizeHudSeverity(severity)];
}

function readScalar(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return trimmed;
  }
  return undefined;
}

function readIntegerStock(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  return undefined;
}

/**
 * @param {number | { gold?: number, ledger?: object, rules?: { balance?: Function } } | null | undefined} gold
 */
function readGoldArgument(gold) {
  if (typeof gold === 'number') return readIntegerStock(gold);
  if (!gold || typeof gold !== 'object') return undefined;
  if (gold.ledger && gold.rules && typeof gold.rules.balance === 'function') {
    return readIntegerStock(gold.rules.balance(gold.ledger));
  }
  if (Object.prototype.hasOwnProperty.call(gold, 'gold')) {
    return readIntegerStock(gold.gold);
  }
  return undefined;
}

function readGold(gold, resources) {
  if (gold !== undefined && gold !== null) return readGoldArgument(gold);
  if (resources && Object.prototype.hasOwnProperty.call(resources, 'gold')) {
    return readIntegerStock(resources.gold);
  }
  return undefined;
}

function alertEntries(raw) {
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const entries = [];
  for (const entry of list) {
    if (typeof entry === 'string') {
      const text = readScalar(entry);
      if (text === undefined) continue;
      entries.push({ text: String(text), severity: 'info' });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const source = entry.text !== undefined ? entry.text : entry.message;
    const text = readScalar(source);
    if (text === undefined) continue;
    entries.push({
      text: String(text),
      severity: normalizeHudSeverity(entry.severity),
    });
  }
  return entries;
}

/** Highest severity wins. Equal ranks keep the earlier entry, matching the binder. */
function pickHudAlert(alerts) {
  let best = null;
  let bestRank = -1;
  for (const entry of alertEntries(alerts)) {
    const rank = rankHudAlertSeverity(entry.severity);
    if (rank > bestRank) {
      best = entry;
      bestRank = rank;
    }
  }
  return best;
}

function assignChip(chips, resourcesOut, chipId, resourceId, value) {
  const scalar = readScalar(value);
  if (scalar === undefined) return;
  chips[chipId] = scalar;
  resourcesOut[resourceId] = scalar;
}

/**
 * @param {{ resources?: object, alerts?: unknown, gold?: unknown }} [input]
 * @returns {{ chips: object, resources: object, alerts?: Array<{text: string, severity: string}> }}
 */
function projectHudSnapshot(input) {
  const source = input && typeof input === 'object' ? input : {};
  const resources = source.resources && typeof source.resources === 'object'
    ? source.resources
    : {};
  const chips = {};
  const resourcesOut = {};

  assignChip(chips, resourcesOut, HUD_CHIP_IDS.food, 'food', resources.food);
  assignChip(chips, resourcesOut, HUD_CHIP_IDS.water, 'water', resources.water);
  assignChip(chips, resourcesOut, HUD_CHIP_IDS.power, 'power', resources.power);

  const oxygen = readScalar(resources.oxygen);
  const airAlias = readScalar(resources.air);
  if (oxygen !== undefined) {
    chips[HUD_CHIP_IDS.air] = oxygen;
    resourcesOut.oxygen = oxygen;
  } else if (airAlias !== undefined) {
    chips[HUD_CHIP_IDS.air] = airAlias;
  }

  const goldAmount = readGold(source.gold, resources);
  if (goldAmount !== undefined) {
    chips[HUD_CHIP_IDS.gold] = goldAmount;
    resourcesOut.gold = goldAmount;
  }

  const snapshot = { chips, resources: resourcesOut };
  if (source.alerts !== undefined && source.alerts !== null) {
    const alerts = alertEntries(source.alerts);
    if (alerts.length > 0) snapshot.alerts = alerts;
  }
  return snapshot;
}

module.exports = {
  ALERT_STRIP_ID,
  HUD_CHIP_IDS,
  normalizeHudSeverity,
  pickHudAlert,
  projectHudSnapshot,
  rankHudAlertSeverity,
};
