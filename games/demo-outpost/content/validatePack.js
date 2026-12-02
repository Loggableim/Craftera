'use strict';

/**
 * Demo Outpost pack checks on top of the generic content-tools validator.
 * Ridge Watch is a smoke scenario. It does not encode The Last 100 rules.
 */

const generic = require('../../../content-tools/validatePack.js');

const LAST_100_ROOM_PREFIXES = ['room.generator', 'room.hydroponics', 'room.dormitory'];
const FORBIDDEN_MANIFEST_MODULES = [
  'foundingCrew',
  'skills',
  'recipes',
  'refugees',
  'towerDefense',
  'tutorial',
  'hud',
];

function validatePack(pack) {
  const result = generic.validateGenericPack(pack, {
    requiredModules: ['time', 'rooms', 'resources'],
  });
  const { manifest, modules } = pack;

  if (manifest.id !== 'demo-outpost') generic.fail('manifest.id must be demo-outpost');
  if (manifest.playable !== false) generic.fail('smoke pack must not claim to be playable');
  if (manifest.product !== false) generic.fail('smoke pack is not a product');
  if (manifest.purpose !== 'smoke-scenario') generic.fail('purpose must be smoke-scenario');
  if (manifest.kernelLoadsPack !== false) generic.fail('pack must not claim kernel loading');

  for (const name of FORBIDDEN_MANIFEST_MODULES) {
    if (Object.prototype.hasOwnProperty.call(manifest.modules, name)) {
      generic.fail(`smoke pack must not include Last 100 module "${name}"`);
    }
  }

  const time = modules.time;
  generic.requiredKeys(time, ['tickDurationMinutes', 'ticksPerDay', 'needsResolve'], 'time');
  if (time.tickDurationMinutes !== 30) generic.fail('Ridge Watch ticks are 30 minutes');
  if (time.ticksPerDay !== 48) generic.fail('Ridge Watch day is 48 ticks');
  if (time.tickDurationHours !== undefined) {
    generic.fail('Ridge Watch must not copy Last 100 hour ticks');
  }

  const roomIds = modules.rooms.rooms.map((room) => room.id);
  for (const banned of LAST_100_ROOM_PREFIXES) {
    if (roomIds.includes(banned)) generic.fail(`smoke rooms must not reuse ${banned}`);
  }
  if (!roomIds.includes('room.lookout') || !roomIds.includes('room.radio-hut')) {
    generic.fail('smoke pack needs lookout and radio-hut');
  }

  const resourceIds = modules.resources.resources.map((item) => item.id);
  if (resourceIds.includes('gold')) generic.fail('smoke pack has no gold stock');
  if (resourceIds.includes('electronics')) generic.fail('smoke pack has no electronics craft');
  if (!resourceIds.includes('rations') || !resourceIds.includes('scrap')) {
    generic.fail('smoke pack needs rations and scrap');
  }

  return result;
}

module.exports = {
  validatePack,
};
