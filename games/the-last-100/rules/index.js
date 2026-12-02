'use strict';

/**
 * Catalog of Last 100 game-rules factories (23).
 *
 * Slice A: founding-crew, labor, infrastructure, gold, teaching,
 * progression, construction.
 * Slice B: refugees, trade.
 * Later: tower-defense, speed, score, disease, weather, government, events,
 * dynamic-difficulty, sabotage, maintenance, families, recruitment, morale,
 * logistics.
 *
 * Hosts pass already-parsed content tables. This barrel does not import
 * the simulation kernel, tick a world, or claim playability.
 * Slice B / later factories stay out of the Slice A harness. SIM-08's host
 * imports the Slice A seven and mirrors outcomes into the kernel.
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
const { createDynamicDifficultyRules } = require('./dynamic-difficulty');
const { createSabotageRules } = require('./sabotage');
const { createMaintenanceRules } = require('./maintenance');
const { createFamilyRules } = require('./families');
const { createRecruitmentRules } = require('./recruitment');
const { createMoraleRules } = require('./morale');
const { createLogisticsRules } = require('./logistics');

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
  createDynamicDifficultyRules,
  createSabotageRules,
  createMaintenanceRules,
  createFamilyRules,
  createRecruitmentRules,
  createMoraleRules,
  createLogisticsRules,
};
