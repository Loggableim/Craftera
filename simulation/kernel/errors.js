'use strict';

/**
 * Errors raised by the simulation kernel. `code` is stable for hosts.
 * The kernel throws instead of returning a partial world.
 */

class KernelError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'KernelError';
    this.code = code;
  }
}

/**
 * @param {string} code
 * @param {string} message
 * @returns {never}
 */
function fail(code, message) {
  throw new KernelError(code, message);
}

module.exports = {
  KernelError,
  fail,
};
