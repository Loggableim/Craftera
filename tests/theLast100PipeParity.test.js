'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {scoreMinigameLog}=require('../games/the-last-100/host/scoreMinigameLog');
const inputs=[{type:'connect',from:'inlet',to:'n2'},{type:'connect',from:'n2',to:'n1'},
 {type:'connect',from:'n1',to:'n0'},{type:'connect',from:'n0',to:'outlet'}];

test('pipe v1 captured Godot logs still replay to the existing host goldens',()=>{
 const cases=[
  {inputs,legacy:'05cd8a7b',score:100,transcript:'a023673d',digest:'3656d50b'},
  {inputs:[{type:'connect',from:'n0',to:'n2'},...inputs],legacy:'b943fdc0',score:85,transcript:'d487e87c',digest:'941e5e7e'},
 ];
 for(const row of cases){
  const legacy={gameId:'pipe-patch',seed:'11',inputs:row.inputs,gdscriptResult:{score:row.score,transcriptDigest:row.transcript,resultDigest:row.legacy}};
  const result=scoreMinigameLog(legacy);
  assert.equal(result.score,row.score);
  assert.equal(result.transcriptDigest,row.transcript);
  assert.equal(result.resultDigest,row.digest);
 }
 const targeted=scoreMinigameLog({gameId:'pipe-patch',seed:'11',inputs,options:{assetId:'pump-A',edgeId:'pipe-7'}});
 assert.equal(targeted.resultDigest,'98441f63');
});
