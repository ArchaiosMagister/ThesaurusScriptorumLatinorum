import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCorpus,visiblePauTexts,category} from '../../scripts/scrinium-lexico/pau-verb-priority.mjs';
const rows=[{key:'sum',uid:1,model:'sum',line:1},{key:'amo',uid:2,model:'amo',line:2}];
const cross=[{key:'sum',state:'review',gaffiot_ids:[1]},{key:'amo',state:'three-source-candidate',gaffiot_ids:[2]}];
const ls=[{key:'sum',state:'special-or-identity'},{key:'amo',state:'ls-confirms-complete'}];
const paradigms=rows.map(({key})=>({key,reviewed:false}));
test('exclude common-option aliases and non-PAU entries',()=>{
 const texts=[{id:'a',latin:'est'},{id:'b',latin:'est'},{id:'c',latin:'amat'}];
 assert.deepEqual(visiblePauTexts({exchange:{bank:{payload:{corpus:{texts}}},annotations:[{id:'a',PAU:true},{id:'b',PAU:true},{id:'c',PAU:false}]},commonOptions:[{aliasId:'b'}]}),[texts[0]]);
});
test('count unique and possible readings separately, ignore omissions',()=>{
 const {summary,rows:ranked}=rankCorpus([{id:'a',latin:'est est amo [amo] amat ignotum'}],rows,cross,ls,paradigms,
   w=>({est:[{lid:1},{lid:1}],amo:[{lid:2},{lid:99}],amat:[{lid:2}],ignotum:[]}[w]||[]));
 assert.equal(summary.tokens,5);assert.equal(summary.tokensWithPossibleVerb,4);
 assert.equal(summary.tokensWithUniqueVerb,3);assert.equal(summary.tokensWithOnlyVerbalAnalyses,3);
 assert.equal(summary.tokensWithoutAnyAnalysis,1);
 assert.equal(ranked[0].key,'sum');assert.equal(ranked[0].unique,2);
 assert.equal(ranked[1].possible,2);assert.equal(ranked[1].unique,1);
 assert.equal(summary.countsByCategory.unresolved,1);
 assert.equal(summary.countsByCategory['complete-candidate'],1);
});
test('mismatched audits fail closed',()=>{
 assert.throws(()=>rankCorpus([],rows,cross.slice(1),ls,paradigms,()=>[]),/matrices/);
});
test('discrepancies outrank automatic completion',()=>{
 assert.equal(category({state:'three-source-candidate',collatinus_disagreement_fields:['perfect']},{state:'ls-confirms-complete'},{reviewed:false}),'discrepancy');
 assert.equal(category({state:'review'},{state:'ls-no-gaffiot-candidate'},{reviewed:false}),'complete-candidate');
});
