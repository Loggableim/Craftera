'use strict';

/**
 * The Last 100 maintenance / wear stubs.
 * Tick and use-tag wear. Threshold tags only. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const infraTable = require('../games/the-last-100/content/infrastructure.json');
const { createInfrastructureRules } = require('../games/the-last-100/rules/infrastructure');
const {
  ERROR_CODES,
  MaintenanceError,
  createMaintenanceRules,
} = require('../games/the-last-100/rules/maintenance');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'maintenance');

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
  return createMaintenanceRules();
}

test('maintenance is not Slice A and is optional', () => {
  const maintenance = rules();
  assert.strictEqual(maintenance.notInSliceA, true);
  assert.strictEqual(maintenance.includedInSliceA, false);
  assert.strictEqual(maintenance.optionalSlice, true);
  assert.strictEqual(maintenance.appliedToKernel, false);
  assert.strictEqual(maintenance.ticksPerDay, 24);
  assert.strictEqual(maintenance.tickDurationHours, 1);
  assert.strictEqual(maintenance.wearPerTick, 1);
  assert.deepStrictEqual(maintenance.assetKinds, ['equipment', 'room']);
  assert.deepStrictEqual(maintenance.bandIds, ['intact', 'worn', 'damaged', 'failing', 'failed']);
  assert.strictEqual(maintenance.thresholds.failed, 100);
  assert.throws(
    () => createMaintenanceRules({ includedInSliceA: true }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('wear accumulates from ticks and use tags across fail thresholds', () => {
  const maintenance = rules();
  let bay = maintenance.registerAsset(maintenance.createBay(), {
    id: 'eq.pump',
    kind: 'equipment',
  });
  assert.strictEqual(bay.assets[0].wear, 0);
  assert.strictEqual(bay.assets[0].bandId, 'intact');
  assert.strictEqual(bay.events[0].appliedToKernel, false);

  bay = maintenance.advanceWear(bay, { ticks: 30 });
  assert.strictEqual(bay.tick, 30);
  assert.strictEqual(maintenance.inspect(bay, 'eq.pump').bandId, 'worn');
  assert.ok(maintenance.inspect(bay, 'eq.pump').effects.includes('wear.worn'));
  assert.strictEqual(bay.events[0].type, 'asset-worn');
  assert.strictEqual(bay.events[0].appliedToKernel, false);

  bay = maintenance.recordUse(bay, { assetId: 'eq.pump', tags: ['production', 'filter-load'] });
  assert.strictEqual(maintenance.inspect(bay, 'eq.pump').wear, 34);

  bay = maintenance.advanceWear(bay, { ticks: 20 });
  assert.strictEqual(maintenance.inspect(bay, 'eq.pump').bandId, 'damaged');
  assert.ok(maintenance.inspect(bay, 'eq.pump').effects.includes('wear.damaged'));

  bay = maintenance.registerAsset(bay, { id: 'room.ventilation', kind: 'room' });
  bay = maintenance.damage(bay, { assetId: 'room.ventilation', amount: 100 });
  const failed = maintenance.inspect(bay, 'room.ventilation');
  assert.strictEqual(failed.bandId, 'failed');
  assert.ok(failed.effects.includes('wear.failed'));
  assert.ok(failed.effects.includes('infrastructure-fault'));
  assert.strictEqual(failed.effects.includes('edge-broken'), false);
  assert.strictEqual(failed.appliedToKernel, false);
});

test('repair and damage emit tags; failed edgeId composes with infra.breakEdge', () => {
  const maintenance = rules();
  const infra = createInfrastructureRules(infraTable);
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.ventilation', needs: ['power'], provides: ['air'] });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-vent',
    from: 'room.generator',
    to: 'room.ventilation',
    network: 'power',
  });

  let bay = maintenance.registerAsset(maintenance.createBay(), {
    id: 'eq.vent-fan',
    kind: 'equipment',
    edgeId: 'cable.gen-vent',
  });
  bay = maintenance.damage(bay, { assetId: 'eq.vent-fan', amount: 100 });
  assert.strictEqual(bay.events[0].type, 'asset-failed');
  assert.ok(bay.events[0].effects.includes('edge-broken'));
  assert.strictEqual(bay.events[0].edgeId, 'cable.gen-vent');
  assert.strictEqual(bay.events[0].appliedToKernel, false);

  graph = infra.breakEdge(graph, bay.events[0].edgeId);
  assert.strictEqual(graph.events[0].type, 'edge-broken');
  assert.strictEqual(graph.events[0].edgeId, 'cable.gen-vent');

  bay = maintenance.repair(bay, { assetId: 'eq.vent-fan', amount: 100 });
  assert.strictEqual(bay.events[0].type, 'asset-repaired');
  assert.strictEqual(maintenance.inspect(bay, 'eq.vent-fan').bandId, 'intact');
  assert.deepStrictEqual(maintenance.inspect(bay, 'eq.vent-fan').effects, []);

  assert.throws(
    () => maintenance.repair(bay, { assetId: 'eq.vent-fan', amount: 1 }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.ALREADY_INTACT,
  );
  assert.throws(
    () => maintenance.advanceWear(bay, { ticks: 0 }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.INVALID_TICKS,
  );
  assert.throws(
    () => maintenance.damage(bay, { assetId: 'eq.missing', amount: 1 }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.UNKNOWN_ASSET,
  );
  assert.throws(
    () => maintenance.registerAsset(bay, { id: 'eq.vent-fan', kind: 'equipment' }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.DUPLICATE_ASSET,
  );
  assert.throws(
    () => maintenance.registerAsset(bay, { id: 'eq.x', kind: 'turret' }),
    (error) => error instanceof MaintenanceError && error.code === ERROR_CODES.UNKNOWN_KIND,
  );
});

test('maintenance sources stay free of kernel, infrastructure, and host builtins', () => {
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
    assert.strictEqual(source.includes("require('./infrastructure')"), false, label);
    assert.strictEqual(source.includes("require('../infrastructure')"), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
