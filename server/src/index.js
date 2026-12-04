'use strict';

/**
 * Craftera Server — Einstiegspunkt (AP-1.1, AP-1.2).
 *
 * Liefert statische Dateien aus `client/` aus und stellt die lokale
 * Registry-API bereit (ab Phase 2).
 *
 * Konfiguration über Umgebungsvariablen:
 *   PORT  — Port, auf dem der Server lauscht (Standard: 3000)
 *   HOST  — Bind-Adresse (Standard: 127.0.0.1)
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const { getDataDir } = require('./dataDir.js');
const { ExperienceRepository } = require('../../platform/experiences/experienceRepository.js');
const { createExperience } = require('../../engine/experience.js');
const { hashString } = require('../../platform/package/contentHash.js');
const { saveProjectIf, loadProject, assertSupportedVersion } = require('../../engine/serialization.js');
const { createProject } = require('../../engine/project.js');
const { LocalExperienceRegistry } = require('../../platform/registry/localExperienceRegistry.js');
const { TaskRepository } = require('../../platform/tasks/taskRepository.js');
const playService = require('../../runtime/godot/playService.js');
const { RuntimeSession } = require('../../runtime/godot/runtimeSession.js');
const { testAsPublished } = require('../../runtime/godot/testAsPublished.js');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

// Wurzelverzeichnis der statischen Client-Dateien.
const CLIENT_DIR = path.resolve(__dirname, '..', '..', 'client');
// Wurzelverzeichnis des Studios.
const STUDIO_DIR = path.resolve(__dirname, '..', '..', 'studio');

// Statische Wurzelverzeichnisse: /studio/* → studio/, sonst → client/.
const STATIC_ROOTS = [
  { prefix: '/studio/', dir: STUDIO_DIR },
  { prefix: '/', dir: CLIENT_DIR },
];

// Experience-Repository auf dem Datenverzeichnis.
const experienceRepo = new ExperienceRepository(getDataDir());
// Lokale Experience-Registry (AP-10.9).
const registry = new LocalExperienceRegistry(getDataDir());
// Task-Repository (AP-12.9).
const taskRepo = new TaskRepository(getDataDir());

// Runtime-Sessions pro Experience (AP-7.10).
const runtimeSessions = new Map();

function projectTag(project) {
  return project ? '"' + hashString(JSON.stringify(project)) + '"' : undefined;
}

function sendProjectJson(res, status, data, etag) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (etag) headers.ETag = etag;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function saveProjectIfCurrent(projectDir, project, ifMatch, ifNoneMatch) {
  return saveProjectIf(projectDir, project, (current) => {
    const etag = projectTag(current);
    if ((ifMatch && ifMatch !== etag) || (ifNoneMatch && current)) {
      return { status: 412, data: { error: 'Das Projekt wurde seit dem Laden geändert. Lade es erneut.' }, etag };
    }
    const next = projectTag(project);
    if (etag === next) return { status: 200, data: current, etag };
    if (current && !ifMatch) {
      return { status: 428, data: { error: 'Sende das ETag eines aktuellen Projekt-GET als If-Match.' }, etag };
    }
    return { status: 200, data: project, etag: next, write: true };
  });
}

// MIME-Types für die ausgelieferten Dateitypen.
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

/**
 * Liefert eine statische Datei aus dem passenden Wurzelverzeichnis aus.
 * Schützt vor Path-Traversal: aufgelöster Pfad muss innerhalb des Roots liegen.
 */
