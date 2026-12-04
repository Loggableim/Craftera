#!/usr/bin/env node
'use strict';

/**
 * CLI wrapper for the Last 100 end-to-end sidecar gameflow smoke.
 * Prints a JSON report and exits non-zero on the first failed assertion.
 */

const { runGameflowSmoke } = require('../games/the-last-100/host/smoke/gameflowSmoke');

try {
  const report = runGameflowSmoke();
  console.log(JSON.stringify(report, null, 2));
} catch (err) {
  console.error(`FAIL: ${err.message}`);
  if (err.details) console.error(JSON.stringify(err.details, null, 2));
  process.exit(1);
}
