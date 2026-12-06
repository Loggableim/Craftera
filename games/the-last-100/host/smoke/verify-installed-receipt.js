// Read-only consumer proof; no installation, signing keys on disk, or worker.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Module = require('node:module');
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const TARBALL_SHA256 = '0c41cbe1133797d2525a8e8a39cbffe72132fcb06a5a15af811fc896f7712ccd';

function main([stage, tarball, queue, bunkerId]) {
  if (!stage || !tarball || !queue || !bunkerId || arguments[0].length !== 4) {
    throw new Error('Usage: node verify-installed-receipt.js STAGE VERIFIED_TGZ BENCHMARK_QUEUE BUNKER_ID');
  }
  stage = path.resolve(stage);
  const archive = fs.readFileSync(tarball);
  assert.equal(hash(archive), TARBALL_SHA256, 'Unexpected kernel tarball');
  const installed = path.join(stage, 'node_modules', '@craftera', 'simulation');
  const tar = zlib.gunzipSync(archive);
  let offset = 0, compared = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const size = parseInt(header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim() || '0', 8);
    const kind = String.fromCharCode(header[156] || 48);
    offset += 512;
    if (kind === '0' && name.startsWith('package/')) {
      const relative = name.slice(8);
      assert.ok(fs.readFileSync(path.join(installed, ...relative.split('/'))).equals(tar.subarray(offset, offset + size)), `Installed file differs: ${relative}`);
      compared += 1;
    }
    offset += Math.ceil(size / 512) * 512;
  }
  assert.ok(compared > 0, 'No installed tarball files compared');
  assert.equal(JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8')).version, '0.2.3');
  const rewrite = (source) => source.replace(/require\('(?:\.\.\/)+simulation\/(kernel(?:\/ids|\/persistence)?|contract(?:\.js)?|harness)'\)/g, (_, name) =>
    `require('@craftera/simulation/${name === 'contract.js' ? 'contract' : name === 'harness' ? 'harness/liveReport' : name}')`);
  const game = path.resolve(__dirname, '../..');
  for (const relative of ['benchmark/index.js', 'host/dayCycle.js', 'host/calendar.js']) {
    assert.equal(fs.readFileSync(path.join(stage, 'game', relative), 'utf8'), rewrite(fs.readFileSync(path.join(game, relative), 'utf8')), `Staged dependency differs: ${relative}`);
  }
  const source = fs.readFileSync(path.join(game, 'benchmark', 'receipt.js'), 'utf8');
  const virtual = path.join(stage, 'game', 'benchmark', 'receipt-consumer-virtual.js');
  const consumer = new Module(virtual, module);
  consumer.filename = virtual;
  consumer.paths = Module._nodeModulePaths(path.dirname(virtual));
  consumer._compile(rewrite(source), virtual);
  const request = Module.createRequire(virtual);
  const kernel = request('@craftera/simulation/kernel');
  assert.equal(typeof kernel.canonicalJson, 'function');
  assert.equal(typeof kernel.loadKernel, 'function');
  assert.ok(request.resolve('@craftera/simulation/kernel').startsWith(installed + path.sep));
  const recordName = hash(Buffer.from(bunkerId, 'utf8')) + '.json';
  const recordPaths = ['jobs', 'results'].map((part) => path.join(queue, part, recordName));
  const originals = recordPaths.map((file) => fs.readFileSync(file));
  const keys = crypto.generateKeyPairSync('ed25519'); // Test-only, in memory.
  const wrong = crypto.generateKeyPairSync('ed25519');
  const signed = consumer.exports.createBenchmarkReceipt({ jobRecord: JSON.parse(originals[0]), ledgerRow: JSON.parse(originals[1]), privateKey: keys.privateKey, keyId: 'consumer-test' });
  const result = consumer.exports.verifyBenchmarkReceipt(signed, keys.publicKey);
  assert.equal(result.bunkerId, bunkerId);
  assert.throws(() => consumer.exports.verifyBenchmarkReceipt(signed, wrong.publicKey));
  const altered = { ...signed, signature: signed.signature.slice(0, -1) + (signed.signature.endsWith('A') ? 'B' : 'A') };
  assert.throws(() => consumer.exports.verifyBenchmarkReceipt(altered, keys.publicKey));
  recordPaths.forEach((file, i) => assert.ok(fs.readFileSync(file).equals(originals[i]), 'Worker evidence changed'));
  console.log(JSON.stringify({ pass: true, packageVersion: '0.2.3', tarballSha256: hash(archive), filesCompared: compared,
    kernelPublicPath: request.resolve('@craftera/simulation/kernel'), receiptSourceSha256: hash(Buffer.from(source)),
    rewrittenReceiptSha256: hash(Buffer.from(rewrite(source))), bunkerId: result.bunkerId, ruleVersion: result.ruleVersion,
    survivalTicks: result.result.survivalTicks, checkpointHash: result.checkpointHash, finalStateHash: result.result.finalStateHash,
    jobId: result.jobId, wrongKeyRejected: true, tamperingRejected: true, workerEvidenceUnchanged: true }, null, 2));
}
try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
