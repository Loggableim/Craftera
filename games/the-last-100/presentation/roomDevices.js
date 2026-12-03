'use strict';

/**
 * Presentation-only room device maintenance → fire-risk loop (Slice A friendly).
 * Mirrors Last100RunState roomDevices in Godot. Never writes the kernel.
 */

const APPLIED_TO_KERNEL = false;

const EXTINGUISHER_ITEM_ID = 'item.tool.fire-extinguisher';

/** Wear rates tuned so Advance shows wear in ~2 ticks and fire by ~3–4 (<2 min loop). */
const FAILING_MAINTENANCE = 55;
const FORCE_IGNITE_MAINTENANCE = 20;

/** Warm starter + expandable bays that host fire-prone equipment. */
const DEVICE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'device.generator',
    roomId: 'room.generator',
    label: 'Generator',
    startingPresent: true,
    wearPerDay: 32,
    useWear: 28,
    fireBias: 1.2,
  }),
  Object.freeze({
    id: 'device.water-pumps',
    roomId: 'room.water-treatment',
    label: 'Water pumps',
    startingPresent: true,
    wearPerDay: 22,
    useWear: 18,
    fireBias: 0.7,
  }),
  Object.freeze({
    id: 'device.vent-heater',
    roomId: 'room.ventilation',
    label: 'Vent heater',
    startingPresent: true,
    wearPerDay: 26,
    useWear: 20,
    fireBias: 1.0,
  }),
  Object.freeze({
    id: 'device.workshop-bench',
    roomId: 'room.workshop',
    label: 'Workshop bench',
    startingPresent: false,
    wearPerDay: 24,
    useWear: 22,
    fireBias: 0.9,
  }),
  Object.freeze({
    id: 'device.canteen-cooker',
    roomId: 'room.canteen',
    label: 'Canteen cooker',
    startingPresent: false,
    wearPerDay: 30,
    useWear: 26,
    fireBias: 1.3,
  }),
  Object.freeze({
    id: 'device.clinic-sterilizer',
    roomId: 'room.clinic',
    label: 'Clinic sterilizer',
    startingPresent: false,
    wearPerDay: 20,
    useWear: 16,
    fireBias: 0.8,
  }),
  Object.freeze({
    id: 'device.security-terminal',
    roomId: 'room.security',
    label: 'Security terminal',
    startingPresent: false,
    wearPerDay: 16,
    useWear: 14,
    fireBias: 0.6,
  }),
]);

const USE_TAGS_BY_GAME = Object.freeze({
  'power-balance': Object.freeze(['device.generator']),
  'pipe-patch': Object.freeze(['device.water-pumps', 'device.vent-heater']),
  'scavenge-sweep': Object.freeze([]),
  'ruin-crawl': Object.freeze([]),
  'cache-crack': Object.freeze(['device.security-terminal']),
  'raid-hold': Object.freeze([]),
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clonePlain);
  const out = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) out[keys[i]] = clonePlain(value[keys[i]]);
  return out;
}

function catalogEntry(deviceId) {
  for (let i = 0; i < DEVICE_CATALOG.length; i += 1) {
    if (DEVICE_CATALOG[i].id === deviceId) return DEVICE_CATALOG[i];
  }
  return null;
}

function roomIsActive(roomId, builtRoomIds, startingPresent) {
  if (startingPresent) return true;
  const built = Array.isArray(builtRoomIds) ? builtRoomIds : [];
  return built.indexOf(roomId) !== -1;
}

function createDeviceState(entry) {
  return {
    id: entry.id,
    roomId: entry.roomId,
    label: entry.label,
    maintenance: 100,
    fireRisk: 0,
    onFire: false,
    appliedToKernel: false,
  };
}

function createRoomDevicesState(options) {
  const builtRoomIds = (options && options.builtRoomIds) || [];
  const devices = {};
  for (let i = 0; i < DEVICE_CATALOG.length; i += 1) {
    const entry = DEVICE_CATALOG[i];
    if (!roomIsActive(entry.roomId, builtRoomIds, entry.startingPresent)) continue;
    devices[entry.id] = createDeviceState(entry);
  }
  return {
    schemaVersion: 1,
    appliedToKernel: APPLIED_TO_KERNEL,
    devices,
    lastIncidentDeviceId: '',
  };
}

