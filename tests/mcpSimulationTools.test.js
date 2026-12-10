'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const kernelModule = require('../simulation/kernel/index.js');
const { createMcpServer } = require('../mcp/server.js');
const {
  SIMULATION_TOOL_NAMES,
  createSimulationSessionStore,
  registerSimulationTools,
} = require('../mcp/tools/simulationTools.js');

function createTestServer(options = {}) {
  const server = createMcpServer();
  const registration = registerSimulationTools(server.registry, options);
  let nextId = 1;

  async function callTool(name, args = {}) {
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    assert.equal(res.error, undefined, `tools/call(${name}) returned JSON-RPC error: ${JSON.stringify(res.error)}`);
    const payload = JSON.parse(res.result.content[0].text);
    return {
      isError: res.result.isError === true,
      payload,
      raw: res,
    };
  }

  async function listTools() {
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: nextId++,
      method: 'tools/list',
    });
    assert.equal(res.error, undefined);
    return res.result.tools;
  }

  return { server, registration, callTool, listTools };
}

function runBundleInIsolatedVm(code, filename = 'quickjs-sim.bundle.js') {
  const sandbox = Object.create(null);
  const context = vm.createContext(sandbox);
  const returned = vm.runInContext(code, context, { filename });
  return { sandbox, context, returned };
}

test('MCP-05 registration: exposes all 8 simulation MCP tools via tools/list', async () => {
  const { listTools, registration } = createTestServer();
  const tools = await listTools();
  const names = tools.map((t) => t.name);

  assert.equal(SIMULATION_TOOL_NAMES.length, 8);
  assert.deepEqual(registration.tools, Array.from(SIMULATION_TOOL_NAMES));

  for (const toolName of SIMULATION_TOOL_NAMES) {
    assert.ok(names.includes(toolName), `tools/list missing ${toolName}`);
    const def = tools.find((t) => t.name === toolName);
    assert.ok(def.description.length > 0, `${toolName} should have a description`);
    assert.equal(def.inputSchema.type, 'object', `${toolName} inputSchema should be an object`);
  }
});

