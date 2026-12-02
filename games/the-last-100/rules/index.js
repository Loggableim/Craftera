'use strict';

/**
 * Catalog of Last 100 game-rules factories.
 *
 * Hosts pass already-parsed content tables. This barrel does not import
 * the simulation kernel, tick a world, or claim playability.
 * Refugee, trade, TD, and paid speed flags are after Slice A.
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
const { createTowerDefenseRules } = require('./tower-defense');
const { createSpeedRules } = require('./speed');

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
  createTowerDefenseRules,
  createSpeedRules,
};
