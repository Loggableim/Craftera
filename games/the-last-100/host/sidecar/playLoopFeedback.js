'use strict';

/**
 * Desktop sidecar play-loop feedback helpers.
 * Formats advance consume/age + HUD chip deltas for the Godot bridge label.
 * Defensive: missing/partial snapshots must not throw. Godot stays non-authoritative.
 */

const CHIP_KEYS = [
  { resource: 'food', chipId: 'hud.chip.food' },
  { resource: 'water', chipId: 'hud.chip.water' },
  { resource: 'air', chipId: 'hud.chip.air' },
  { resource: 'power', chipId: 'hud.chip.power' },
  { resource: 'gold', chipId: 'hud.chip.gold' },
];

function asFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

/**
 * Read numeric chip values from a HUD snapshot (or chips bag).
 * @param {object|null|undefined} hudOrChips
 * @returns {{food: number|null, water: number|null, air: number|null, power: number|null, gold: number|null}}
 */
function readChipValues(hudOrChips) {
  const out = {
    food: null,
    water: null,
    air: null,
    power: null,
    gold: null,
  };
  if (!hudOrChips || typeof hudOrChips !== 'object') return out;
  const chips = hudOrChips.chips && typeof hudOrChips.chips === 'object'
    ? hudOrChips.chips
    : hudOrChips;
  const resources = hudOrChips.resources && typeof hudOrChips.resources === 'object'
    ? hudOrChips.resources
    : null;
  for (let i = 0; i < CHIP_KEYS.length; i += 1) {
    const { resource, chipId } = CHIP_KEYS[i];
    let value = asFiniteNumber(chips[chipId]);
    if (value === null && resources) {
      value = asFiniteNumber(resources[resource]);
      if (value === null && resource === 'air') {
        value = asFiniteNumber(resources.oxygen);
      }
    }
    out[resource] = value;
  }
  return out;
}

/**
 * Diff two chip bags. Only resources with numeric before+after are included.
 * @returns {Record<string, number>}
 */
function diffChipValues(before, after) {
  const deltas = {};
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') {
    return deltas;
  }
  for (let i = 0; i < CHIP_KEYS.length; i += 1) {
    const key = CHIP_KEYS[i].resource;
    const a = asFiniteNumber(before[key]);
    const b = asFiniteNumber(after[key]);
    if (a === null || b === null) continue;
    const delta = b - a;
    if (delta !== 0) deltas[key] = delta;
  }
  return deltas;
}

function formatSigned(n) {
  if (n > 0) return `+${n}`;
  return String(n);
}

/**
 * "food -2, water -2" or "".
 */
function formatChipDeltas(deltas) {
  if (!deltas || typeof deltas !== 'object') return '';
  const parts = [];
  for (let i = 0; i < CHIP_KEYS.length; i += 1) {
    const key = CHIP_KEYS[i].resource;
    const value = asFiniteNumber(deltas[key]);
    if (value === null || value === 0) continue;
    parts.push(`${key} ${formatSigned(value)}`);
  }
  return parts.join(', ');
}

/**
 * Safe day-cycle / advance detail line. Never throws on partial detail.
 */
function formatAdvanceDetail(detail) {
  if (!detail || typeof detail !== 'object') return '';
  const parts = [];
  const advanced = asFiniteNumber(detail.advanced);
  if (advanced !== null) parts.push(`+${advanced} tick${advanced === 1 ? '' : 's'}`);
  const days = asFiniteNumber(detail.daysApplied);
  if (days !== null && days > 0) {
    parts.push(`${days} day${days === 1 ? '' : 's'}`);
    const food = asFiniteNumber(detail.foodConsumed);
    const water = asFiniteNumber(detail.waterConsumed);
    if (food !== null && food > 0) parts.push(`food -${food}`);
    if (water !== null && water > 0) parts.push(`water -${water}`);
    const aged = asFiniteNumber(detail.aged);
    if (aged !== null && aged > 0) parts.push(`aged ${aged}`);
    const struck = asFiniteNumber(detail.struck);
    if (struck !== null && struck > 0) parts.push(`struck ${struck}`);
    const shortages = asFiniteNumber(detail.shortages);
    if (shortages !== null && shortages > 0) parts.push(`shortage x${shortages}`);
  }
  return parts.join(', ');
}

/**
 * Build a bridge-label fragment from a command envelope + optional chipDeltas.
 * @param {object|null|undefined} command
 * @param {{tick?: *, chipDeltas?: object|null}} [opts]
 */
