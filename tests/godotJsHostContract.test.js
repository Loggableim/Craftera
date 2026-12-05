'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const contract = require('../simulation/contract.js');
const kernelModule = require('../simulation/kernel');
const {
  CONTRACT_VERSION,
  HOST_ROLE,
  KERNEL_METHODS,
  createKernelHost,
} = require('../simulation/hosts/godot/hostContract.js');
const {
  BUNDLE_FORMAT,
  BUNDLE_FORMAT_VERSION,
  KERNEL_ENTRY_ID,
  HOST_CONTRACT_ID,
  bundleKernel,
  writeBundle,
} = require('../simulation/hosts/godot/bundleKernel.js');

const ROOT = path.resolve(__dirname, '..');
const GODOT_HOST_DIR = path.join(ROOT, 'simulation', 'hosts', 'godot');

/**
 * Creates a strictly isolated JS execution context with NO Node.js globals
 * (`require`, `process`, `Buffer`, `fs`, `crypto`, `module`, `exports`,
 * `setTimeout`, `console`), approximating QuickJS-NG (`QJS_BUILD_LIBC=OFF`).
 */
function runBundleInIsolatedVm(code, filename = 'craftera-kernel.bundle.js') {
  const sandbox = Object.create(null);
  const context = vm.createContext(sandbox);
  const returned = vm.runInContext(code, context, { filename });
  return { sandbox, context, returned };
}

function buildMultiSubsystemBatches() {
  return [
    [
      { type: 'create-entity', payload: { components: { kind: 'settlement', name: 'Harbor' } } },
      { type: 'create-entity', payload: { components: { kind: 'person', role: 'lead' } } },
      { type: 'create-entity', payload: { components: { kind: 'person', role: 'engineer' } } },
      { type: 'define-resource', payload: { name: 'credits', unit: 'cent' } },
      { type: 'open-inventory', payload: { id: 'e1' } },
      { type: 'open-inventory', payload: { id: 'e2' } },
      { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 50000 } },
      { type: 'open-need', payload: { id: 'e2', name: 'energy', min: 0, max: 100, value: 80 } },
      { type: 'open-health', payload: { id: 'e2', min: 0, max: 100, value: 90 } },
      { type: 'define-skill', payload: { name: 'systems' } },
      { type: 'grant-proficiency', payload: { id: 'e2', skill: 'systems', level: 3 } },
      { type: 'define-relation', payload: { name: 'trust', min: -100, max: 100 } },
      { type: 'open-relation', payload: { from: 'e2', to: 'e1', name: 'trust', value: 45 } },
      { type: 'begin-life', payload: { id: 'e2', age: 28, lifespan: 85 } },
      { type: 'define-option', payload: { name: 'stay', terms: [{ source: 'need', name: 'energy', weight: 1 }] } },
      { type: 'define-option', payload: { name: 'leave', terms: [{ source: 'constant', value: 50, weight: 1 }] } },
    ],
    [
      { type: 'draw-random', payload: { count: 4 } },
      { type: 'transfer', payload: { from: 'e1', to: 'e2', resource: 'credits', amount: 4500 } },
      { type: 'change-need', payload: { id: 'e2', name: 'energy', delta: -12 } },
      { type: 'change-health', payload: { id: 'e2', delta: -5 } },
      { type: 'change-relation', payload: { from: 'e2', to: 'e1', name: 'trust', delta: 8 } },
      { type: 'decide', payload: { id: 'e2' } },
      { type: 'advance', payload: { ticks: 5 } },
    ],
    [
      { type: 'set-component', payload: { id: 'e1', name: 'tier', value: 2 } },
      { type: 'remove-component', payload: { id: 'e3', name: 'role' } },
      { type: 'produce', payload: { id: 'e1', resource: 'credits', amount: 12000 } },
      { type: 'consume', payload: { id: 'e1', resource: 'credits', amount: 2500 } },
      { type: 'age', payload: { id: 'e2', amount: 1 } },
      { type: 'advance', payload: { ticks: 10 } },
    ],
  ];
}

