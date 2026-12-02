'use strict';

const { balanceReport, population, stocks } = require('./report');
const {
  SURVIVAL_REASON,
  SURVIVAL_REASON_OPEN,
  SURVIVAL_REASON_PASS,
  runReplay,
  runKnowledge,
  runDecision,
  runTradeAndRepair,
  runClockStress,
  runAcceptance,
} = require('./accept');
const { buildSurvivalDayCommands, applySurvivalDays } = require('./survivalStep');
const { runSeededHostReport } = require('./demoReport');
const { SIM_ACCEPT_FILE, DEFAULT_OUT, writeSeededHostReport } = require('./liveReport');

module.exports = {
  SURVIVAL_REASON,
  SURVIVAL_REASON_OPEN,
  SURVIVAL_REASON_PASS,
  balanceReport,
  population,
  stocks,
  buildSurvivalDayCommands,
  applySurvivalDays,
  runReplay,
  runKnowledge,
  runDecision,
  runTradeAndRepair,
  runClockStress,
  runAcceptance,
  runSeededHostReport,
  SIM_ACCEPT_FILE,
  DEFAULT_LIVE_DIR: DEFAULT_OUT,
  writeSeededHostReport,
};
