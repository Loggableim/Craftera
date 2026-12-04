'use strict';

const { sha256Hex } = require('../../../../simulation/kernel');
const raid = require('../../minigames/raidHold');

// Prototype: pressure 5 against integrity 10. Every complete 20 score points
// blocks one pressure; no extra rewards or material costs are applied here.
const PRESSURE = 5;
const MAX_INTEGRITY = 10;
const COMPONENT = 'desktopRaidLedger';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function read(state, stockId) {
  const entity = state?.entities?.[stockId];
  if (!entity || !state?.inventories?.[stockId]) fail('invalid-stock', 'Bunker stock is missing.');
  const ledger = entity.components?.[COMPONENT];
  if (ledger === undefined) return [];
  if (!ledger || ledger.version !== 1 || !Array.isArray(ledger.raids)) {
    fail('invalid-raid-ledger', 'Saved raid state is invalid.');
  }
  return ledger.raids;
}

function start(state, {stockId}) {
  const raids = read(state, stockId);
  if (raids.some(row => row.result === null)) fail('raid-pending', 'A raid is already open.');
  if (state.defense?.director?.armed) fail('raid-conflict', 'The defense director is already armed.');
  const seq = state.defense?.nextWaveSeq || 1;
  const waveId = 'w' + seq;
  const alert = 'raid-' + waveId;
  const seed = sha256Hex(JSON.stringify([String(state.seed), stockId, waveId])).slice(0, 16);
  const commands = [];
  if (!state.defense?.integrity?.[stockId]) {
    commands.push({type:'open-integrity',payload:{id:stockId,max:MAX_INTEGRITY}});
  }
  commands.push(
    {type:'define-alert',payload:{name:alert,min:0,max:PRESSURE,value:0}},
    {type:'arm-wave',payload:{name:'raid-hold',pressure:PRESSURE,alert,targets:[stockId]}},
    {type:'set-component',payload:{id:stockId,name:COMPONENT,value:{
      version:1,raids:[...raids,{waveId,seed,alert,result:null}],
    }}},
  );
  return {waveId,seed,commands};
}

function finish(state, {stockId,waveId,inputs}) {
  const raids = read(state, stockId);
  const index = raids.findIndex(row => row.waveId === waveId);
  if (index < 0) fail('unknown-raid', 'This raid does not belong to the bunker.');
  const entry = raids[index];
  if (!Array.isArray(inputs) || inputs.length !== raid.TIME_LIMIT) {
    fail('invalid-raid-input', 'Exactly five ordered raid actions are required.');
  }
  let game = raid.createGame(entry.seed);
  try {
    for (const input of inputs) game = raid.applyInput(game,input);
  } catch (error) {
    fail('invalid-raid-input', error.message);
  }
  const scored = raid.finish(game);
  const inputHash = sha256Hex(JSON.stringify(game.inputs));
  if (entry.result !== null) {
    if (entry.result.inputHash !== inputHash) {
      fail('raid-conflict', 'This raid was already resolved with different actions.');
    }
    return {commands:[],result:structuredClone(entry.result),replayed:true};
  }
  const wave = state.defense?.waves?.[waveId];
  if (!wave || wave.status !== 'armed') fail('raid-already-struck', 'The attack has already struck.');
  if (wave.alert !== entry.alert || wave.pressure !== PRESSURE ||
      wave.targets.length !== 1 || wave.targets[0] !== stockId) {
    fail('raid-conflict', 'The saved wave does not match this raid.');
  }
  const mitigation = Math.floor(scored.score / 20);
  const alert = state.defense.alerts[entry.alert];
  if (!alert || alert.value !== 0 || state.defense.director?.armed) {
    fail('raid-conflict', 'Unexpected defense state.');
  }
  const before = state.defense.integrity[stockId].value;
  const damage = Math.min(before, PRESSURE - mitigation);
  const result = {
    waveId,seed:entry.seed,score:scored.score,
    transcriptDigest:scored.transcriptDigest,resultDigest:scored.resultDigest,inputHash,
    blocked:mitigation,damage,integrityBefore:before,integrityAfter:before-damage,
  };
  const updated = raids.slice();
  updated[index] = {...entry,result};
  const commands = [];
  if (mitigation > 0) commands.push({type:'raise-alert',payload:{name:entry.alert,delta:mitigation}});
  commands.push(
    {type:'strike-wave',payload:{id:waveId}},
    {type:'set-component',payload:{id:stockId,name:COMPONENT,value:{version:1,raids:updated}}},
  );
  return {commands,result,replayed:false};
}

function reconcile(state, {stockId,waveId}) {
  const raids = read(state, stockId);
  const index = raids.findIndex(row => row.waveId === waveId);
  if (index < 0) fail('unknown-raid', 'This raid does not belong to the bunker.');
  const entry = raids[index];
  if (entry.result !== null) return {commands:[],result:structuredClone(entry.result),replayed:true};
  const wave = state.defense?.waves?.[waveId];
  const strike = [...state.journal].reverse().find(event => event.type === 'wave-struck' && event.waveId === waveId);
  if (!wave || wave.status !== 'struck' || !strike) fail('raid-not-struck', 'The attack has not struck.');
  const hit = strike.targets.find(target => target.id === stockId);
  if (!hit || wave.alert !== entry.alert || wave.pressure !== PRESSURE ||
      wave.targets.length !== 1 || wave.targets[0] !== stockId) {
    fail('raid-conflict', 'The saved strike does not match this raid.');
  }
  const result = {
    waveId,seed:entry.seed,score:null,transcriptDigest:null,resultDigest:null,inputHash:null,
    blocked:strike.alertValue,damage:hit.applied,
    integrityBefore:hit.value + hit.applied,integrityAfter:hit.value,reason:'unanswered',
  };
  const updated=raids.slice();
  updated[index]={...entry,result};
  return {
    commands:[{type:'set-component',payload:{id:stockId,name:COMPONENT,value:{version:1,raids:updated}}}],
    result,replayed:false,
  };
}

module.exports = { PRESSURE, MAX_INTEGRITY, COMPONENT, start, finish, reconcile };
