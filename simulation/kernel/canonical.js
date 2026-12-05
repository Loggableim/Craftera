'use strict';

const { fail } = require('./errors');

/** Nested command data and world state stay well below this. */
const MAX_DEPTH = 64;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function compareKeys(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function assertWellFormedString(text, path) {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        fail('invalid-value', `${path} has an unpaired surrogate`);
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      fail('invalid-value', `${path} has an unpaired surrogate`);
    }
  }
}

function assertDataProperties(value, path) {
  if (Object.getOwnPropertySymbols(value).length > 0) {
    fail('invalid-value', `${path} has a symbol key`);
  }
  const names = Object.getOwnPropertyNames(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i];
      if (name === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(name) || Number(name) >= value.length) {
        fail('invalid-value', `${path} has a non-index property`);
      }
      assertEnumerableData(value, name, `${path}[${name}]`);
    }
    return;
  }
  for (let i = 0; i < names.length; i += 1) {
    assertEnumerableData(value, names[i], `${path}.${names[i]}`);
  }
}

function assertEnumerableData(value, name, path) {
  const desc = Object.getOwnPropertyDescriptor(value, name);
  if (!desc || !desc.enumerable || desc.get || desc.set || !Object.hasOwn(desc, 'value')) {
    fail('invalid-value', `${path} is not a plain data field`);
  }
}

/**
 * Canonical JSON: sorted object keys, significant array order, no whitespace.
 * Rejects undefined, functions, non-finite numbers, -0, host objects, holes,
 * and other values that JSON would silently change.
 * @param {unknown} value
 * @returns {string}
 */
function canonicalJson(value) {
  return stringify(value, '$', 0);
}

function stringify(value, path, depth) {
  if (depth > MAX_DEPTH) {
    fail('invalid-value', `${path} exceeds the maximum nesting depth`);
  }
  if (value === null) return 'null';

  const type = typeof value;
  if (type === 'string') {
    assertWellFormedString(value, path);
    return JSON.stringify(value);
  }
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      fail('invalid-value', `${path} must be a finite number other than -0`);
    }
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
      fail('invalid-value', `${path} integer is outside the safe range`);
    }
    return JSON.stringify(value);
  }
  if (type !== 'object') {
    fail('invalid-value', `${path} is not JSON data`);
  }
  if (Array.isArray(value)) {
    assertDataProperties(value, path);
    for (let i = 0; i < value.length; i += 1) {
      if (!Object.hasOwn(value, i)) {
        fail('invalid-value', `${path}[${i}] is an empty slot`);
      }
    }
    const parts = [];
    for (let i = 0; i < value.length; i += 1) {
      parts.push(stringify(value[i], `${path}[${i}]`, depth + 1));
    }
    return `[${parts.join(',')}]`;
  }
  if (!isPlainObject(value)) {
    fail('invalid-value', `${path} must be a plain object`);
  }
  assertDataProperties(value, path);
  const keys = Object.keys(value).sort(compareKeys);
  const parts = [];
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const child = value[key];
    if (child === undefined) {
      fail('invalid-value', `${path}.${key} must not be undefined`);
    }
    parts.push(`${JSON.stringify(key)}:${stringify(child, `${path}.${key}`, depth + 1)}`);
  }
  return `{${parts.join(',')}}`;
}

/**
 * Deep copy through the canonical form, so the copy cannot alias the input.
 * @param {unknown} value
 */
function cloneCanonical(value) {
  return JSON.parse(canonicalJson(value));
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreeze(value[i]);
    }
    return Object.freeze(value);
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) {
    deepFreeze(value[keys[i]]);
  }
  return Object.freeze(value);
}

module.exports = {
  MAX_DEPTH,
  isPlainObject,
  compareKeys,
  canonicalJson,
  cloneCanonical,
  deepFreeze,
};
