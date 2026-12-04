'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { loadKernel } = require('../../../simulation/kernel');
const { livingIds } = require('../host/dayCycle');
const { VERSION, benchmarkCalendarId, requireBenchmarkCalendar } = require('./index');
const { createBenchmarkLedger, readBenchmarkLedgerEntry } = require('./ledger');
const { TICKS_PER_DAY } = require('../host/calendar');

const JOB_SCHEMA_VERSION = 1;
const BUNKER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function hash(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function jobFile(directory, bunkerId) {
  if (typeof bunkerId !== 'string' || !BUNKER_ID_PATTERN.test(bunkerId)) {
    throw failure('invalid-bunker-id', 'A stable host-assigned bunker ID is required.');
  }
  return path.join(directory, hash(bunkerId) + '.json');
}

function readJob(filename, bunkerId) {
  let contents;
  try {
    contents = fs.readFileSync(filename, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const { digest, job } = JSON.parse(contents) ?? {};
  if (job?.schemaVersion !== JOB_SCHEMA_VERSION || (bunkerId !== undefined && job.bunkerId !== bunkerId)
      || typeof job.bunkerId !== 'string' || !BUNKER_ID_PATTERN.test(job.bunkerId)
      || jobFile(path.dirname(filename), job.bunkerId) !== filename
      || digest !== hash(JSON.stringify(job)) || typeof job.version !== 'string'
      || typeof job.stockId !== 'string' || typeof job.kernelSave !== 'string'
      || !HASH_PATTERN.test(job.checkpointHash)) {
    throw failure('invalid-benchmark-job', 'The stored benchmark job is invalid.');
  }
  return job;
}

function resultMatchesJob(row, job) {
  return row.checkpoint.kernelSave === job.kernelSave && row.checkpoint.stockId === job.stockId
    && row.result.version === job.version && row.result.checkpointHash === job.checkpointHash;
}

function isRankableResult(result) {
  if (result.initialResidents !== 100 || typeof result.finalStateHash !== 'string'
      || !HASH_PATTERN.test(result.finalStateHash)
      || !Array.isArray(result.days) || result.days.length < 1 || result.days.length > 365
      || result.elapsedTicks !== result.days.length * TICKS_PER_DAY
      || !Number.isInteger(result.residentsRemaining) || result.residentsRemaining < 0
      || result.residentsRemaining > 100
      || result.days.at(-1)?.residentsRemaining !== result.residentsRemaining) {
    return false;
  }
  if (result.reason === 'extinction') {
    return result.residentsRemaining === 0 && result.survivalTicks === result.elapsedTicks - TICKS_PER_DAY;
  }
  return result.reason === 'time-limit' && result.residentsRemaining > 0
    && result.days.length === 365 && result.survivalTicks === result.elapsedTicks;
}

/** Read confirmed results for the current rules without creating any files. */
function readBenchmarkRanking(directory, version = VERSION) {
  benchmarkCalendarId(version);
  const ranking = { scope: 'local', version, entries: [] };
  if (!directory) return ranking;
  const jobs = path.join(path.resolve(directory), 'jobs');
  const results = path.join(path.resolve(directory), 'results');
  let files;
  try {
    files = fs.readdirSync(jobs, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return ranking;
    throw error;
  }
  for (const file of files) {
    if (!file.isFile() || !/^[a-f0-9]{64}\.json$/.test(file.name)) continue;
    try {
      const job = readJob(path.join(jobs, file.name));
      if (!job || job.version !== version) continue;
      const row = readBenchmarkLedgerEntry(results, job.bunkerId);
      if (row && resultMatchesJob(row, job) && isRankableResult(row.result)) {
        ranking.entries.push({ bunkerId: job.bunkerId, survivalTicks: row.result.survivalTicks });
      }
    } catch (error) {
      // Ignore a malformed row without concealing directory and permission errors.
      if (error instanceof SyntaxError || error.code === 'invalid-benchmark-job'
          || error.code === 'invalid-benchmark-result') continue;
      throw error;
    }
  }
  ranking.entries.sort((a, b) => b.survivalTicks - a.survivalTicks || (a.bunkerId < b.bunkerId ? -1 : 1));
  let rank = 0;
  let previousTicks;
  ranking.entries = ranking.entries.map((entry, index) => {
    if (entry.survivalTicks !== previousTicks) rank = index + 1;
    previousTicks = entry.survivalTicks;
    return { rank, ...entry };
  });
  return ranking;
}

function publishJob(filename, job) {
  const staged = filename + '.' + randomUUID() + '.tmp';
  const descriptor = fs.openSync(staged, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(descriptor, JSON.stringify({ digest: hash(JSON.stringify(job)), job }), 'utf8');
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    try {
      fs.linkSync(staged, filename);
    } catch (error) {
      if (error.code === 'EEXIST') return;
      throw error;
    }
    if (process.platform !== 'win32') {
      const directory = fs.openSync(path.dirname(filename), 'r');
      try {
        fs.fsyncSync(directory);
      } finally {
        fs.closeSync(directory);
      }
    }
  } finally {
    fs.unlinkSync(staged);
  }
}

function validateEntry(job) {
  const kernel = loadKernel(job.kernelSave);
  if (kernel.stateHash() !== job.checkpointHash) {
    throw failure('benchmark-checkpoint-mismatch', 'The checkpoint hash does not match the kernel save.');
  }
  const state = kernel.exportState();
  if (!Object.hasOwn(state.inventories, job.stockId)) {
    throw failure('invalid-bunker-stock', 'Benchmark needs the bunker inventory.');
  }
  requireBenchmarkCalendar(state, job.stockId, job.version);
  if (livingIds(state).length !== 100) {
    throw failure('population-ineligible', 'Benchmark entry requires exactly 100 living residents.');
  }
}

function requireSameJob(accepted, candidate) {
  if (accepted.version !== candidate.version
      || accepted.kernelSave !== candidate.kernelSave || accepted.stockId !== candidate.stockId
      || accepted.checkpointHash !== candidate.checkpointHash) {
    throw failure('benchmark-job-conflict', 'This bunker already has a different frozen benchmark checkpoint.');
  }
}

/**
 * Private host queue. The caller must supply a trusted bunker ID and authoritative
 * kernel checkpoint. Serialized saves are preserved byte-for-byte as UTF-8.
 *
 * submit() durably reserves the checkpoint, then schedules evaluation. get() is
 * read-only. resume() schedules a known job, including after process restart or
 * failure. close() cancels local work and leaves reservations recoverable.
 *
 * Persistent state allows one job and one result per ID. Run a single queue owner
 * per directory to avoid redundant computation across processes. Filesystem must
 * support hard links. Pending jobs from other versions require their own evaluator.
 */
function createBenchmarkQueue({ directory } = {}) {
  if (typeof directory !== 'string' || !directory.trim()) {
    throw new TypeError('directory must be a private local benchmark path');
  }
  const root = path.resolve(directory);
  const jobs = path.join(root, 'jobs');
  const results = path.join(root, 'results');
  fs.mkdirSync(jobs, { recursive: true, mode: 0o700 });
  const ledger = createBenchmarkLedger({ directory: results });
  const waiting = new Map();
  const failures = new Map();
  let active;
  let closed = false;
  let shutdown;

  function status(bunkerId, job) {
    if (!job) return { status: 'missing', bunkerId };
    const info = { bunkerId, checkpointHash: job.checkpointHash, version: job.version };
    const row = ledger.get(bunkerId);
    if (row) {
      if (!resultMatchesJob(row, job) || !isRankableResult(row.result)) {
        throw failure('benchmark-result-mismatch', 'The result does not match the frozen benchmark job.');
      }
      return { status: 'completed', ...info, result: row.result };
    }
    if (failures.has(bunkerId)) {
      return { status: 'failed', ...info, retryable: true, error: failures.get(bunkerId) };
    }
    return { status: 'pending', ...info };
  }

  function get(bunkerId) {
    return status(bunkerId, readJob(jobFile(jobs, bunkerId), bunkerId));
  }

  function rememberFailure(bunkerId, error) {
    failures.set(bunkerId, {
      code: error.code || 'benchmark-worker-failed',
      message: error.message,
    });
  }

  function pump() {
    while (!closed && !active && waiting.size > 0) {
      const [bunkerId, job] = waiting.entries().next().value;
      waiting.delete(bunkerId);
      try {
        const worker = new Worker(require.resolve('./queueWorker'), { workerData: { job, results } });
        active = { bunkerId, worker };
        let workerError;
        worker.once('error', (error) => { workerError = error; });
        worker.once('exit', (code) => {
          active = undefined;
          if (!closed && code !== 0) {
            rememberFailure(bunkerId, workerError || new Error('Benchmark worker exited with code ' + code));
          }
          pump();
        });
      } catch (error) {
        rememberFailure(bunkerId, error);
      }
    }
  }

  function requireOpen() {
    if (closed) throw failure('benchmark-queue-closed', 'The benchmark queue is closed.');
  }

  function schedule(job) {
    const bunkerId = job.bunkerId;
    if (status(bunkerId, job).status !== 'completed' && active?.bunkerId !== bunkerId) {
      failures.delete(bunkerId);
      waiting.set(bunkerId, job);
      pump();
    }
    return status(bunkerId, job);
  }

  function submit({ bunkerId, kernelSave, stockId, checkpointHash, version = VERSION }) {
    requireOpen();
    const filename = jobFile(jobs, bunkerId);
    const job = {
      schemaVersion: JOB_SCHEMA_VERSION,
      version,
      bunkerId,
      kernelSave: typeof kernelSave === 'string' ? kernelSave : JSON.stringify(kernelSave),
      stockId,
      checkpointHash,
    };
    let accepted = readJob(filename, bunkerId);
    if (!accepted) {
      if (typeof job.kernelSave !== 'string' || !job.kernelSave.trim()) {
        throw failure('invalid-benchmark-checkpoint', 'An authoritative kernel save is required.');
      }
      if (typeof stockId !== 'string' || !stockId.trim()) {
        throw failure('invalid-bunker-stock', 'Benchmark needs the bunker inventory.');
      }
      validateEntry(job);
      publishJob(filename, job);
      accepted = readJob(filename, bunkerId);
    }
    requireSameJob(accepted, job);
    return schedule(accepted);
  }

  function resume(bunkerId) {
    requireOpen();
    const job = readJob(jobFile(jobs, bunkerId), bunkerId);
    return job ? schedule(job) : { status: 'missing', bunkerId };
  }

  function close() {
    if (!closed) {
      closed = true;
      waiting.clear();
      shutdown = active ? active.worker.terminate().then(() => undefined) : Promise.resolve();
    }
    return shutdown;
  }

  return { submit, get, resume, close };
}

module.exports = { createBenchmarkQueue, readBenchmarkRanking };
