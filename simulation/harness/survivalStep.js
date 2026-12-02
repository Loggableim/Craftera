'use strict';

/**
 * Host-side survival day step for the acceptance harness.
 *
 * Kernel `advance` only moves the clock. This module builds the consume,
 * age, and strike-wave commands that a headless host must apply so a
 * multi-tick run changes inventories and ages. Scenario rules stay outside
 * the kernel. Deterministic: same state → same command list.
 *
 * `ageMode: 'daily'` ages every living resident each day (honest across
 * ticks; cost scales with residents × days). `ageMode: 'end'` ages once
 * after the run by `days` (same final ages when nobody dies mid-run; used
 * by the 20×100×365 gate so journal growth stays tractable).
 */

function cmd(type, payload) {
  return { type, payload };
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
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

/**
 * Build one day of survival commands from a frozen kernel state snapshot.
 *
 * @param {object} state exported kernel state
 * @param {{
 *   stockId: string,
 *   resource?: string,
 *   rationPerLife?: number,
 *   ageAmount?: number,
 *   age?: boolean,
 *   strikeArmed?: boolean,
 *   advanceTicks?: number,
 * }} options
 */
function buildSurvivalDayCommands(state, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const stockId = opts.stockId;
  if (typeof stockId !== 'string' || stockId.length === 0) {
    throw new Error('stockId is required');
  }
  const resource = opts.resource || 'rations';
  const rationPerLife = opts.rationPerLife === undefined ? 1 : opts.rationPerLife;
  const ageAmount = opts.ageAmount === undefined ? 1 : opts.ageAmount;
  const doAge = opts.age !== false;
  const strikeArmed = opts.strikeArmed !== false;
  const advanceTicks = opts.advanceTicks === undefined ? 1 : opts.advanceTicks;

  if (!Number.isSafeInteger(rationPerLife) || rationPerLife < 1) {
    throw new Error('rationPerLife must be a positive safe integer');
  }
  if (!Number.isSafeInteger(ageAmount) || ageAmount < 1) {
    throw new Error('ageAmount must be a positive safe integer');
  }
  if (!Number.isSafeInteger(advanceTicks) || advanceTicks < 1) {
    throw new Error('advanceTicks must be a positive safe integer');
  }

  const alive = livingIds(state);
  const living = alive.length;
  const rationAsked = living * rationPerLife;
  const available = stockOf(state, stockId, resource);
  const shortage = rationAsked > 0 && available < rationAsked;
  const rationApplied = shortage ? 0 : rationAsked;

  const commands = [];
  if (rationApplied > 0) {
    commands.push(cmd('consume', {
      id: stockId,
      resource,
      amount: rationApplied,
    }));
  }
  let ages = 0;
  if (doAge) {
    for (let i = 0; i < alive.length; i += 1) {
      commands.push(cmd('age', { id: alive[i], amount: ageAmount }));
      ages += 1;
    }
  }
  let strikes = 0;
  if (strikeArmed) {
    const waves = armedWaveIds(state);
    for (let i = 0; i < waves.length; i += 1) {
      commands.push(cmd('strike-wave', { id: waves[i] }));
      strikes += 1;
    }
  }
  commands.push(cmd('advance', { ticks: advanceTicks }));

  return {
    commands,
    living,
    rationAsked,
    rationApplied,
    shortage,
    ages,
    strikes,
  };
}

function ageLivingCommands(state, amount) {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new Error('age amount must be a positive safe integer');
  }
  const alive = livingIds(state);
  const commands = [];
  for (let i = 0; i < alive.length; i += 1) {
    commands.push(cmd('age', { id: alive[i], amount }));
  }
  return { commands, ages: alive.length, amount };
}

/**
 * Apply `days` survival day steps to a live kernel.
 *
 * When `ageMode` is `end` and nobody dies mid-run (caller stocks enough and
 * lifespan covers the span), commands for every day are built up front and
 * applied in one batch so journal growth stays linear for the 365-day gate.
 *
 * @param {{ apply: Function, exportState: Function }} kernel
 * @param {{
 *   stockId: string,
 *   days?: number,
 *   resource?: string,
 *   rationPerLife?: number,
 *   ageAmount?: number,
 *   ageMode?: 'daily'|'end',
 *   strikeArmed?: boolean,
 *   advanceTicks?: number,
 * }} options
 */
function applySurvivalDays(kernel, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const days = opts.days === undefined ? 1 : opts.days;
  const ageMode = opts.ageMode === 'end' ? 'end' : 'daily';
  if (!Number.isSafeInteger(days) || days < 1) {
    throw new Error('days must be a positive safe integer');
  }

  if (ageMode === 'daily') {
    let consumed = 0;
    let aged = 0;
    let struck = 0;
    let shortages = 0;
    for (let day = 0; day < days; day += 1) {
      const step = buildSurvivalDayCommands(kernel.exportState(), {
        stockId: opts.stockId,
        resource: opts.resource,
        rationPerLife: opts.rationPerLife,
        ageAmount: opts.ageAmount,
        age: true,
        strikeArmed: opts.strikeArmed,
        advanceTicks: opts.advanceTicks,
      });
      if (step.commands.length > 0) kernel.apply(step.commands);
      consumed += step.rationApplied;
      aged += step.ages;
      struck += step.strikes;
      if (step.shortage) shortages += 1;
    }
    return { days, consumed, aged, struck, shortages, ageMode };
  }

  const resource = opts.resource || 'rations';
  const rationPerLife = opts.rationPerLife === undefined ? 1 : opts.rationPerLife;
  const strikeArmed = opts.strikeArmed !== false;
  const advanceTicks = opts.advanceTicks === undefined ? 1 : opts.advanceTicks;
  const start = kernel.exportState();
  const alive = livingIds(start);
  const living = alive.length;
  let rations = stockOf(start, opts.stockId, resource);
  const waves = strikeArmed ? armedWaveIds(start) : [];
  const commands = [];
  let consumed = 0;
  let struck = 0;
  let shortages = 0;
  for (let day = 0; day < days; day += 1) {
    const need = living * rationPerLife;
    if (need > 0 && rations >= need) {
      commands.push(cmd('consume', {
        id: opts.stockId,
        resource,
        amount: need,
      }));
      rations -= need;
      consumed += need;
    } else if (need > 0) {
      shortages += 1;
    }
    if (day === 0) {
      for (let i = 0; i < waves.length; i += 1) {
        commands.push(cmd('strike-wave', { id: waves[i] }));
        struck += 1;
      }
    }
    commands.push(cmd('advance', { ticks: advanceTicks }));
  }
  for (let i = 0; i < alive.length; i += 1) {
    commands.push(cmd('age', { id: alive[i], amount: days }));
  }
  if (commands.length > 0) kernel.apply(commands);
  return {
    days,
    consumed,
    aged: alive.length,
    struck,
    shortages,
    ageMode,
  };
}

module.exports = {
  buildSurvivalDayCommands,
  ageLivingCommands,
  applySurvivalDays,
  livingIds,
  stockOf,
};
