'use strict';

const { balanceReport, population, stocks } = require('./report');
const {
  SURVIVAL_REASON,
  runReplay,
  runKnowledge,
  runDecision,
  runTradeAndRepair,
  runClockStress,
  runAcceptance,
} = require('./accept');
const { runSeededHostReport } = require('./demoReport');
const { SIM_ACCEPT_FILE, DEFAULT_OUT, writeSeededHostReport } = require('./liveReport');

module.exports = {
  SURVIVAL_REASON,
  balanceReport,
  population,
  stocks,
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