function ensureDevices(state, builtRoomIds) {
  const next = state && typeof state === 'object' ? clonePlain(state) : createRoomDevicesState({ builtRoomIds });
  if (!next.devices || typeof next.devices !== 'object') next.devices = {};
  next.appliedToKernel = APPLIED_TO_KERNEL;
  const built = Array.isArray(builtRoomIds) ? builtRoomIds : [];
  for (let i = 0; i < DEVICE_CATALOG.length; i += 1) {
    const entry = DEVICE_CATALOG[i];
    const active = roomIsActive(entry.roomId, built, entry.startingPresent);
    if (!active) {
      delete next.devices[entry.id];
      continue;
    }
    if (!next.devices[entry.id]) {
      next.devices[entry.id] = createDeviceState(entry);
    } else {
      const row = next.devices[entry.id];
      row.id = entry.id;
      row.roomId = entry.roomId;
      row.label = entry.label;
      row.maintenance = clamp(Number(row.maintenance) || 0, 0, 100);
      row.fireRisk = clamp(Number(row.fireRisk) || 0, 0, 100);
      row.onFire = Boolean(row.onFire);
      row.appliedToKernel = false;
    }
  }
  return next;
}

function recomputeFireRisk(device, entry) {
  const deficit = Math.max(0, 55 - device.maintenance);
  const bias = entry && entry.fireBias != null ? entry.fireBias : 1;
  let risk = Math.round(deficit * 1.6 * bias);
  if (device.onFire) risk = Math.max(risk, 90);
  device.fireRisk = clamp(risk, 0, 100);
  return device;
}

function maybeIgnite(device, entry, daySeed) {
  if (device.onFire) return false;
  if (device.maintenance <= FORCE_IGNITE_MAINTENANCE) {
    device.onFire = true;
    device.fireRisk = 100;
    return true;
  }
  if (device.fireRisk < 70) return false;
  const seed = String(daySeed || '0');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i) + entry.id.charCodeAt(i % entry.id.length)) | 0;
  }
  const roll = Math.abs(hash) % 100;
  const chance = Math.min(90, 35 + (device.fireRisk - 70) * 3);
  if (roll < chance) {
    device.onFire = true;
    device.fireRisk = 100;
    return true;
  }
  return false;
}

function tickDevices(state, options) {
  const days = Math.max(0, Math.floor((options && options.days) || 1));
  const builtRoomIds = (options && options.builtRoomIds) || [];
  const day = (options && options.day) || 1;
  let next = ensureDevices(state, builtRoomIds);
  const ignited = [];
  if (days <= 0) return { state: next, ignited };

  const ids = Object.keys(next.devices);
  for (let d = 0; d < days; d += 1) {
    for (let i = 0; i < ids.length; i += 1) {
      const device = next.devices[ids[i]];
      const entry = catalogEntry(device.id);
      if (!entry) continue;
      if (device.onFire) {
        device.maintenance = clamp(device.maintenance - 12, 0, 100);
        recomputeFireRisk(device, entry);
        continue;
      }
      device.maintenance = clamp(device.maintenance - entry.wearPerDay, 0, 100);
      recomputeFireRisk(device, entry);
      if (maybeIgnite(device, entry, `${day + d}:${device.id}`)) {
        ignited.push(device.id);
        next.lastIncidentDeviceId = device.id;
      }
    }
  }
  return { state: next, ignited };
}

