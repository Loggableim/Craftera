'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');

function projectSaveWorker(){
  const fs=require('node:fs/promises');
  const http=require('node:http');
  const path=require('node:path');
  const createServer=http.createServer;
  const rename=fs.rename;
  http.createServer=(handler)=>createServer((req,res)=>{
    if(req.method==='PUT')process.send({stage:'request',url:req.url});
    handler(req,res);
  });
  fs.rename=async(src,dst)=>{
    if(path.basename(dst)==='game.project.json'){
      const {name}=JSON.parse(await fs.readFile(src,'utf8'));
      if(name.startsWith('[hold]')){
        await new Promise(resolve=>{
          process.once('message',resolve);
          process.send({stage:'rename',name,tmp:path.basename(src)});
        });
      }
    }
    await rename(src,dst);
  };
  require('./server/src/index.js');
}

async function startServer(t, { dataDir, gated = false } = {}) {
  dataDir ??= await fs.mkdtemp(path.join(os.tmpdir(), 'craftera-project-api-'));
  const probe = http.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));

  const args = gated ? ['-e', '(' + projectSaveWorker.toString() + ')()'] : ['server/src/index.js'];
  const server = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), CRAFTERA_DATA_DIR: dataDir },
    stdio: gated ? ['ignore', 'ignore', 'ignore', 'ipc'] : 'ignore',
    windowsHide: true,
  });
  const events = [];
  if (gated) server.on('message', (event) => events.push(event));
  const closed = once(server, 'close');
  t.after(async () => {
    server.kill();
    await closed;
  });

  const baseUrl = 'http://127.0.0.1:' + port;
  for (let attempt = 0; attempt < 100; attempt++) {
    const ready = await fetch(baseUrl + '/health').catch(() => null);
    if (ready?.ok) return { baseUrl, dataDir, server, events };
    if (server.exitCode !== null) throw new Error('Lokaler Testserver konnte nicht starten.');
    await delay(50);
  }
  throw new Error('Lokaler Testserver konnte nicht erreicht werden.');
}

function projectClient(t, endpoint) {
  const agent = new http.Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  return (method = 'GET', body, headers = {}) => new Promise((resolve, reject) => {
    const request = http.request(endpoint, { method, agent, headers }, (response) => {
      response.setEncoding('utf8');
      let json = '';
      response.on('data', (chunk) => { json += chunk; });
      response.on('end', () => {
        try {
          resolve({ status: response.statusCode, etag: response.headers.etag, project: JSON.parse(json) });
        } catch (error) {
          reject(error);
        }
      });
      response.on('error', reject);
    });
    request.setTimeout(5000, () => request.destroy(new Error('Projektanfrage hat das Zeitlimit erreicht.')));
    request.on('error', reject);
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('Projekt-Save schützt echte lokale Dateien vor konkurrierenden und blinden PUTs', { timeout: 20000 }, async (t) => {
  const { baseUrl, dataDir } = await startServer(t);
  const experience = await fetch(baseUrl + '/api/experiences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Versionsprobe', slug: 'versionsprobe' }),
  });
  assert.equal(experience.status, 201);
  const { experienceId } = await experience.json();
  const endpoint = baseUrl + '/api/experiences/' + experienceId + '/project';
  const clientA = projectClient(t, endpoint);
  const clientB = projectClient(t, endpoint);
  const initial = await clientA();
  assert.equal(initial.status, 200);
  assert.equal(initial.etag, undefined);

  const created = await clientA('PUT', { ...initial.project, name: 'Erster Save ohne Header' });
  assert.equal(created.status, 200);
  assert.match(created.etag, /^"[0-9a-f]{64}"$/);
  const [a, b] = await Promise.all([clientA(), clientB()]);
  assert.equal(a.etag, b.etag);

  const race = await Promise.all([
    clientA('PUT', { ...a.project, name: 'Ánderung A' }, { 'If-Match': a.etag }),
    clientB('PUT', { ...b.project, name: 'Änderung B' }, { 'If-Match': b.etag }),
  ]);
  assert.deepEqual(race.map((response) => response.status).sort(), [200, 412]);
  const winner = race.find((response) => response.status === 200);
  const storedPath = path.join(dataDir, 'projects', experienceId, 'game.project.json');
  const saved = await fs.readFile(storedPath, 'utf8');
  assert.deepEqual(JSON.parse(saved), winner.project);
  assert.deepEqual(await clientA(), winner);

  const legacy = await clientB('PUT', { ...b.project, name: 'Blinder älterer Stand' });
  assert.equal(legacy.status, 428);
  assert.equal((await clientB('PUT', winner.project)).status, 200);
  assert.equal((await clientB('PUT', winner.project, { 'If-Match': '*' })).status, 400);
  assert.equal(await fs.readFile(storedPath, 'utf8'), saved);

  const latest = await clientB();
  const updated = await clientB('PUT', { ...latest.project, name: 'Nach Reload gespeichert' }, { 'If-Match': latest.etag });
  assert.equal(updated.status, 200);
  assert.notEqual(updated.etag, latest.etag);
  assert.deepEqual(await clientA(), updated);

  const freshResponse = await fetch(baseUrl + '/api/experiences', {
    method: 'POST',
    body: JSON.stringify({ name: 'Anlagerennen', slug: 'anlagerennen' }),
  });
  assert.equal(freshResponse.status, 201);
  const freshId = (await freshResponse.json()).experienceId;
  const freshEndpoint = baseUrl + '/api/experiences/' + freshId + '/project';
  const freshA = projectClient(t, freshEndpoint);
  const freshB = projectClient(t, freshEndpoint);
  const [emptyA, emptyB] = await Promise.all([freshA(), freshB()]);
  const createdRace = await Promise.all([
    freshA('PUT', { ...emptyA.project, name: 'Anlage A' }, { 'If-None-Match': '*' }),
    freshB('PUT', { ...emptyB.project, name: 'Anlage B' }, { 'If-None-Match': '*' }),
  ]);
  assert.deepEqual(createdRace.map((response) => response.status).sort(), [200, 412]);
  assert.deepEqual(await freshB(), createdRace.find((response) => response.status === 200));
});


