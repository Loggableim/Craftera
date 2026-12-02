'use strict';

const { createSidecarSession, SidecarSessionError } = require('./session');
const { createSidecarServer, DEFAULT_HOST, DEFAULT_PORT } = require('./server');

module.exports = {
  SidecarSessionError,
  createSidecarSession,
  createSidecarServer,
  DEFAULT_HOST,
  DEFAULT_PORT,
};
