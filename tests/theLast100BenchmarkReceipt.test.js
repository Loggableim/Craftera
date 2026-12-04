// Synthetic score and ephemeral in-memory test credentials; no production key.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createKernel } = require('../simulation/kernel');
const { createBenchmarkReceipt, verifyBenchmarkReceipt } = require('../games/the-last-100/benchmark/receipt');

function fixture() {
  const kernel = createKernel({ seed: 1 });
  const commands = [{ type:'create-entity', payload:{} }, { type:'open-inventory', payload:{id:'e1'} }];
  for (let i=0;i<100;i++) commands.push({type:'create-entity',payload:{}},{type:'begin-life',payload:{id:`e${i+2}`,age:30,lifespan:10000}});
  kernel.apply(commands);
  const job = { schemaVersion:1, version:'last100-survival-v1', bunkerId:'fixture-a', kernelSave:kernel.saveJson(), stockId:'e1', checkpointHash:kernel.stateHash() };
  const envelope = { digest:crypto.createHash('sha256').update(JSON.stringify(job)).digest('hex'), job };
  const days = [1,2].map(day => ({ day, hazards:[], shortages:{food:0,water:0,oxygen:0}, raidRepelled:false, residentsRemaining: day===2?0:100 }));
  const result = { version:job.version, checkpointHash:job.checkpointHash, finalStateHash:'b'.repeat(64), initialResidents:100, residentsRemaining:0, reason:'extinction', elapsedTicks:48, survivalTicks:24, days };
  const row = { schemaVersion:1, bunkerId:job.bunkerId, checkpoint:{kernelSave:job.kernelSave,stockId:job.stockId}, result };
  return { envelope, row };
}

test('Ed25519 exact canonical bytes bind the frozen job and full result', () => {
  const {publicKey, privateKey}=crypto.generateKeyPairSync('ed25519');
  const other=crypto.generateKeyPairSync('ed25519');
  const {envelope, row}=fixture();
  const signed=createBenchmarkReceipt({jobRecord:envelope, ledgerRow:row, privateKey, keyId:'fixture-key'});
  const payload=verifyBenchmarkReceipt(signed, publicKey);
  assert.equal(payload.bunkerId,'fixture-a');
  assert.equal(payload.result.survivalTicks,24);
  assert.equal(payload.result.finalStateHash,'b'.repeat(64));
  assert.throws(()=>verifyBenchmarkReceipt(signed,other.publicKey));
  assert.throws(()=>verifyBenchmarkReceipt(signed));
  const altered=structuredClone(signed); const decoded=JSON.parse(Buffer.from(altered.payload,'base64url').toString('utf8')); decoded.result.survivalTicks=0; altered.payload=Buffer.from(JSON.stringify(decoded)).toString('base64url');
  assert.throws(()=>verifyBenchmarkReceipt(altered,publicKey));
  const bad=structuredClone(row);bad.checkpoint.stockId='wrong';
  assert.throws(()=>createBenchmarkReceipt({jobRecord:envelope,ledgerRow:bad,privateKey,keyId:'fixture-key'}));
  const forged=structuredClone(envelope);forged.job.checkpointHash='a'.repeat(64);forged.digest=crypto.createHash('sha256').update(JSON.stringify(forged.job)).digest('hex');
  const matching=structuredClone(row);matching.result.checkpointHash=forged.job.checkpointHash;
  assert.throws(()=>createBenchmarkReceipt({jobRecord:forged,ledgerRow:matching,privateKey,keyId:'fixture-key'}));
});


