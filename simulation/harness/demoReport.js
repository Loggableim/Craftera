'use strict';

const { createKernel, replay } = require('../kernel');

/**
 * Seeded kernel run whose JSON matches the dictionary the Godot file bridge
 * already forwards to apply_snapshot and apply_network_overlay.
 * Chip ids are the display contract. This does not start Godot and does not
 * claim a 365-day survival run.
 */

const CHIP = Object.freeze({
  food: 'hud.chip.food',
  water: 'hud.chip.water',
  air: 'hud.chip.air',
  power: 'hud.chip.power',
  gold: 'hud.chip.gold',
});

function cmd(type, payload) {
  return { type, payload };
}

function stockOf(state, id, resource) {
  const slot = state.inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function demoCommands() {
  return [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'food', unit: 'count' }),
    cmd('define-resource', { name: 'water', unit: 'count' }),
    cmd('define-resource', { name: 'oxygen', unit: 'count' }),
    cmd('define-resource', { name: 'power', unit: 'count' }),
    cmd('define-resource', { name: 'gold', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'food', amount: 16 }),
    cmd('produce', { id: 'e1', resource: 'water', amount: 16 }),
    cmd('produce', { id: 'e1', resource: 'oxygen', amount: 1 }),
    cmd('produce', { id: 'e1', resource: 'power', amount: 72 }),
    cmd('produce', { id: 'e1', resource: 'gold', amount: 60 }),
    cmd('define-network', { name: 'power' }),
    cmd('supply', { id: 'e1', network: 'power' }),
    cmd('need-utility', { id: 'e2', network: 'power' }),
    cmd('connect', { network: 'power', from: 'e1', to: 'e2' }),
    cmd('break-link', { network: 'power', from: 'e1', to: 'e2' }),
  ];
}

function runSeededHostReport(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = opts.seed === undefined ? 1 : opts.seed;
  const commands = demoCommands();
  const kernel = createKernel({ seed });
  kernel.apply(commands);
  const again = replay(seed, [commands]);
  const state = kernel.exportState();
  const food = stockOf(state, 'e1', 'food');
  const water = stockOf(state, 'e1', 'water');
  const oxygen = stockOf(state, 'e1', 'oxygen');
  const power = stockOf(state, 'e1', 'power');
  const gold = stockOf(state, 'e1', 'gold');
  const dark = !state.plant.status.e2 || state.plant.status.e2.power !== true;
  return {
    bridge: 'file',
    playable: false,
    godotCallsNode: false,
    live: false,
    meets365DaySurvivalGate: false,
    seed,
    tick: kernel.tick,
    stateHash: kernel.stateHash(),
    replayHash: again.stateHash(),
    note: 'Seeded kernel report for the existing HUD and overlay dictionaries. Godot does not spawn Node. Not a 365-day survival run.',
    hud: {
      chips: {
        [CHIP.food]: food,
        [CHIP.water]: water,
        [CHIP.power]: power,
        [CHIP.air]: oxygen,
        [CHIP.gold]: gold,
      },
      resources: { food, water, power, oxygen, gold },
      alerts: dark ? [{ text: 'e2 power dark', severity: 'critical' }] : [],
    },
    overlay: {
      edges: [{ from: 'e1', to: 'e2', network: 'power', broken: true }],
    },
  };
}

module.exports = {
  runSeededHostReport,
};
