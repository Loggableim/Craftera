'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { createProject } = require('../engine/project.js');
const { ProjectBuilder } = require('../runtime/godot/projectBuilder.js');
const assetDir = path.resolve(__dirname, '../studio/assets');

test('Studio-Katalog enthält wiederverwendbare PNGs mit Herkunft und Lizenz', async () => {
  const { packs } = JSON.parse(await fs.readFile(path.join(assetDir, 'catalog.json'), 'utf8'));
  assert.ok(packs.length >= 2);
  const names = new Set();
  for (const pack of packs) {
    assert.equal(pack.author, 'Kenney');
    assert.equal(pack.license, 'CC0-1.0');
    assert.match(await fs.readFile(path.join(assetDir, pack.notice), 'utf8'), /Creative Commons Zero/i);
    for (const { file } of pack.sprites) {
      assert.match(file, /^[a-z0-9-]+\/kenney_[a-zA-Z0-9_-]+\.png$/);
      assert.ok(!names.has(path.basename(file)));
      names.add(path.basename(file));
      const bytes = await fs.readFile(path.join(assetDir, file));
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    }
  }
});

test('Studio-Sprite wird einmal als Asset gespeichert und in Godot-Sprites übersetzt', async () => {
  const window = {};
  const studioSource = await fs.readFile(path.resolve(assetDir, '../studio.js'), 'utf8');
  vm.runInNewContext(studioSource, { window, crypto: require('node:crypto').webcrypto });
  const { packs } = JSON.parse(await fs.readFile(path.join(assetDir, 'catalog.json'), 'utf8'));
  const [pack] = packs;
  const [sprite] = pack.sprites;
  const bytes = await fs.readFile(path.join(assetDir, sprite.file));
  const project = createProject({ name: 'Sprite-Probe' });
  const data = bytes.toString('base64');
  const first = window.craftera.studio.placeLibrarySprite(project, pack, sprite, data);
  const second = window.craftera.studio.placeLibrarySprite(project, pack, sprite, data);
  assert.equal(project.scenes.length, 1);
  assert.equal(first.sceneId, project.scenes[0].sceneId);
  assert.notEqual(first.entityId, second.entityId);
  assert.notEqual(first.name, second.name);
  assert.notEqual(first.transform.x, second.transform.x);
  assert.equal(project.assets.length, 1);
  assert.equal(first.components[0].props.assetId, project.assets[0].assetId);
  assert.equal(second.components[0].props.assetId, project.assets[0].assetId);
  assert.equal(project.assets[0].license, 'CC0-1.0');
  assert.equal(project.assets[0].source, pack.source);

  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'craftera-studio-assets-'));
  const result = await new ProjectBuilder({ outputDir: out }).build(project);
  const scene = await fs.readFile(path.join(out, result.mainScene), 'utf8');
  assert.equal((scene.match(/type="Sprite2D"/g) || []).length, 2);
  assert.equal(scene.split(`png_asset_id = "${project.assets[0].assetId}"`).length, 3);
  assert.equal(scene.split(data).length, 2, 'PNG wird pro Szene nur einmal eingebettet');
  assert.deepEqual(await fs.readFile(path.join(out, result.assets[0])), bytes);
});
