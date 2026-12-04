'use strict';

const { workerData } = require('node:worker_threads');
const { runSurvivalBenchmark } = require('./index');
const { createBenchmarkLedger } = require('./ledger');

const { job, results } = workerData;
const ledger = createBenchmarkLedger({
  directory: results,
  evaluate(checkpoint) {
    const result = runSurvivalBenchmark({ ...checkpoint, version: job.version });
    if (result.checkpointHash !== job.checkpointHash) {
      throw Object.assign(new Error('The result does not match the frozen checkpoint.'), {
        code: 'benchmark-checkpoint-mismatch',
      });
    }
    return result;
  },
});
ledger.submit(job);
