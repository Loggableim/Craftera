// Optional offline Ed25519 attestation. This does not mutate or replace the ledger.
'use strict';
const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');
const { canonicalJson, loadKernel } = require('../../../simulation/kernel');
const { livingIds } = require('../host/dayCycle');
const { requireBenchmarkCalendar } = require('./index');
const { TICKS_PER_DAY } = require('../host/calendar');

const SCHEMA = 'last100-benchmark-receipt-v1';
const DOMAIN = Buffer.from('craftera:last100:benchmark-receipt:v1\0', 'utf8');
const DIGEST = /^[a-f0-9]{64}$/;
const BUNKER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const KEY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const exact = (obj, keys) => obj !== null && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
const amount = value => Number.isSafeInteger(value) && value >= 0;
function requireValid(condition, message) { if (!condition) throw new Error(message); }
function keyObject(key, type) {
  requireValid(key != null, 'An explicitly trusted Ed25519 key is required.');
  const parsed = key instanceof crypto.KeyObject ? key : (type === 'private' ? crypto.createPrivateKey(key) : crypto.createPublicKey(key));
  requireValid(parsed.type === type && parsed.asymmetricKeyType === 'ed25519', `Expected an Ed25519 ${type} key.`);
  return parsed;
}
function validResult(result, version, checkpointHash) {
  if (!exact(result, ['version','checkpointHash','finalStateHash','initialResidents','residentsRemaining','reason','elapsedTicks','survivalTicks','days'])
      || result.version !== version || result.checkpointHash !== checkpointHash || !DIGEST.test(result.finalStateHash)
      || result.initialResidents !== 100 || !amount(result.residentsRemaining) || result.residentsRemaining > 100
      || !amount(result.elapsedTicks) || !amount(result.survivalTicks) || !Array.isArray(result.days)
      || result.days.length < 1 || result.days.length > 365 || result.elapsedTicks !== result.days.length * TICKS_PER_DAY) return false;
  for (const [i, day] of result.days.entries()) {
    if (!exact(day, ['day','hazards','shortages','raidRepelled','residentsRemaining']) || day.day !== i + 1
        || !Array.isArray(day.hazards) || !day.hazards.every(x => typeof x === 'string')
        || !exact(day.shortages, ['food','water','oxygen']) || !Object.values(day.shortages).every(amount)
        || typeof day.raidRepelled !== 'boolean' || !amount(day.residentsRemaining) || day.residentsRemaining > 100) return false;
  }
  if (result.days.at(-1).residentsRemaining !== result.residentsRemaining) return false;
  if (result.reason === 'extinction') return result.residentsRemaining === 0 && result.survivalTicks === result.elapsedTicks - TICKS_PER_DAY;
  return result.reason === 'time-limit' && result.residentsRemaining > 0 && result.days.length === 365 && result.survivalTicks === result.elapsedTicks;
}
function jobIdentity(metadata) { return digest(Buffer.from(canonicalJson(metadata), 'utf8')); }
function payloadIsValid(payload) {
  if (!exact(payload, ['schema','algorithm','keyId','jobId','bunkerId','ruleVersion','checkpointHash','kernelSaveSha256','stockId','jobSchemaVersion','result'])
      || payload.schema !== SCHEMA || payload.algorithm !== 'Ed25519' || typeof payload.keyId !== 'string' || !KEY_ID.test(payload.keyId)
      || typeof payload.bunkerId !== 'string' || !BUNKER.test(payload.bunkerId) || typeof payload.stockId !== 'string' || payload.stockId.length === 0
      || payload.jobSchemaVersion !== 1 || !DIGEST.test(payload.jobId) || !DIGEST.test(payload.checkpointHash)
      || !DIGEST.test(payload.kernelSaveSha256)) return false;
  try { requireBenchmarkCalendarVersion(payload.ruleVersion); } catch { return false; }
  const metadata = { schemaVersion:payload.jobSchemaVersion, bunkerId:payload.bunkerId, stockId:payload.stockId,
    version:payload.ruleVersion, checkpointHash:payload.checkpointHash, kernelSaveSha256:payload.kernelSaveSha256 };
  return jobIdentity(metadata) === payload.jobId && validResult(payload.result, payload.ruleVersion, payload.checkpointHash);
}
function requireBenchmarkCalendarVersion(version) {
  return require('./index').benchmarkCalendarId(version);
}
function strictBase64url(value, name) {
  requireValid(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value), `Invalid ${name}.`);
  const bytes = Buffer.from(value, 'base64url');
  requireValid(bytes.toString('base64url') === value, `Noncanonical ${name}.`);
  return bytes;
}