test('hostContract.js stays free of Node builtins and nondeterministic globals', () => {
  const source = fs.readFileSync(path.join(GODOT_HOST_DIR, 'hostContract.js'), 'utf8');
  const forbidden = [
    'Math.random',
    'Date.now',
    'new Date',
    'setTimeout',
    'setInterval',
    'node:fs',
    'node:path',
    'node:crypto',
    'process.',
    'Buffer',
    'require(',
  ];
  for (const token of forbidden) {
    assert.strictEqual(source.includes(token), false, `hostContract.js must not contain ${token}`);
  }
});

test('bundleKernel produces deterministic pure-JS single-file output and rejects Node builtins', () => {
  const first = bundleKernel();
  const second = bundleKernel();

  assert.strictEqual(first.format, BUNDLE_FORMAT);
  assert.strictEqual(first.formatVersion, BUNDLE_FORMAT_VERSION);
  assert.strictEqual(first.schemaVersion, kernelModule.SCHEMA_VERSION);
  assert.strictEqual(first.code, second.code);
  assert.strictEqual(first.sha256, second.sha256);
  assert.match(first.sha256, /^[0-9a-f]{64}$/);
  assert.strictEqual(first.code.includes('\r\n'), false, 'bundle must normalize to LF');
  assert.strictEqual(first.code.includes(ROOT), false, 'bundle must not leak absolute host paths');

  const kernelFiles = fs.readdirSync(path.join(ROOT, 'simulation', 'kernel'))
    .filter((name) => name.endsWith('.js'))
    .sort();
  assert.strictEqual(first.modules.length, kernelFiles.length + 1);
  assert.ok(first.modules.includes(KERNEL_ENTRY_ID));
  assert.ok(first.modules.includes(HOST_CONTRACT_ID));

  assert.throws(
    () => bundleKernel({
      extraModules: [
        { id: 'game/bad.js', source: "const fs = require('node:fs'); module.exports = fs;" },
      ],
    }),
    /refuses Node\.js builtin/,
  );

  assert.throws(
    () => bundleKernel({
      extraModules: [
        { id: 'game/badCrypto.js', source: "const c = require('crypto'); module.exports = c;" },
      ],
    }),
    /refuses Node\.js builtin/,
  );
});

