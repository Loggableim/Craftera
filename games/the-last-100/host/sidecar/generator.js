'use strict';

// Prototype: four production cycles to failure. One spare part restores one
// condition point; the host owns repair duration and any day-cycle effects.
const TARIFF = Object.freeze({ condition: 4, wear: 1, output: 1, resource: 'spare-parts' });

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function read(state, { deviceId, stockId }) {
  if (!state?.entities?.[deviceId] || !state?.inventories?.[stockId]) {
    fail('generator-invalid-identity', 'Generator entity and stock inventory must exist.');
  }
  const structure = state.plant?.structures?.[deviceId];
  if (!structure) return null;
  if (structure.stock !== stockId || !structure.finished ||
      structure.wear !== TARIFF.wear || structure.conditionMax !== TARIFF.condition ||
      structure.output?.resource !== 'power' || structure.output?.stock !== stockId ||
      structure.output?.amount !== TARIFF.output) {
    fail('generator-conflict', 'Existing structure does not match the generator contract.');
  }
  return structure;
}

function setupBatch(state, ids) {
  if (read(state, ids)) return [];
  const { deviceId: id, stockId: stock } = ids;
  const materialDefinition = Object.hasOwn(state.resources, TARIFF.resource) ? [] : [{
    type: 'define-resource', payload: { name: TARIFF.resource, unit: 'count' },
  }];
  return [
    ...materialDefinition,
    // Migration represents an already-built starter asset. Seed and spend the
    // required construction unit in one atomic batch, leaving stocks unchanged.
    { type: 'produce', payload: { id: stock, resource: TARIFF.resource, amount: 1 } },
    { type: 'open-structure', payload: { id, work: 1, wear: TARIFF.wear, condition: TARIFF.condition, stock, materials: [{ resource: TARIFF.resource, amount: 1 }] } },
    { type: 'start-structure', payload: { id } },
    { type: 'work-structure', payload: { id, amount: 1 } },
    { type: 'finish-structure', payload: { id } },
    { type: 'set-output', payload: { id, stock, resource: 'power', amount: TARIFF.output } },
  ];
}

function project(state, ids) {
  const structure = read(state, ids);
  if (!structure) return { installed: false };
  const missing = structure.conditionMax - structure.condition;
  const available = state.inventories[ids.stockId][TARIFF.resource] || 0;
  return {
    installed: true, deviceId: ids.deviceId, condition: structure.condition,
    conditionMax: structure.conditionMax, status: structure.status,
    output: TARIFF.output, repairResource: TARIFF.resource, repairCost: missing,
    canRepair: missing > 0 && available >= missing,
  };
}

function runBatch(state, ids) {
  const structure = read(state, ids);
  if (!structure) fail('generator-missing', 'Generator is not installed.');
  if (structure.status !== 'up') fail('generator-down', 'Generator is not operating.');
  return [{ type: 'run-structure', payload: { id: ids.deviceId } }];
}

function repairBatch(state, ids) {
  const view = project(state, ids);
  if (!view.installed) fail('generator-missing', 'Generator is not installed.');
  if (view.repairCost === 0) fail('generator-intact', 'Generator is already intact.');
  if (!view.canRepair) fail('insufficient-materials', 'Not enough spare parts.');
  return [{
    type: 'maintain-structure',
    payload: { id: ids.deviceId, stock: ids.stockId, resource: TARIFF.resource, amount: view.repairCost },
  }];
}

module.exports = { TARIFF, setupBatch, project, runBatch, repairBatch };
