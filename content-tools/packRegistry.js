'use strict';

/**
 * Discovers versioned content packs under games/<id>/content/manifest.json.
 * Hosts call this. The kernel does not. This module does not tick a world
 * or import scenario hosts.
 */

const fs = require('node:fs');
const path = require('node:path');

const GAMES_DIR = path.resolve(__dirname, '..', 'games');

class ContentPackError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ContentPackError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new ContentPackError(code, message);
}

function assertPackId(id) {
  if (typeof id !== 'string' || id.trim() === '') {
    fail('invalid-id', 'pack id must be a non-empty string');
  }
}

function readManifestFile(manifestPath) {
  let text;
  try {
    text = fs.readFileSync(manifestPath, 'utf8');
  } catch (err) {
    fail('missing-manifest', `cannot read ${manifestPath}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (err) {
    fail('invalid-manifest', `${manifestPath} is not JSON`);
  }
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    fail('invalid-manifest', `${manifestPath} must be a JSON object`);
  }
  if (typeof manifest.id !== 'string' || manifest.id.trim() === '') {
    fail('invalid-manifest', `${manifestPath} missing id`);
  }
  return manifest;
}

function summarize(manifest, contentDir, manifestPath) {
  const product = manifest.product === true;
  const smoke = manifest.purpose === 'smoke-scenario';
  return {
    id: manifest.id,
    name: typeof manifest.name === 'string' ? manifest.name : manifest.id,
    packVersion: typeof manifest.packVersion === 'string' ? manifest.packVersion : null,
    playable: manifest.playable === true,
    product,
    smoke,
    purpose: typeof manifest.purpose === 'string' ? manifest.purpose : null,
    contentDir,
    manifestPath,
  };
}

function discover() {
  if (!fs.existsSync(GAMES_DIR)) return [];
  const entries = fs.readdirSync(GAMES_DIR, { withFileTypes: true });
  const packs = [];
  const seen = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry.isDirectory()) continue;
    const contentDir = path.join(GAMES_DIR, entry.name, 'content');
    const manifestPath = path.join(contentDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = readManifestFile(manifestPath);
    if (seen.has(manifest.id)) {
      fail('duplicate-id', `duplicate pack id "${manifest.id}"`);
    }
    seen.add(manifest.id);
    packs.push(summarize(manifest, contentDir, manifestPath));
  }
  packs.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return packs;
}

/**
 * @returns {{id: string, name: string, packVersion: string|null, playable: boolean, product: boolean, smoke: boolean, purpose: string|null, contentDir: string, manifestPath: string}[]}
 */
function listPacks() {
  return discover();
}

/**
 * @param {string} id
 */
function getPack(id) {
  assertPackId(id);
  const packs = discover();
  for (let i = 0; i < packs.length; i += 1) {
    if (packs[i].id === id) return packs[i];
  }
  fail('unknown-pack', `unknown pack "${id}"`);
}

/**
 * @param {string} id
 * @returns {object}
 */
function loadManifest(id) {
  const pack = getPack(id);
  return readManifestFile(pack.manifestPath);
}

module.exports = {
  ContentPackError,
  GAMES_DIR,
  listPacks,
  getPack,
  loadManifest,
};