function recordDeviceUse(state, options) {
  const builtRoomIds = (options && options.builtRoomIds) || [];
  let next = ensureDevices(state, builtRoomIds);
  const gameId = String((options && options.gameId) || '');
  const deviceIds = USE_TAGS_BY_GAME[gameId] || (options && options.deviceIds) || [];
  const ignited = [];
  for (let i = 0; i < deviceIds.length; i += 1) {
    const id = deviceIds[i];
    const device = next.devices[id];
    const entry = catalogEntry(id);
    if (!device || !entry) continue;
    device.maintenance = clamp(device.maintenance - entry.useWear, 0, 100);
    recomputeFireRisk(device, entry);
    if (maybeIgnite(device, entry, `use:${gameId}:${id}`)) {
      ignited.push(id);
      next.lastIncidentDeviceId = id;
    }
  }
  return { state: next, ignited };
}

function listBurning(state) {
  const devices = (state && state.devices) || {};
  return Object.keys(devices)
    .map((id) => devices[id])
    .filter((row) => row && row.onFire);
}

function listFailing(state) {
  const devices = (state && state.devices) || {};
  return Object.keys(devices)
    .map((id) => devices[id])
    .filter((row) => row && !row.onFire && row.maintenance < FAILING_MAINTENANCE);
}

function shortLabel(label) {
  switch (String(label || '')) {
    case 'Generator':
      return 'Gen';
    case 'Water pumps':
      return 'Pumps';
    case 'Vent heater':
      return 'Vent';
    case 'Workshop bench':
      return 'Shop';
    case 'Canteen cooker':
      return 'Cooker';
    case 'Clinic sterilizer':
      return 'Clinic';
    case 'Security terminal':
      return 'Sec';
    default:
      return String(label || 'device');
  }
}

function statusLine(state) {
  const burning = listBurning(state);
  if (burning.length > 0) {
    return burning.map((row) => `FIRE ${shortLabel(row.label)}`).join(' · ');
  }
  const devices = (state && state.devices) || {};
  const bits = [];
  ['device.generator', 'device.water-pumps', 'device.vent-heater'].forEach((id) => {
    const row = devices[id];
    if (!row) return;
    bits.push(`${shortLabel(row.label)} ${Math.round(row.maintenance)}%`);
  });
  if (bits.length === 0) return '';
  return `Gear: ${bits.join(' · ')}`;
}

function hasExtinguisher(itemInstances) {
  const items = Array.isArray(itemInstances) ? itemInstances : [];
  for (let i = 0; i < items.length; i += 1) {
    const row = items[i];
    if (!row || typeof row !== 'object') continue;
    if (String(row.itemId || row.item_id || '') === EXTINGUISHER_ITEM_ID) return true;
  }
  return false;
}

function consumeExtinguisher(itemInstances) {
  const items = Array.isArray(itemInstances) ? itemInstances.slice() : [];
  for (let i = 0; i < items.length; i += 1) {
    const row = items[i];
    if (!row || typeof row !== 'object') continue;
    if (String(row.itemId || row.item_id || '') === EXTINGUISHER_ITEM_ID) {
      items.splice(i, 1);
      return { ok: true, itemInstances: items };
    }
  }
  return { ok: false, itemInstances: items };
}

function extinguishRoom(state, options) {
  const roomId = String((options && options.roomId) || '');
  const deviceId = String((options && options.deviceId) || '');
  const builtRoomIds = (options && options.builtRoomIds) || [];
  let next = ensureDevices(state, builtRoomIds);
  const ids = Object.keys(next.devices);
  let cleared = [];
  for (let i = 0; i < ids.length; i += 1) {
    const device = next.devices[ids[i]];
    if (!device.onFire) continue;
    if (deviceId && device.id !== deviceId) continue;
    if (roomId && device.roomId !== roomId) continue;
    device.onFire = false;
    device.fireRisk = clamp(device.fireRisk - 50, 0, 100);
    device.maintenance = clamp(device.maintenance + 10, 0, 100);
    recomputeFireRisk(device, catalogEntry(device.id));
    cleared.push(device.id);
  }
  return { state: next, cleared, appliedToKernel: false };
}

