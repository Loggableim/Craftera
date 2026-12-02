'use strict';

/**
 * The Last 100 weather / season stubs (after Slice A).
 *
 * Seasons cycle from simulated ticks (1h, 24/day). Weather states carry
 * production/needs modifier tags as data. This module does not apply
 * those tags to the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_CLIMATE: 'invalid-climate',
  UNKNOWN_WEATHER: 'unknown-weather',
  UNKNOWN_SEASON: 'unknown-season',
  INVALID_TICKS: 'invalid-ticks',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const DEFAULT_WEATHER = Object.freeze([
  {
    id: 'weather.clear',
    modifiers: Object.freeze({
      production: Object.freeze([]),
      needs: Object.freeze([]),
    }),
  },
  {
    id: 'weather.heat',
    modifiers: Object.freeze({
      production: Object.freeze(['cooling-demand']),
      needs: Object.freeze(['water-drain']),
    }),
  },
  {
    id: 'weather.cold',
    modifiers: Object.freeze({
      production: Object.freeze(['heating-demand']),
      needs: Object.freeze(['warmth']),
    }),
  },
  {
    id: 'weather.storm',
    modifiers: Object.freeze({
      production: Object.freeze(['surface-halt']),
      needs: Object.freeze(['shelter']),
    }),
  },
  {
    id: 'weather.rain',
    modifiers: Object.freeze({
      production: Object.freeze(['filter-load']),
      needs: Object.freeze([]),
    }),
  },
  {
    id: 'weather.dust',
    modifiers: Object.freeze({
      production: Object.freeze(['filter-load']),
      needs: Object.freeze(['air']),
    }),
  },
  {
    id: 'weather.contamination',
    modifiers: Object.freeze({
      production: Object.freeze(['surface-halt']),
      needs: Object.freeze(['air']),
    }),
  },
]);

const DEFAULT_SEASONS = Object.freeze([
  {
    id: 'season.spring',
    weatherIds: Object.freeze(['weather.clear', 'weather.rain', 'weather.dust']),
  },
  {
    id: 'season.summer',
    weatherIds: Object.freeze(['weather.heat', 'weather.clear', 'weather.storm']),
  },
  {
    id: 'season.autumn',
    weatherIds: Object.freeze(['weather.clear', 'weather.rain', 'weather.dust']),
  },
  {
    id: 'season.winter',
    weatherIds: Object.freeze(['weather.cold', 'weather.storm', 'weather.clear']),
  },
]);

class WeatherError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'WeatherError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new WeatherError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function normalizeWeather(raw, index) {
  assertPlainObject(raw, `weather[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `weather[${index}].id must be a non-empty string`);
  }
  assertPlainObject(raw.modifiers, `${raw.id}.modifiers`);
  const production = Array.isArray(raw.modifiers.production) ? raw.modifiers.production.slice() : [];
  const needs = Array.isArray(raw.modifiers.needs) ? raw.modifiers.needs.slice() : [];
  for (let i = 0; i < production.length; i += 1) {
    if (typeof production[i] !== 'string' || production[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.modifiers.production must be string tags`);
    }
  }
  for (let i = 0; i < needs.length; i += 1) {
    if (typeof needs[i] !== 'string' || needs[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.modifiers.needs must be string tags`);
    }
  }
  return { id: raw.id, modifiers: { production, needs } };
}

function normalizeSeason(raw, index, weatherById) {
  assertPlainObject(raw, `seasons[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `seasons[${index}].id must be a non-empty string`);
  }
  if (!Array.isArray(raw.weatherIds) || raw.weatherIds.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.weatherIds must be a non-empty array`);
  }
  const weatherIds = [];
  for (let i = 0; i < raw.weatherIds.length; i += 1) {
    const id = raw.weatherIds[i];
    if (!weatherById[id]) {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id} references unknown weather ${id}`);
    }
    weatherIds.push(id);
  }
  return { id: raw.id, weatherIds };
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({
      includedInSliceA: false,
      tickDurationHours: 1,
      ticksPerDay: 24,
      daysPerSeason: 30,
    });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'weather stubs are not in Slice A');
  }
  const ticksPerDay = table.ticksPerDay === undefined ? 24 : table.ticksPerDay;
  const tickDurationHours = table.tickDurationHours === undefined ? 1 : table.tickDurationHours;
  const daysPerSeason = table.daysPerSeason === undefined ? 30 : table.daysPerSeason;
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'ticksPerDay must be a positive integer');
  }
  if (!Number.isInteger(tickDurationHours) || tickDurationHours < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'tickDurationHours must be a positive integer');
  }
  if (!Number.isInteger(daysPerSeason) || daysPerSeason < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'daysPerSeason must be a positive integer');
  }

  const rawWeather = Array.isArray(table.weather) && table.weather.length > 0
    ? table.weather
    : DEFAULT_WEATHER;
  const weather = [];
  const weatherById = {};
  for (let i = 0; i < rawWeather.length; i += 1) {
    const entry = normalizeWeather(rawWeather[i], i);
    if (weatherById[entry.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate weather ${entry.id}`);
    weather.push(entry);
    weatherById[entry.id] = entry;
  }

  const rawSeasons = Array.isArray(table.seasons) && table.seasons.length > 0
    ? table.seasons
    : DEFAULT_SEASONS;
  const seasons = [];
  const seasonsById = {};
  for (let i = 0; i < rawSeasons.length; i += 1) {
    const season = normalizeSeason(rawSeasons[i], i, weatherById);
    if (seasonsById[season.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate season ${season.id}`);
    seasons.push(season);
    seasonsById[season.id] = season;
  }

  return {
    ticksPerDay,
    tickDurationHours,
    daysPerSeason,
    weather,
    weatherById,
    seasons,
    seasonsById,
  };
}

function copyClimate(climate) {
  assertPlainObject(climate, 'climate', ERROR_CODES.INVALID_CLIMATE);
  if (!Number.isInteger(climate.tick) || climate.tick < 0) {
    fail(ERROR_CODES.INVALID_CLIMATE, 'climate.tick must be a non-negative integer');
  }
  return {
    tick: climate.tick,
    weatherId: climate.weatherId,
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    tick: next.tick,
    weatherId: next.weatherId,
    events: clonePlain(next.events),
  });
}

function dayOf(tick, ticksPerDay) {
  return Math.floor(tick / ticksPerDay);
}

function seasonAt(catalog, tick) {
  const day = dayOf(tick, catalog.ticksPerDay);
  const index = Math.floor(day / catalog.daysPerSeason) % catalog.seasons.length;
  return catalog.seasons[index];
}

function weatherAt(catalog, tick) {
  const season = seasonAt(catalog, tick);
  const day = dayOf(tick, catalog.ticksPerDay);
  const id = season.weatherIds[day % season.weatherIds.length];
  return catalog.weatherById[id];
}

/**
 * @param {object} [table] optional time / weather table
 */
