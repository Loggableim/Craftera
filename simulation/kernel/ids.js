'use strict';

const { fail } = require('./errors');

/**
 * `deterministic-counter-from-seed` (ADR-SIM-001).
 *
 * Ids are `e` plus a decimal counter stored in the seeded world. The counter
 * starts at 1 for every seed and increases only when a create command commits.
 * Ids are not drawn from the RNG, so later random rolls do not depend on how
 * many entities exist. Removed ids are never reused. The same seed and command
 * sequence reproduces the same ids because the counter is part of canonical state.
 */
const ID_STRATEGY = 'deterministic-counter-from-seed';

function formatEntityId(seq) {
  if (!Number.isSafeInteger(seq) || seq < 1) {
    fail('invalid-id', 'entity sequence must be a positive safe integer');
  }
  return `e${seq}`;
}

module.exports = {
  ID_STRATEGY,
  formatEntityId,
};
