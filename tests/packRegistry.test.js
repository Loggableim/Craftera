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

test('listPacks discovers Alpine Watch and Ridge Watch', () => {
  const packs = listPacks();
  const ids = packs.map((pack) => pack.id);
  assert.deepStrictEqual(ids, ['demo-alpine', 'demo-outpost']);
  assert.strictEqual(packs.length, 2);

  const alpine = packs[0];
  const demo = packs[1];
  assert.strictEqual(alpine.name, 'Alpine Watch');
  assert.strictEqual(demo.name, 'Ridge Watch');
  assert.strictEqual(alpine.contentDir, path.join(GAMES_DIR, 'demo-alpine', 'content'));
  assert.strictEqual(demo.contentDir, path.join(GAMES_DIR, 'demo-outpost', 'content'));
  assert.ok(fs.existsSync(alpine.manifestPath));
  assert.ok(fs.existsSync(demo.manifestPath));
});

test('getPack and loadManifest keep pack ids apart', () => {
  const alpine = getPack('demo-alpine');
  const demo = getPack('demo-outpost');

  assert.strictEqual(alpine.id, 'demo-alpine');
  assert.strictEqual(demo.id, 'demo-outpost');
  assert.notStrictEqual(alpine.id, demo.id);

  assert.strictEqual(alpine.playable, false);
  assert.strictEqual(demo.playable, false);
  assert.strictEqual(alpine.product, false);
  assert.strictEqual(demo.product, false);
  assert.strictEqual(alpine.smoke, true);
  assert.strictEqual(demo.smoke, true);
  assert.strictEqual(demo.purpose, 'smoke-scenario');
  assert.strictEqual(alpine.purpose, 'smoke-scenario');

  const alpineManifest = loadManifest('demo-alpine');
  const demoManifest = loadManifest('demo-outpost');
  assert.strictEqual(alpineManifest.id, 'demo-alpine');
  assert.strictEqual(demoManifest.id, 'demo-outpost');
  assert.strictEqual(alpineManifest.playable, false);
  assert.strictEqual(demoManifest.playable, false);
  assert.strictEqual(demoManifest.product, false);
  assert.strictEqual(demoManifest.purpose, 'smoke-scenario');
  assert.ok(!Object.hasOwn(demoManifest.modules, 'foundingCrew'));
  assert.ok(!Object.hasOwn(alpineManifest.modules, 'foundingCrew'));
});

test('unknown ids fail and the registry stays outside the kernel', () => {
  expectCode(() => getPack('missing-pack'), 'unknown-pack');
  expectCode(() => getPack('demo-outpost.slice-a'), 'unknown-pack');
  expectCode(() => loadManifest('demo-alpine.ridge-watch'), 'unknown-pack');
  expectCode(() => getPack(''), 'invalid-id');
  expectCode(() => getPack(null), 'invalid-id');

  const source = fs.readFileSync(
    path.join(ROOT, 'content-tools', 'packRegistry.js'),
    'utf8',
  );
  assert.doesNotMatch(source, /simulation\/kernel|the-last-100\/host|demo-outpost\/host|demo-alpine\/host/);
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'simulation', 'kernel', 'content')), false);
  const kernelIndex = path.join(ROOT, 'simulation', 'kernel', 'index.js');
  const kernelText = fs.readFileSync(kernelIndex, 'utf8');
  assert.doesNotMatch(kernelText, /packRegistry|content-tools/);
});
