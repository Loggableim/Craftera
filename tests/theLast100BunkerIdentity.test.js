'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const identityModule = require.resolve('../games/the-last-100/host/sidecar/bunkerIdentity');
const { allocateBunkerId, getOrCreateLegacyBunkerId, isBunkerId } = require(identityModule);
const exec = promisify(execFile);

function family(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-identity-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'profiles', 'active.json');
}

test('legacy identity survives an active checkpoint replacement and a separate process', async (t) => {
  const checkpoint = family(t);
  const legacyId = getOrCreateLegacyBunkerId(checkpoint);
  const nextId = allocateBunkerId();
  assert.ok(isBunkerId(legacyId));
  assert.ok(isBunkerId(nextId));
  assert.notEqual(nextId, legacyId);
  fs.writeFileSync(checkpoint, JSON.stringify({ bunkerId: nextId }));

  const { stdout } = await exec(process.execPath, ['-e',
    'process.stdout.write(require(process.argv[1]).getOrCreateLegacyBunkerId(process.argv[2]))',
    identityModule, checkpoint,
  ]);
  assert.equal(stdout, legacyId);
  assert.notEqual(getOrCreateLegacyBunkerId(path.join(path.dirname(checkpoint), 'another.json')), legacyId);
});

test('first allocation across concurrent processes fixes one legacy binding', async (t) => {
  const checkpoint = family(t);
  const child = () => exec(process.execPath, ['-e',
    'process.stdout.write(require(process.argv[1]).getOrCreateLegacyBunkerId(process.argv[2]))',
    identityModule, checkpoint,
  ]);
  const [first, second] = await Promise.all([child(), child()]);
  assert.ok(isBunkerId(first.stdout));
  assert.equal(first.stdout, second.stdout);
  assert.equal(getOrCreateLegacyBunkerId(checkpoint), first.stdout);
});

test('malformed legacy binding fails closed and leaves the original bytes', (t) => {
  const checkpoint = family(t);
  const binding = checkpoint + '.legacy-bunker-id';
  fs.mkdirSync(path.dirname(binding), { recursive: true });
  const corrupt = Buffer.from('not-an-id\n');
  fs.writeFileSync(binding, corrupt);
  assert.throws(() => getOrCreateLegacyBunkerId(checkpoint), { code: 'invalid-legacy-bunker-id' });
  assert.deepEqual(fs.readFileSync(binding), corrupt);
  assert.equal(isBunkerId(undefined), false);
  assert.equal(isBunkerId('bunker-1'), false);
});
