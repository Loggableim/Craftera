'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function allocateBunkerId() {
  return randomUUID();
}

function isBunkerId(value) {
  return typeof value === 'string' && value.length === 36 && UUID_V4.test(value);
}

function readBinding(filename) {
  let contents;
  try {
    contents = fs.readFileSync(filename, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const bunkerId = contents.slice(0, -1);
  if (!contents.endsWith('\n') || !isBunkerId(bunkerId)) {
    throw Object.assign(new Error('The saved legacy bunker identity is invalid.'), {
      code: 'invalid-legacy-bunker-id',
    });
  }
  return bunkerId;
}

function publishBinding(filename, bunkerId) {
  const parent = path.dirname(filename);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const staged = filename + '.' + randomUUID() + '.tmp';
  const descriptor = fs.openSync(staged, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(descriptor, bunkerId + '\n');
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    try {
      // The first complete file wins even if two processes migrate concurrently.
      fs.linkSync(staged, filename);
    } catch (error) {
      if (error.code === 'EEXIST') return;
      throw error;
    }
    if (process.platform !== 'win32') {
      const directory = fs.openSync(parent, 'r');
      try {
        fs.fsyncSync(directory);
      } finally {
        fs.closeSync(directory);
      }
    }
  } finally {
    fs.unlinkSync(staged);
  }
}

/**
 * Resolve an ID for an older checkpoint that carries no bunker identity.
 * Pass the active checkpoint's path for the whole family, including named
 * slots. Keep the binding beside the family's active file across world resets.
 * The checkpoint directory must support hard links.
 */
function getOrCreateLegacyBunkerId(checkpointPath) {
  if (typeof checkpointPath !== 'string' || !checkpointPath.trim()) {
    throw new TypeError('An active sidecar checkpoint path is required.');
  }
  const filename = path.resolve(checkpointPath) + '.legacy-bunker-id';
  const existing = readBinding(filename);
  if (existing) return existing;
  publishBinding(filename, allocateBunkerId());
  return readBinding(filename);
}

module.exports = { allocateBunkerId, getOrCreateLegacyBunkerId, isBunkerId };
