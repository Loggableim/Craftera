'use strict';

const { sha256Hex } = require('../../../simulation/kernel');
const { formatEntityId } = require('../../../simulation/kernel/ids');
const refugeeTable = require('../content/refugees.json');
const { capacityCeiling } = require('../content/progression.json');
const { createRefugeeRules } = require('../rules/refugees');
const { livingIds } = require('./dayCycle');
const { catalogLife, readCalendarId } = require('./calendar');

const EVENT_ID = 'event.refugee-at-door';
const DESK_COMPONENT = 'refugeeDesk';
const MAX_ARRIVAL_GROUP = 3; // The authored Knock at the seal incident brings three people.
// Match the current Slice A adult life defaults until the pack defines arrival ages.
const ARRIVAL_AGE = 25;
const ARRIVAL_LIFESPAN = 90;
const rules = createRefugeeRules(refugeeTable);

class RefugeeArrivalError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RefugeeArrivalError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new RefugeeArrivalError(code, message);
}

function readDesk(state, stockId) {
  const components = state.entities[stockId]?.components;
  if (!components || !Object.hasOwn(state.inventories, stockId)) {
    fail('missing-bunker-stock', 'An arrival needs the bunker inventory.');
  }
  return components[DESK_COMPONENT] || [];
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function deskUpdate(stockId, groups) {
  return {
    type: 'set-component',
    payload: { id: stockId, name: DESK_COMPONENT, value: structuredClone(groups) },
  };
}

function upkeepDelta(residentsAdded) {
  // The host day cycle consumes one food and one water for each living resident.
  return { food: residentsAdded, water: residentsAdded };
}

function makePublicOffer(group, living) {
  const members = group.desk.arrivals.map(({ id }) => ({ id, ...rules.preview(group.desk, id) }));
  return freeze({
    occurrenceId: group.occurrenceId,
    members,
    living,
    capacity: capacityCeiling,
    canAdmit: living + members.length <= capacityCeiling,
    upkeepDelta: upkeepDelta(members.length),
  });
}

function prepareArrival(state, { stockId, pending, flags = {}, groupSize = MAX_ARRIVAL_GROUP }) {
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > MAX_ARRIVAL_GROUP) {
    fail('invalid-group-size', `An arrival must contain 1 to ${MAX_ARRIVAL_GROUP} people.`);
  }
  if (pending?.eventId !== EVENT_ID || typeof pending.occurrenceId !== 'string'
    || pending.occurrenceId.trim() === '') {
    fail('invalid-arrival-event', 'Prepare a pending Knock at the seal occurrence.');
  }
  if (flags['flag.closed-hatch'] === true) fail('hatch-closed', 'The hatch is closed to arrivals.');
  const groups = readDesk(state, stockId);
  const { occurrenceId } = pending;
  if (groups.some((group) => group.occurrenceId === occurrenceId)) {
    fail('duplicate-arrival', 'This arrival has already been prepared.');
  }

  const seed = Number.isSafeInteger(state.seed) ? state.seed : parseInt(sha256Hex(String(state.seed)).slice(0, 8), 16);
  let desk = rules.createDesk();
  for (let position = 1; position <= groupSize; position += 1) {
    desk = rules.arrive(desk, { id: `${occurrenceId}-refugee-${position}`, seed });
  }
  const group = { occurrenceId, desk, decision: null };
  return freeze({
    commands: [deskUpdate(stockId, [...groups, group])],
    publicOffer: makePublicOffer(group, livingIds(state).length),
  });
}

function projectArrival(state, { stockId, occurrenceId }) {
  const group = readDesk(state, stockId).find((row) => row.occurrenceId === occurrenceId);
  if (!group || group.decision !== null) return null;
  return makePublicOffer(group, livingIds(state).length);
}

function planArrivalDecision(state, { stockId, occurrenceId, choiceId }) {
  if (choiceId !== 'admit' && choiceId !== 'turn-away') {
    fail('unknown-arrival-choice', 'Choose Admit or Turn them away.');
  }
  const groups = readDesk(state, stockId);
  const index = groups.findIndex((group) => group.occurrenceId === occurrenceId);
  if (index < 0) fail('unknown-arrival', 'This arrival was not offered.');
  const group = groups[index];
  if (group.decision !== null) fail('already-decided', 'This arrival has already been resolved.');

  const livingBefore = livingIds(state).length;
  const admit = choiceId === 'admit';
  const members = group.desk.arrivals;
  if (admit && livingBefore + members.length > capacityCeiling) {
    fail('over-capacity', 'There is not enough room to admit the whole group.');
  }
  const residentIds = [];
  const commands = [];
  const arrivalLife = catalogLife(ARRIVAL_AGE, ARRIVAL_LIFESPAN, readCalendarId(state, stockId));
  let desk = group.desk;
  for (const { id: arrivalId } of members) {
    if (admit) {
      const id = formatEntityId(state.nextEntitySeq + residentIds.length);
      residentIds.push(id);
      commands.push(
        {
          type: 'create-entity',
          payload: { components: { archetype: 'generalist', job: null, locked: false, refugeeArrivalId: arrivalId } },
        },
        { type: 'begin-life', payload: { id, ...arrivalLife } },
      );
      desk = rules.admit(desk, { arrivalId });
    } else {
      desk = rules.deny(desk, { arrivalId });
    }
  }
  const decision = admit ? 'admitted' : 'denied';
  const updatedGroups = groups.slice();
  updatedGroups[index] = { occurrenceId, desk, decision };
  commands.push(deskUpdate(stockId, updatedGroups));
  return freeze({
    commands,
    outcome: {
      occurrenceId,
      decision,
      residentIds,
      livingBefore,
      livingAfter: livingBefore + residentIds.length,
      upkeepDelta: upkeepDelta(residentIds.length),
    },
  });
}

module.exports = {
  EVENT_ID,
  MAX_ARRIVAL_GROUP,
  RefugeeArrivalError,
  prepareArrival,
  projectArrival,
  planArrivalDecision,
};
