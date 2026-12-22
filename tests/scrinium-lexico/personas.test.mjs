import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examVocabularyRows,notebookVocabularyRows,rememberSchoolTokens,registerSchoolUnits} from '../../scripts/scrinium-lexico/vocabulary-projection.mjs';
const text='L. Cæsar venit. Cæsaris erat legatus. Tribunos plebis convenit.';
const tokens=[...text.matchAll(/\p{L}+/gu)].map(({0:w,index:s},i)=>({w,s,e:s+w.length,sel:{lid:[1,2,3,2,4,5,6,7,8][i]}}));
const hits=[
 {start:0,end:8,id:'lcs',kind:'name',head:'Lucius, –i Cæsar, –aris',name:'Lucio César'},
 {start:16,end:23,id:'cae',kind:'name',head:'Iulius, –i Cæsar, –aris',name:'Julio César'},
 {start:38,end:53,id:'office',kind:'phrase',head:'tribunus plebis',name:'tribuno de la plebe'}
];
registerSchoolUnits(t=>t===text?hits:[]);
const rows=[1,2,6,7].map(lid=>({lid,head:String(lid),on:true,explicitSelection:false}));
const exam={texto:text,textAnalyzed:text,tokens,vocabItems:rows};
test('Dos personas con el mismo lema y una expresión en la salida del examen',()=>{
 const saved=JSON.stringify(exam);
 assert.deepEqual(examVocabularyRows(exam,rows).map(r=>r.trad),hits.map(h=>h.name));
 assert.equal(JSON.stringify(exam),saved);
 assert.deepEqual(examVocabularyRows({...exam,texto:'otro'},rows),rows);
 const custom=rows.map(r=>({...r,eTrad:true}));
 assert.deepEqual(examVocabularyRows({...exam,vocabItems:custom},custom),custom);
 const extra={...tokens[1],s:90,e:95};
 assert.ok(examVocabularyRows({...exam,tokens:[...tokens,extra]},rows).some(r=>r.lid===2));
});
test('Cuadernos conserva las decisiones ya revisadas',()=>{
 const vocabulary=rows.map(r=>({collatinusLid:r.lid,collatinusSource:true,included:true,explicitSelection:false,origin:'generated',reviewState:'needs-review'}));
 const placement={text:{latin:text},vocabulary};
 rememberSchoolTokens(text,tokens);
 assert.deepEqual(notebookVocabularyRows(placement).map(r=>r.meaning),hits.map(h=>h.name));
 assert.deepEqual(notebookVocabularyRows({...placement,grammarReview:[{}]}),vocabulary);
});