test('strict encoding, untrusted keys and every signed claim reject tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const { envelope, row } = fixture();
  const signed = createBenchmarkReceipt({ jobRecord:envelope, ledgerRow:row, privateKey, keyId:'fixture-key' });
  assert.deepEqual(createBenchmarkReceipt({jobRecord:envelope,ledgerRow:row,privateKey,keyId:'fixture-key'}), signed);
  const payload = JSON.parse(Buffer.from(signed.payload,'base64url').toString('utf8'));
  const { canonicalJson } = require('../simulation/kernel');
  const changes = [
    p=>{p.bunkerId='fixture-b'}, p=>{p.ruleVersion='last100-survival-v2'},
    p=>{p.checkpointHash='a'.repeat(64)}, p=>{p.kernelSaveSha256='a'.repeat(64)},
    p=>{p.jobId='a'.repeat(64)}, p=>{p.result.finalStateHash='a'.repeat(64)},
    p=>{p.result.days[0].shortages.food=1}, p=>{p.keyId='other'},
    p=>{p.schema='unknown'}, p=>{p.algorithm='other'}, p=>{p.extra=true},
  ];
  for (const change of changes) {
    const copy=structuredClone(payload);change(copy);
    assert.throws(()=>verifyBenchmarkReceipt({...signed,payload:Buffer.from(canonicalJson(copy)).toString('base64url')},publicKey));
  }
  const text=Buffer.from(signed.payload,'base64url').toString('utf8');
  const signRaw = raw => ({ payload:Buffer.from(raw).toString('base64url'), signature:crypto.sign(null,Buffer.concat([Buffer.from('craftera:last100:benchmark-receipt:v1\0'),Buffer.from(raw)]),privateKey).toString('base64url') });
  assert.throws(()=>verifyBenchmarkReceipt(signRaw(' '+text),publicKey));
  const duplicate=text.replace('{','{"schema":"duplicate",');
  assert.throws(()=>verifyBenchmarkReceipt(signRaw(duplicate),publicKey));
  assert.throws(()=>verifyBenchmarkReceipt({...signed,signature:signed.signature+'='},publicKey));
  assert.throws(()=>verifyBenchmarkReceipt({...signed,publicKey:'attacker'},publicKey));
  assert.throws(()=>createBenchmarkReceipt({jobRecord:envelope,ledgerRow:row,privateKey,keyId:null}));
  const job = envelope.job;
  const reordered = { checkpointHash:job.checkpointHash, stockId:job.stockId, kernelSave:job.kernelSave, bunkerId:job.bunkerId, version:job.version, schemaVersion:job.schemaVersion };
  const reorderedRecord = { job:reordered, digest:crypto.createHash('sha256').update(JSON.stringify(reordered)).digest('hex') };
  assert.deepEqual(createBenchmarkReceipt({jobRecord:reorderedRecord,ledgerRow:row,privateKey,keyId:'fixture-key'}), signed);

});


test('offline verify command requires an external trusted key and emits only summary fields', (t) => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-receipt-cli-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  const other = crypto.generateKeyPairSync('ed25519');
  const {envelope, row} = fixture();
  const signed = createBenchmarkReceipt({jobRecord:envelope, ledgerRow:row, privateKey, keyId:'fixture-key'});
  const receiptPath=path.join(dir,'receipt.json'), keyPath=path.join(dir,'public.pem'), otherPath=path.join(dir,'other.pem');
  fs.writeFileSync(receiptPath,JSON.stringify(signed));
  fs.writeFileSync(keyPath,publicKey.export({type:'spki',format:'pem'}));
  fs.writeFileSync(otherPath,other.publicKey.export({type:'spki',format:'pem'}));
  const cli=path.resolve(__dirname,'../games/the-last-100/benchmark/verify-receipt.js');
  const run = (...args) => spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  const ok=run('--receipt',receiptPath,'--public-key',keyPath);
  assert.equal(ok.status,0,ok.stderr);
  const output=JSON.parse(ok.stdout);
  assert.deepEqual(Object.keys(output).sort(),['bunkerId','checkpointHash','finalStateHash','jobId','kernelSaveSha256','ruleVersion','survivalTicks'].sort());
  assert.equal(output.bunkerId,'fixture-a');
  assert.equal(output.survivalTicks,24);
  assert.ok(!ok.stdout.includes('PUBLIC KEY'));
  const wrong=run('--receipt',receiptPath,'--public-key',otherPath);
  assert.notEqual(wrong.status,0);
  assert.equal(wrong.stdout,'');
  const damaged={...signed,signature:signed.signature.slice(0,-1)+(signed.signature.endsWith('A')?'B':'A')};
  fs.writeFileSync(receiptPath,JSON.stringify(damaged));
  const invalid=run('--receipt',receiptPath,'--public-key',keyPath);
  assert.notEqual(invalid.status,0);
  assert.equal(invalid.stdout,'');
  assert.notEqual(run('--receipt',receiptPath).status,0);
});