test('MCP-05 session lifecycle: create (seed 42), dispatch real kernel commands, step ticks, inspect snapshot', async () => {
  const store = createSimulationSessionStore();
  const { callTool } = createTestServer({ sessionStore: store });

  // 1. Create deterministic session with seed 42 (auto-generated sessionId)
  const created = await callTool('sim_session_create', { seed: 42 });
  assert.equal(created.isError, false);
  assert.equal(created.payload.ok, true);
  assert.equal(created.payload.sessionId, 'sim_1');
  assert.equal(created.payload.seed, 42);
  assert.equal(created.payload.tick, 0);
  assert.equal(created.payload.idStrategy, kernelModule.ID_STRATEGY);
  assert.equal(created.payload.schemaVersion, kernelModule.SCHEMA_VERSION);
  assert.ok(Array.isArray(created.payload.supportedCommands));
  assert.ok(created.payload.supportedCommands.includes('create-entity'));
  assert.ok(created.payload.supportedCommands.includes('define-resource'));
  assert.ok(created.payload.supportedCommands.includes('produce'));
  assert.ok(created.payload.supportedCommands.includes('advance'));
  assert.equal(store.size, 1);

  // Reference direct kernel with seed 42 for parity assertions
  const refKernel = kernelModule.createKernel({ seed: 42 });
  assert.equal(created.payload.stateHash, refKernel.stateHash());

  // 2. Dispatch real Craftera kernel commands
  const batch1 = [
    { type: 'create-entity', payload: { components: { kind: 'settlement', name: 'Outpost' } } },
    { type: 'create-entity', payload: { components: { kind: 'worker', role: 'scout' } } },
    { type: 'define-resource', payload: { name: 'credits', unit: 'cent' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 10000 } },
  ];
  const d1 = await callTool('sim_dispatch', { sessionId: 'sim_1', commands: batch1 });
  assert.equal(d1.isError, false);
  assert.equal(d1.payload.ok, true);
  assert.equal(d1.payload.sessionId, 'sim_1');
  assert.equal(d1.payload.tick, 0);
  assert.equal(d1.payload.events.length, 5);

  refKernel.apply(batch1);
  assert.equal(d1.payload.stateHash, refKernel.stateHash());

  const batch2 = [
    { type: 'consume', payload: { id: 'e1', resource: 'credits', amount: 1500 } },
    { type: 'draw-random', payload: { count: 3 } },
    { type: 'set-component', payload: { id: 'e1', name: 'tier', value: 2 } },
  ];
  const d2 = await callTool('sim_dispatch', { sessionId: 'sim_1', commands: batch2 });
  assert.equal(d2.isError, false);
  assert.equal(d2.payload.events.length, 3);
  refKernel.apply(batch2);
  assert.equal(d2.payload.stateHash, refKernel.stateHash());

  // Invalid dispatch must fail cleanly without mutating session state or commandLog
  const badDispatch = await callTool('sim_dispatch', {
    sessionId: 'sim_1',
    commands: [{ type: 'not-a-real-command', payload: {} }],
  });
  assert.equal(badDispatch.isError, true);
  assert.equal(badDispatch.payload.ok, false);
  assert.equal(badDispatch.payload.code, 'unknown-command');
  assert.equal(store.get('sim_1').commandLog.length, 2);

  // 3. Step ticks (default 1, then explicit 4 -> total tick 5)
  const step1 = await callTool('sim_step', { sessionId: 'sim_1' });
  assert.equal(step1.isError, false);
  assert.equal(step1.payload.ok, true);
  assert.equal(step1.payload.ticksAdvanced, 1);
  assert.equal(step1.payload.tick, 1);
  refKernel.apply([{ type: 'advance', payload: { ticks: 1 } }]);
  assert.equal(step1.payload.stateHash, refKernel.stateHash());

  const step4 = await callTool('sim_step', { sessionId: 'sim_1', ticks: 4 });
  assert.equal(step4.isError, false);
  assert.equal(step4.payload.ticksAdvanced, 4);
  assert.equal(step4.payload.tick, 5);
  refKernel.apply([{ type: 'advance', payload: { ticks: 4 } }]);
  assert.equal(step4.payload.stateHash, refKernel.stateHash());

  // Out-of-bounds ticks rejected
  const badTicks = await callTool('sim_step', { sessionId: 'sim_1', ticks: 10001 });
  assert.equal(badTicks.isError, true);
  assert.equal(badTicks.payload.code, 'INVALID_TICKS');

  // String seed, explicit valid idStrategy, invalid idStrategy, and duplicate sessionId
  const strSeeded = await callTool('sim_session_create', {
    sessionId: 'named_str',
    seed: 'harbor-seed-7',
    idStrategy: kernelModule.ID_STRATEGY,
  });
  assert.equal(strSeeded.isError, false);
  assert.equal(strSeeded.payload.seed, 'harbor-seed-7');
  assert.equal(strSeeded.payload.stateHash, kernelModule.createKernel({ seed: 'harbor-seed-7' }).stateHash());

  const dupSession = await callTool('sim_session_create', { sessionId: 'named_str', seed: 1 });
  assert.equal(dupSession.isError, true);
  assert.equal(dupSession.payload.code, 'SESSION_EXISTS');

  const badStrategy = await callTool('sim_session_create', { seed: 1, idStrategy: 'uuid-v4' });
  assert.equal(badStrategy.isError, true);
  assert.equal(badStrategy.payload.code, 'INVALID_ID_STRATEGY');

  // 4. Inspect snapshot (default snapshotJson() and includeFullState: true exportStateJson())
  const snapDefault = await callTool('sim_snapshot', { sessionId: 'sim_1' });
  assert.equal(snapDefault.isError, false);
  assert.equal(snapDefault.payload.ok, true);
  assert.equal(snapDefault.payload.tick, 5);
  assert.equal(snapDefault.payload.stateHash, refKernel.stateHash());
  assert.equal(snapDefault.payload.snapshot.tick, 5);
  assert.equal(snapDefault.payload.snapshot.stateHash, refKernel.stateHash());
  assert.equal(snapDefault.payload.snapshot.state.entities.e1.components.name, 'Outpost');
  assert.equal(snapDefault.payload.snapshot.state.entities.e1.components.tier, 2);
  assert.equal(snapDefault.payload.snapshot.state.inventories.e1.credits, 8500);
  assert.ok(Array.isArray(snapDefault.payload.snapshot.events));

  const snapFull = await callTool('sim_snapshot', { sessionId: 'sim_1', includeFullState: true });
  assert.equal(snapFull.isError, false);
  assert.equal(snapFull.payload.tick, 5);
  assert.equal(snapFull.payload.stateHash, refKernel.stateHash());
  assert.equal(snapFull.payload.snapshot.seed, 42);
  assert.equal(snapFull.payload.snapshot.tick, 5);
  assert.equal(snapFull.payload.snapshot.inventories.e1.credits, 8500);
  assert.ok(Array.isArray(snapFull.payload.snapshot.journal));
});

