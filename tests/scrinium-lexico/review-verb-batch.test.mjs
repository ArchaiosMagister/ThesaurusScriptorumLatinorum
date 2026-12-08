import test from 'node:test';
import assert from 'node:assert/strict';
import { grammaticalHeader,reviewBatch } from '../../scripts/scrinium-lexico/review-verb-batch.mjs';
test('raw grammatical groups retain alternatives but never definition text',()=>{
 assert.deepEqual(grammaticalHeader('\\des{āvī,} ou \\des{uī, ātum, āre,} \\tr{} example'),{groups:['āvī,','uī, ātum, āre,'],followingMarkup:'tr'});
 assert.deepEqual(grammaticalHeader('definition \\des{fake}'),{groups:[],followingMarkup:null});
});
test('review queue is identity-bound, bounded and ignores reviewed rows',()=>{
 const row={key:'x',uid:1,line:2,model:'amo',head:'x',source:['x','amo','',''],forms:{},flags:[]};
 const q={key:'x',uid:1,sourceLine:2,model:'amo',category:'unresolved',gaffiotIds:[3],unique:5,possible:6};
 const g={id:3,latin_raw:'x',french:'\\des{āvī, ātum, āre} definition'};
 assert.equal(reviewBatch([q],[row],[g],{}).length,1);
 assert.equal(reviewBatch([q],[row],[g],{x:{}}).length,0);
 assert.throws(()=>reviewBatch([{...q,uid:2}],[row],[g],{}));
 assert.throws(()=>reviewBatch([q],[row],[],{}));
 assert.equal(reviewBatch([q],[row],[g],{},0).length,0);
});

test('duplicate Gaffiot IDs are retained and explicitly marked, never overwritten',()=>{
 const row={key:'x',uid:1,line:2,model:'amo',head:'x',source:['x','amo','',''],forms:{},flags:[]};
 const q={key:'x',uid:1,sourceLine:2,model:'amo',category:'unresolved',gaffiotIds:[3,3]};
 const g={id:3,latin_raw:'x',french:''};
 const out=reviewBatch([q],[row],[g,{...g,latin_raw:'y'}],{})[0];
 assert.equal(out.entries.length,2);assert.ok(out.entries.every(x=>x.duplicateId));
});
