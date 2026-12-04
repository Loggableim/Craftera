'use strict';

/**
 * Last 100 host day cycle.
 *
 * Kernel `advance` only moves the clock. This host applies daily food/water
 * consume, ages living residents, and strikes armed waves when a day
 * completes (tick divisible by ticksPerDay). Deterministic: same state and
 * tick step → same commands. Godot does not own these rules.
 */

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.prototype.hasOwnProperty.call(slot, resource)) return 0;
  return slot[resource];
}

function livingIds(state) {
  const ids = Object.keys(state.lives).sort();
  const out = [];
  for (let i = 0; i < ids.length; i += 1) {
    if (state.lives[ids[i]].alive) out.push(ids[i]);
  }
  return out;
}

function armedWaveIds(state) {
  const waves = state.defense && state.defense.waves ? state.defense.waves : {};
  const ids = Object.keys(waves).sort();
  const out = [];
  for (let i = 0; i < ids.length; i += 1) {
    if (waves[ids[i]].status === 'armed') out.push(ids[i]);
  }
  return out;
}

function pushConsume(commands, state, stockId, resource, amount) {
  if (!Number.isSafeInteger(amount) || amount < 1) return false;
  if (stockOf(state, stockId, resource) < amount) return false;
  commands.push({
    type: 'consume',
    payload: { id: stockId, resource, amount },
  });
  return true;
}

/**
 * Build daily effect commands for the current kernel state.
 * Does not include advance.
 */
function buildDailyEffectCommands(state, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const stockId = opts.stockId;
  if (typeof stockId !== 'string' || stockId.length === 0) {
    throw new Error('stockId is required');
  }
  const alive = livingIds(state);
  const living = alive.length;
  const commands = [];
  let foodOk = true;
  let waterOk = true;
  if (living > 0) {
    foodOk = pushConsume(commands, state, stockId, 'food', living);
    waterOk = pushConsume(commands, state, stockId, 'water', living);
  }
  for (let i = 0; i < alive.length; i += 1) {
    commands.push({ type: 'age', payload: { id: alive[i], amount: 1 } });
  }
  const waves = armedWaveIds(state);
  for (let i = 0; i < waves.length; i += 1) {
    commands.push({ type: 'strike-wave', payload: { id: waves[i] } });
  }
  return {
    commands,
    living,
    foodConsumed: foodOk ? living : 0,
    waterConsumed: waterOk ? living : 0,
    shortage: living > 0 && (!foodOk || !waterOk),
    ages: living,
    strikes: waves.length,
  };
}

/**
 * Advance `ticks` hour-steps. On each completed content day, apply consume,
 * age, and strike hooks before the advance that lands on the day boundary.
 *
 * @param {{ apply: Function, exportState: Function, tick: number }} kernel
 * @param {{
 *   ticks: number,
 *   stockId: string,
 *   ticksPerDay?: number,
 *   beforeDay?: (kernel: object, state: object) => void,
 * }} options
 */
function advanceWithDayCycle(kernel, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const ticks = opts.ticks;
  const stockId = opts.stockId;
  const ticksPerDay = opts.ticksPerDay === undefined ? 24 : opts.ticksPerDay;
  const beforeDay = opts.beforeDay;
  if (!Number.isInteger(ticks) || ticks < 1) {
    throw new Error('ticks must be a positive integer');
  }
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    throw new Error('ticksPerDay must be a positive integer');
  }
  if (typeof stockId !== 'string' || stockId.length === 0) {
    throw new Error('stockId is required');
  }

  let foodConsumed = 0;
  let waterConsumed = 0;
  let aged = 0;
  let struck = 0;
  let shortages = 0;
  let daysApplied = 0;

  for (let step = 0; step < ticks; step += 1) {
    const state = kernel.exportState();
    const nextTick = state.tick + 1;
    const commands = [];
    if (nextTick % ticksPerDay === 0) {
      // Production belongs to the calling game mode and precedes daily consumption.
      if (beforeDay) beforeDay(kernel, state);
      const day = buildDailyEffectCommands(beforeDay ? kernel.exportState() : state, { stockId });
      for (let i = 0; i < day.commands.length; i += 1) {
        commands.push(day.commands[i]);
      }
      foodConsumed += day.foodConsumed;
      waterConsumed += day.waterConsumed;
      aged += day.ages;
      struck += day.strikes;
      if (day.shortage) shortages += 1;
      daysApplied += 1;
    }
    commands.push({ type: 'advance', payload: { ticks: 1 } });
    kernel.apply(commands);
  }

  return {
    advanced: ticks,
    daysApplied,
    foodConsumed,
    waterConsumed,
    aged,
    struck,
    shortages,
  };
}

module.exports = {
  buildDailyEffectCommands,
  advanceWithDayCycle,
  livingIds,
  stockOf,
};
