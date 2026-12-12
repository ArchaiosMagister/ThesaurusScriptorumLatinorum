import test from 'node:test';
import assert from 'node:assert/strict';
import {createExamReadingCoordinator} from '../scripts/exam-options.mjs';
function fixture(){
 const token={w:'liber',sel:{lid:1,morpho:'a'},cands:[1,2,3].map(lid=>({lid,lemma:'L'+lid,morphos:['a']}))};
 const a={texto:'liber',textAnalyzed:'liber',tokens:[token],qty:'modelo',vocMode:'todo',vocabItems:[]};
 const b={...a,tokens:[],vocabItems:[]};
 let owner={a,b},active=a;
 const requests=[],changes=[];
 const args={passage:a,token,belongs:p=>p===owner.a||p===owner.b,
 read:args=>new Promise(resolve=>requests.push({args,resolve})),
 build:async tokens=>tokens.map(t=>({lid:t.sel.lid})),
 changed:p=>changes.push(p)};
 return {a,b,token,args,requests,changes,coordinator:createExamReadingCoordinator(),switchB:()=>active=b,remove:()=>owner={b}};
}
test('last reading request wins even when the engine answers out of order',async()=>{
 const f=fixture(),first=f.coordinator({...f.args,lid:2}),second=f.coordinator({...f.args,lid:3});
 f.requests[1].resolve({});assert.equal(await second,true);
 f.requests[0].resolve({});assert.equal(await first,false);
 assert.equal(f.token.sel.lid,3);assert.deepEqual(f.a.vocabItems,[{lid:3}]);
});
test('a passage switch does not discard the original reading; removal does',async()=>{
 const f=fixture(),p=f.coordinator({...f.args,lid:2});f.switchB();f.requests[0].resolve({});
 assert.equal(await p,true);assert.equal(f.token.sel.lid,2);assert.deepEqual(f.b.vocabItems,[]);
 const q=f.coordinator({...f.args,lid:3});f.remove();f.requests[1].resolve({});
 assert.equal(await q,false);assert.equal(f.token.sel.lid,2);
});
test('reading and vocabulary apply together; an unrelated edit forces a fresh plan',async()=>{
 const f=fixture();let release,attempt=0;
 const p=f.coordinator({...f.args,lid:2,build:tokens=>{
   attempt++;
   if(attempt===1)return new Promise(r=>release=r);
   return Promise.resolve([...f.a.vocabItems,...tokens.map(t=>({lid:t.sel.lid}))]);
 }});
 f.requests[0].resolve({});await Promise.resolve();
 assert.equal(f.token.sel.lid,1);
 f.a.vocabItems=[{manual:true,head:'nueva'}];
 release([{lid:2}]);assert.equal(await p,true);
 assert.deepEqual(f.a.vocabItems,[{manual:true,head:'nueva'},{lid:2}]);assert.equal(attempt,2);
});
test('a failed vocabulary lookup never applies a half-selected reading',async()=>{
 const f=fixture(),p=f.coordinator({...f.args,lid:2,build:async()=>{throw Error('motor');}});
 f.requests[0].resolve({});await assert.rejects(p,/motor/);
 assert.equal(f.token.sel.lid,1);assert.deepEqual(f.a.vocabItems,[]);
});
