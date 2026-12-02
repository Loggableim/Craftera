'use strict';

/**
 * The Last 100 infrastructure network rules.
 * Downstream-only faults, one-shot critical pause, no auto-route.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const table = require('../games/the-last-100/content/infrastructure.json');
const {
  ERROR_CODES,
  DEFAULT_CRITICAL_NODE_IDS,
  InfrastructureError,
  createInfrastructureRules,
} = require('../games/the-last-100/rules/infrastructure');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'infrastructure');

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

function rules() {
  return createInfrastructureRules(table);
}

function connectedPower() {
  const infra = rules();
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.water-treatment', needs: ['power'], provides: ['water'] });
  graph = infra.addNode(graph, { id: 'room.ventilation', needs: ['power'], provides: ['air'] });
  graph = infra.addNode(graph, { id: 'room.clinic', needs: ['power', 'water'] });
  graph = infra.addNode(graph, { id: 'room.hydroponics', needs: ['power', 'water'] });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-water',
    from: 'room.generator',
    to: 'room.water-treatment',
    network: 'power',
  });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-vent',
    from: 'room.generator',
    to: 'room.ventilation',
    network: 'power',
  });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-clinic',
    from: 'room.generator',
    to: 'room.clinic',
    network: 'power',
  });
  graph = infra.addEdge(graph, {
    id: 'pipe.water-clinic',
    from: 'room.water-treatment',
    to: 'room.clinic',
    network: 'water',
  });
  graph = infra.addEdge(graph, {
    id: 'pipe.water-hydro',
    from: 'room.water-treatment',
    to: 'room.hydroponics',
    network: 'water',
  });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-hydro',
    from: 'room.generator',
    to: 'room.hydroponics',
    network: 'power',
  });
  return { infra, graph: infra.evaluate(graph) };
}

test('a broken edge disables only downstream consumers', () => {
  const { infra, graph } = connectedPower();
  assert.strictEqual(infra.isPowered(graph, 'room.generator', 'power'), true);
  assert.strictEqual(infra.isPowered(graph, 'room.water-treatment', 'power'), true);

  const broken = infra.evaluate(infra.breakEdge(graph, 'cable.gen-water'));
  assert.strictEqual(infra.isPowered(broken, 'room.generator', 'power'), true);
  assert.strictEqual(infra.isPowered(broken, 'room.water-treatment', 'power'), false);
  assert.strictEqual(infra.isPowered(broken, 'room.ventilation', 'power'), true);
  assert.ok(broken.events.some((event) => (
    event.type === 'network-lost'
    && event.nodeId === 'room.water-treatment'
    && event.network === 'power'
  )));
});

test('a second intact path keeps a room live (redundancy, no auto-route)', () => {
  const infra = rules();
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.storage', needs: ['power'] });
  graph = infra.addEdge(graph, {
    id: 'cable.a',
    from: 'room.generator',
    to: 'room.storage',
    network: 'power',
  });
  graph = infra.addEdge(graph, {
    id: 'cable.b',
    from: 'room.generator',
    to: 'room.storage',
    network: 'power',
  });
  graph = infra.evaluate(graph);
  const oneBroken = infra.evaluate(infra.breakEdge(graph, 'cable.a'));
  assert.strictEqual(infra.isPowered(oneBroken, 'room.storage', 'power'), true);

  const bothBroken = infra.evaluate(infra.breakEdge(oneBroken, 'cable.b'));
  assert.strictEqual(infra.isPowered(bothBroken, 'room.storage', 'power'), false);

  let island = infra.createGraph();
  island = infra.addNode(island, { id: 'room.generator', provides: ['power'] });
  island = infra.addNode(island, { id: 'room.storage', needs: ['power'] });
  island = infra.evaluate(island);
  assert.strictEqual(infra.isPowered(island, 'room.storage', 'power'), false);
  assert.strictEqual(island.edges.length, 0);
});

test('critical rooms request a one-shot pause when they go dark', () => {
  const { infra, graph } = connectedPower();
  assert.deepStrictEqual(DEFAULT_CRITICAL_NODE_IDS.slice(), ['room.ventilation', 'room.clinic']);
  assert.strictEqual(graph.pauseRequested, false);

  const dark = infra.evaluate(infra.breakEdge(graph, 'cable.gen-vent'));
  assert.strictEqual(infra.isPowered(dark, 'room.ventilation', 'power'), false);
  assert.strictEqual(dark.pauseRequested, true);
  assert.deepStrictEqual(dark.pauseRooms, ['room.ventilation']);
  assert.ok(dark.events.some((event) => (
    event.type === 'critical-pause-requested' && event.nodeId === 'room.ventilation'
  )));

  const acked = infra.acknowledgePause(dark);
  assert.strictEqual(acked.pauseRequested, false);
  const stillDark = infra.evaluate(acked);
  assert.strictEqual(stillDark.pauseRequested, false);
  assert.strictEqual(infra.isPowered(stillDark, 'room.ventilation', 'power'), false);

  const restored = infra.evaluate(infra.repairEdge(stillDark, 'cable.gen-vent'));
  assert.strictEqual(infra.isPowered(restored, 'room.ventilation', 'power'), true);
  const darkAgain = infra.evaluate(infra.breakEdge(restored, 'cable.gen-vent'));
  assert.strictEqual(darkAgain.pauseRequested, true);
});

test('clinic going dark from lost water also pauses once; producer cascade stays downstream', () => {
  const { infra, graph } = connectedPower();
  const brokenPower = infra.evaluate(infra.breakEdge(graph, 'cable.gen-water'));
  assert.strictEqual(infra.isPowered(brokenPower, 'room.water-treatment', 'power'), false);
  assert.strictEqual(infra.isPowered(brokenPower, 'room.water-treatment', 'water'), false);
  assert.strictEqual(infra.isPowered(brokenPower, 'room.hydroponics', 'power'), true);
  assert.strictEqual(infra.isPowered(brokenPower, 'room.hydroponics', 'water'), false);
  assert.strictEqual(infra.isPowered(brokenPower, 'room.clinic', 'power'), true);
  assert.strictEqual(infra.isPowered(brokenPower, 'room.clinic', 'water'), false);
  assert.strictEqual(brokenPower.pauseRequested, true);
  assert.ok(brokenPower.pauseRooms.includes('room.clinic'));
});

test('rejects invalid nodes, edges, and pause with no pending confirmation', () => {
  const infra = rules();
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });

  assert.throws(
    () => infra.addNode(graph, { id: 'room.generator', provides: ['power'] }),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.DUPLICATE_NODE,
  );
  assert.throws(
    () => infra.addEdge(graph, {
      id: 'cable.x',
      from: 'room.generator',
      to: 'room.missing',
      network: 'power',
    }),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.UNKNOWN_NODE,
  );
  assert.throws(
    () => infra.addEdge(graph, {
      id: 'cable.loop',
      from: 'room.generator',
      to: 'room.generator',
      network: 'power',
    }),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.INVALID_EDGE,
  );
  assert.throws(
    () => infra.addEdge(graph, {
      id: 'cable.x',
      from: 'room.generator',
      to: 'room.generator',
      network: 'steam',
    }),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.UNKNOWN_NETWORK,
  );
  assert.throws(
    () => infra.breakEdge(graph, 'cable.missing'),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.UNKNOWN_EDGE,
  );
  assert.throws(
    () => infra.acknowledgePause(graph),
    (error) => error instanceof InfrastructureError && error.code === ERROR_CODES.NOTHING_TO_ACKNOWLEDGE,
  );
});

test('infrastructure sources stay free of kernel and host builtins', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('godot'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
});
