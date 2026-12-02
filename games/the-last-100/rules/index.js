'use strict';

/**
 * Catalog of Last 100 game-rules factories.
 *
 * Hosts pass already-parsed content tables. This barrel does not import
 * the simulation kernel, tick a world, or claim playability.
 * Refugee admit-preview and clan trade are Slice B only.
 */

const { createFoundingCrewRules } = require('./founding-crew');
const { createLaborRules } = require('./labor');
const { createInfrastructureRules } = require('./infrastructure');
const { createGoldRules } = require('./gold');
const { createTeachingRules } = require('./teaching');
const { createProgressionRules } = require('./progression');
const { createConstructionRules } = require('./construction');
const { createRefugeeRules } = require('./refugees');
const { createTradeRules } = require('./trade');

module.exports = {
  createFoundingCrewRules,
  createLaborRules,
  createInfrastructureRules,
  createGoldRules,
  createTeachingRules,
  createProgressionRules,
  createConstructionRules,
  createRefugeeRules,
  createTradeRules,
};