function createWeatherRules(table) {
  const catalog = normalizeTable(table);

  function requireWeather(weatherId) {
    if (typeof weatherId !== 'string' || weatherId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_WEATHER, 'weatherId must be a non-empty string');
    }
    const weather = catalog.weatherById[weatherId];
    if (!weather) fail(ERROR_CODES.UNKNOWN_WEATHER, `unknown weather ${weatherId}`, { weatherId });
    return weather;
  }

  function createClimate() {
    const weather = weatherAt(catalog, 0);
    return snapshot({
      tick: 0,
      weatherId: weather.id,
      events: [],
    });
  }

  function currentSeason(climateOrTick) {
    const tick = typeof climateOrTick === 'number'
      ? climateOrTick
      : copyClimate(climateOrTick).tick;
    if (!Number.isInteger(tick) || tick < 0) {
      fail(ERROR_CODES.INVALID_TICKS, 'tick must be a non-negative integer', { tick });
    }
    const season = seasonAt(catalog, tick);
    const day = dayOf(tick, catalog.ticksPerDay);
    return freezeDeep({
      seasonId: season.id,
      day,
      tick,
      daysPerSeason: catalog.daysPerSeason,
      ticksPerDay: catalog.ticksPerDay,
    });
  }

  function advanceWeather(climate, input) {
    const next = copyClimate(climate);
    assertPlainObject(input, 'advance', ERROR_CODES.INVALID_CLIMATE);
    const ticks = input.ticks;
    if (!Number.isInteger(ticks) || ticks < 1) {
      fail(ERROR_CODES.INVALID_TICKS, 'ticks must be a positive integer', { ticks });
    }
    next.tick += ticks;
    const weather = weatherAt(catalog, next.tick);
    next.weatherId = weather.id;
    next.events = [{
      type: 'weather-advanced',
      tick: next.tick,
      weatherId: weather.id,
      seasonId: seasonAt(catalog, next.tick).id,
      appliedToKernel: false,
    }];
    return snapshot(next);
  }

  function currentWeather(climate) {
    const next = copyClimate(climate);
    const weather = requireWeather(next.weatherId);
    const season = seasonAt(catalog, next.tick);
    return freezeDeep({
      weatherId: weather.id,
      seasonId: season.id,
      tick: next.tick,
      modifiers: clonePlain(weather.modifiers),
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    ticksPerDay: catalog.ticksPerDay,
    tickDurationHours: catalog.tickDurationHours,
    daysPerSeason: catalog.daysPerSeason,
    seasonIds: catalog.seasons.map((item) => item.id),
    weatherIds: catalog.weather.map((item) => item.id),
    createClimate,
    currentSeason,
    currentWeather,
    advanceWeather,
    weatherOf(weatherId) {
      return freezeDeep(clonePlain(requireWeather(weatherId)));
    },
  });
}

module.exports = {
  ERROR_CODES,
  DEFAULT_WEATHER,
  DEFAULT_SEASONS,
  WeatherError,
  createWeatherRules,
};
