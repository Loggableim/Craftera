'use strict';

/**
 * Loadable Slice A scenario for future SIM-03+ hosts.
 * Data lives in `data/acceptance.json`. This module does not tick a world.
 */

const {
  OUT_OF_SCOPE,
  LABOR_KEYS,
  BIND_PACKAGES,
  PLANNED_COMMAND_TYPES,
  PLANNED_EVENT_TYPES,
  SLICE_A,
  validateSliceA,
  loadSliceA,
  plannedCommandEnvelope,
  plannedQueryEnvelope,
} = require('./descriptor');

module.exports = {
  OUT_OF_SCOPE,
  LABOR_KEYS,
  BIND_PACKAGES,
  PLANNED_COMMAND_TYPES,
  PLANNED_EVENT_TYPES,
  SLICE_A,
  validateSliceA,
  loadSliceA,
  plannedCommandEnvelope,
  plannedQueryEnvelope,
};