test('isolated VM bundle produces bit-identical stateHash and saveJson as Node kernel across seeds', () => {
  const bundle = bundleKernel();
  const batches = buildMultiSubsystemBatches();
  const seeds = [7, 42, 'harbor-city-seed-alpha'];

  for (const seed of seeds) {
    const { sandbox, returned } = runBundleInIsolatedVm(bundle.code);
    assert.strictEqual(returned, sandbox.CrafteraHost);
    assert.strictEqual(typeof sandbox.require, 'undefined');
    assert.strictEqual(typeof sandbox.process, 'undefined');
    assert.strictEqual(typeof sandbox.Buffer, 'undefined');
    assert.strictEqual(sandbox.CrafteraBundleMeta.format, BUNDLE_FORMAT);
    assert.strictEqual(sandbox.CrafteraBundleMeta.hostRole, HOST_ROLE);
    assert.strictEqual(sandbox.CrafteraBundleMeta.contractVersion, CONTRACT_VERSION);

    const vmHost = sandbox.CrafteraHost;
    const nodeHost = createKernelHost(kernelModule);
    const nodeKernel = kernelModule.createKernel({ seed });

    assert.strictEqual(vmHost.hasKernel(), false);

    const createdVm = JSON.parse(vmHost.create(JSON.stringify({ seed })));
    const createdNodeHost = JSON.parse(nodeHost.create(JSON.stringify({ seed })));

    assert.strictEqual(vmHost.hasKernel(), true);
    assert.strictEqual(createdVm.stateHash, nodeKernel.stateHash());
    assert.strictEqual(createdNodeHost.stateHash, nodeKernel.stateHash());
    assert.strictEqual(vmHost.stateHash(), nodeKernel.stateHash());
    assert.strictEqual(vmHost.saveJson(), nodeKernel.saveJson());
    assert.strictEqual(vmHost.exportStateJson(), kernelModule.canonicalJson(nodeKernel.exportState()));
    assert.strictEqual(vmHost.tick(), nodeKernel.tick);

    for (let i = 0; i < batches.length; i += 1) {
      const batch = batches[i];
      const batchJson = JSON.stringify(batch);

      if (i === 1) {
        // Also verify applyEnvelope parity with simulation/contract.js envelopes
        const envelope = contract.createCommandEnvelope(nodeKernel.tick, batch);
        const envJson = JSON.stringify(envelope);
        const nodeEvents = nodeKernel.applyEnvelope(envelope);
        const vmRes = JSON.parse(vmHost.applyEnvelope(envJson));
        const nodeHostRes = JSON.parse(nodeHost.applyEnvelope(envJson));
        assert.deepStrictEqual(vmRes.events, nodeEvents);
        assert.deepStrictEqual(nodeHostRes.events, nodeEvents);
      } else {
        const nodeEvents = nodeKernel.apply(batch);
        const vmRes = JSON.parse(vmHost.apply(batchJson));
        const nodeHostRes = JSON.parse(nodeHost.apply(batchJson));
        assert.deepStrictEqual(vmRes.events, nodeEvents);
        assert.deepStrictEqual(nodeHostRes.events, nodeEvents);
      }

      assert.strictEqual(vmHost.tick(), nodeKernel.tick);
      assert.strictEqual(vmHost.stateHash(), nodeKernel.stateHash());
      assert.strictEqual(nodeHost.stateHash(), nodeKernel.stateHash());
      assert.strictEqual(vmHost.saveJson(), nodeKernel.saveJson());
      assert.strictEqual(nodeHost.saveJson(), nodeKernel.saveJson());
      assert.strictEqual(vmHost.exportStateJson(), kernelModule.canonicalJson(nodeKernel.exportState()));
    }

    // Bidirectional cross-host save/load interchangeability
    const vmSave = vmHost.saveJson();
    const nodeSave = nodeKernel.saveJson();
    assert.strictEqual(vmSave, nodeSave);

    const followUp = [
      { type: 'draw-random', payload: { count: 2 } },
      { type: 'advance', payload: { ticks: 7 } },
    ];

    // Load VM save into Node kernel
    const nodeFromVmSave = kernelModule.loadKernel(vmSave);
    assert.strictEqual(nodeFromVmSave.stateHash(), vmHost.stateHash());
    nodeFromVmSave.apply(followUp);

    // Load Node save into a fresh isolated VM instance
    const { sandbox: sandbox2 } = runBundleInIsolatedVm(bundle.code);
    const vmHost2 = sandbox2.CrafteraHost;
    const loadedRes = JSON.parse(vmHost2.load(nodeSave));
    assert.strictEqual(loadedRes.stateHash, nodeSave ? nodeKernel.stateHash() : '');
    vmHost2.apply(JSON.stringify(followUp));

    assert.strictEqual(vmHost2.tick(), nodeFromVmSave.tick);
    assert.strictEqual(vmHost2.stateHash(), nodeFromVmSave.stateHash());
    assert.strictEqual(vmHost2.saveJson(), nodeFromVmSave.saveJson());
  }
});

