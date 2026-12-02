'use strict';

const { fail } = require('./errors');

/** Shared token for resource names, units, need names, and component names. */
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

function assertIdentifier(value, code, message) {
  if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
    fail(code, message);
  }
}

module.exports = {
  IDENTIFIER,
  assertIdentifier,
};