test('gemeinsamer Projektspeicher serialisiert echte Serverprozesse auch bei Erstanlage', { timeout: 30000 }, async (t) => {
  const a = await startServer(t, { gated: true });
  const b = await startServer(t, { dataDir: a.dataDir, gated: true });
  assert.notEqual(a.server.pid, b.server.pid);
  const target = '/api/experiences/exp_shared_probe/project';
  const clientA = projectClient(t, a.baseUrl + target);
  const clientB = projectClient(t, b.baseUrl + target);
  const unrelated = projectClient(t, b.baseUrl + '/api/experiences/exp_independent_probe/project');
  const storedPath = path.join(a.dataDir, 'projects', 'exp_shared_probe', 'game.project.json');
  const tempFiles = [];

  async function takeEvent(service, match) {
    for (let attempt = 0; attempt < 160; attempt++) {
      const index = service.events.findIndex(match);
      if (index >= 0) return service.events.splice(index, 1)[0];
      await delay(20);
    }
    throw new Error('Zweiter Serverprozess hat den erwarteten Schritt nicht erreicht.');
  }

  async function race(tag, label, checkIndependent) {
    const [beforeA, beforeB] = await Promise.all([clientA(), clientB()]);
    assert.equal(beforeA.etag, tag);
    assert.equal(beforeB.etag, tag);
    const precondition = tag ? { 'If-Match': tag } : { 'If-None-Match': '*' };
    const acceptedName = '[hold] ' + label + ' A';
    const accepted = clientA('PUT', { ...beforeA.project, name: acceptedName }, precondition);
    const gate = await takeEvent(a, (event) => event.stage === 'rename' && event.name === acceptedName);
    tempFiles.push(gate.tmp);
    const competing = clientB('PUT', { ...beforeB.project, name: label + ' B' }, precondition);
    await takeEvent(b, (event) => event.stage === 'request' && event.url === target);
    let independent;
    try {
      if (checkIndependent) {
        const { project } = await unrelated();
        independent = await unrelated('PUT', { ...project, name: 'Anderes Projekt' }, { 'If-None-Match': '*' });
      }
    } finally {
      a.server.send('rename');
    }
    const [winner, loser] = await Promise.all([accepted, competing]);
    assert.deepEqual([winner.status, loser.status], [200, 412]);
    if (checkIndependent) {
      assert.equal(independent.status, 200);
      assert.deepEqual(await unrelated(), independent);
    }
    assert.equal(loser.etag, winner.etag);
    assert.equal(winner.project.name, acceptedName);
    assert.deepEqual(JSON.parse(await fs.readFile(storedPath, 'utf8')), winner.project);
    assert.deepEqual(await clientB(), winner);
    return winner;
  }

  const created = await race(undefined, 'Erstanlage', true);
  const updated = await race(created.etag, 'Änderung', false);
  assert.notEqual(created.etag, updated.etag);
  assert.equal(new Set(tempFiles).size, 2);
  assert(tempFiles.every((name) => name.startsWith('game.project.json.') && name.endsWith('.tmp')));

  const lockDir = storedPath + '.lock';
  const name = '[hold] Eigene Sperre freigeben';
  const releasing = clientA('PUT', { ...updated.project, name }, { 'If-Match': updated.etag });
  await takeEvent(a, (event) => event.stage === 'rename' && event.name === name);
  const [owner, ...others] = await fs.readdir(lockDir);
  assert.match(owner, /^[0-9]+-[a-f0-9-]+\.owner$/);
  assert.deepEqual(others, []);
  const otherOwner = path.join(lockDir, 'foreign.owner');
  await fs.writeFile(otherOwner, 'anderer Eigentümer', { flag: 'wx' });
  a.server.send('rename');
  const released = await releasing;
  assert.equal(released.status, 200);
  assert.deepEqual(await fs.readdir(lockDir), ['foreign.owner']);
  const blocked = await clientB('PUT', { ...released.project, name: 'Gesperrt' }, { 'If-Match': released.etag });
  assert.equal(blocked.status, 423);
  assert.match(blocked.project.error, /Projektsperre/);
  assert.equal(await fs.readFile(otherOwner, 'utf8'), 'anderer Eigentümer');
  assert.deepEqual(await clientA(), released);
});

