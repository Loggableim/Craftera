'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const contract = require('../simulation/contract.js');

const ROOT = path.resolve(__dirname, '..');
const SHA = 'a'.repeat(64);

test('contract identifies ADR-SIM-001 and schema version 1', () => {
  assert.strictEqual(contract.SCHEMA_VERSION, 1);
  assert.strictEqual(contract.DECISION_ID, 'ADR-SIM-001');
  assert.strictEqual(contract.ID_STRATEGY, 'deterministic-counter-from-seed');
  const adr = fs.readFileSync(path.join(ROOT, 'docs', 'adr', 'ADR-SIM-001-simulation-kernel.md'), 'utf8');
  assert.ok(adr.includes('ADR-SIM-001'));
  assert.ok(adr.includes('host-agnostic JavaScript kernel'));
  assert.ok(adr.includes('Godot 4 is presentation'));
});

test('standalone kernel and public contract agree on envelope identifiers', () => {
  const kernelProtocol = require('../simulation/kernel/protocol.js');
  assert.strictEqual(contract.SCHEMA_VERSION, kernelProtocol.CONTRACT_VERSION);
  assert.deepStrictEqual(contract.MESSAGE_TYPES, kernelProtocol.MESSAGE_TYPES);
});

test('command envelope copies payload and rejects invalid commands', () => {
  const payload = { job: 'farm' };
  const envelope = contract.createCommandEnvelope(3, [{ type: 'assign', payload }]);
  assert.strictEqual(envelope.contract, 1);
  assert.strictEqual(envelope.type, 'command');
  assert.strictEqual(envelope.tick, 3);
  assert.deepStrictEqual(envelope.commands, [{ type: 'assign', payload: { job: 'farm' } }]);
  payload.job = 'mutated';
  assert.strictEqual(envelope.commands[0].payload.job, 'farm');
  const nested = { crew: { size: 2 } };
  const nestedEnvelope = contract.createCommandEnvelope(1, [{ type: 'note', payload: nested }]);
  nested.crew.size = 9;
  assert.strictEqual(nestedEnvelope.commands[0].payload.crew.size, 2);

  assert.throws(() => contract.createCommandEnvelope(-1, []), TypeError);
  assert.throws(() => contract.createCommandEnvelope(1.5, []), TypeError);
  assert.throws(() => contract.createCommandEnvelope(0, null), TypeError);
  assert.throws(() => contract.createCommandEnvelope(0, [{ type: '' }]), TypeError);
  assert.throws(() => contract.createCommandEnvelope(0, [{ type: 'x', payload: [] }]), TypeError);
  assert.throws(() => contract.createCommandEnvelope(0, [{ type: 'x', payload: null }]), TypeError);
});

test('all envelope constructors require a safe integer tick', () => {
  const constructors = [
    (tick) => contract.createCommandEnvelope(tick, []),
    (tick) => contract.createQueryEnvelope(tick, 'snapshot'),
    (tick) => contract.createSnapshotEnvelope({ tick, stateHash: SHA, state: {}, events: [] }),
    (tick) => contract.createErrorEnvelope(tick, 'invalid-command', 'rejected'),
  ];
  for (const create of constructors) {
    assert.strictEqual(create(Number.MAX_SAFE_INTEGER).tick, Number.MAX_SAFE_INTEGER);
    assert.throws(() => create(Number.MAX_SAFE_INTEGER + 1), TypeError);
  }
});

test('command envelope rejects missing entries and preserves an empty batch', () => {
  const sparse = [{ type: 'create-entity' }];
  sparse.length = 2;
  assert.throws(() => contract.createCommandEnvelope(0, sparse), /commands\[1\] is missing/);
  assert.deepStrictEqual(contract.createCommandEnvelope(0, []).commands, []);
});

test('query and snapshot envelopes enforce tick, hash and plain state', () => {
  const query = contract.createQueryEnvelope(0, 'snapshot');
  assert.deepStrictEqual(query, { contract: 1, type: 'query', tick: 0, name: 'snapshot' });
  assert.throws(() => contract.createQueryEnvelope(0, '  '), TypeError);

  const events = [{ type: 'noted' }];
  const state = { tick: 2, nested: { n: 1 } };
  const snapshot = contract.createSnapshotEnvelope({
    tick: 2,
    stateHash: SHA,
    state,
    events,
  });
  events.push({ type: 'later' });
  events[0].type = 'changed';
  state.nested.n = 9;
  assert.strictEqual(snapshot.events.length, 1);
  assert.strictEqual(snapshot.events[0].type, 'noted');
  assert.strictEqual(snapshot.state.nested.n, 1);
  assert.strictEqual(snapshot.stateHash, SHA);
  assert.throws(() => contract.createSnapshotEnvelope({
    tick: 0,
    stateHash: 'abc',
    state: {},
    events: [],
  }), TypeError);
  assert.throws(() => contract.createSnapshotEnvelope({
    tick: 0,
    stateHash: SHA,
    state: [],
    events: [],
  }), TypeError);
});

test('error envelopes carry a code and do not invent state', () => {
  const error = contract.createErrorEnvelope(4, 'invalid-command', 'rejected');
  assert.deepStrictEqual(error, {
    contract: 1,
    type: 'error',
    tick: 4,
    code: 'invalid-command',
    message: 'rejected',
  });
  assert.strictEqual(Object.hasOwn(error, 'state'), false);
  assert.throws(() => contract.createErrorEnvelope(0, '  ', 'x'), TypeError);
  assert.throws(() => contract.createErrorEnvelope(0, 'code', null), TypeError);
});

test('only in-process hosts are authoritative', () => {
  assert.strictEqual(contract.hostAuthority('node-in-process'), 'authoritative');
  assert.strictEqual(contract.hostAuthority('godot-in-process'), 'authoritative');
  assert.strictEqual(contract.hostAuthority('godot-presentation'), 'non-authoritative');
  assert.strictEqual(contract.hostAuthority('node-development-bridge'), 'non-authoritative');
  assert.throws(() => contract.hostAuthority('second-simulation'), TypeError);
});

test('simulation kernel and contract stay free of host builtins', () => {
  const kernelIndex = path.join(ROOT, 'simulation', 'kernel', 'index.js');
  assert.strictEqual(fs.existsSync(kernelIndex), true);
  const files = [path.join(ROOT, 'simulation', 'contract.js')];
  walk(path.join(ROOT, 'simulation', 'kernel'), (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length > 2);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of contract.KERNEL_FORBIDDEN_BUILTINS) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require("node:${builtin}")`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require("${builtin}")`), false, label);
    }
  }
});

test('generic layers do not import the game pack or simulation kernel', () => {
  const forbidden = /(?:require\(|from\s+)['"][^'"]*(?:games\/the-last-100|simulation\/)/;
  const hits = [];
  for (const layer of contract.GENERIC_LAYERS) {
    walk(path.join(ROOT, layer), (file) => {
      if (!file.endsWith('.js')) return;
      const text = fs.readFileSync(file, 'utf8');
      if (forbidden.test(text)) hits.push(path.relative(ROOT, file));
    });
  }
  assert.deepStrictEqual(hits, []);
});

function walk(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}
