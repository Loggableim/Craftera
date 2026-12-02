'use strict';

/**
 * The Last 100 weather / season stubs.
 * Tick-derived seasons. Modifier tags only. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const time = require('../games/the-last-100/content/time.json');
const {
  ERROR_CODES,
  WeatherError,
  createWeatherRules,
} = require('../games/the-last-100/rules/weather');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'weather');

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
  return createWeatherRules(time);
}

test('pack clock is 1h ticks and 24 per day; weather is not Slice A', () => {
  assert.strictEqual(time.tickDurationHours, 1);
  assert.strictEqual(time.ticksPerDay, 24);
  const weather = rules();
  assert.strictEqual(weather.notInSliceA, true);
  assert.strictEqual(weather.includedInSliceA, false);
  assert.strictEqual(weather.optionalSlice, true);
  assert.strictEqual(weather.appliedToKernel, false);
  assert.strictEqual(weather.ticksPerDay, 24);
  assert.strictEqual(weather.tickDurationHours, 1);
  assert.strictEqual(weather.daysPerSeason, 30);
  assert.deepStrictEqual(weather.seasonIds, [
    'season.spring',
    'season.summer',
    'season.autumn',
    'season.winter',
  ]);
  assert.throws(
    () => createWeatherRules({ ...time, includedInSliceA: true }),
    (error) => error instanceof WeatherError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('currentSeason cycles from tick and day', () => {
  const weather = rules();
  const climate = weather.createClimate();
  assert.strictEqual(weather.currentSeason(climate).seasonId, 'season.spring');
  assert.strictEqual(weather.currentSeason(0).seasonId, 'season.spring');
  assert.strictEqual(weather.currentSeason(24).day, 1);
  assert.strictEqual(weather.currentSeason(24 * 30).seasonId, 'season.summer');
  assert.strictEqual(weather.currentSeason(24 * 60).seasonId, 'season.autumn');
  assert.strictEqual(weather.currentSeason(24 * 90).seasonId, 'season.winter');
  assert.strictEqual(weather.currentSeason(24 * 120).seasonId, 'season.spring');
});

test('advanceWeather updates weather tags without applying them to a kernel', () => {
  const weather = rules();
  let climate = weather.createClimate();
  assert.strictEqual(climate.tick, 0);
  const start = weather.currentWeather(climate);
  assert.strictEqual(start.appliedToKernel, false);
  assert.ok(Array.isArray(start.modifiers.production));
  assert.ok(Array.isArray(start.modifiers.needs));

  climate = weather.advanceWeather(climate, { ticks: 24 * 30 });
  assert.strictEqual(climate.tick, 24 * 30);
  assert.strictEqual(weather.currentSeason(climate).seasonId, 'season.summer');
  const now = weather.currentWeather(climate);
  assert.strictEqual(now.appliedToKernel, false);
  assert.strictEqual(climate.events[0].appliedToKernel, false);
  assert.ok(now.modifiers.production);
  assert.ok(weather.weatherOf('weather.heat').modifiers.production.includes('cooling-demand'));
  assert.ok(weather.weatherOf('weather.dust').modifiers.needs.includes('air'));

  assert.throws(
    () => weather.advanceWeather(climate, { ticks: 0 }),
    (error) => error instanceof WeatherError && error.code === ERROR_CODES.INVALID_TICKS,
  );
  assert.throws(
    () => weather.weatherOf('weather.missing'),
    (error) => error instanceof WeatherError && error.code === ERROR_CODES.UNKNOWN_WEATHER,
  );
});

test('weather sources stay free of kernel and host builtins', () => {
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
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
