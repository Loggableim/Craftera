'use strict';

/**
 * Filesystem registry for games/<id>/content packs.
 * Does not tick a world or claim a second product.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ContentPackError,
  GAMES_DIR,
  listPacks,
  getPack,
  loadManifest,
} = require('../content-tools/packRegistry.js');

const ROOT = path.resolve(__dirname, '..');

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof ContentPackError);
    assert.strictEqual(err.code, code);
    return true;
  });
}

test('listPacks discovers Last 100 and Ridge Watch', () => {
  const packs = listPacks();
  const ids = packs.map((pack) => pack.id);
  assert.deepStrictEqual(ids, ['demo-outpost', 'the-last-100']);
  assert.strictEqual(packs.length, 2);

  const demo = packs[0];
  const last = packs[1];
  assert.strictEqual(demo.name, 'Ridge Watch');
  assert.strictEqual(last.name, 'The Last 100');
  assert.strictEqual(demo.contentDir, path.join(GAMES_DIR, 'demo-outpost', 'content'));
  assert.strictEqual(last.contentDir, path.join(GAMES_DIR, 'the-last-100', 'content'));
  assert.ok(fs.existsSync(demo.manifestPath));
  assert.ok(fs.existsSync(last.manifestPath));
});

test('getPack and loadManifest keep product and smoke flags apart', () => {
  const last = getPack('the-last-100');
  const demo = getPack('demo-outpost');

  assert.strictEqual(last.id, 'the-last-100');
  assert.strictEqual(demo.id, 'demo-outpost');
  assert.notStrictEqual(last.id, demo.id);

  assert.strictEqual(last.playable, false);
  assert.strictEqual(demo.playable, false);
  assert.strictEqual(last.product, false);
  assert.strictEqual(demo.product, false);
  assert.strictEqual(last.smoke, false);
  assert.strictEqual(demo.smoke, true);
  assert.strictEqual(demo.purpose, 'smoke-scenario');
  assert.strictEqual(last.purpose, null);

  const lastManifest = loadManifest('the-last-100');
  const demoManifest = loadManifest('demo-outpost');
  assert.strictEqual(lastManifest.id, 'the-last-100');
  assert.strictEqual(demoManifest.id, 'demo-outpost');
  assert.strictEqual(lastManifest.playable, false);
  assert.strictEqual(demoManifest.playable, false);
  assert.strictEqual(demoManifest.product, false);
  assert.strictEqual(Object.hasOwn(lastManifest, 'product'), false);
  assert.strictEqual(demoManifest.purpose, 'smoke-scenario');
  assert.ok(!Object.hasOwn(lastManifest, 'purpose'));
  assert.ok(Object.hasOwn(lastManifest.modules, 'foundingCrew'));
  assert.ok(!Object.hasOwn(demoManifest.modules, 'foundingCrew'));
});

test('unknown ids fail and the registry stays outside the kernel', () => {
  expectCode(() => getPack('missing-pack'), 'unknown-pack');
  expectCode(() => loadManifest('the-last-100.slice-a'), 'unknown-pack');
  expectCode(() => getPack(''), 'invalid-id');
  expectCode(() => getPack(null), 'invalid-id');

  const source = fs.readFileSync(
    path.join(ROOT, 'content-tools', 'packRegistry.js'),
    'utf8',
  );
  assert.doesNotMatch(source, /simulation\/kernel|the-last-100\/host|demo-outpost\/host/);
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'simulation', 'kernel', 'content')), false);
  const kernelIndex = path.join(ROOT, 'simulation', 'kernel', 'index.js');
  const kernelText = fs.readFileSync(kernelIndex, 'utf8');
  assert.doesNotMatch(kernelText, /packRegistry|content-tools/);
});
