'use strict';

const { stockOf, livingIds } = require('../dayCycle');

const COMPONENT = 'supplyShiftsEnabled';
const LEVELS_COMPONENT = 'supplyStationLevels';
const SALVAGE_RECEIPT = 'lastSalvageShift';
const SALVAGE = Object.freeze({ roomId: 'room.storage', jobId: 'job.store-goods', slots: 3, power: 1, metal: 2, constructionMaterial: 1 });
// Prototype material tariffs, charged once per station and successive tier.
const TIERS = Object.freeze([
  {slots:1,cost:null},
  {slots:3,cost:{metal:8,'construction-material':4}},
  {slots:6,cost:{metal:16,'construction-material':8}},
  {slots:18,cost:{metal:80,'construction-material':40}},
]);
const STATIONS = Object.freeze([
  Object.freeze({ roomId: 'room.water-treatment', jobId: 'job.treat-water', resource: 'water', output: 12, power: 2 }),
  Object.freeze({ roomId: 'room.hydroponics', jobId: 'job.grow-food', resource: 'food', output: 12, power: 2 }),
]);

function isEnabled(state, stockId) {
  return state.entities[stockId].components[COMPONENT] === true;
}

function projection(state, stockId, roomIds) {
  const living = livingIds(state);
  const levels = state.entities[stockId].components[LEVELS_COMPONENT] || {};
  const stations = STATIONS.map((station) => {
    const level = levels[station.roomId] ?? 1;
    if (!Number.isInteger(level) || level < 1 || level > TIERS.length) throw new Error('Invalid supply station level');
    const slots = TIERS[level-1].slots;
    const workers = Math.min(slots, living.filter(id => state.entities[id].components.job === station.jobId).length);
    const next = TIERS[level];
    const nextUpgrade = next ? {level:level+1,slots:next.slots,cost:{...next.cost},
      affordable:Object.entries(next.cost).every(([resource,amount])=>stockOf(state,stockId,resource)>=amount)} : null;
    return {...station,built:roomIds.includes(station.roomId),staffed:workers>0,level,slots,workers,nextUpgrade};
  });
  const built = roomIds.includes(SALVAGE.roomId);
  const workers = built ? Math.min(SALVAGE.slots, living.filter(id => state.entities[id].components.job === SALVAGE.jobId).length) : 0;
  const salvage = { ...SALVAGE, built, workers, lastShift: state.entities[stockId].components[SALVAGE_RECEIPT] ?? null };
  return { enabled: isEnabled(state, stockId), upkeep: living.length, stations, salvage };
}

function upgrade(state, stockId, roomIds, roomId, expectedLevel) {
  const station = projection(state,stockId,roomIds).stations.find(row => row.roomId === roomId);
  function fail(code,message){const error=new Error(message);error.code=code;throw error;}
  if (!station) fail('unknown-supply-station','Unknown supply station.');
  if (!station.built) fail('room-not-built','Build the station before upgrading it.');
  if (!Number.isInteger(expectedLevel) || expectedLevel !== station.level) fail('stale-supply-level','Refresh the station before upgrading.');
  if (!station.nextUpgrade) fail('supply-max-level','Station is already fully upgraded.');
  if (!station.nextUpgrade.affordable) fail('insufficient-materials','Not enough materials for the upgrade.');
  const levels = state.entities[stockId].components[LEVELS_COMPONENT] || {};
  return {commands:[...Object.entries(station.nextUpgrade.cost).map(([resource,amount])=>({type:'consume',payload:{id:stockId,resource,amount}})),
    {type:'set-component',payload:{id:stockId,name:LEVELS_COMPONENT,value:{...levels,[roomId]:station.nextUpgrade.level}}}],
    level:station.nextUpgrade.level,cost:station.nextUpgrade.cost};
}

function planDay(state, stockId, roomIds) {
  const commands = [];
  const completed = [];
  if (!isEnabled(state, stockId)) return { commands, completed };

  const { stations, salvage } = projection(state, stockId, roomIds);
  let power = stockOf(state, stockId, 'power');

  for (const station of stations) {
    const workers = station.built ? Math.min(station.workers,Math.floor(power / station.power)) : 0;
    if (!workers) continue;
    const powerSpent=workers*station.power;
    const produced=workers*station.output;
    power -= powerSpent;
    commands.push(
      { type: 'consume', payload: { id: stockId, resource: 'power', amount: powerSpent } },
      { type: 'produce', payload: { id: stockId, resource: station.resource, amount: produced } },
    );
    completed.push({ resource: station.resource, produced, powerSpent });
  }
  const workers = Math.min(salvage.workers, Math.floor(power / salvage.power));
  if (!workers) return { commands, completed };
  const result = {
    workers,
    powerSpent: workers * salvage.power,
    metal: workers * salvage.metal,
    constructionMaterial: workers * salvage.constructionMaterial,
  };
  commands.push(
    { type: 'consume', payload: { id: stockId, resource: 'power', amount: result.powerSpent } },
    { type: 'produce', payload: { id: stockId, resource: 'metal', amount: result.metal } },
    { type: 'produce', payload: { id: stockId, resource: 'construction-material', amount: result.constructionMaterial } },
  );
  return { commands, completed, salvage: result };
}

module.exports = { COMPONENT, LEVELS_COMPONENT, SALVAGE_RECEIPT, planDay, projection, upgrade };