test('CrafteraHost.call(method, argJson) matches C++ bridge contract and keeps state intact on errors', () => {
  const bundle = bundleKernel();
  const { sandbox } = runBundleInIsolatedVm(bundle.code);
  const host = sandbox.CrafteraHost;

  const preInfo = JSON.parse(host.call('info', ''));
  assert.strictEqual(preInfo.ok, true);
  assert.strictEqual(preInfo.result.hasKernel, false);
  assert.strictEqual(preInfo.result.hostRole, HOST_ROLE);
  assert.deepStrictEqual(preInfo.result.methods, [...KERNEL_METHODS]);

  // Calling kernel methods before create/load returns structured error envelope
  const noKernelRes = JSON.parse(host.call('stateHash', ''));
  assert.strictEqual(noKernelRes.ok, false);
  assert.strictEqual(noKernelRes.error.code, 'no-kernel');

  // Create via call()
  const created = JSON.parse(host.call('create', '123'));
  assert.strictEqual(created.ok, true);
  assert.strictEqual(created.result.tick, 0);

  const nodeKernel = kernelModule.createKernel({ seed: 123 });
  assert.strictEqual(created.result.stateHash, nodeKernel.stateHash());

  // Apply valid commands via call()
  const stepped = JSON.parse(host.call('apply', JSON.stringify([
    { type: 'create-entity', payload: { components: { label: 'hq' } } },
    { type: 'advance', payload: { ticks: 3 } },
  ])));
  assert.strictEqual(stepped.ok, true);
  assert.strictEqual(stepped.result.tick, 3);

  nodeKernel.apply([
    { type: 'create-entity', payload: { components: { label: 'hq' } } },
    { type: 'advance', payload: { ticks: 3 } },
  ]);
  assert.strictEqual(stepped.result.stateHash, nodeKernel.stateHash());

  // Error cases must not mutate authoritative state
  const badJson = JSON.parse(host.call('apply', '{not-json'));
  assert.strictEqual(badJson.ok, false);
  assert.strictEqual(badJson.error.code, 'invalid-json');

  const wrongTick = JSON.parse(host.call('applyEnvelope', JSON.stringify(
    contract.createCommandEnvelope(99, [{ type: 'advance', payload: { ticks: 1 } }]),
  )));
  assert.strictEqual(wrongTick.ok, false);
  assert.strictEqual(wrongTick.error.code, 'tick-mismatch');

  const unknownMethod = JSON.parse(host.call('doesNotExist', ''));
  assert.strictEqual(unknownMethod.ok, false);
  assert.strictEqual(unknownMethod.error.code, 'unknown-method');

  // Verify hash, tick, saveJson, and snapshotJson remain intact and exact
  assert.strictEqual(JSON.parse(host.call('tick', '')).result, 3);
  assert.strictEqual(JSON.parse(host.call('stateHash', '')).result, nodeKernel.stateHash());
  assert.strictEqual(JSON.parse(host.call('saveJson', '')).result, nodeKernel.saveJson());

  const snap = JSON.parse(JSON.parse(host.call('snapshotJson', '')).result);
  assert.strictEqual(snap.stateHash, nodeKernel.stateHash());
  assert.strictEqual(snap.tick, 3);

  const resetRes = JSON.parse(host.call('reset', ''));
  assert.strictEqual(resetRes.ok, true);
  assert.strictEqual(host.hasKernel(), false);
});

