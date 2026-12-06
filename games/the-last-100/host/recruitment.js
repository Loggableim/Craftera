'use strict';

const { capacityCeiling } = require('../content/progression.json');
const { livingIds } = require('./dayCycle');
const { MAX_ARRIVAL_GROUP } = require('./refugeeArrival');

const RECRUITMENT_COMPONENT = 'recruitment';
const REQUIRED_ROOMS = ['room.dormitory', 'room.storage'];
const STATIONS = [
  { resource: 'food', roomId: 'room.hydroponics', jobId: 'job.grow-food' },
  { resource: 'water', roomId: 'room.water-treatment', jobId: 'job.treat-water' },
];

class RecruitmentError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RecruitmentError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new RecruitmentError(code, message, details);
}

/**
 * Plan one invitation from authoritative world and operating state. The caller
 * schedules and prepares the arrival in the same commit as the request marker.
 * Only a later admit command creates people. Upkeep remains a daily expense.
 */
function planRecruitment(state, {
  stockId, groupSize, day, availableRoomIds, stations, hasPendingArrival,
}) {
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > MAX_ARRIVAL_GROUP) {
    fail('invalid-group-size', `Invite 1 to ${MAX_ARRIVAL_GROUP} people.`);
  }
  if (!Number.isSafeInteger(day) || day < 0) {
    fail('invalid-recruitment-day', 'Recruitment needs the current simulation day.');
  }
  const bunker = state.entities[stockId];
  const inventory = state.inventories[stockId];
  if (!bunker || !inventory) fail('missing-bunker-stock', 'Recruitment needs the bunker inventory.');
  if (hasPendingArrival === true) fail('arrival-pending', 'Resolve the current arrival first.');
  if (bunker.components[RECRUITMENT_COMPONENT]?.lastRequestDay >= day) {
    fail('recruitment-cooldown', 'Invite another group on a later day.');
  }
  const living = livingIds(state).length;
  const required = living + groupSize;
  if (required > capacityCeiling) {
    fail('over-capacity', 'There is not enough room for the invited group.', { living, groupSize, capacity: capacityCeiling });
  }

  const availableRooms = new Set(availableRoomIds);
  for (const roomId of [...REQUIRED_ROOMS, ...STATIONS.map((station) => station.roomId)]) {
    if (!availableRooms.has(roomId)) {
      fail('room-not-available', `Recruitment requires ${roomId}.`, { roomId });
    }
  }
  for (const { resource, roomId, jobId } of STATIONS) {
    const station = stations?.[resource];
    if (station?.operating !== true) {
      fail('station-not-operating', `Recruitment requires an operating ${resource} station.`, { roomId });
    }
    const resident = state.entities[station.workerId];
    if (!state.lives[station.workerId]?.alive || resident?.components.job !== jobId) {
      fail('station-not-staffed', `Assign a living worker to the ${resource} station.`, { roomId, jobId });
    }
    const available = inventory[resource] ?? 0;
    if (available < required) {
      fail('insufficient-upkeep', `Store ${required} ${resource} units for the first full day.`, { resource, available, required });
    }
  }

  const marker = Object.freeze({ lastRequestDay: day, groupSize });
  const payload = Object.freeze({ id: stockId, name: RECRUITMENT_COMPONENT, value: marker });
  const command = Object.freeze({ type: 'set-component', payload });
  return Object.freeze({
    commands: Object.freeze([command]),
    invitation: Object.freeze({
      groupSize,
      day,
      living,
      capacity: capacityCeiling,
      requiredSupplies: Object.freeze({ food: required, water: required }),
    }),
  });
}

module.exports = { RecruitmentError, planRecruitment };