function serviceDevice(state, options) {
  const deviceId = String((options && options.deviceId) || '');
  const builtRoomIds = (options && options.builtRoomIds) || [];
  let next = ensureDevices(state, builtRoomIds);
  const device = next.devices[deviceId];
  if (!device) return { state: next, ok: false, appliedToKernel: false };
  if (device.onFire) return { state: next, ok: false, reason: 'on-fire', appliedToKernel: false };
  device.maintenance = 100;
  device.fireRisk = 0;
  return { state: next, ok: true, deviceId, appliedToKernel: false };
}

function alertLines(state) {
  const burning = listBurning(state);
  const failing = listFailing(state);
  const alerts = [];
  for (let i = 0; i < burning.length; i += 1) {
    const row = burning[i];
    alerts.push({
      text: `FIRE — ${row.label} in ${row.roomId.replace(/^room\./, '')} · open Incident`,
      severity: 'critical',
    });
  }
  for (let i = 0; i < failing.length; i += 1) {
    const row = failing[i];
    const maint = Math.round(row.maintenance);
    alerts.push({
      text: `Wear ${100 - maint}% — ${row.label} (maint ${maint})`,
      severity: 'caution',
    });
  }
  return alerts;
}

function buildFireIncident(state) {
  const burning = listBurning(state);
  const failing = listFailing(state);
  if (burning.length > 0) {
    const row = burning[0];
    return {
      eventId: 'event.room-fire',
      title: `${row.label} on fire`,
      prompt: `${row.label} in ${row.roomId.replace(/^room\./, '')} is burning. Use a fire extinguisher from loot, or spend spare-parts on a foam jury-rig. Leaving it spreads smoke and draws attention.`,
      severity: 'critical',
      polarity: 'negative',
      appliedToKernel: false,
      deviceId: row.id,
      roomId: row.roomId,
      choices: [
        {
          id: 'extinguish-item',
          label: 'Use fire extinguisher',
          hint: 'Spend one extinguisher item. Clears the fire.',
          immediateTags: ['fire-extinguished', 'extinguisher-spend'],
          delayed: [],
        },
        {
          id: 'extinguish-parts',
          label: 'Jury-rig foam (spare-parts)',
          hint: 'Spend 1 spare-parts. Clears the fire.',
          immediateTags: ['fire-extinguished', 'spare-parts-spend'],
          delayed: [],
        },
        {
          id: 'let-burn',
          label: 'Seal the bay and wait',
          hint: 'Morale drop. Attraction rises.',
          immediateTags: ['fire-ignored', 'morale-down', 'attraction-up'],
          delayed: [{ afterDays: 1, tags: ['infrastructure-damage'] }],
        },
      ],
    };
  }
  if (failing.length > 0) {
    const row = failing[0];
    return {
      eventId: 'event.device-wear',
      title: `${row.label} needs service`,
      prompt: `${row.label} is wearing down (maintenance ${Math.round(row.maintenance)}). Service it with spare-parts before fire risk spikes, or keep running it hot.`,
      severity: 'moderate',
      polarity: 'negative',
      appliedToKernel: false,
      deviceId: row.id,
      roomId: row.roomId,
      choices: [
        {
          id: 'service-parts',
          label: 'Service with spare-parts',
          hint: 'Spend 1 spare-parts. Restores maintenance.',
          immediateTags: ['device-serviced', 'spare-parts-spend'],
          delayed: [],
        },
        {
          id: 'run-hot',
          label: 'Keep running it hot',
          hint: 'Wear rises. Fire risk climbs.',
          immediateTags: ['device-run-hot'],
          delayed: [{ afterDays: 1, tags: ['fire-risk'] }],
        },
      ],
    };
  }
  return null;
}

module.exports = {
  APPLIED_TO_KERNEL,
  EXTINGUISHER_ITEM_ID,
  FAILING_MAINTENANCE,
  FORCE_IGNITE_MAINTENANCE,
  DEVICE_CATALOG,
  USE_TAGS_BY_GAME,
  alertLines,
  buildFireIncident,
  consumeExtinguisher,
  createRoomDevicesState,
  ensureDevices,
  extinguishRoom,
  hasExtinguisher,
  listBurning,
  listFailing,
  recordDeviceUse,
  serviceDevice,
  statusLine,
  tickDevices,
};
