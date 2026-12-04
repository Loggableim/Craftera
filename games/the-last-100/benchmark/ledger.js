'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_VERSION = 1;
const BUNKER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function evaluateBenchmark(input) {
  return require('./index').runSurvivalBenchmark(input);
}

function rowPath(directory, bunkerId) {
  if (typeof bunkerId !== 'string' || !BUNKER_ID_PATTERN.test(bunkerId)) {
    throw new TypeError('bunkerId must be a stable host-assigned ID of 1–128 ASCII characters');
  }
  const key = createHash('sha256').update(bunkerId).digest('hex');
  return path.join(directory, `${key}.json`);
}

function decodeRow(contents, bunkerId) {
  const row = JSON.parse(contents);
  if (row?.schemaVersion !== SCHEMA_VERSION || row.bunkerId !== bunkerId
      || !isRecord(row.checkpoint) || !isRecord(row.result)) {
    throw Object.assign(new Error('Invalid committed benchmark row'), {
      code: 'invalid-benchmark-result',
    });
  }
  return row;
}

function readRow(filename, bunkerId) {
  try {
    return decodeRow(fs.readFileSync(filename, 'utf8'), bunkerId);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function readBenchmarkLedgerEntry(directory, bunkerId) {
  return readRow(rowPath(directory, bunkerId), bunkerId);
}

function syncDirectory(directory) {
  // Windows supports flushing file handles through Node, but opening a directory
  // for fsync is a POSIX operation.
  if (process.platform === 'win32') return;
  const descriptor = fs.openSync(directory, 'r');
  try {
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

function publishRow(filename, contents) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  const descriptor = fs.openSync(temporary, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(descriptor, contents, 'utf8');
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    try {
      // Publishing a hard link is atomic and refuses to replace an existing row.
      fs.linkSync(temporary, filename);
    } catch (error) {
      if (error.code === 'EEXIST') return;
      throw error;
    }
    syncDirectory(path.dirname(filename));
  } finally {
    fs.unlinkSync(temporary);
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Creates a synchronous host-only ledger rooted in a private local directory on
 * a filesystem with hard-link support. The host supplies the immutable bunker
 * ID and authoritative checkpoint. A caller-chosen ID or client-provided save
 * cannot establish ownership or validate what happened in a bunker.
 *
 * submit() and get() return { schemaVersion, bunkerId, checkpoint, result }.
 * The first commit fixes the checkpoint and result for this exact, case-sensitive
 * ID across evaluator versions and restarts. get() returns null until submission.
 * A failed evaluation publishes nothing. Concurrent uncommitted calls may both
 * evaluate, so evaluators must have no side effects. Both receive the winning row.
 */
function createBenchmarkLedger({ directory, evaluate = evaluateBenchmark } = {}) {
  if (typeof directory !== 'string' || directory.trim() === '') {
    throw new TypeError('directory must be a private local ledger path');
  }
  if (typeof evaluate !== 'function') throw new TypeError('evaluate must be a synchronous function');
  const ledgerDirectory = path.resolve(directory);
  fs.mkdirSync(ledgerDirectory, { recursive: true, mode: 0o700 });

  function get(bunkerId) {
    return readBenchmarkLedgerEntry(ledgerDirectory, bunkerId);
  }

  function submit({ bunkerId, kernelSave, stockId }) {
    const filename = rowPath(ledgerDirectory, bunkerId);
    const existing = readRow(filename, bunkerId);
    if (existing) return existing;

    if (!isRecord(kernelSave) && (typeof kernelSave !== 'string' || kernelSave.trim() === '')) {
      throw new TypeError('kernelSave must contain an authoritative JSON checkpoint');
    }
    if (typeof stockId !== 'string' || stockId.trim() === '') {
      throw new TypeError('stockId must identify the authoritative inventory');
    }
    const checkpoint = JSON.stringify({ kernelSave, stockId });
    const result = evaluate(JSON.parse(checkpoint));
    if (!isRecord(result) || typeof result.then === 'function') {
      throw new TypeError('evaluate must return a synchronous benchmark result record');
    }
    const contents = JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      bunkerId,
      checkpoint: JSON.parse(checkpoint),
      result,
    });
    decodeRow(contents, bunkerId);
    publishRow(filename, contents);
    return readRow(filename, bunkerId);
  }

  return { get, submit };
}

module.exports = { createBenchmarkLedger, readBenchmarkLedgerEntry };
