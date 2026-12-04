'use strict';

// The public contract can load without the kernel. A contract test checks these values match.
const CONTRACT_VERSION = 1;
const MESSAGE_TYPES = Object.freeze({
  COMMAND: 'command',
  QUERY: 'query',
  SNAPSHOT: 'snapshot',
  ERROR: 'error',
});

module.exports = { CONTRACT_VERSION, MESSAGE_TYPES };