function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);

  // Passendes Wurzelverzeichnis anhand des Präfixes wählen.
  const root = STATIC_ROOTS.find((r) => urlPath.startsWith(r.prefix)) || STATIC_ROOTS[1];
  let relPath = urlPath.slice(root.prefix.length - 1); // führenden '/' behalten

  // Verzeichnis-Anfragen auf index.html mappen.
  if (relPath === '/' || relPath.endsWith('/')) {
    relPath = path.join(relPath, 'index.html');
  }

  const filePath = path.resolve(root.dir, '.' + relPath);

  // Path-Traversal-Schutz: Datei muss innerhalb des Roots liegen.
  if (filePath !== root.dir && !filePath.startsWith(root.dir + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  // Minimaler Health-Endpoint, damit der Server real verifizierbar ist.
  if (req.url === '/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'craftera', uptime: process.uptime() }));
    return;
  }

  // Test-Endpoint für den API-Client-Helper (AP-1.11).
  // Echo-Endpoint: akzeptiert GET/POST/PUT und gibt die Anfrage zurück.
  if (req.url === '/api/test' && (req.method === 'GET' || req.method === 'POST' || req.method === 'PUT')) {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let payload = null;
      if (body) {
        try { payload = JSON.parse(body); } catch { payload = body; }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, received: payload }));
    });
    return;
  }

  // REST-API: Experiences (AP-2.7).
  if (req.url === '/api/experiences') {
    if (req.method === 'GET') {
      experienceRepo.list().then((experiences) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(experiences));
      }).catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      });
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        let input;
        try {
          input = JSON.parse(body || '{}');
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Ungültiges JSON' }));
          return;
        }
        try {
          const experience = createExperience(input);
          experienceRepo.save(experience).then(() => {
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(experience));
          }).catch((err) => {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
          });
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  // REST-API: Projekt einer Experience (AP-4.8).
  const projectMatch = req.url.match(/^\/api\/experiences\/([^/]+)\/project$/);
  if (projectMatch) {
    // Match canonical route IDs before deriving the project directory.
    const experienceId = projectMatch[1];
    if (!/^[a-zA-Z0-9_-]+$/.test(experienceId)) {
      sendProjectJson(res, 400, { error: 'Ungültige Experience-ID.' });
      return;
    }
    const projectDir = path.join(getDataDir(), 'projects', experienceId);

    if (req.method === 'GET') {
      loadProject(projectDir).then((project) => {
        sendProjectJson(res, 200, project || createProject({ experienceId }), projectTag(project));
      }).catch((err) => {
        sendProjectJson(res, 500, { error: err.message });
      });
      return;
    }

    if (req.method === 'PUT') {
      const ifMatch = req.headers['if-match'];
      const ifNoneMatch = req.headers['if-none-match'];
      if ((ifMatch !== undefined && !/^"[a-f0-9]{64}"$/.test(ifMatch)) ||
          (ifNoneMatch !== undefined && ifNoneMatch !== '*') || (ifMatch && ifNoneMatch)) {
        sendProjectJson(res, 400, { error: 'Sende ein genaues If-Match-ETag oder If-None-Match: * zur Projektanlage.' });
        return;
      }

      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        let project;
        try {
          project = JSON.parse(body);
          if (!project || Array.isArray(project) || !Number.isInteger(project.formatVersion)) {
            throw new Error('Das JSON muss ein GameProject mit Formatversion enthalten.');
          }
          assertSupportedVersion(project);
        } catch (err) {
          sendProjectJson(res, 400, { error: err.message });
          return;
        }

        project.experienceId = experienceId;
        saveProjectIfCurrent(projectDir, project, ifMatch, ifNoneMatch).then(({ status, data, etag }) => {
          sendProjectJson(res, status, data, etag);
        }).catch((err) => {
          sendProjectJson(res, err.code === 'PROJECT_LOCKED' ? 423 : 500, { error: err.message });
        });
      });
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  // REST-API: publish/install/play (AP-10.9).
  const actionMatch = req.url.match(/^\/api\/experiences\/([^/]+)\/(publish|install|play)$/);
  if (actionMatch && req.method === 'POST') {
    const experienceId = decodeURIComponent(actionMatch[1]);
    const action = actionMatch[2];

    const handler = {
      publish: () => registry.publish(experienceId),
      install: () => registry.install(experienceId),
      play: () => {
        // Persistente Session starten (AP-7.10), damit Pause/Stop/Restart
        // auf denselben Godot-Prozess zugreifen können.
        let session = runtimeSessions.get(experienceId);
        if (!session) {
          session = new RuntimeSession({ dataDir: getDataDir(), experienceId });
          runtimeSessions.set(experienceId, session);
        }
        return session.start();
      },
    }[action];

    handler().then((result) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    }).catch((err) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
    return;
  }

  // REST-API: Play-Modi (AP-7.10): pause/stop/restart.
  const playModeMatch = req.url.match(/^\/api\/experiences\/([^/]+)\/play\/(pause|stop|restart)$/);
  if (playModeMatch && req.method === 'POST') {
    const experienceId = decodeURIComponent(playModeMatch[1]);
    const mode = playModeMatch[2];

    let session = runtimeSessions.get(experienceId);
    if (!session) {
      session = new RuntimeSession({ dataDir: getDataDir(), experienceId });
      runtimeSessions.set(experienceId, session);
    }

    const handler = {
      pause: () => session.pause(),
      stop: () => session.stop(),
      restart: () => session.restart(),
    }[mode];

    handler().then((result) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    }).catch((err) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
    return;
  }

  // REST-API: Test as Published (AP-7.11).
  const testPublishedMatch = req.url.match(/^\/api\/experiences\/([^/]+)\/test-published$/);
  if (testPublishedMatch && req.method === 'POST') {
    const experienceId = decodeURIComponent(testPublishedMatch[1]);
    testAsPublished(getDataDir(), experienceId).then((result) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    }).catch((err) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
    return;
  }

  // REST-API: Tasks einer Experience (AP-12.9).
  // GET  /api/experiences/:id/tasks           → Liste
  // POST /api/experiences/:id/tasks           → Task erstellen
  // PUT  /api/experiences/:id/tasks/:taskId/status → Status setzen
  const tasksMatch = req.url.match(/^\/api\/experiences\/([^/]+)\/tasks(?:\/([^/]+)\/status)?$/);
  if (tasksMatch) {
    const experienceId = decodeURIComponent(tasksMatch[1]);
    const taskId = tasksMatch[2] ? decodeURIComponent(tasksMatch[2]) : null;

    if (req.method === 'GET' && !taskId) {
      taskRepo.list(experienceId).then((tasks) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(tasks));
      }).catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      });
      return;
    }

    if (req.method === 'POST' && !taskId) {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        let input;
        try {
          input = JSON.parse(body || '{}');
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Ungültiges JSON' }));
          return;
        }
        try {
          taskRepo.create(experienceId, input).then((task) => {
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(task));
          }).catch((err) => {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
          });
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    if (req.method === 'PUT' && taskId) {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        let input;
        try {
          input = JSON.parse(body || '{}');
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Ungültiges JSON' }));
          return;
        }
        taskRepo.setStatus(experienceId, taskId, input.status).then((task) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(task));
        }).catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        });
      });
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  // Statische Dateien aus `client/` ausliefern.
  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain' });
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`[craftera] Server läuft auf http://${HOST}:${PORT}`);
  console.log(`[craftera] Health-Check: http://${HOST}:${PORT}/health`);
  console.log(`[craftera] Statische Dateien aus: ${CLIENT_DIR}`);
});

// Sauberes Herunterfahren bei SIGINT/SIGTERM.
function shutdown() {
  console.log('[craftera] Server wird beendet …');
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
