#!/usr/bin/env node
'use strict';

/**
 * CLI wrapper for the full editor playthrough smoke.
 * Prints a JSON report and exits non-zero on failure.
 */

const { runEditorPlaythroughSmoke } = require('../platform/smoke/editorPlaythrough');

runEditorPlaythroughSmoke()
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
  })
  .catch((err) => {
    console.error(`FAIL: ${err.message}`);
    if (err.details) console.error(JSON.stringify(err.details, null, 2));
    process.exit(1);
  });
