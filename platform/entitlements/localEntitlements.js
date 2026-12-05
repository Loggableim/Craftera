'use strict';

/**
 * Local speed-entitlement persistence for The Last 100.
 *
 * Stores only the offline unlock flags and the selected 1x/2x/5x choice.
 * There is no store IAP, price, receipt, or account here. This is the local
 * restore path that a future platform purchase layer can write into.
 */

const fs = require('node:fs');
const path = require('node:path');

const FORMAT = 1;
const DEFAULT_FILE = 'entitlements.json';
const SPEEDS = [1, 2, 5];

class EntitlementError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'EntitlementError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new EntitlementError(code, message, details);
}

function normalize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('invalid-entitlements', 'entitlements must be an object');
  }
  if (raw.format !== undefined && raw.format !== FORMAT) {
    fail('invalid-entitlements', 'entitlements format mismatch');
  }
  const selected = raw.selected === undefined ? 1 : raw.selected;
  if (!SPEEDS.includes(selected)) {
    fail('invalid-entitlements', 'selected must be 1, 2, or 5');
  }
  const unlocked5x = raw.unlocked5x === true;
  const unlocked2x = raw.unlocked2x === true || unlocked5x;
  if (selected === 2 && !unlocked2x) {
    fail('invalid-entitlements', 'selected 2x is locked');
  }
  if (selected === 5 && !unlocked5x) {
    fail('invalid-entitlements', 'selected 5x is locked');
  }
  return {
    format: FORMAT,
    selected,
    unlocked2x,
    unlocked5x,
  };
}

/**
 * @param {{dir: string, file?: string}} options
 */
function createLocalEntitlements(options) {
  const opts = options && typeof options === 'object' ? options : {};
  if (typeof opts.dir !== 'string' || opts.dir.trim() === '') {
    fail('invalid-options', 'dir is required');
  }
  const filePath = path.join(opts.dir, opts.file || DEFAULT_FILE);

  function read() {
    try {
      return normalize(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (err) {
      if (err instanceof EntitlementError) throw err;
      if (err && err.code === 'ENOENT') return normalize({});
      fail('invalid-entitlements', `cannot read entitlements: ${err.message}`);
    }
  }

  function write(state) {
    const next = normalize(state);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, filePath);
    return { ...next };
  }

  function unlock2x() {
    const current = read();
    return write({ ...current, unlocked2x: true });
  }

  function unlock5x() {
    const current = read();
    return write({ ...current, unlocked2x: true, unlocked5x: true });
  }

  function select(speed) {
    const current = read();
    return write({ ...current, selected: speed });
  }

  function clear() {
    const next = normalize({});
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    return { ...next };
  }

  return {
    FORMAT,
    filePath,
    read,
    write,
    unlock2x,
    unlock5x,
    select,
    clear,
  };
}

module.exports = {
  FORMAT,
  DEFAULT_FILE,
  SPEEDS,
  EntitlementError,
  createLocalEntitlements,
};
