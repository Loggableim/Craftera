'use strict';

/**
 * Local survival records for The Last 100.
 *
 * Local only. No network, no global ranking, no client-trusted scores.
 * A record stores the deterministic kernel hash and the run seed so a later
 * verifier can replay it. Global leaderboard submission stays out of scope.
 */

const fs = require('node:fs');
const path = require('node:path');

const FORMAT = 1;
const DEFAULT_FILE = 'survival-records.json';

class RecordError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RecordError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new RecordError(code, message, details);
}

function assertSeed(seed) {
  if (typeof seed === 'string') {
    if (seed.length === 0 || seed.length > 1024) {
      fail('invalid-seed', 'seed string must be non-empty and at most 1024 characters');
    }
    return seed;
  }
  if (!Number.isSafeInteger(seed)) {
    fail('invalid-seed', 'seed must be a safe integer or a non-empty string');
  }
  return seed === 0 ? 0 : seed;
}

function assertCount(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    fail('invalid-record', `${label} must be a non-negative safe integer`);
  }
  return value;
}

function assertHash(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
    fail('invalid-record', 'stateHash must be a 64-character lowercase SHA-256 hex string');
  }
  return value;
}

function sortRecords(records) {
  return records.slice().sort((a, b) => {
    if (b.survivalTicks !== a.survivalTicks) return b.survivalTicks - a.survivalTicks;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.recordId < b.recordId ? -1 : (a.recordId > b.recordId ? 1 : 0);
  });
}

function emptyDocument(rulesVersion) {
  return {
    format: FORMAT,
    rulesVersion,
    nextRecordSeq: 1,
    records: [],
  };
}

function validateDocument(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('invalid-document', 'record document must be an object');
  }
  if (raw.format !== FORMAT) fail('invalid-document', 'record document format mismatch');
  if (typeof raw.rulesVersion !== 'string' || raw.rulesVersion.trim() === '') {
    fail('invalid-document', 'record document rulesVersion is required');
  }
  if (!Array.isArray(raw.records)) fail('invalid-document', 'record document records must be an array');
  const nextRecordSeq = raw.nextRecordSeq === undefined ? raw.records.length + 1 : raw.nextRecordSeq;
  if (!Number.isSafeInteger(nextRecordSeq) || nextRecordSeq < 1) {
    fail('invalid-document', 'record document nextRecordSeq must be a positive integer');
  }
  return {
    format: FORMAT,
    rulesVersion: raw.rulesVersion,
    nextRecordSeq,
    records: raw.records.slice(),
  };
}

/**
 * @param {{dir: string, file?: string, rulesVersion: string}} options
 */
function createLocalSurvivalRecords(options) {
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof opts.dir !== 'string' || opts.dir.trim() === '') {
    fail('invalid-options', 'dir is required');
  }
  if (typeof opts.rulesVersion !== 'string' || opts.rulesVersion.trim() === '') {
    fail('invalid-options', 'rulesVersion is required');
  }
  const filePath = path.join(opts.dir, opts.file || DEFAULT_FILE);
  const replaysDir = path.join(opts.dir, 'replays');
  let document = load();

  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const validated = validateDocument(raw);
      if (validated.rulesVersion !== opts.rulesVersion) {
        // Keep the file but do not mix rule versions in one ranking.
        validated.records = validated.records.filter(
          (row) => row && row.rulesVersion === opts.rulesVersion,
        );
        validated.rulesVersion = opts.rulesVersion;
      }
      return validated;
    } catch (err) {
      if (err instanceof RecordError) throw err;
      if (err && err.code === 'ENOENT') return emptyDocument(opts.rulesVersion);
      fail('invalid-document', `cannot read records: ${err.message}`);
    }
  }

  function persist(next) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function list() {
    return sortRecords(document.records).map((row) => ({ ...row }));
  }

  function best() {
    const rows = list();
    return rows.length > 0 ? rows[0] : null;
  }

  function record(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      fail('invalid-record', 'record input must be an object');
    }
    const seed = assertSeed(input.seed);
    const survivalTicks = assertCount(input.survivalTicks, 'survivalTicks');
    const population = input.population === undefined
      ? 0
      : assertCount(input.population, 'population');
    const stateHash = assertHash(input.stateHash);
    if (typeof input.difficultyId !== 'string' || input.difficultyId.trim() === '') {
      fail('invalid-record', 'difficultyId is required');
    }
    const createdAt = typeof input.createdAt === 'string' && input.createdAt.trim() !== ''
      ? input.createdAt
      : new Date().toISOString();
    const seq = document.nextRecordSeq;
    const recordId = `run-${seq}`;
    let replayFile = null;
    if (input.replay !== undefined && input.replay !== null) {
      if (typeof input.replay !== 'object' || Array.isArray(input.replay)
        || !Array.isArray(input.replay.batches)) {
        fail('invalid-record', 'replay must be an object with a batches array');
      }
      const replaySeed = assertSeed(input.replay.seed);
      fs.mkdirSync(replaysDir, { recursive: true });
      const replayName = `${recordId}.json`;
      const replayPath = path.join(replaysDir, replayName);
      fs.writeFileSync(replayPath, `${JSON.stringify({
        format: FORMAT,
        recordId,
        seed: replaySeed,
        batches: input.replay.batches,
      }, null, 2)}\n`, 'utf8');
      replayFile = `replays/${replayName}`;
    }
    const row = {
      recordId,
      seed,
      rulesVersion: opts.rulesVersion,
      difficultyId: input.difficultyId.trim(),
      survivalTicks,
      survivalDays: Math.floor(survivalTicks / 24),
      population,
      stateHash,
      replayFile,
      createdAt,
    };
    const next = {
      format: FORMAT,
      rulesVersion: opts.rulesVersion,
      nextRecordSeq: seq + 1,
      records: document.records.concat([row]),
    };
    persist(next);
    document = next;
    return { ...row, best: best() };
  }

  function get(recordId) {
    if (typeof recordId !== 'string' || recordId.trim() === '') return null;
    for (let i = 0; i < document.records.length; i += 1) {
      if (document.records[i].recordId === recordId) return { ...document.records[i] };
    }
    return null;
  }

  function readReplay(recordId) {
    const row = get(recordId);
    if (!row || typeof row.replayFile !== 'string' || row.replayFile === '') return null;
    const replayPath = path.join(opts.dir, row.replayFile);
    try {
      return JSON.parse(fs.readFileSync(replayPath, 'utf8'));
    } catch (err) {
      fail('invalid-replay', `cannot read replay for ${recordId}: ${err.message}`);
    }
  }

  function clear() {
    const next = emptyDocument(opts.rulesVersion);
    persist(next);
    document = next;
    try {
      fs.rmSync(replaysDir, { recursive: true, force: true });
    } catch (_err) {
      // Replay cleanup is best-effort.
    }
    return { cleared: true, path: filePath };
  }

  return {
    format: FORMAT,
    rulesVersion: opts.rulesVersion,
    filePath,
    replaysDir,
    list,
    best,
    get,
    readReplay,
    record,
    clear,
  };
}

module.exports = {
  FORMAT,
  DEFAULT_FILE,
  RecordError,
  createLocalSurvivalRecords,
};
