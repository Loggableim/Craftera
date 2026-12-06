'use strict';

const CALENDAR_V1 = 'last100-calendar-v1';
const CALENDAR_V2 = 'last100-calendar-v2';
// These constants belong to the versioned profiles. A different clock needs a new profile.
const TICKS_PER_DAY = 24;
const DAYS_PER_YEAR = 365;

function calendarError(code, message) {
  return Object.assign(new Error(message), { code });
}

function requireCalendarId(calendarId) {
  if (calendarId !== CALENDAR_V1 && calendarId !== CALENDAR_V2) {
    throw calendarError('unknown-calendar-version', 'The world uses an unsupported calendar.');
  }
  return calendarId;
}

/** Older worlds had no calendar marker and advanced the authored age index daily. */
function readCalendarId(state, stockId) {
  const components = state.entities[stockId]?.components;
  if (!components) throw calendarError('invalid-calendar-stock', 'The bunker calendar needs its inventory entity.');
  if (!Object.hasOwn(components, 'calendarId')) return CALENDAR_V1;
  return requireCalendarId(components.calendarId);
}

/** Translate authored whole-year ages at the point where a new life begins. */
function catalogLife(ageYears, lifespanYears, calendarId = CALENDAR_V2) {
  const multiplier = requireCalendarId(calendarId) === CALENDAR_V2 ? DAYS_PER_YEAR : 1;
  if (!Number.isSafeInteger(ageYears) || !Number.isSafeInteger(lifespanYears)
      || ageYears < 0 || ageYears >= lifespanYears
      || lifespanYears > Math.floor(Number.MAX_SAFE_INTEGER / multiplier)) {
    throw calendarError('invalid-calendar-life', 'Expected whole-year ages below a valid lifespan.');
  }
  return { age: ageYears * multiplier, lifespan: lifespanYears * multiplier };
}

module.exports = { CALENDAR_V1, CALENDAR_V2, TICKS_PER_DAY, DAYS_PER_YEAR, catalogLife, readCalendarId };
