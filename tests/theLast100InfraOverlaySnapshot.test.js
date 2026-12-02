'use strict';

/**
 * Projector from an infrastructure-rules graph to overlay edges.
 * Does not spawn a presentation runtime and does not claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const infrastructureTable = require('../games/the-last-100/content/infrastructure.json');
const { createInfrastructureRules } = require('../games/the-last-100/rules/infrastructure');
const { projectNetworkOverlay } = require('../games/the-last-100/presentation');

const PRESENTATION = path.join(
  path.resolve(__dirname, '..'),
  'games',
  'the-last-100',
  'presentation',
);

function sampleGraph() {
  const infra = createInfrastructureRules(infrastructureTable);
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.ventilation', needs: ['power'], provides: ['air'] });
  graph = infra.addNode(graph, { id: 'room.water-treatment', provides: ['water'] });
  graph = infra.addNode(graph, { id: 'room.canteen', needs: ['water'] });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-vent',
    from: 'room.generator',
    to: 'room.ventilation',
    network: 'power',
  });
  graph = infra.addEdge(graph, {
    id: 'pipe.water-canteen',
    from: 'room.water-treatment',
    to: 'room.canteen',
    network: 'water',
  });
  return { infra, graph };
}

test('projectNetworkOverlay marks brokenEdgeIds and leaves intact edges false', () => {
  const { infra, graph } = sampleGraph();
  const broken = infra.breakEdge(graph, 'cable.gen-vent');
  const overlay = projectNetworkOverlay(broken);

  assert.deepStrictEqual(overlay, {
    edges: [
      {
        from: 'room.generator',
        to: 'room.ventilation',
        network: 'power',
        broken: true,
      },
      {
        from: 'room.water-treatment',
        to: 'room.canteen',
        network: 'water',
        broken: false,
      },
    ],
  });
  assert.deepStrictEqual(broken.brokenEdgeIds, ['cable.gen-vent']);
  assert.strictEqual(graph.brokenEdgeIds.length, 0);
});

test('an edge.broken flag is kept even without brokenEdgeIds', () => {
  const overlay = projectNetworkOverlay({
    edges: [
      { from: 'room.generator', to: 'room.ventilation', network: 'air', broken: true },
      { from: 'room.workshop', to: 'room.storage', network: 'power' },
    ],
  });
  assert.strictEqual(overlay.edges[0].broken, true);
  assert.strictEqual(overlay.edges[1].broken, false);
  assert.strictEqual(Object.hasOwn(overlay.edges[0], 'id'), false);
});

test('incomplete edges and a missing graph produce no invented lines', () => {
  const overlay = projectNetworkOverlay({
    edges: [
      { from: 'room.generator', to: '', network: 'power' },
      { from: 'room.generator', network: 'water' },
      null,
    ],
  });
  assert.deepStrictEqual(overlay, { edges: [] });
  assert.deepStrictEqual(projectNetworkOverlay(null), { edges: [] });
  assert.deepStrictEqual(projectNetworkOverlay(undefined), { edges: [] });
});

test('overlay projector does not load the simulation kernel', () => {
  const source = fs.readFileSync(path.join(PRESENTATION, 'networkOverlay.js'), 'utf8');
  assert.match(source, /function projectNetworkOverlay/);
  assert.match(source, /brokenEdgeIds/);
  assert.match(source, /not a playable game/i);
  assert.doesNotMatch(source, /require\([^)]*simulation\/kernel/);
  assert.doesNotMatch(source, /require\([^)]*rules\/infrastructure/);
});
