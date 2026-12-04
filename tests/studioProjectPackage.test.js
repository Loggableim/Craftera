'use strict';

const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createProject } = require('../engine/project.js');
const { createScene } = require('../engine/scene.js');
const { buildPackage } = require('../platform/package/packageBuilder.js');
const { readProjectPackage } = require('../studio/projectPackage.js');

function packageFile(name, data) {
  const file = new Blob([data]);
  file.webkitRelativePath = `package_probe/${name}`;
  return file;
}

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'craftera-package-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const project = createProject({ experienceId: 'exp_source', name: 'Probe' });
  project.scenes.push(createScene({ name: 'Main' }));
  const pack = await buildPackage(project, directory);
  const entries = new Map(await Promise.all(
    ['manifest.json', 'integrity.json', 'game/game.project.json'].map(async (name) =>
      [name, await fs.readFile(path.join(pack, name))])
  ));
  const files = () => [...entries].map(([name, data]) => packageFile(name, data));
  return { project, entries, files };
}

test('Studio liest ein Paket des lokalen PackageBuilders', async (t) => {
  const { project, files } = await fixture(t);
  assert.deepEqual(await readProjectPackage(files()), project);
});

test('Studio weist leere, beschädigte und unvollständige Pakete ab', async (t) => {
  const { entries, files } = await fixture(t);
  await assert.rejects(readProjectPackage([]), /Paketordner/);
  await assert.rejects(readProjectPackage([...files(), ...files()]), /mehrfach/);
  const projectFile = entries.get('game/game.project.json');
  entries.delete('game/game.project.json');
  await assert.rejects(readProjectPackage(files()), /game\/game\.project\.json fehlt/);
  entries.set('game/game.project.json', '{');
  await assert.rejects(readProjectPackage(files()), /JSON/);
  entries.set('game/game.project.json', projectFile);
  const manifest = JSON.parse(entries.get('manifest.json'));
  entries.set('manifest.json', JSON.stringify({ ...manifest, projectId: 'proj_other' }));
  await assert.rejects(readProjectPackage(files()), /stimmen nicht überein/);
  entries.set('manifest.json', '{}');
  await assert.rejects(readProjectPackage(files()), /stimmen nicht überein/);
});

test('Studio lehnt inkompatible Projekte und fehlende Sprite-Assets ab', async (t) => {
  const { project, entries, files } = await fixture(t);
  const projectPath = 'game/game.project.json';
  entries.set(projectPath, JSON.stringify({ ...project, formatVersion: 999 }));
  await assert.rejects(readProjectPackage(files()), /Projektformat/);
  project.entities.push({
    entityId: 'ent_probe',
    sceneId: project.scenes[0].sceneId,
    components: [{ type: 'Sprite', props: { assetId: 'asset_missing' } }],
  });
  entries.set(projectPath, JSON.stringify(project));
  await assert.rejects(readProjectPackage(files()), /asset_missing/);
});

test('Studio prüft vorhandene Inhalts-Hashes gegen die ausgewählten Dateien', async (t) => {
  const { project, entries, files } = await fixture(t);
  const projectPath = 'game/game.project.json';
  const hash = createHash('sha256').update(entries.get(projectPath)).digest('hex');
  entries.set('integrity.json', JSON.stringify({ hashes: { [projectPath]: hash } }));
  assert.deepEqual(await readProjectPackage(files(), webcrypto.subtle), project);
  entries.set(projectPath, JSON.stringify({ ...project, name: 'Verändert' }));
  await assert.rejects(readProjectPackage(files(), webcrypto.subtle), /Prüfsumme/);
});

test('Studio lehnt Teilpakete mit fehlenden Manifest-Assets oder Prüfsummendateien ab', async (t) => {
  const { entries, files } = await fixture(t);
  const manifest = JSON.parse(entries.get('manifest.json'));
  entries.set('manifest.json', JSON.stringify({ ...manifest, assets: ['missing.png'] }));
  await assert.rejects(readProjectPackage(files()), /fehlt ein Asset/);
  entries.set('manifest.json', JSON.stringify(manifest));
  entries.set('integrity.json', JSON.stringify({ hashes: { 'assets/missing.png': '0'.repeat(64) } }));
  await assert.rejects(readProjectPackage(files(), webcrypto.subtle), /Datei fehlt/);
});
