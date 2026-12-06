// Synthetic ranking records exercise HTTP and Godot display; they are not game results.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createSidecarServer } = require('../host/sidecar');
const exec = promisify(execFile);
const hash = (value) => createHash('sha256').update(value).digest('hex');

function writeSyntheticResult(directory, id, survivalTicks, version) {
  const job = { schemaVersion: 1, bunkerId: id, stockId: 'fixture-stock', kernelSave: 'synthetic-fixture', checkpointHash: 'a'.repeat(64), version };
  const days = Array.from({ length: survivalTicks / 24 + 1 }, (_, index) => ({ residentsRemaining: index === survivalTicks / 24 ? 0 : 100 }));
  const result = { version, checkpointHash: job.checkpointHash, initialResidents: 100, finalStateHash: 'b'.repeat(64), days, elapsedTicks: days.length * 24, residentsRemaining: 0, reason: 'extinction', survivalTicks };
  const row = { schemaVersion: 1, bunkerId: id, checkpoint: { kernelSave: job.kernelSave, stockId: job.stockId }, result };
  const filename = hash(id) + '.json';
  fs.writeFileSync(path.join(directory, 'jobs', filename), JSON.stringify({ job, digest: hash(JSON.stringify(job)) }), { flag: 'wx' });
  fs.writeFileSync(path.join(directory, 'results', filename), JSON.stringify(row), { flag: 'wx' });
}

async function main() {
  const godot = process.argv[2] || process.env.GODOT_BIN;
  if (!godot) throw new Error('Provide the Godot console executable or GODOT_BIN.');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-synthetic-ranking-'));
  const checkpointPath = path.join(directory, 'run.json');
  const server = createSidecarServer({ checkpointPath, port: 0, writeLiveEvent: false });
  try {
    const queue = checkpointPath + '.benchmark';
    fs.mkdirSync(path.join(queue, 'jobs'), { recursive: true });
    fs.mkdirSync(path.join(queue, 'results'), { recursive: true });
    const ownId = server.session.snapshot().bunkerId;
    for (const [id, ticks, version] of [
      ['fixture-c', 48, 'last100-survival-v2'], ['fixture-b', 96, 'last100-survival-v2'],
      ['fixture-old', 120, 'last100-survival-v1'], [ownId, 96, 'last100-survival-v2'],
    ]) writeSyntheticResult(queue, id, ticks, version);
    const { url } = await server.listen();
    const snapshot = async () => { const r = await fetch(url + '/snapshot'); assert.equal(r.status, 200); return r.json(); };
    const before = await snapshot();
    const saved = fs.readFileSync(checkpointPath);
    const response = await fetch(url + '/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'benchmark-ranking' }) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.benchmarkRanking, { scope: 'local', version: 'last100-survival-v2', entries: [
      ...[ownId, 'fixture-b'].sort().map((bunkerId) => ({ rank: 1, bunkerId, survivalTicks: 96 })),
      { rank: 3, bunkerId: 'fixture-c', survivalTicks: 48 },
    ] });
    assert.equal(body.stateHash, before.stateHash);
    assert.equal(body.commandCount, before.commandCount);
    assert.ok(fs.readFileSync(checkpointPath).equals(saved));
    const { stdout, stderr } = await exec(godot, ['--headless', '--path', path.resolve(__dirname, '../godot'), '--script', 'res://tools/test_desktop_benchmark_multi_http.gd'], { env: { ...process.env, APPDATA: directory, LAST100_SIDECAR_URL: url }, timeout: 30000 });
    assert.match(stdout, /PASS synthetic fixtures: HTTP -> Godot/);
    assert.ok(fs.readFileSync(checkpointPath).equals(saved));
    const after = await snapshot();
    assert.equal(after.stateHash, before.stateHash);
    assert.equal(after.commandCount, before.commandCount);
    console.log(stdout.trim());
    if (stderr.trim()) console.log(stderr.trim());
    console.log('PASS synthetic ranking HTTP, unchanged checkpoint/hash/count; isolated artifacts:', directory);
  } finally { await server.close(); }
}
main().catch((error) => { console.error(error.stdout || '', error.stderr || '', error.stack); process.exitCode = 1; });