test('bundler packages game rules + JSON content packs + aliases and exposes app:* handlers in isolated VM', () => {
  const bundle = bundleKernel({
    aliases: {
      '../../vendor/craftera/simulation/kernel': 'simulation/kernel/index.js',
    },
    extraModules: [
      {
        id: 'content/economy.json',
        json: { startingCashCents: 12000000, currency: 'EUR' },
      },
      {
        id: 'rules/gameAdapter.js',
        source: [
          "'use strict';",
          "const kernel = require('../../vendor/craftera/simulation/kernel');",
          "const economy = require('../content/economy.json');",
          'let gameKernel = null;',
          'globalThis.CrafteraHost.registerApp({',
          '  newGame(argJson) {',
          '    const opts = argJson ? JSON.parse(argJson) : {};',
          '    gameKernel = kernel.createKernel({ seed: opts.seed || 7 });',
          '    gameKernel.apply([',
          "      { type: 'define-resource', payload: { name: 'cash', unit: 'cent' } },",
          "      { type: 'create-entity', payload: { components: { kind: 'company', currency: economy.currency } } },",
          "      { type: 'open-inventory', payload: { id: 'e1' } },",
          "      { type: 'produce', payload: { id: 'e1', resource: 'cash', amount: economy.startingCashCents } },",
          '    ]);',
          '    return { tick: gameKernel.tick, stateHash: gameKernel.stateHash(), cash: economy.startingCashCents };',
          '  },',
          '  advanceDays(argJson) {',
          '    const days = argJson ? JSON.parse(argJson).days : 1;',
          "    gameKernel.apply([{ type: 'advance', payload: { ticks: days } }]);",
          '    return { tick: gameKernel.tick, stateHash: gameKernel.stateHash() };',
          '  },',
          '});',
        ].join('\n'),
      },
    ],
    entryModule: 'rules/gameAdapter.js',
  });

  const { sandbox } = runBundleInIsolatedVm(bundle.code);
  const host = sandbox.CrafteraHost;

  const info = JSON.parse(host.call('info', ''));
  assert.deepStrictEqual(info.result.handlers, ['advanceDays', 'newGame']);

  const started = JSON.parse(host.call('app:newGame', '{"seed":7}'));
  assert.strictEqual(started.ok, true);
  assert.strictEqual(started.result.cash, 12000000);
  assert.strictEqual(started.result.tick, 0);

  const stepped = JSON.parse(host.call('app:advanceDays', '{"days":5}'));
  assert.strictEqual(stepped.ok, true);
  assert.strictEqual(stepped.result.tick, 5);

  // Verify exact parity against Node kernel running identical commands
  const refKernel = kernelModule.createKernel({ seed: 7 });
  refKernel.apply([
    { type: 'define-resource', payload: { name: 'cash', unit: 'cent' } },
    { type: 'create-entity', payload: { components: { kind: 'company', currency: 'EUR' } } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'cash', amount: 12000000 } },
    { type: 'advance', payload: { ticks: 5 } },
  ]);
  assert.strictEqual(stepped.result.stateHash, refKernel.stateHash());

  const missingHandler = JSON.parse(host.call('app:nope', ''));
  assert.strictEqual(missingHandler.ok, false);
  assert.strictEqual(missingHandler.error.code, 'unknown-handler');
});

