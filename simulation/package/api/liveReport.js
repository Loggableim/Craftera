'use strict';

const { writeSeededHostReport: emitReport } = require('../simulation/harness/liveReport');

function writeSeededHostReport(options) {
  if (typeof options?.outDir !== 'string' || options.outDir.trim() === '') {
    throw new TypeError('writeSeededHostReport requires outDir');
  }
  return emitReport(options);
}

module.exports = { writeSeededHostReport };
