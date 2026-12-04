'use strict';

/**
 * PG-16 / SIM-15: 365-day difficulty escalation report.
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  buildReport,
  PROFILES,
  DAYS,
} = require('../scripts/sim-difficulty-report');

test('365-day difficulty report passes escalation, recovery, and speed checks', () => {
  const report = buildReport();
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.days, DAYS);
  assert.deepStrictEqual(report.checks, {
    timeEscalation: true,
    profileOrdering: true,
    smoothTransitions: true,
    damageRecovery: true,
    speedIndependent: true,
    everyProfileReachesWatchOrHigher: true,
  });
  assert.strictEqual(new Set(Object.values(report.speedFingerprints)).size, 1);

  for (const profileId of PROFILES) {
    const profile = report.profiles[profileId];
    assert.ok(profile.day365 > profile.day0, `${profileId} did not escalate`);
    assert.ok(profile.recovery.drop > 0, `${profileId} has no recovery window`);
    assert.ok(profile.maxDailyJump <= 0.03, `${profileId} jumped too fast`);
    assert.ok(profile.transitions.length > 0, `${profileId} has no band transition`);
    const order = ['quiet', 'watch', 'elevated', 'critical'];
    for (const transition of profile.transitions) {
      assert.strictEqual(
        order.indexOf(transition.to) - order.indexOf(transition.from),
        1,
        `${profileId} skipped a band: ${transition.from} -> ${transition.to}`,
      );
    }
  }

  assert.ok(report.profiles.harsh.day365 >= report.profiles.standard.day365);
  assert.ok(report.profiles.standard.day365 >= report.profiles.calm.day365);
});
