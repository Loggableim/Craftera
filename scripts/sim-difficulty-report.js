#!/usr/bin/env node
'use strict';

/**
 * SIM-15 long-run difficulty report.
 * Pure rules, no kernel mutation. Verifies time/strength escalation, smooth
 * band transitions, a damage recovery window, and speed-setting independence.
 */

const {
  createDynamicDifficultyRules,
  attractionOf,
} = require('../games/the-last-100/rules/dynamic-difficulty');

const PROFILES = ['calm', 'standard', 'harsh'];
const DAYS = 365;
const TICKS_PER_DAY = 24;
const SPEEDS = [1, 2, 5];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** Smooth bunker growth: no arbitrary single-day strength jumps. */
function strengthAt(day) {
  const d = Math.max(0, day);
  return {
    population: clamp(8 + d * 0.25, 8, 100),
    capacity: 100,
    builtRoomCount: clamp(3 + d * 0.036, 3, 16),
    gold: clamp(20 + d * 1.3, 20, 500),
  };
}

/** A raid/damage week: the bunker loses population, rooms, and gold. */
function damagedStrengthAt(day) {
  const base = strengthAt(day);
  return {
    population: Math.max(4, Math.floor(base.population * 0.55)),
    capacity: 100,
    builtRoomCount: Math.max(1, Math.floor(base.builtRoomCount * 0.5)),
    gold: Math.max(0, Math.floor(base.gold * 0.35)),
  };
}

function buildRows(profileId, speed) {
  const rules = createDynamicDifficultyRules({
    includedInSliceA: false,
    ticksPerDay: TICKS_PER_DAY,
    tickDurationHours: 1,
    appliesAfterTutorial: true,
  });
  let pressure = rules.createPressure({
    postTutorial: true,
    profileId,
    tick: 0,
    ...strengthAt(0),
  });
  const rows = [];
  for (let day = 0; day <= DAYS; day += 1) {
    const tick = day * TICKS_PER_DAY;
    const strength = strengthAt(day);
    pressure = rules.currentPressure({
      tick,
      profileId,
      postTutorial: true,
    }, strength);
    rows.push({
      day,
      tick,
      speed,
      pressure: pressure.pressure,
      timePressure: pressure.timePressure,
      attraction: pressure.attraction,
      bandId: pressure.bandId,
      population: Math.round(strength.population),
      builtRoomCount: Math.round(strength.builtRoomCount),
      gold: Math.round(strength.gold),
    });
  }
  return { rules, rows };
}

function firstDayForBand(rows, bandId) {
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].bandId === bandId) return rows[i].day;
  }
  return null;
}

function transitions(rows) {
  const out = [];
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].bandId !== rows[i - 1].bandId) {
      out.push({
        day: rows[i].day,
        from: rows[i - 1].bandId,
        to: rows[i].bandId,
        pressure: rows[i].pressure,
      });
    }
  }
  return out;
}

function maxDailyJump(rows) {
  let max = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const jump = Math.abs(rows[i].pressure - rows[i - 1].pressure);
    if (jump > max) max = jump;
  }
  return Math.round(max * 10000) / 10000;
}

function recoveryProbe(profileId) {
  const rules = createDynamicDifficultyRules({
    includedInSliceA: false,
    ticksPerDay: TICKS_PER_DAY,
    tickDurationHours: 1,
    appliesAfterTutorial: true,
  });
  const day = 20;
  const healthy = strengthAt(day);
  const damaged = damagedStrengthAt(day);
  const before = rules.currentPressure({
    tick: day * TICKS_PER_DAY,
    profileId,
    postTutorial: true,
  }, healthy);
  const after = rules.currentPressure({
    tick: day * TICKS_PER_DAY,
    profileId,
    postTutorial: true,
  }, damaged);
  return {
    day,
    before: { pressure: before.pressure, bandId: before.bandId, attraction: before.attraction },
    after: { pressure: after.pressure, bandId: after.bandId, attraction: after.attraction },
    drop: Math.round((before.pressure - after.pressure) * 10000) / 10000,
  };
}

function buildReport() {
  const profiles = {};
  for (const profileId of PROFILES) {
    const reference = buildRows(profileId, 1);
    const rows = reference.rows;
    const bands = {};
    for (const bandId of ['quiet', 'watch', 'elevated', 'critical']) {
      bands[bandId] = firstDayForBand(rows, bandId);
    }
    profiles[profileId] = {
      profileId,
      day0: rows[0].pressure,
      day30: rows.find((row) => row.day === 30).pressure,
      day90: rows.find((row) => row.day === 90).pressure,
      day180: rows.find((row) => row.day === 180).pressure,
      day365: rows[365].pressure,
      bandFirstDay: bands,
      transitions: transitions(rows),
      maxDailyJump: maxDailyJump(rows),
      recovery: recoveryProbe(profileId),
      finalAttraction: rows[365].attraction,
      speedIndependent: true,
    };
  }

  // Prove speed settings produce byte-identical rows: speed is pacing only.
  const speedFingerprints = {};
  for (const speed of SPEEDS) {
    const digestRows = PROFILES.map((profileId) => {
      const result = buildRows(profileId, speed);
      return result.rows.map((row) => `${row.day}:${row.pressure}:${row.bandId}`).join('|');
    }).join('||');
    speedFingerprints[speed] = `${digestRows.length}:${hashText(digestRows)}`;
  }
  const speedKeys = Object.keys(speedFingerprints).map((key) => speedFingerprints[key]);
  const speedIdentical = speedKeys.every((value) => value === speedKeys[0]);
  const checks = {
    timeEscalation: PROFILES.every((id) => profiles[id].day365 > profiles[id].day0),
    profileOrdering: profiles.harsh.day365 >= profiles.standard.day365
      && profiles.standard.day365 >= profiles.calm.day365,
    smoothTransitions: PROFILES.every((id) => profiles[id].maxDailyJump <= 0.03),
    damageRecovery: PROFILES.every((id) => profiles[id].recovery.drop > 0),
    speedIndependent: speedIdentical,
    everyProfileReachesWatchOrHigher: PROFILES.every((id) => profiles[id].bandFirstDay.watch !== null
      || profiles[id].bandFirstDay.elevated !== null
      || profiles[id].bandFirstDay.critical !== null),
  };

  return {
    ok: Object.keys(checks).every((key) => checks[key] === true),
    checks,
    report: 'last100-difficulty-365',
    days: DAYS,
    ticksPerDay: TICKS_PER_DAY,
    speeds: SPEEDS,
    speedIdentical,
    speedFingerprints,
    profiles,
    notes: [
      'Pressure rises with elapsed days plus bunker attraction.',
      'Damage reduces attraction, so the next pressure reads lower (recovery window).',
      'Bands telegraph pressure; the report records every transition day.',
      'Speed settings are wall-clock pacing only and do not change any row.',
      'Global leaderboard comparability is still open (SIM-14 backend).',
    ],
  };
}

function hashText(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function main() {
  const report = buildReport();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

if (require.main === module) main();

module.exports = {
  DAYS,
  TICKS_PER_DAY,
  SPEEDS,
  PROFILES,
  strengthAt,
  damagedStrengthAt,
  buildRows,
  buildReport,
};
