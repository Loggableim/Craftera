'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SPRITES_ROOT = path.join(ROOT, 'runtime', 'assets', 'sprites');
const CHAR_ROOT = path.join(SPRITES_ROOT, 'characters');
const PERMISSIVE = /cc0|public domain|creative commons zero/i;

test('sprite library docs and license index exist', () => {
  assert.ok(fs.existsSync(path.join(SPRITES_ROOT, 'README.md')));
  assert.ok(fs.existsSync(path.join(CHAR_ROOT, 'CATALOG.md')));
  assert.ok(fs.existsSync(path.join(SPRITES_ROOT, 'LICENSE', 'CC0-1.0.txt')));
  assert.ok(fs.existsSync(path.join(SPRITES_ROOT, 'godot', 'sprite_library.gd')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'SPRITE_LIBRARY.md')));
  assert.ok(fs.existsSync(path.join(ROOT, 'tools', 'fetch-sprite-packs.ps1')));
});

test('shared character sprite packs have unique ids, SOURCE, meta, license, and pngs', () => {
  const packs = fs.readdirSync(CHAR_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  assert.ok(packs.length >= 3, `expected at least 3 packs, got ${packs.length}`);

  const required = [
    'kenney-toon',
    'rgsdev-square',
    'fry-hero',
  ];
  for (const id of required) {
    assert.ok(packs.includes(id), `missing required pack ${id}`);
  }

  const views = new Set();
  const ids = new Set();

  for (const pack of packs) {
    const dir = path.join(CHAR_ROOT, pack);
    assert.ok(fs.existsSync(path.join(dir, 'SOURCE.md')), `${pack} SOURCE.md`);
    assert.ok(fs.existsSync(path.join(dir, 'meta.json')), `${pack} meta.json`);
    assert.ok(fs.existsSync(path.join(dir, 'License.txt')), `${pack} License.txt`);

    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    assert.strictEqual(meta.id, pack, `${pack} meta.id mismatch`);
    assert.ok(typeof meta.style === 'string' && meta.style.length > 0, `${pack} style`);
    assert.ok(['side', 'top-down', 'iso'].includes(meta.view), `${pack} view`);
    assert.ok(PERMISSIVE.test(String(meta.license)), `${pack} license ${meta.license}`);
    assert.ok(Array.isArray(meta.animations) && meta.animations.length > 0, `${pack} animations`);
    assert.ok(!ids.has(meta.id), `duplicate id ${meta.id}`);
    ids.add(meta.id);
    views.add(meta.view);

    const licenseText = fs.readFileSync(path.join(dir, 'License.txt'), 'utf8');
    assert.ok(PERMISSIVE.test(licenseText), `${pack} License.txt not permissive`);

    const pngs = [];
    function walk(folder) {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.toLowerCase().endsWith('.png')) pngs.push(full);
      }
    }
    walk(dir);
    assert.ok(pngs.length >= 1, `${pack} needs at least one PNG`);
  }

  assert.ok(views.has('side'), 'need at least one side-view pack');
  assert.ok(views.has('top-down'), 'need at least one top-down pack');
});

test('godot sprite_library helper exposes pack enumeration APIs', () => {
  const gd = fs.readFileSync(
    path.join(SPRITES_ROOT, 'godot', 'sprite_library.gd'),
    'utf8',
  );
  assert.ok(gd.includes('class_name CrafteraSpriteLibrary'));
  assert.ok(gd.includes('pack_ids_from_dir'));
  assert.ok(gd.includes('build_sprite_frames_from_sheet'));
  assert.ok(gd.includes('try_build_from_pack'));
});
