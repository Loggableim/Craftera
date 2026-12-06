'use strict';

const { loadKernel } = require('../../../simulation/kernel');
const { CALENDAR_V1, CALENDAR_V2, TICKS_PER_DAY, readCalendarId } = require('../host/calendar');
const { livingIds } = require('../host/dayCycle');

const VERSION = 'last100-survival-v1';
const VERSION_V2 = 'last100-survival-v2';
const MAX_DAYS = 365;
const ENTRY_POPULATION = 100;
const SUPPLY_DAMAGE = Object.freeze({ food: 8, water: 18, oxygen: 32 });

function benchmarkError(code, message) {
  return Object.assign(new Error(message), { code });
}

function benchmarkCalendarId(version) {
  if (version === VERSION) return CALENDAR_V1;
  if (version === VERSION_V2) return CALENDAR_V2;
  throw benchmarkError('benchmark-version-unavailable', 'The saved benchmark requires evaluator ' + version);
}

function requireBenchmarkCalendar(state, stockId, version) {
  if (readCalendarId(state, stockId) !== benchmarkCalendarId(version)) {
    throw benchmarkError('benchmark-calendar-mismatch', 'The benchmark and bunker calendar versions differ.');
  }
}

function command(type, payload) {
  return { type, payload };
}

function hazardsOn(day) {
  const hazards = [];
  if (day % 7 === 0) hazards.push('generator-outage');
  if (day % 14 === 0) hazards.push('raid');
  if (day % 30 === 0) hazards.push('filter-clog');
  return hazards;
}

function dailySupplies(state, stockId, living, hazards) {
  const commands = [];
  const rooms = state.entities[stockId].components.builtRooms;
  const built = new Set(Array.isArray(rooms) ? rooms : []);
  const stock = { ...state.inventories[stockId] };
  const quantity = (resource) => (Object.hasOwn(stock, resource) ? stock[resource] : 0);
  function transfer(type, resource, amount) {
    if (amount === 0) return;
    commands.push(command(type, { id: stockId, resource, amount }));
    stock[resource] = quantity(resource) + (type === 'produce' ? amount : -amount);
  }
  function consume(resource, amount) {
    if (quantity(resource) < amount) return false;
    transfer('consume', resource, amount);
    return true;
  }
  function produce(resource, amount) {
    if (!Object.hasOwn(state.resources, resource)) return;
    transfer('produce', resource, Math.min(amount, Number.MAX_SAFE_INTEGER - quantity(resource)));
  }

  if (!hazards.includes('generator-outage') && consume('fuel', 1)) produce('power', 8);
  if (consume('power', 2)) produce('water', 105);
  if (consume('power', 2)) produce('oxygen', hazards.includes('filter-clog') ? 50 : 100);
  if (built.has('room.hydroponics') && quantity('water') >= living + 5 && consume('power', 3)) {
    consume('water', 5);
    produce('food', 100);
  }

  const raid = hazards.includes('raid');
  const raidRepelled = raid && built.has('room.security') && quantity('ammunition') >= 1 && consume('power', 1);
  if (raidRepelled) consume('ammunition', 1);
  const shortages = {};
  let shortageDamage = 0;
  for (const [resource, damage] of Object.entries(SUPPLY_DAMAGE)) {
    const served = Math.min(quantity(resource), living);
    transfer('consume', resource, served);
    shortages[resource] = living - served;
    shortageDamage += Math.ceil(damage * shortages[resource] / living);
  }
  return { commands, shortages, shortageDamage, raidRepelled, raidDamage: raid && !raidRepelled ? 20 : 0 };
}

function applyResidentEffects(commands, state, residents, day, supplies) {
  const damage = supplies.shortageDamage + supplies.raidDamage;
  let alive = residents.length;
  for (const id of residents) {
    const life = state.lives[id];
    // Each benchmark day advances one age step in the selected calendar.
    if (life.lifespan - life.age <= day) {
      commands.push(command('age', { id, amount: day }));
      alive -= 1;
      continue;
    }
    const health = state.health[id];
    const hit = Math.min(damage, health.value - health.min);
    if (hit > 0) commands.push(command('change-health', { id, delta: -hit }));
    if (damage > 0 && health.value - hit === health.min) {
      const cause = supplies.raidDamage > 0 ? 'benchmark-raid' : 'benchmark-shortage';
      commands.push(command('age', { id, amount: day }), command('end-life', { id, cause }));
      alive -= 1;
    } else if (day === MAX_DAYS) {
      commands.push(command('age', { id, amount: day }));
    }
  }
  return alive;
}

/**
 * Run the common endurance scenario from a trusted host's kernel save.
 * The saved world is only loaded into a new kernel. A benchmark never applies
 * its commands to the live bunker. Time and hazards start at benchmark day 1.
 */
function runSurvivalBenchmark({ kernelSave, stockId, version = VERSION }) {
  const kernel = loadKernel(kernelSave);
  let state = kernel.exportState();
  if (typeof stockId !== 'string' || !Object.hasOwn(state.inventories, stockId)) {
    throw benchmarkError('invalid-bunker-stock', 'Benchmark needs the bunker inventory.');
  }
  requireBenchmarkCalendar(state, stockId, version);
  const residents = livingIds(state);
  if (residents.length !== ENTRY_POPULATION) {
    throw benchmarkError('population-ineligible', 'Benchmark entry requires exactly 100 living residents.');
  }
  if (kernel.tick > Number.MAX_SAFE_INTEGER - MAX_DAYS * TICKS_PER_DAY) {
    throw benchmarkError('invalid-benchmark-tick', 'Benchmark needs room to advance the simulation clock.');
  }
  const checkpointHash = kernel.stateHash();
  const missingHealth = residents.filter((id) => !Object.hasOwn(state.health, id));
  if (missingHealth.length > 0) {
    kernel.apply(missingHealth.map((id) => command('open-health', { id, min: 0, max: 100, value: 100 })));
    state = kernel.exportState();
  }

  const startTick = kernel.tick;
  const days = [];
  let survivors = residents.length;
  for (let day = 1; day <= MAX_DAYS && survivors > 0; day += 1) {
    if (day > 1) state = kernel.exportState();
    const alive = livingIds(state);
    const hazards = hazardsOn(day);
    const supplies = dailySupplies(state, stockId, alive.length, hazards);
    survivors = applyResidentEffects(supplies.commands, state, alive, day, supplies);
    supplies.commands.push(command('advance', { ticks: TICKS_PER_DAY }));
    kernel.apply(supplies.commands);
    days.push({
      day,
      hazards,
      shortages: supplies.shortages,
      raidRepelled: supplies.raidRepelled,
      residentsRemaining: survivors,
    });
  }

  const reason = survivors === 0 ? 'extinction' : 'time-limit';
  const elapsedTicks = kernel.tick - startTick;
  return {
    version,
    checkpointHash,
    finalStateHash: kernel.stateHash(),
    initialResidents: residents.length,
    residentsRemaining: survivors,
    reason,
    elapsedTicks,
    survivalTicks: survivors === 0 ? elapsedTicks - TICKS_PER_DAY : elapsedTicks,
    days,
  };
}

module.exports = {
  VERSION, VERSION_V2, benchmarkCalendarId, requireBenchmarkCalendar, runSurvivalBenchmark,
};