async function waitForStudio(probe) {
  for (let attempt = 0; attempt < 160; attempt++) {
    const result = probe();
    if (result) return result;
    await delay(20);
  }
  throw new Error('Das Studio hat den erwarteten Zustand nicht erreicht.');
}

async function studioPngEditor(baseUrl, id, intercept = (send) => send()) {
  const { webcrypto } = require('node:crypto');
  const vm = require('node:vm');
  const controls = new Map([
    'asset-file', 'asset-import-status', 'package-discard', 'package-status', 'package-draft', 'save-btn',
  ].map((id) => {
    const listeners = new Map();
    return [id, {
      hidden: true, textContent: '', value: '',
      addEventListener: (type, listener) => listeners.set(type, listener),
      dispatch: (type) => listeners.get(type)(),
    }];
  }));
  const file = new Blob([await fs.readFile(path.join(root, 'studio/assets/cartography/kenney_cartography_castle.png'))]);
  file.name = 'Eigene Burg.png';
  const input = controls.get('asset-file');
  const puts = [];
  const context = vm.createContext({
    window: { location: { search: '?experienceId=' + id } },
    navigator: {}, URLSearchParams, structuredClone, Blob, btoa, crypto: webcrypto,
    setTimeout, clearTimeout,
    createImageBitmap: async () => ({ width: 64, height: 64, close() {} }),
    document: { getElementById: (id) => controls.get(id) || null, querySelectorAll: () => [] },
    fetch: async (resource, options) => {
      const send = () => fetch(baseUrl + resource, options);
      if (options.method !== 'PUT') return intercept(send, options);
      const put = {};
      puts.push(put);
      try {
        const response = await intercept(send, options);
        put.status = response.status;
        return response;
      } catch (error) {
        put.status = 'network-error';
        throw error;
      }
    },
  });
  for (const script of ['client/shell/api.js', 'studio/projectEdits.js', 'studio/studio.js']) {
    vm.runInContext(await fs.readFile(path.join(root, script), 'utf8'), context, { filename: script });
  }
  const studio = context.window.craftera.studio;
  studio.initPngImport();
  studio.initSaveButton();
  async function pickFile() {
    assert.equal(input.disabled, false);
    assert.equal(input.value, '');
    input.files = [file];
    input.value = 'C:\\fakepath\\' + file.name;
    await input.dispatch('change');
    assert.equal(input.value, '');
    assert.equal(input.disabled, false);
  }
  return { studio, controls, file, puts, pickFile };
}

