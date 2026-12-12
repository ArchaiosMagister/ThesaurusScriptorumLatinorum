import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveryEvictions} from '../app/recovery-history.js';
const routine=(id,day,bytes=10)=>({id,date:'2026-12-'+String(day).padStart(2,'0'),bytes,retention:'routine',verified:true});
test('retention limits only verified routine snapshots, never legacy or critical ones',()=>{
  const rows=[routine('one',1),routine('two',2),routine('three',3),routine('four',4),
    {...routine('critical',1),retention:'protected'}, {id:'legacy',date:'2020-01-01'},
    {...routine('unverified',5),verified:false},{...routine('unknown-size',1),bytes:undefined}];
  assert.deepEqual(recoveryEvictions(rows,'four',{limit:2,maxBytes:100}),['two','one']);
  assert.deepEqual(recoveryEvictions(rows,'one',{limit:2,maxBytes:100}),['three','two']);
  assert.deepEqual(recoveryEvictions(rows,'four',{limit:10,maxBytes:25}),['two','one']);
});
test('an oversized newest snapshot remains available; empty history is harmless',()=>{
  const rows=[routine('one',1,5),routine('big',2,1000)];
  assert.deepEqual(recoveryEvictions(rows,'big',{limit:12,maxBytes:50}),['one']);
  assert.deepEqual(recoveryEvictions([],null),[]);
});