test('writeBundle and extraDirs package directory trees of .js rules and .json content deterministically', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-ub009-'));
  try {
    const outFile = path.join(tmpDir, 'nested', 'craftera-kernel.bundle.js');
    const written = writeBundle(outFile);
    const onDisk = fs.readFileSync(outFile, 'utf8');
    const expected = bundleKernel();
    assert.strictEqual(onDisk, expected.code);
    assert.strictEqual(written.sha256, expected.sha256);
    assert.strictEqual(Buffer.byteLength(onDisk, 'utf8'), written.byteLength);

    // Also test extraDirs recursive directory bundling (.js + .json)
    const rulesDir = path.join(tmpDir, 'game', 'rules');
    const contentDir = path.join(tmpDir, 'game', 'content');
    fs.mkdirSync(rulesDir, { recursive: true });
    fs.mkdirSync(contentDir, { recursive: true });
    fs.writeFileSync(
      path.join(contentDir, 'config.json'),
      JSON.stringify({ packVersion: '1.0.0', initialTicks: 4 }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(rulesDir, 'entry.js'),
      [
        "'use strict';",
        "const cfg = require('../content/config.json');",
        'globalThis.CrafteraHost.registerHandler("bootstrap", () => {',
        '  const created = JSON.parse(globalThis.CrafteraHost.create("77"));',
        '  const advanced = JSON.parse(globalThis.CrafteraHost.apply(JSON.stringify([{ type: "advance", payload: { ticks: cfg.initialTicks } }])));',
        '  return { packVersion: cfg.packVersion, startHash: created.stateHash, finalHash: advanced.stateHash, tick: advanced.tick };',
        '});',
      ].join('\n'),
      'utf8',
    );

    const gameBundleA = bundleKernel({
      extraDirs: [
        { prefix: 'rules', dir: rulesDir },
        { prefix: 'content', dir: contentDir },
      ],
      entryModule: 'rules/entry.js',
    });
    const gameBundleB = bundleKernel({
      extraDirs: [
        { prefix: 'rules', dir: rulesDir },
        { prefix: 'content', dir: contentDir },
      ],
      entryModule: 'rules/entry.js',
    });
    assert.strictEqual(gameBundleA.sha256, gameBundleB.sha256);
    assert.ok(gameBundleA.modules.includes('rules/entry.js'));
    assert.ok(gameBundleA.modules.includes('content/config.json'));

    const { sandbox } = runBundleInIsolatedVm(gameBundleA.code);
    const res = JSON.parse(sandbox.CrafteraHost.call('app:bootstrap', ''));
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.result.packVersion, '1.0.0');
    assert.strictEqual(res.result.tick, 4);

    const ref = kernelModule.createKernel({ seed: 77 });
    ref.apply([{ type: 'advance', payload: { ticks: 4 } }]);
    assert.strictEqual(res.result.finalHash, ref.stateHash());
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GDExtension scaffold matches CrafteraJsRuntime class, entry symbol, and zero-rules invariants', () => {
  const gdextDir = path.join(GODOT_HOST_DIR, 'gdextension');
  const hpp = fs.readFileSync(path.join(gdextDir, 'src', 'craftera_js_runtime.hpp'), 'utf8');
  const cpp = fs.readFileSync(path.join(gdextDir, 'src', 'craftera_js_runtime.cpp'), 'utf8');
  const reg = fs.readFileSync(path.join(gdextDir, 'src', 'register_types.cpp'), 'utf8');
  const cmake = fs.readFileSync(path.join(gdextDir, 'CMakeLists.txt'), 'utf8');
  const manifest = fs.readFileSync(path.join(gdextDir, 'craftera_quickjs.gdextension'), 'utf8');

  // Exact class name expected by Godot embedded_js_host.gd
  assert.ok(hpp.includes('class CrafteraJsRuntime : public RefCounted'));
  assert.ok(hpp.includes('GDCLASS(CrafteraJsRuntime, RefCounted)'));
  assert.ok(reg.includes('ClassDB::register_class<CrafteraJsRuntime>()'));

  // Exact entry symbol parity between register_types.cpp and .gdextension manifest
  assert.ok(reg.includes('craftera_quickjs_library_init'));
  assert.ok(manifest.includes('entry_symbol = "craftera_quickjs_library_init"'));

  // Required thin JSON bridge bindings
  for (const method of ['load_bundle', 'load_bundle_file', 'is_loaded', 'eval_json', 'call_host', 'reset', 'get_last_error', 'get_engine_info']) {
    assert.ok(cpp.includes(`D_METHOD("${method}"`), `missing ClassDB binding for ${method}`);
  }

  // Sandboxed zero-libc QuickJS-NG enforced in CMake
  assert.ok(cmake.includes('QJS_BUILD_LIBC OFF'));
  assert.ok(cmake.includes('godot::cpp'));
  assert.ok(cmake.includes('quickjs-ng/quickjs.git'));

  // Multi-platform manifest targets and Godot ConfigFile syntax (; comments only, no BOM)
  const manifestBytes = fs.readFileSync(path.join(gdextDir, 'craftera_quickjs.gdextension'));
  assert.strictEqual(
    manifestBytes[0] === 0xef && manifestBytes[1] === 0xbb && manifestBytes[2] === 0xbf,
    false,
    'craftera_quickjs.gdextension must not contain a UTF-8 BOM',
  );
  assert.strictEqual(
    /^\s*#/m.test(manifest),
    false,
    'craftera_quickjs.gdextension must use semicolon (;) comments for Godot ConfigFile compatibility',
  );
  for (const target of ['windows.release.x86_64', 'linux.release.x86_64', 'macos.release', 'android.release.arm64', 'ios.release']) {
    assert.ok(manifest.includes(target), `manifest missing ${target}`);
  }

  // Zero game-specific rules in C++ GDExtension source
  for (const forbidden of ['the-last-100', 'bunker', 'salary', 'Pulseboard', 'payroll']) {
    assert.strictEqual(hpp.includes(forbidden), false, `hpp must stay game-agnostic (${forbidden})`);
    assert.strictEqual(cpp.includes(forbidden), false, `cpp must stay game-agnostic (${forbidden})`);
  }
});