test('Studio behält eine durch HTTP 423 blockierte Änderung und speichert sie nach Freigabe', { timeout: 30000 }, async (t) => {
  const a = await startServer(t, { gated: true });
  const b = await startServer(t, { dataDir: a.dataDir });
  const id = 'exp_studio_locked';
  const route = '/api/experiences/' + id + '/project';
  const owner = projectClient(t, a.baseUrl + route);
  const viewer = projectClient(t, b.baseUrl + route);
  const initial = await owner();
  const created = await owner('PUT', { ...initial.project, name: 'Ausgangsprojekt' }, { 'If-None-Match': '*' });
  assert.equal(created.status, 200);

  const updateName = '[hold] Zweiter Bearbeiter';
  const occupied = owner('PUT', { ...created.project, name: updateName }, { 'If-Match': created.etag });
  await waitForStudio(() => a.events.some((event) => event.stage === 'rename' && event.name === updateName));
  const { studio, controls, file, pickFile } = await studioPngEditor(b.baseUrl, id);
  try {
    await pickFile();
    assert.match(controls.get('asset-import-status').textContent, /im Entwurf eingesetzt/);
    assert.match(controls.get('package-status').textContent, /Projektsperre/);
    assert.equal(controls.get('package-draft').hidden, false);
    assert.equal((await viewer()).project.assets.length, 0);
    controls.get('save-btn').dispatch('click');
    await waitForStudio(() => controls.get('package-status').textContent.includes('Der Entwurf bleibt geöffnet'));
    assert.equal(controls.get('package-draft').hidden, false);
    assert.equal((await viewer()).project.assets.length, 0);
  } finally {
    a.server.send('rename');
    await occupied;
  }

  controls.get('save-btn').dispatch('click');
  await waitForStudio(() => controls.get('package-draft').hidden);
  assert.match(controls.get('package-status').textContent, /gespeichert/);
  const saved = await viewer();
  assert.equal(saved.project.name, updateName);
  assert.equal(saved.project.assets.length, 1);
  assert.equal(saved.project.assets[0].label, file.name);
  assert.deepEqual(Buffer.from(saved.project.assets[0].data, 'base64'), Buffer.from(await file.arrayBuffer()));
  assert.equal(saved.project.entities.length, 1);
  assert.equal(JSON.stringify(await studio.loadProject()), JSON.stringify(saved.project));
});


test('Studio speichert einen PNG-Import nach 412 und 423 erst auf ausdrücklichen Save', { timeout: 30000 }, async (t) => {
  const a = await startServer(t, { gated: true });
  const b = await startServer(t, { dataDir: a.dataDir });
  const id = 'exp_studio_png_conflict';
  const route = '/api/experiences/' + id + '/project';
  const owner = projectClient(t, a.baseUrl + route);
  const viewer = projectClient(t, b.baseUrl + route);
  const initial = await owner();
  const original = await owner('PUT', { ...initial.project, name: 'Ausgangsprojekt' }, { 'If-None-Match': '*' });
  assert.equal(original.status, 200);

  let releaseFirstPut;
  let holdFirstPut = true;
  const { controls, file, puts, pickFile } = await studioPngEditor(b.baseUrl, id, async (send, options) => {
    if (holdFirstPut && options.method === 'PUT') {
      holdFirstPut = false;
      await new Promise((resolve) => { releaseFirstPut = resolve; });
    }
    return send();
  });
  const importPng = pickFile();
  await waitForStudio(() => releaseFirstPut);
  try {
    const update = await owner('PUT', { ...original.project, name: 'Andere Version' }, { 'If-Match': original.etag });
    assert.equal(update.status, 200);
  } finally {
    releaseFirstPut();
    await importPng;
  }
  assert.deepEqual(puts.map(({ status }) => status), [412]);
  assert.match(controls.get('asset-import-status').textContent, /im Entwurf eingesetzt/);
  assert.equal(controls.get('package-draft').hidden, false);
  assert.equal((await viewer()).project.assets.length, 0);

  const beforeLock = await owner();
  const competingName = '[hold] Änderung während der Sperre';
  const locked = owner('PUT', { ...beforeLock.project, name: competingName }, { 'If-Match': beforeLock.etag });
  try {
    await waitForStudio(() => a.events.some((event) => event.stage === 'rename' && event.name === competingName));
    controls.get('save-btn').dispatch('click');
    await waitForStudio(() => controls.get('package-status').textContent.includes('Projektsperre'));
    assert.equal(controls.get('package-draft').hidden, false);
    assert.deepEqual(puts.map(({ status }) => status), [412, 423]);
  } finally {
    a.server.send('rename');
    assert.equal((await locked).status, 200);
  }
  await delay(50);
  assert.deepEqual(puts.map(({ status }) => status), [412, 423]);
  assert.equal((await viewer()).project.assets.length, 0);

  controls.get('save-btn').dispatch('click');
  await waitForStudio(() => controls.get('package-draft').hidden);
  assert.deepEqual(puts.map(({ status }) => status), [412, 423, 200]);
  const { project } = await viewer();
  assert.equal(project.name, competingName);
  assert.equal(project.assets.length, 1);
  assert.equal(project.entities.length, 1);
  assert.deepEqual(Buffer.from(project.assets[0].data, 'base64'), Buffer.from(await file.arrayBuffer()));
});

