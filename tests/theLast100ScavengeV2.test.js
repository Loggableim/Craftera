'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const v1 = require('../games/the-last-100/minigames/scavengeSweep');
const v2 = require('../games/the-last-100/minigames/scavengeSweepV2');
const { scoreMinigameLog } = require('../games/the-last-100/host/scoreMinigameLog');

test('v1 unversioned logs retain scores and digests', () => {
  const inputs = Array.from({length: 8}, (_, step) => ({type:'pass', step}));
  let state = v1.createGame('11');
  for (const {step} of inputs) state = v1.applyInput(state, {type:'pass', step});
  const old = v1.finish(state), replay = scoreMinigameLog({seed:'11', inputs});
  assert.equal(old.transcriptDigest, '5f2f0284');
  assert.equal(old.resultDigest, '0620451d');
  assert.equal(replay.resultDigest, old.resultDigest);
  assert.equal(replay.transcriptDigest, old.transcriptDigest);
  assert.deepEqual(replay.rewards, old.rewards);
});

test('legacy Godot v1 pass entries with lane null replay to the original digest', () => {
  // Godot logs state.inputs (pass has lane:null), while its transcript was built
  // from the original pass input that had no lane field.
  const inputs = Array.from({length: 8}, (_, step) => ({type:'pass', step, lane:null}));
  const log = {gameId:'scavenge-sweep', seed:'11', inputs,
    gdscriptResult:{score:0, rewards:[], transcriptDigest:'5f2f0284', resultDigest:'0620451d'}};
  const before = structuredClone(log);
  for (const version of [undefined, 1]) {
    const replay = scoreMinigameLog({...log, ...(version === undefined ? {} : {rulesVersion:version})});
    assert.equal(replay.score, log.gdscriptResult.score);
    assert.deepEqual(replay.rewards, log.gdscriptResult.rewards);
    assert.equal(replay.transcriptDigest, log.gdscriptResult.transcriptDigest);
    assert.equal(replay.resultDigest, log.gdscriptResult.resultDigest);
  }
  assert.deepEqual(log, before);
  assert.throws(() => scoreMinigameLog({seed:'11',inputs:[{type:'pass',step:0,lane:null,speed:5}]}));
  assert.throws(() => scoreMinigameLog({seed:'11',inputs:[{type:'sweep',step:0,lane:null}]}));
  const unusual = [{type:'pass',step:0,lane:1}];
  let original = v1.applyInput(v1.createGame('11'), unusual[0]);
  assert.equal(scoreMinigameLog({seed:'11',inputs:unusual}).resultDigest, v1.finish(original).resultDigest);
});

test('legacy Godot mixed sweep and pass log preserves its seed-11 haul and digests', () => {
  const inputs = [
    {type:'sweep',step:0,lane:1}, {type:'sweep',step:1,lane:1},
    {type:'sweep',step:2,lane:0}, {type:'pass',step:3,lane:null},
    {type:'sweep',step:4,lane:1}, {type:'sweep',step:5,lane:0},
    {type:'sweep',step:6,lane:2}, {type:'sweep',step:7,lane:0},
  ];
  const replay = scoreMinigameLog({gameId:'scavenge-sweep', seed:'11', inputs});
  assert.equal(replay.score, 80);
  assert.deepEqual(replay.rewards.map(({resource, amount}) => [resource, amount]), [['spare-parts',2],['food',2]]);
  assert.equal(replay.transcriptDigest, 'ff37053a');
  assert.equal(replay.resultDigest, 'b2a1e0db');
});

test('v2 seeded risk outcomes, capacity, replay and digest', () => {
  for (const [seed, step, expected] of [['11',1,'risk-success'],['12',0,'risk-fail']]) {
    let state = v2.createGame(seed);
    for (let i=0; i<step; i++) state=v2.applyInput(state,{type:'pass',step:i});
    const lane=state.board.spawns[step].lane;
    state=v2.applyInput(state,{type:'risk',step,lane});
    assert.equal(state.resolutions.at(-1).outcome, expected);
    assert.equal(state.toolsRemaining,1);
    const godotLog = state.inputs.map(input => input.type === 'pass' ? { ...input, lane: null } : input);
    assert.deepEqual(scoreMinigameLog({gameId:'scavenge-sweep',rulesVersion:2,seed,inputs:godotLog}).result, v2.finish(state));
    assert.notEqual(v2.finish(state).transcriptDigest, v1.finish(v1.createGame(seed)).transcriptDigest);
    assert.deepEqual(v2.finish(state),v2.finish(state));
  }
});

test('v2 rejects invalid versions, inputs, duplicate turns, hazard risk and spent tools', () => {
  assert.throws(()=>scoreMinigameLog({rulesVersion:3,seed:11,inputs:[]}));
  assert.throws(()=>scoreMinigameLog({gameId:'pipe-patch',rulesVersion:2,seed:11,inputs:[]}));
  let hazard=v2.createGame('11');
  for(let step=0;step<3;step++) hazard=v2.applyInput(hazard,{type:'pass',step});
  assert.equal(hazard.toolsRemaining,2);
  assert.throws(()=>v2.applyInput(hazard,{type:'risk',step:3,lane:0}));
  assert.throws(()=>v2.createGame('11',{spawns:[]}));
  let state=v2.createGame('11');
  assert.throws(()=>v2.applyInput(state,{type:'risk',step:0,lane:0}));
  state=v2.applyInput(state,{type:'risk',step:0,lane:1});
  assert.throws(()=>v2.applyInput(state,{type:'risk',step:0,lane:1}));
  state=v2.applyInput(state,{type:'risk',step:1,lane:1});
  assert.throws(()=>v2.applyInput(state,{type:'risk',step:2,lane:0}));
  state=v2.applyInput(state,{type:'pass',step:2});
  assert.throws(()=>v2.applyInput(state,{type:'risk',step:3,lane:0}));
  for(let step=3;step<8;step++) state=v2.applyInput(state,{type:'pass',step});
  assert.throws(()=>v2.applyInput(state,{type:'pass',step:8}));
  assert.throws(()=>v2.applyInput(v2.createGame('11'),{type:'sweep',step:0,lane:1,speed:5}));
});
