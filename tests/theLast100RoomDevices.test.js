'use strict';

/**
 * Presentation room-device maintenance → fire-risk loop.
 * Slice A friendly; appliedToKernel false. Not the after-Slice-A maintenance stubs.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  APPLIED_TO_KERNEL,
  EXTINGUISHER_ITEM_ID,
  DEVICE_CATALOG,
  alertLines,
  buildFireIncident,
  consumeExtinguisher,
  createRoomDevicesState,
  ensureDevices,
  extinguishRoom,
  hasExtinguisher,
  listBurning,
  recordDeviceUse,
  serviceDevice,
  statusLine,
  tickDevices,
} = require('../games/the-last-100/presentation/roomDevices');

const ROOT = path.resolve(__dirname, '..');
const PRESENTATION = path.join(ROOT, 'games', 'the-last-100', 'godot');

test('roomDevices catalog covers generator cooker and stays presentation-only', () => {
  assert.strictEqual(APPLIED_TO_KERNEL, false);
  assert.ok(DEVICE_CATALOG.some((row) => row.id === 'device.generator'));
  assert.ok(DEVICE_CATALOG.some((row) => row.id === 'device.canteen-cooker'));
  const state = createRoomDevicesState({});
  assert.strictEqual(state.appliedToKernel, false);
  assert.ok(state.devices['device.generator']);
  assert.strictEqual(state.devices['device.canteen-cooker'], undefined);
  const expanded = ensureDevices(state, ['room.canteen']);
  assert.ok(expanded.devices['device.canteen-cooker']);
  assert.strictEqual(expanded.devices['device.canteen-cooker'].maintenance, 100);
});

test('wear raises fire risk and can ignite; extinguish and service clear it', () => {
  let state = createRoomDevicesState({});
  // Fast wear: caution by tick 2, force-ignite by tick 3–4 (maint ≤ 20).
  let failingSeen = false;
  let ignited = false;
  for (let i = 0; i < 6; i += 1) {
    const stepped = tickDevices(state, { days: 1, day: 10 + i, builtRoomIds: [] });
    state = stepped.state;
    if (state.devices['device.generator'].maintenance < 55) failingSeen = true;
    if (stepped.ignited && stepped.ignited.length) ignited = true;
  }
  const gen = state.devices['device.generator'];
  assert.ok(failingSeen, 'wear caution should surface within a few Advance ticks');
  assert.ok(ignited || gen.onFire, 'generator should ignite within a few Advance ticks');
  assert.ok(gen.maintenance <= 20 || gen.onFire);

  // Isolate generator for the extinguish path (other devices may also have ignited).
  for (const id of Object.keys(state.devices)) {
    state.devices[id].onFire = id === 'device.generator';
    if (id === 'device.generator') state.devices[id].fireRisk = 100;
  }
  assert.strictEqual(listBurning(state).length, 1);
  assert.strictEqual(listBurning(state)[0].id, 'device.generator');

  const putOut = extinguishRoom(state, { deviceId: 'device.generator' });
  assert.deepStrictEqual(putOut.cleared, ['device.generator']);
  assert.strictEqual(putOut.state.devices['device.generator'].onFire, false);
  assert.strictEqual(putOut.appliedToKernel, false);

  const used = recordDeviceUse(putOut.state, { gameId: 'power-balance', builtRoomIds: [] });
  assert.ok(used.state.devices['device.generator'].maintenance < 100);
  used.state.devices['device.generator'].onFire = false;
  used.state.devices['device.generator'].maintenance = 20;
  const serviced = serviceDevice(used.state, { deviceId: 'device.generator' });
  assert.strictEqual(serviced.ok, true);
  assert.strictEqual(serviced.state.devices['device.generator'].maintenance, 100);
  assert.strictEqual(serviced.state.devices['device.generator'].fireRisk, 0);
});

test('extinguisher item consume + fire incident choices', () => {
  const bag = [
    { itemId: EXTINGUISHER_ITEM_ID, name: 'Fire extinguisher', category: 'tools' },
    { itemId: 'item.tool.crowbar', name: 'Crowbar', category: 'tools' },
  ];
  assert.strictEqual(hasExtinguisher(bag), true);
  const spent = consumeExtinguisher(bag);
  assert.strictEqual(spent.ok, true);
  assert.strictEqual(hasExtinguisher(spent.itemInstances), false);

  const burning = createRoomDevicesState({});
  burning.devices['device.generator'].onFire = true;
  const incident = buildFireIncident(burning);
  assert.strictEqual(incident.eventId, 'event.room-fire');
  assert.ok(incident.choices.some((c) => c.id === 'extinguish-item'));
  assert.ok(incident.choices.some((c) => c.immediateTags.includes('fire-extinguished')));
  assert.strictEqual(incident.appliedToKernel, false);

  const alerts = alertLines(burning);
  assert.ok(alerts.some((a) => a.severity === 'critical' && /FIRE/.test(a.text)));
  assert.match(statusLine(burning), /FIRE/);
});

test('Godot presentation wires roomDevices extinguisher props and incident', () => {
  const runState = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'run_state.gd'), 'utf8');
  const bunkerProps = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'bunker_props.gd'), 'utf8');
  const event = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'event_decision.gd'), 'utf8');
  const root = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'presentation_root.gd'), 'utf8');
  const host = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'host_report_stub.gd'), 'utf8');
  const demo = fs.readFileSync(path.join(PRESENTATION, 'scripts', 'scavenge_demo_launch.gd'), 'utf8');
  const status = fs.readFileSync(path.join(PRESENTATION, 'PRESENTATION_STATUS.md'), 'utf8');

  assert.match(runState, /room_devices|roomDevices/);
  assert.match(runState, /fire-extinguisher|EXTINGUISHER/);
  assert.match(runState, /fire-extinguished|device-serviced/);
  assert.match(runState, /tick_room_devices|ensure_room_devices|ensure_fire_response_kit/);
  assert.match(bunkerProps, /Extinguisher|extinguisher/);
  assert.match(bunkerProps, /attach_room_fire|RoomFire|onFire|on_fire/);
  assert.match(event, /event\.room-fire|build_fire_incident|pending_fire|roomDevices|FIRE OUT/);
  assert.match(root, /attach_room_fire|room_devices|RoomFire|refresh_device_status/);
  assert.match(host, /_refresh_fire_presentation|advance_day/);
  assert.match(demo, /refresh_device_status|Incident · FIRE|DeviceStatusLabel/);
  assert.match(status, /maintenance|fire risk|extinguish|Advance/i);
});