test('Dieselbe PNG-Datei bleibt nach Fetch- und Uploadfehlern ohne automatischen Retry auswählbar', { timeout: 20000 }, async (t) => {
  const { baseUrl } = await startServer(t);
  const id = 'exp_studio_png_fetch_error';
  const viewer = projectClient(t, baseUrl + '/api/experiences/' + id + '/project');
  let failMethod = 'GET';
  const { controls, file, puts, pickFile } = await studioPngEditor(baseUrl, id, (send, options) => {
    if (options.method === failMethod) {
      failMethod = null;
      throw new TypeError('Netzwerk in der PNG-Probe unterbrochen');
    }
    return send();
  });
  const status = controls.get('asset-import-status');
  await pickFile();
  assert.match(status.textContent, /Kein Projekt geladen/);
  assert.deepEqual(puts, []);
  assert.equal((await viewer()).project.assets.length, 0);

  failMethod = 'PUT';
  await pickFile();
  assert.match(status.textContent, /Projekt konnte nicht gespeichert werden/);
  await delay(50);
  assert.deepEqual(puts.map(({ status }) => status), ['network-error']);
  assert.equal((await viewer()).project.assets.length, 0);

  await pickFile();
  assert.match(status.textContent, /Eigene Burg eingesetzt und gespeichert/);
  assert.deepEqual(puts.map(({ status }) => status), ['network-error', 200]);
  const { project } = await viewer();
  assert.equal(project.assets.length, 1);
  assert.equal(project.entities.length, 1);
  assert.deepEqual(Buffer.from(project.assets[0].data, 'base64'), Buffer.from(await file.arrayBuffer()));
});

test('Studio verbindet getrennte Änderungen und meldet konkurrierende Änderungen desselben Felds', () => {
  const { mergeProjectEdits } = require('../studio/projectEdits.js');
  const base = { scenes: [], assets: [], entities: [{ entityId: 'ent_main', transform: { x: 10, y: 20 } }] };
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.entities[0].transform.x = 40;
  remote.entities[0].transform.y = 60;
  assert.deepEqual(mergeProjectEdits(base, local, remote).entities[0].transform, { x: 40, y: 60 });
  remote.entities[0].transform.x = 90;
  assert.throws(() => mergeProjectEdits(base, local, remote), /transform\/x.*Entwurf bleibt geöffnet/);
  assert.equal(local.entities[0].transform.x, 40);
  assert.equal(remote.entities[0].transform.x, 90);
});

test('Studio behält die lokale Platzierung im Entwurf, wenn die Zielszene gelöscht wurde', () => {
  const { mergeProjectEdits } = require('../studio/projectEdits.js');
  const base = { scenes: [{ sceneId: 'scene_target' }], assets: [], entities: [] };
  const local = structuredClone(base);
  local.entities.push({ entityId: 'ent_added', sceneId: 'scene_target' });
  assert.throws(() => mergeProjectEdits(base, local, { ...base, scenes: [] }), /Szene der Entity ent_added/);
});