test('MCP-05 save/load and deterministic continuation + sim_verify_replay (valid & tampered)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp05-save-'));
  try {
    const { callTool } = createTestServer();

    const created = await callTool('sim_session_create', { sessionId: 'alpha', seed: 42 });
    assert.equal(created.isError, false);

    const setupBatch = [
      { type: 'create-entity', payload: { components: { kind: 'hq', label: 'Core' } } },
      { type: 'define-resource', payload: { name: 'alloy', unit: 'kg' } },
      { type: 'open-inventory', payload: { id: 'e1' } },
      { type: 'produce', payload: { id: 'e1', resource: 'alloy', amount: 500 } },
      { type: 'draw-random', payload: { count: 2 } },
    ];
    const d1 = await callTool('sim_dispatch', { sessionId: 'alpha', commands: setupBatch });
    assert.equal(d1.isError, false);

    const s1 = await callTool('sim_step', { sessionId: 'alpha', ticks: 3 });
    assert.equal(s1.isError, false);
    assert.equal(s1.payload.tick, 3);

    // Save without savePath returns canonical saveJson in-memory only
    const memSaved = await callTool('sim_save', { sessionId: 'alpha' });
    assert.equal(memSaved.isError, false);
    assert.equal(memSaved.payload.savePath, null);
    assert.equal(memSaved.payload.commandBatches, 2);

    // Save to temp file (nested directory created automatically)
    const saveFile = path.join(tmpDir, 'saves', 'slot-1.save.json');
    const saved = await callTool('sim_save', { sessionId: 'alpha', savePath: saveFile });
    assert.equal(saved.isError, false);
    assert.equal(saved.payload.ok, true);
    assert.equal(saved.payload.sessionId, 'alpha');
    assert.equal(saved.payload.tick, 3);
    assert.equal(saved.payload.stateHash, s1.payload.stateHash);
    assert.equal(saved.payload.savePath, saveFile);
    assert.equal(saved.payload.commandBatches, 2);
    assert.equal(saved.payload.saveJson, memSaved.payload.saveJson);
    assert.equal(fs.readFileSync(saveFile, 'utf8'), saved.payload.saveJson);

    // Load from inline saveJson with auto-generated sessionId, then overwrite existing session
    const loadedAuto = await callTool('sim_load', { saveJson: memSaved.payload.saveJson });
    assert.equal(loadedAuto.isError, false);
    assert.equal(loadedAuto.payload.sessionId, 'sim_1');
    assert.equal(loadedAuto.payload.stateHash, saved.payload.stateHash);

    await callTool('sim_step', { sessionId: 'sim_1', ticks: 2 });
    const reloadedExisting = await callTool('sim_load', {
      sessionId: 'sim_1',
      saveJson: memSaved.payload.saveJson,
    });
    assert.equal(reloadedExisting.isError, false);
    assert.equal(reloadedExisting.payload.sessionId, 'sim_1');
    assert.equal(reloadedExisting.payload.tick, 3);
    assert.equal(reloadedExisting.payload.stateHash, saved.payload.stateHash);

    // Load from savePath into a second session "beta"
    const loaded = await callTool('sim_load', { sessionId: 'beta', savePath: saveFile });
    assert.equal(loaded.isError, false);
    assert.equal(loaded.payload.ok, true);
    assert.equal(loaded.payload.sessionId, 'beta');
    assert.equal(loaded.payload.tick, 3);
    assert.equal(loaded.payload.stateHash, saved.payload.stateHash);
    assert.equal(loaded.payload.schemaVersion, kernelModule.SCHEMA_VERSION);

    // Tampered saveJson must fail cleanly and leave "beta" state intact
    const parsedSave = JSON.parse(saved.payload.saveJson);
    parsedSave.state.tick = 999;
    const tamperedLoad = await callTool('sim_load', {
      sessionId: 'beta',
      saveJson: JSON.stringify(parsedSave),
    });
    assert.equal(tamperedLoad.isError, true);
    assert.equal(tamperedLoad.payload.code, 'hash-mismatch');

    const betaSnapAfterFail = await callTool('sim_snapshot', { sessionId: 'beta' });
    assert.equal(betaSnapAfterFail.payload.tick, 3);
    assert.equal(betaSnapAfterFail.payload.stateHash, saved.payload.stateHash);

    // Deterministic continuation on both "alpha" and "beta"
    const followUpBatch = [
      { type: 'produce', payload: { id: 'e1', resource: 'alloy', amount: 250 } },
      { type: 'draw-random', payload: { count: 4 } },
    ];
    const alphaFollow = await callTool('sim_dispatch', { sessionId: 'alpha', commands: followUpBatch });
    const betaFollow = await callTool('sim_dispatch', { sessionId: 'beta', commands: followUpBatch });
    assert.equal(alphaFollow.payload.stateHash, betaFollow.payload.stateHash);
    assert.deepEqual(alphaFollow.payload.events, betaFollow.payload.events);

    const alphaStep2 = await callTool('sim_step', { sessionId: 'alpha', ticks: 6 });
    const betaStep2 = await callTool('sim_step', { sessionId: 'beta', ticks: 6 });
    assert.equal(alphaStep2.payload.tick, 9);
    assert.equal(betaStep2.payload.tick, 9);
    assert.equal(alphaStep2.payload.stateHash, betaStep2.payload.stateHash);

    // Self-verify active session "alpha" from initial seed 42
    const verifyAlpha = await callTool('sim_verify_replay', { sessionId: 'alpha' });
    assert.equal(verifyAlpha.isError, false);
    assert.equal(verifyAlpha.payload.ok, true);
    assert.equal(verifyAlpha.payload.deterministic, true);
    assert.equal(verifyAlpha.payload.expectedStateHash, alphaStep2.payload.stateHash);
    assert.equal(verifyAlpha.payload.replayedStateHash, alphaStep2.payload.stateHash);
    assert.equal(verifyAlpha.payload.tick, 9);
    assert.equal(verifyAlpha.payload.batchesReplayed, 4);

    // Self-verify loaded session "beta" from its loaded checkpoint + post-load batches
    const verifyBeta = await callTool('sim_verify_replay', { sessionId: 'beta' });
    assert.equal(verifyBeta.isError, false);
    assert.equal(verifyBeta.payload.deterministic, true);
    assert.equal(verifyBeta.payload.replayedStateHash, betaStep2.payload.stateHash);
    assert.equal(verifyBeta.payload.batchesReplayed, 2);

    // Standalone replay from scratch using seed + commandBatches
    const fullBatches = [
      setupBatch,
      [{ type: 'advance', payload: { ticks: 3 } }],
      followUpBatch,
      [{ type: 'advance', payload: { ticks: 6 } }],
    ];
    const verifyStandalone = await callTool('sim_verify_replay', {
      seed: 42,
      commandBatches: fullBatches,
      expectedStateHash: alphaStep2.payload.stateHash,
    });
    assert.equal(verifyStandalone.isError, false);
    assert.equal(verifyStandalone.payload.ok, true);
    assert.equal(verifyStandalone.payload.deterministic, true);
    assert.equal(verifyStandalone.payload.replayedStateHash, alphaStep2.payload.stateHash);
    assert.equal(verifyStandalone.payload.tick, 9);
    assert.equal(verifyStandalone.payload.batchesReplayed, 4);

    // Standalone replay without expectedStateHash runs dual fresh verification
    const verifySelfConsistent = await callTool('sim_verify_replay', {
      seed: 42,
      commandBatches: fullBatches,
    });
    assert.equal(verifySelfConsistent.isError, false);
    assert.equal(verifySelfConsistent.payload.deterministic, true);
    assert.equal(verifySelfConsistent.payload.replayedStateHash, alphaStep2.payload.stateHash);

    // Tampered expectedStateHash returns deterministic: false
    const tamperedHash = '0'.repeat(64);
    const verifyTampered = await callTool('sim_verify_replay', {
      seed: 42,
      commandBatches: fullBatches,
      expectedStateHash: tamperedHash,
    });
    assert.equal(verifyTampered.isError, false);
    assert.equal(verifyTampered.payload.ok, true);
    assert.equal(verifyTampered.payload.deterministic, false);
    assert.equal(verifyTampered.payload.expectedStateHash, tamperedHash);
    assert.equal(verifyTampered.payload.replayedStateHash, alphaStep2.payload.stateHash);

    // Tampered expectedStateHash on sessionId self-check also returns deterministic: false
    const verifySessionTampered = await callTool('sim_verify_replay', {
      sessionId: 'alpha',
      expectedStateHash: 'f'.repeat(64),
    });
    assert.equal(verifySessionTampered.isError, false);
    assert.equal(verifySessionTampered.payload.ok, true);
    assert.equal(verifySessionTampered.payload.deterministic, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP-05 sim_bundle_quickjs: standalone & external game rules bundle cleanly and execute in isolated VM without Node builtins', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-mcp05-bundle-'));
  try {
    const { callTool } = createTestServer();

    // 1. Build standalone Craftera kernel QuickJS bundle
    const standaloneOut = path.join(tmpDir, 'out', 'craftera-kernel.bundle.js');
    const built = await callTool('sim_bundle_quickjs', { outFile: standaloneOut });
    assert.equal(built.isError, false);
    assert.equal(built.payload.ok, true);
    assert.equal(built.payload.outFile, standaloneOut);
    assert.ok(built.payload.bytes > 0);
    assert.match(built.payload.sha256, /^[0-9a-f]{64}$/);
    assert.ok(built.payload.moduleCount >= 2);
    assert.ok(built.payload.modules.includes('simulation/kernel/index.js'));
    assert.ok(built.payload.modules.includes('simulation/hosts/godot/hostContract.js'));

    const standaloneCode = fs.readFileSync(standaloneOut, 'utf8');
    assert.equal(Buffer.byteLength(standaloneCode, 'utf8'), built.payload.bytes);
    assert.equal(standaloneCode.includes('\r\n'), false);

    // Evaluate standalone bundle inside a zero-Node-builtin isolated VM context
    const { sandbox: vm1, returned: ret1 } = runBundleInIsolatedVm(standaloneCode, 'standalone.bundle.js');
    assert.equal(typeof vm1.require, 'undefined');
    assert.equal(typeof vm1.process, 'undefined');
    assert.equal(typeof vm1.Buffer, 'undefined');
    assert.ok(vm1.CrafteraHost, 'bundle must mount globalThis.CrafteraHost');
    assert.equal(ret1, vm1.CrafteraHost);

    // Compare isolated VM bundle stateHash against MCP simulation session on seed 42
    const mcpCreated = await callTool('sim_session_create', { sessionId: 'parity', seed: 42 });
    const cmds = [
      { type: 'create-entity', payload: { components: { kind: 'ship', callsign: 'Vega' } } },
      { type: 'define-resource', payload: { name: 'fuel', unit: 'liter' } },
      { type: 'open-inventory', payload: { id: 'e1' } },
      { type: 'produce', payload: { id: 'e1', resource: 'fuel', amount: 300 } },
      { type: 'draw-random', payload: { count: 3 } },
      { type: 'advance', payload: { ticks: 5 } },
    ];
    const mcpApplied = await callTool('sim_dispatch', { sessionId: 'parity', commands: cmds });

    const vmCreated = JSON.parse(vm1.CrafteraHost.create(JSON.stringify({ seed: 42 })));
    assert.equal(vmCreated.stateHash, mcpCreated.payload.stateHash);
    const vmApplied = JSON.parse(vm1.CrafteraHost.apply(JSON.stringify(cmds)));
    assert.equal(vmApplied.tick, 5);
    assert.equal(vmApplied.stateHash, mcpApplied.payload.stateHash);

    // 2. Build bundle with external game rules/ + content/ dirs + aliases + entry
    const externalRulesDir = path.join(tmpDir, 'external-game', 'rules');
    const externalContentDir = path.join(tmpDir, 'external-game', 'content');
    fs.mkdirSync(externalRulesDir, { recursive: true });
    fs.mkdirSync(externalContentDir, { recursive: true });

    fs.writeFileSync(
      path.join(externalContentDir, 'gameConfig.json'),
      JSON.stringify({ title: 'External Game Smoke', startingGold: 7500, warmupTicks: 3 }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(externalRulesDir, 'gameEntry.js'),
      [
        "'use strict';",
        "const kernel = require('@craftera/kernel');",
        "const config = require('../content/gameConfig.json');",
        'globalThis.CrafteraHost.registerHandler("bootstrap", (argJson) => {',
        '  const opts = argJson ? JSON.parse(argJson) : {};',
        '  const seed = opts.seed !== undefined ? opts.seed : 99;',
        '  const k = kernel.createKernel({ seed });',
        '  k.apply([',
        "    { type: 'create-entity', payload: { components: { kind: 'treasury', title: config.title } } },",
        "    { type: 'define-resource', payload: { name: 'gold', unit: 'coin' } },",
        "    { type: 'open-inventory', payload: { id: 'e1' } },",
        "    { type: 'produce', payload: { id: 'e1', resource: 'gold', amount: config.startingGold } },",
        "    { type: 'advance', payload: { ticks: config.warmupTicks } },",
        '  ]);',
        '  return { title: config.title, tick: k.tick, stateHash: k.stateHash() };',
        '});',
      ].join('\n'),
      'utf8'
    );

    const extOut1 = path.join(tmpDir, 'out', 'external-game-1.bundle.js');
    const extOut2 = path.join(tmpDir, 'out', 'external-game-2.bundle.js');
    const bundleArgs = {
      extraDirs: [
        { prefix: 'rules', dir: externalRulesDir },
        { prefix: 'content', dir: externalContentDir },
      ],
      aliases: [{ from: '@craftera/kernel', to: 'simulation/kernel/index.js' }],
      entry: 'rules/gameEntry.js',
    };

    const extBuilt1 = await callTool('sim_bundle_quickjs', { outFile: extOut1, ...bundleArgs });
    const extBuilt2 = await callTool('sim_bundle_quickjs', { outFile: extOut2, minify: true, ...bundleArgs });

    assert.equal(extBuilt1.isError, false);
    assert.equal(extBuilt1.payload.ok, true);
    assert.equal(extBuilt1.payload.sha256, extBuilt2.payload.sha256, 'bundle output must be deterministic');
    assert.equal(extBuilt1.payload.bytes, extBuilt2.payload.bytes);
    assert.equal(extBuilt2.payload.minified, false);
    assert.ok(extBuilt2.payload.note, 'minify: true should document unminified deterministic output');
    assert.ok(extBuilt1.payload.modules.includes('rules/gameEntry.js'));
    assert.ok(extBuilt1.payload.modules.includes('content/gameConfig.json'));
    assert.equal(extBuilt1.payload.entry, 'rules/gameEntry.js');

    const extCode = fs.readFileSync(extOut1, 'utf8');
    const { sandbox: vm2 } = runBundleInIsolatedVm(extCode, 'external-game.bundle.js');
    assert.equal(typeof vm2.require, 'undefined');
    assert.equal(typeof vm2.process, 'undefined');
    assert.ok(vm2.CrafteraHost);

    const info = JSON.parse(vm2.CrafteraHost.call('info', ''));
    assert.equal(info.ok, true);
    assert.deepEqual(info.result.handlers, ['bootstrap']);

    const bootRes = JSON.parse(vm2.CrafteraHost.call('app:bootstrap', JSON.stringify({ seed: 99 })));
    assert.equal(bootRes.ok, true);
    assert.equal(bootRes.result.title, 'External Game Smoke');
    assert.equal(bootRes.result.tick, 3);

    // Parity against direct Node kernel execution
    const refExt = kernelModule.createKernel({ seed: 99 });
    refExt.apply([
      { type: 'create-entity', payload: { components: { kind: 'treasury', title: 'External Game Smoke' } } },
      { type: 'define-resource', payload: { name: 'gold', unit: 'coin' } },
      { type: 'open-inventory', payload: { id: 'e1' } },
      { type: 'produce', payload: { id: 'e1', resource: 'gold', amount: 7500 } },
      { type: 'advance', payload: { ticks: 3 } },
    ]);
    assert.equal(bootRes.result.stateHash, refExt.stateHash());

    // 3. Reject external rules that import Node.js builtins
    const badRulesDir = path.join(tmpDir, 'bad-game', 'rules');
    fs.mkdirSync(badRulesDir, { recursive: true });
    fs.writeFileSync(
      path.join(badRulesDir, 'bad.js'),
      "const fs = require('node:fs'); module.exports = fs;\n",
      'utf8'
    );
    const badBundle = await callTool('sim_bundle_quickjs', {
      outFile: path.join(tmpDir, 'out', 'bad.bundle.js'),
      extraDirs: [{ prefix: 'rules', dir: badRulesDir }],
    });
    assert.equal(badBundle.isError, true);
    assert.equal(badBundle.payload.ok, false);
    assert.match(badBundle.payload.error, /refuses Node\.js builtin/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
