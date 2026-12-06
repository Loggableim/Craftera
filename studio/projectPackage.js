'use strict';

(function () {
  const projectPath = 'game/game.project.json';

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function indexFiles(files) {
    const entries = new Map();
    let root;
    for (const file of files) {
      const [folder, ...parts] = String(file.webkitRelativePath || '').split('/');
      check(folder && parts.length && parts.every((part) => part && part !== '.' && part !== '..' && !part.includes('\\')),
        'Wähle einen gültigen Paketordner.');
      root ??= folder;
      check(folder === root, 'Wähle genau einen Paketordner.');
      const path = parts.join('/');
      check(!entries.has(path), `${path} ist mehrfach im Paket enthalten.`);
      entries.set(path, file);
    }
    check(entries.size, 'Wähle einen Paketordner mit Projektdateien.');
    return entries;
  }

  async function readJson(files, path) {
    const file = files.get(path);
    check(file, `${path} fehlt im Paket.`);
    const text = await file.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`${path} enthält ungültiges JSON.`);
    }
    check(isRecord(data), `${path} benötigt ein JSON-Objekt.`);
    return data;
  }

  function collectIds(items, key) {
    const ids = new Set();
    for (const item of items) {
      const id = item?.[key];
      check(isRecord(item) && typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id) && !ids.has(id),
        `Ungültiger oder mehrfacher ${key}-Eintrag im Projekt.`);
      ids.add(id);
    }
    return ids;
  }

  function validateProject(project, manifest) {
    // Version 1 entspricht FORMAT_VERSION in engine/project.js.
    check(project.formatVersion === 1, 'Dieses Projektformat wird nicht unterstützt.');
    check(typeof project.projectId === 'string' && project.projectId && typeof project.name === 'string',
      'Das Paket enthält kein gültiges GameProject.');
    check(['scenes', 'entities', 'components', 'assets'].every((key) => Array.isArray(project[key])),
      'Das Projekt benötigt Listen für Szenen, Entities, Komponenten und Assets.');
    check(
      manifest.formatVersion === project.formatVersion && ['projectId', 'experienceId'].every((key) =>
        manifest[key] === undefined || manifest[key] === project[key]),
      'Manifest und Projekt stimmen nicht überein.'
    );
    const scenes = collectIds(project.scenes, 'sceneId');
    const assets = collectIds(project.assets, 'assetId');
    collectIds(project.entities, 'entityId');
    for (const asset of project.assets) {
      check(typeof asset.name === 'string' && asset.name.trim() && !/^\.{1,2}$/.test(asset.name),
        `Asset ${asset.assetId} benötigt einen Dateinamen.`);
      if (asset.data !== undefined) {
        check(typeof asset.data === 'string' && asset.data.length % 4 === 0 && /^[a-zA-Z0-9+/]*={0,2}$/.test(asset.data),
          `Asset ${asset.assetId} enthält ungültige Bild- oder Dateidaten.`);
      }
    }
    for (const entity of project.entities) {
      check(entity.sceneId === undefined || entity.sceneId === '' || scenes.has(entity.sceneId),
        `Die Szene für ${entity.entityId} fehlt.`);
      check(entity.name === undefined || typeof entity.name === 'string', `Entity ${entity.entityId} hat einen ungültigen Namen.`);
      check(entity.transform === undefined || (isRecord(entity.transform) &&
        ['x', 'y', 'scale', 'rotation'].every((key) => entity.transform[key] === undefined || Number.isFinite(entity.transform[key]))),
        `Entity ${entity.entityId} hat einen ungültigen Transform.`);
      check(entity.components === undefined || Array.isArray(entity.components),
        `Entity ${entity.entityId} hat eine ungültige Komponentenliste.`);
      for (const component of entity.components || []) {
        check(isRecord(component) && typeof component.type === 'string' && component.type &&
          (component.props === undefined || isRecord(component.props)), `Ungültige Komponente in ${entity.entityId}.`);
        const assetId = component.props?.assetId;
        if (component.type.toLowerCase() === 'sprite' && assetId !== undefined) {
          check(assets.has(assetId), `Sprite-Asset ${assetId} fehlt im Projekt.`);
        }
      }
    }
  }

  async function readProjectPackage(files, subtle = globalThis.crypto?.subtle) {
    const entries = indexFiles(files);
    const manifest = await readJson(entries, 'manifest.json');
    // Ältere lokale Exporte haben noch kein packageFormatVersion-Feld.
    check(manifest.packageFormatVersion === undefined || manifest.packageFormatVersion === 1,
      'Dieses Paketformat wird nicht unterstützt.');
    if (manifest.assets !== undefined) {
      check(Array.isArray(manifest.assets), 'Das Manifest enthält eine ungültige Asset-Liste.');
      for (const asset of manifest.assets) {
        check(typeof asset === 'string' && entries.has(`assets/${asset}`), 'Im Paket fehlt ein Asset aus dem Manifest.');
      }
    }
    const integrity = await readJson(entries, 'integrity.json');
    check(isRecord(integrity.hashes), 'integrity.json enthält keine gültige Prüfsummenliste.');
    for (const [path, hash] of Object.entries(integrity.hashes)) {
      const file = entries.get(path);
      check(file && typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash),
        `Die Prüfsumme für ${path} ist ungültig oder die Datei fehlt.`);
      check(subtle, 'Die Prüfsummen sind nur in einem sicheren Browser-Kontext verfügbar.');
      const digest = new Uint8Array(await subtle.digest('SHA-256', await file.arrayBuffer()));
      const actual = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
      check(actual === hash.toLowerCase(), `Die Prüfsumme für ${path} stimmt nicht überein.`);
    }
    const project = await readJson(entries, projectPath);
    validateProject(project, manifest);
    return project;
  }

  if (typeof module !== 'undefined') {
    module.exports = { readProjectPackage };
  } else {
    window.craftera = window.craftera || {};
    window.craftera.readProjectPackage = readProjectPackage;
  }
})();
