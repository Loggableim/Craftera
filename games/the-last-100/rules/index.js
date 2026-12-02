'use strict';

/**
 * Catalog of Last 100 game-rules factories.
 *
 * Hosts pass already-parsed content tables. This barrel does not import
 * the simulation kernel, tick a world, or claim playability.
 * Later-slice factories stay out of the Slice A harness.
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
const { createScoreRules } = require('./score');
const { createDiseaseRules } = require('./disease');
const { createWeatherRules } = require('./weather');
const { createGovernmentRules } = require('./government');
const { createEventRules } = require('./events');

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
  createScoreRules,
  createDiseaseRules,
  createWeatherRules,
  createGovernmentRules,
  createEventRules,
};
