'use strict';

const { livingIds, stockOf } = require('../dayCycle');
const generator = require('./generator');

const FUEL_COST = 1;
// One fueled cycle covers eighteen two-power supply shifts with six in reserve.
const FUELED_OUTPUT = 42;

function finish(projection, reason, commands = []) {
  return Object.freeze({
    commands: Object.freeze(commands.map(({ type, payload }) => Object.freeze({
      type,
      payload: Object.freeze(payload),
    }))),
    projection: Object.freeze({ ...projection, ready: reason === null, reason }),
  });
}

/** Plans a single optional dispatch at the daily boundary. Apply the whole batch. */
function planPowerDispatch(state, { stockId, deviceId, powerDemand }) {
  if (!Number.isSafeInteger(powerDemand) || powerDemand < 0) {
    throw Object.assign(new Error('Planned power demand must be a non-negative integer.'), {
      code: 'invalid-power-demand',
    });
  }
  const powerReserve = stockOf(state, stockId, 'power');
  const projection = {
    workerId: null,
    powerDemand,
    powerReserve,
    potentialPower: Math.min(FUELED_OUTPUT, Number.MAX_SAFE_INTEGER - powerReserve),
    fuelCost: FUEL_COST,
    wear: generator.TARIFF.wear,
  };
  if (powerDemand === 0) return finish(projection, 'no-demand');
  if (powerReserve >= powerDemand) return finish(projection, 'reserve-sufficient');
  if (!state.entities[deviceId] || !state.inventories[stockId]) return finish(projection, 'generator-missing');

  const ids = { deviceId, stockId };
  const view = generator.project(state, ids);
  if (!view.installed) return finish(projection, 'generator-missing');
  if (view.status !== 'up') return finish(projection, 'generator-down');

  const operators = livingIds(state).filter((id) => state.entities[id].components.job === 'job.operate-generator');
  if (operators.length === 0) return finish(projection, 'operator-unavailable');
  const post = state.plant.posts[deviceId];
  if (post) {
    if (post.holders.some((id) => state.lives[id]?.alive === false)) {
      return finish(projection, 'post-holder-dead');
    }
    const seatedOperator = operators.find((id) => post.holders.includes(id));
    if (!seatedOperator) return finish(projection, 'operator-not-seated');
    projection.workerId = seatedOperator;
  } else {
    projection.workerId = operators[0];
  }

  const needs = state.plant.needs[deviceId] || [];
  if (needs.some((network) => state.plant.status[deviceId]?.[network] !== true)) {
    return finish(projection, 'utility-dark');
  }
  if (stockOf(state, stockId, 'fuel') < FUEL_COST) return finish(projection, 'insufficient-fuel');

  const output = { id: deviceId, stock: stockId, resource: 'power' };
  return finish(projection, null, [
    { type: 'consume', payload: { id: stockId, resource: 'fuel', amount: FUEL_COST } },
    { type: 'set-output', payload: { ...output, amount: projection.potentialPower } },
    ...generator.runBatch(state, ids),
    { type: 'set-output', payload: { ...output, amount: view.output } },
  ]);
}

module.exports = { planPowerDispatch };
