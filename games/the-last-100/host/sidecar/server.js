'use strict';

/**
 * Localhost-only HTTP sidecar for The Last 100 desktop demo.
 * Binds 127.0.0.1 only. Android cannot run this process.
 */

const http = require('node:http');
const { createSidecarSession, SidecarSessionError } = require('./session');

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8765;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 65536) {
        reject(Object.assign(new Error('body too large'), { code: 'body-too-large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(Object.assign(new Error('invalid JSON body'), { code: 'invalid-json' }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = `${JSON.stringify(data)}\n`;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function errorPayload(err) {
  const code = err && err.code ? err.code : 'sidecar-error';
  const message = err && err.message ? err.message : 'sidecar failed';
  return {
    ok: false,
    playable: true,
    playableScope: 'desktop-sidecar',
    completeGame: false,
    androidSidecar: false,
    error: { name: err && err.name ? err.name : 'Error', code, message },
  };
}

/**
 * @param {{seed?: number|string, templateId?: string, difficultyId?: string, host?: string, port?: number, session?: object, checkpointPath?: string, writeLiveEvent?: boolean}} [options]
 */
function createSidecarServer(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const host = opts.host || DEFAULT_HOST;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new SidecarSessionError('bind-refused', 'sidecar may only bind localhost');
  }
  const bindHost = host === 'localhost' ? '127.0.0.1' : host;
  const session = opts.session || createSidecarSession({
    seed: opts.seed,
    templateId: opts.templateId,
    difficultyId: opts.difficultyId,
    entitlements: opts.entitlements,
    persistEntitlements: opts.persistEntitlements === true,
    entitlementsDir: opts.entitlementsDir,
    checkpointPath: opts.checkpointPath,
    writeLiveEvent: opts.writeLiveEvent,
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${bindHost}`);
    const pathName = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      if (pathName === '/health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          bridge: 'sidecar',
          playable: true,
          playableScope: 'desktop-sidecar',
          completeGame: false,
          androidSidecar: false,
          host: bindHost,
          port: server.address() && typeof server.address() === 'object'
            ? server.address().port
            : null,
          paused: session.paused,
          tick: session.tick,
        });
        return;
      }

      if (pathName === '/snapshot' && (req.method === 'GET' || req.method === 'POST')) {
        if (req.method === 'POST') await readBody(req);
        sendJson(res, 200, session.snapshot());
        return;
      }

      if (pathName === '/defense-receipt' && req.method === 'GET') {
        const allowed = new Set(['bunkerId', 'requestId', 'waveId', 'inputHash']);
        const seen = new Set();
        for (const [key] of url.searchParams) {
          if (!allowed.has(key) || seen.has(key)) {
            throw new SidecarSessionError('invalid-defense-receipt', 'Unknown or repeated receipt query field.');
          }
          seen.add(key);
        }
        sendJson(res, 200, session.defenseReceipt({
          expectedBunkerId: url.searchParams.get('bunkerId'),
          requestId: url.searchParams.get('requestId') ?? undefined,
          waveId: url.searchParams.get('waveId') ?? undefined,
          inputHash: url.searchParams.get('inputHash') ?? undefined,
        }));
        return;
      }

      if (pathName === '/trade-receipt' && req.method === 'GET') {
        sendJson(res, 200, session.tradeReceipt({
          expectedBunkerId: url.searchParams.get('bunkerId'),
          transactionId: url.searchParams.get('transactionId'),
          offerId: url.searchParams.get('offerId'),
        }));
        return;
      }

      if (pathName === '/event' && req.method === 'GET') {
        const snap = session.snapshot();
        sendJson(res, 200, {
          ok: true,
          bridge: 'sidecar',
          appliedToKernel: false,
          pendingEvent: snap.pendingEvent,
          eventJournal: snap.eventJournal,
        });
        return;
      }

      if (pathName === '/command' && req.method === 'POST') {
        const body = await readBody(req);
        sendJson(res, 200, session.command(body));
        return;
      }

      sendJson(res, 404, errorPayload(Object.assign(
        new Error(`no route ${req.method} ${pathName}`),
        { code: 'not-found', name: 'SidecarSessionError' },
      )));
    } catch (err) {
      const status = err?.code !== 'checkpoint-write-failed' && (err instanceof SidecarSessionError
        || (err && (err.code === 'invalid-json' || err.code === 'body-too-large')))
        ? 400
        : 500;
      sendJson(res, status, errorPayload(err));
    }
  });

  function listen(port) {
    const wanted = port === undefined ? (opts.port === undefined ? DEFAULT_PORT : opts.port) : port;
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const address = server.address();
        resolve({
          host: bindHost,
          port: address && typeof address === 'object' ? address.port : wanted,
          url: `http://${bindHost}:${address && typeof address === 'object' ? address.port : wanted}`,
        });
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(wanted, bindHost);
    });
  }

  async function close() {
    try {
      await new Promise((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    } finally {
      await session.closeBenchmark?.();
    }
  }

  return {
    server,
    session,
    listen,
    close,
    DEFAULT_HOST,
    DEFAULT_PORT,
  };
}

module.exports = {
  DEFAULT_HOST,
  DEFAULT_PORT,
  createSidecarServer,
};