/** Sign only an already committed matching job/ledger pair. No file or key is created. */
function createBenchmarkReceipt({ jobRecord, ledgerRow, privateKey, keyId } = {}) {
  requireValid(exact(jobRecord, ['digest','job']) && exact(jobRecord.job, ['schemaVersion','version','bunkerId','kernelSave','stockId','checkpointHash']), 'Invalid stored job.');
  canonicalJson(jobRecord);
  canonicalJson(ledgerRow);
  const job = jobRecord.job;
  requireValid(job.schemaVersion === 1 && typeof job.bunkerId === 'string' && BUNKER.test(job.bunkerId) && typeof job.kernelSave === 'string'
    && typeof job.stockId === 'string' && job.stockId.length > 0 && DIGEST.test(job.checkpointHash)
    && jobRecord.digest === digest(Buffer.from(JSON.stringify(job), 'utf8')), 'Invalid stored job digest or fields.');
  requireValid(exact(ledgerRow, ['schemaVersion','bunkerId','checkpoint','result']) && ledgerRow.schemaVersion === 1
    && ledgerRow.bunkerId === job.bunkerId && exact(ledgerRow.checkpoint, ['kernelSave','stockId'])
    && ledgerRow.checkpoint.kernelSave === job.kernelSave && ledgerRow.checkpoint.stockId === job.stockId
    && validResult(ledgerRow.result, job.version, job.checkpointHash), 'Ledger does not match the job.');
  const kernel = loadKernel(job.kernelSave);
  const state = kernel.exportState();
  requireValid(kernel.stateHash() === job.checkpointHash && Object.hasOwn(state.inventories, job.stockId)
    && livingIds(state).length === 100, 'Frozen kernel hash, inventory or population invalid.');
  requireBenchmarkCalendar(state, job.stockId, job.version);
  const metadata = { schemaVersion:job.schemaVersion, bunkerId:job.bunkerId, stockId:job.stockId,
    version:job.version, checkpointHash:job.checkpointHash, kernelSaveSha256:digest(Buffer.from(job.kernelSave, 'utf8')) };
  const payload = { schema:SCHEMA, algorithm:'Ed25519', keyId, jobId:jobIdentity(metadata), bunkerId:job.bunkerId,
    ruleVersion:job.version, checkpointHash:job.checkpointHash, kernelSaveSha256:metadata.kernelSaveSha256,
    stockId:job.stockId, jobSchemaVersion:job.schemaVersion, result:ledgerRow.result };
  requireValid(payloadIsValid(payload), 'Invalid receipt payload.');
  const bytes = Buffer.from(canonicalJson(payload), 'utf8');
  const signature = crypto.sign(null, Buffer.concat([DOMAIN, bytes]), keyObject(privateKey, 'private'));
  return { payload:bytes.toString('base64url'), signature:signature.toString('base64url') };
}

/** The trusted public key is always supplied by the verifier, never by the envelope. */
function verifyBenchmarkReceipt(envelope, trustedPublicKey) {
  requireValid(exact(envelope, ['payload','signature']), 'Invalid receipt envelope.');
  const bytes = strictBase64url(envelope.payload, 'payload');
  const signature = strictBase64url(envelope.signature, 'signature');
  requireValid(signature.length === 64, 'Invalid Ed25519 signature length.');
  const text = new TextDecoder('utf-8', { fatal:true }).decode(bytes);
  const payload = JSON.parse(text);
  requireValid(canonicalJson(payload) === text, 'Payload is not canonical JSON.');
  requireValid(payloadIsValid(payload), 'Invalid receipt payload.');
  requireValid(crypto.verify(null, Buffer.concat([DOMAIN, bytes]), keyObject(trustedPublicKey, 'public'), signature), 'Invalid receipt signature.');
  return payload;
}
module.exports = { createBenchmarkReceipt, verifyBenchmarkReceipt };
