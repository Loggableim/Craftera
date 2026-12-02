'use strict';

const { fail } = require('./errors');

/**
 * Logical tick. Wall-clock timers are not part of the kernel.
 * Time moves only when a command names a positive step.
 */

function assertTick(tick) {
  if (!Number.isSafeInteger(tick) || tick < 0) {
    fail('invalid-tick', 'tick must be a non-negative safe integer');
  }
}

/**
 * @param {number} tick
 * @param {number} steps
 * @returns {number}
 */
function advanceTick(tick, steps) {
  assertTick(tick);
  if (!Number.isSafeInteger(steps) || steps < 1) {
    fail('invalid-tick', 'advance steps must be a positive safe integer');
  }
  const next = tick + steps;
  if (!Number.isSafeInteger(next)) {
    fail('invalid-tick', 'advance would exceed the maximum tick');
  }
  return next;
}

module.exports = {
  assertTick,
  advanceTick,
};