function formatPlayLoopFeedback(command, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const parts = [];
  const tick = asFiniteNumber(options.tick);
  if (tick !== null) parts.push(`tick ${tick}`);

  const cmd = command && typeof command === 'object' ? command : null;
  const type = cmd && typeof cmd.type === 'string' ? cmd.type : '';
  const detail = cmd && cmd.detail && typeof cmd.detail === 'object' ? cmd.detail : null;

  if (type === 'advance' || type === 'advance-tick') {
    const advanceLine = formatAdvanceDetail(detail);
    if (advanceLine) parts.push(advanceLine);
    const deltas = options.chipDeltas
      || (detail && detail.chipDeltas)
      || null;
    const deltaLine = formatChipDeltas(deltas);
    if (deltaLine) parts.push(`chips ${deltaLine}`);
  } else if (type === 'accept-crew' || type === 'accept_crew') {
    parts.push('accept-crew');
    if (detail) {
      const size = asFiniteNumber(detail.crewSize);
      if (size !== null) parts.push(`crew ${size}`);
      if (detail.accepted === true) parts.push('HUD refreshed');
    } else {
      parts.push('HUD refreshed');
    }
  } else if (type === 'event-draw' || type === 'event_draw') {
    parts.push('event-draw');
    if (detail && detail.pendingEvent && typeof detail.pendingEvent === 'object') {
      const eventId = detail.pendingEvent.eventId;
      if (typeof eventId === 'string' && eventId) parts.push(eventId);
    }
  } else if (type === 'event-choose' || type === 'event_choose') {
    parts.push('event-choose');
    if (detail && typeof detail.choiceId === 'string' && detail.choiceId) {
      parts.push(detail.choiceId);
    }
    const queued = detail && Array.isArray(detail.pendingConsequences)
      ? detail.pendingConsequences.length
      : null;
    if (queued !== null && queued > 0) parts.push(`queued ${queued}`);
    if (detail && detail.appliedToKernel === true) parts.push('appliedToKernel');
    const deltas = options.chipDeltas
      || (detail && detail.chipDeltas)
      || null;
    const deltaLine = formatChipDeltas(deltas);
    if (deltaLine) parts.push(`chips ${deltaLine}`);
  } else if (type === 'event-advance-day' || type === 'event_advance_day') {
    parts.push('event-advance-day');
    const day = detail ? asFiniteNumber(detail.day) : null;
    if (day !== null) parts.push(`day ${day}`);
    const fired = detail && Array.isArray(detail.fired) ? detail.fired.length : null;
    if (fired !== null && fired > 0) parts.push(`fired ${fired}`);
  } else if (type === 'teach-skill' && detail) {
    parts.push(`${detail.skillName} lesson: ${detail.learnerId}, ${detail.fromBand} to ${detail.toBand} in ${detail.ticks} ticks`);
    const deltaLine = formatChipDeltas(options.chipDeltas || detail.chipDeltas);
    if (deltaLine) parts.push(`chips ${deltaLine}`);
  } else if (type === 'run-generator' && detail) {
    parts.push(`Generated ${detail.powerProduced} power · condition ${detail.condition}`);
  } else if (type === 'repair-generator' && detail) {
    parts.push(`Generator repaired · spare parts spent ${detail.sparePartsSpent}`);
  } else if (type === 'assign-job' && detail?.jobName) {
    parts.push(detail.appliedToKernel ? `Assigned: ${detail.jobName}` : `Already assigned: ${detail.jobName}`);
  } else if (type === 'expand-spend' || type === 'expand_spend' || type === 'bay-expand') {
    parts.push('expand-spend');
    if (detail && typeof detail.roomId === 'string' && detail.roomId) {
      parts.push(detail.roomId);
    }
    if (detail && detail.appliedToKernel === true) parts.push('appliedToKernel');
    const deltas = options.chipDeltas
      || (detail && detail.chipDeltas)
      || null;
    const deltaLine = formatChipDeltas(deltas);
    if (deltaLine) parts.push(`chips ${deltaLine}`);
  } else if (type === 'minigame-reward' || type === 'apply-minigame' || type === 'minigame') {
    parts.push('minigame-reward');
    if (detail && typeof detail.minigameId === 'string' && detail.minigameId) {
      parts.push(detail.minigameId);
    }
    const score = detail ? asFiniteNumber(detail.score) : null;
    if (score !== null) parts.push(`score ${score}`);
    if (detail && detail.appliedToKernel === true) parts.push('appliedToKernel');
    const deltas = options.chipDeltas
      || (detail && detail.chipDeltas)
      || null;
    const deltaLine = formatChipDeltas(deltas);
    if (deltaLine) parts.push(`chips ${deltaLine}`);
  } else if (type) {
    parts.push(type);
  }

  return parts.join(' · ');
}

/**
 * Readable sidecar error string for Godot / CLI.
 */
function formatSidecarError(error) {
  if (!error || typeof error !== 'object') {
    return error == null ? 'sidecar error' : String(error);
  }
  const code = typeof error.code === 'string' && error.code ? error.code : '';
  const message = typeof error.message === 'string' && error.message
    ? error.message
    : 'sidecar error';
  if (code) return `[${code}] ${message}`;
  return message;
}

module.exports = {
  CHIP_KEYS,
  readChipValues,
  diffChipValues,
  formatChipDeltas,
  formatAdvanceDetail,
  formatPlayLoopFeedback,
  formatSidecarError,
};
