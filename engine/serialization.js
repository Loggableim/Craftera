'use strict';

/**
 * Craftera Serialisierung (AP-4.6).
 *
 * `saveProject`/`loadProject` serialisieren ein GameProject exakt
 * reproduzierbar als `game.project.json` und laden es zurück.
 * Der Roundtrip (save → load) ist verlustfrei.
 */

const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');

const { FORMAT_VERSION } = require('./project.js');

// Dateiname des serialisierten Projekts.
const PROJECT_FILENAME = 'game.project.json';

// Migrationspfad: von einer älteren formatVersion auf die aktuelle.
// Jede Migration ist eine Funktion (project) => project.
const MIGRATIONS = {
  // Beispiel: 0 → 1 (noch keine echte Migration nötig, da v1 die erste ist).
};

/**
 * Prüft die formatVersion eines Projekts und wirft bei unbekannter Version.
 * @param {object} project - GameProject-Objekt.
 * @throws {Error} Wenn die Version nicht unterstützt wird.
 */
function assertSupportedVersion(project) {
  const version = project && project.formatVersion;
  if (version === undefined) {
    throw new Error('Projekt hat keine formatVersion');
  }
  if (version > FORMAT_VERSION) {
    throw new Error(`Projekt-Format v${version} ist neuer als unterstützt (v${FORMAT_VERSION})`);
  }
  if (version < 1) {
    throw new Error(`Projekt-Format v${version} ist unbekannt`);
  }
}

/**
 * Migriert ein Projekt von einer älteren formatVersion auf die aktuelle.
 * @param {object} project - GameProject-Objekt.
 * @returns {object} Migriertes Projekt.
 */
function migrateProject(project) {
  let current = project;
  while (current.formatVersion < FORMAT_VERSION) {
    const migration = MIGRATIONS[current.formatVersion];
    if (!migration) {
      throw new Error(`Keine Migration von v${current.formatVersion} nach v${FORMAT_VERSION} definiert`);
    }
    current = migration(current);
  }
  return current;
}

/**
 * Serialisiert ein GameProject zu einem JSON-String (exakt reproduzierbar).
 * @param {object} project - GameProject-Objekt.
 * @returns {string} JSON-String.
 */
function serializeProject(project) {
  return JSON.stringify(project, null, 2);
}

/**
 * Deserialisiert einen JSON-String zu einem GameProject.
 * @param {string} json - JSON-String.
 * @returns {object} GameProject-Objekt.
 */
function deserializeProject(json) {
  return JSON.parse(json);
}

const PROJECT_LOCK_TIMEOUT_MS = 1500;
const PROJECT_LOCK_RETRY_MS = 25;

async function acquireProjectLock(lockDir) {
  const deadline = performance.now() + PROJECT_LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      await fs.mkdir(lockDir);
      return;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      if (performance.now() >= deadline) {
        const error = new Error('Projektsperre aktiv (game.project.json.lock). Versuche es erneut oder prüfe den schreibenden Prozess.');
        error.code = 'PROJECT_LOCKED';
        throw error;
      }
    }
    await delay(PROJECT_LOCK_RETRY_MS);
  }
}

async function releaseProjectLock(lockDir, owner) {
  try {
    await fs.unlink(owner);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }

  // rmdir preserves the directory if a foreign owner marker is present.
  try {
    await fs.rmdir(lockDir);
  } catch (err) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(err.code)) throw err;
  }
}

async function withProjectWriteLock(dir, write) {
  await fs.mkdir(dir, { recursive: true });
  const lockDir = path.join(dir, PROJECT_FILENAME + '.lock');
  await acquireProjectLock(lockDir);
  const owner = path.join(lockDir, process.pid + '-' + randomUUID() + '.owner');
  // A process that cannot create its marker leaves the reservation for inspection.
  await fs.writeFile(owner, '', { flag: 'wx' });
  try {
    return await write();
  } finally {
    await releaseProjectLock(lockDir, owner);
  }
}

async function replaceProjectFile(dir, project) {
  const filePath = path.join(dir, PROJECT_FILENAME);
  const tmpPath = filePath + '.' + randomUUID() + '.tmp';
  const file = await fs.open(tmpPath, 'wx');
  let replaced = false;
  try {
    try {
      await file.writeFile(serializeProject(project), 'utf8');
    } finally {
      await file.close();
    }
    await fs.rename(tmpPath, filePath);
    replaced = true;
    return filePath;
  } finally {
    if (!replaced) await fs.unlink(tmpPath).catch(() => {});
  }
}

/** Speichert ein GameProject mit exklusivem Zugriff auf sein Projektverzeichnis. */
function saveProject(dir, project) {
  return withProjectWriteLock(dir, () => replaceProjectFile(dir, project));
}

/** Prüft den gespeicherten Stand und ersetzt ihn unter derselben Sperre, falls erlaubt. */
function saveProjectIf(dir, project, check) {
  return withProjectWriteLock(dir, async () => {
    const decision = check(await loadProject(dir));
    if (decision.write) await replaceProjectFile(dir, project);
    return decision;
  });
}

/**
 * Lädt ein GameProject aus `game.project.json` in einem Verzeichnis.
 * Prüft die formatVersion und migriert ältere Versionen (AP-4.7).
 * @param {string} dir - Quellverzeichnis.
 * @returns {object|null} GameProject oder null, wenn nicht vorhanden.
 */
async function loadProject(dir) {
  const filePath = path.join(dir, PROJECT_FILENAME);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const project = deserializeProject(raw);
    assertSupportedVersion(project);
    return migrateProject(project);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

module.exports = {
  serializeProject, deserializeProject, saveProject, saveProjectIf, loadProject, PROJECT_FILENAME,
  assertSupportedVersion, migrateProject, MIGRATIONS,
};
