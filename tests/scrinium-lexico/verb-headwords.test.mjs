import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerbHeads,headRuns,packVerbRow,unpackVerbRow} from '../../scripts/scrinium-lexico/verb-headwords.mjs';
const full=['mitto, –is, –ere, misi, missum','mĭtto, –ĭs, –ĕre, mīsī, mĭssŭm','mitto, –is, –ere, mīsī, missum','mitto, –is, –ere, misi, missum'];
const legacy=['mitto, misi, missum (3ª)','mĭtto, mīsī, mĭssŭm (3ª)','mitto, mīsī, missum (3ª)','mitto, misi, missum (3ª)'];
const api=createVerbHeads([[77,full,legacy,legacy]]);
const N={vocabularyHeadwordMode:'dictionary',vocabularyQuantityMode:'ninguna'};
const E={vocabularyHeadwordMode:'dictionary',qty:'ninguna'};
test('switches reversible without writing any source rows',()=>{
 const v={headword:full[0],collatinusLid:77,collatinusSource:true,included:true,meaning:'enviar'};
 const before=JSON.stringify(v);
 assert.equal(api.notebookHead(N,v),legacy[3]);
 assert.equal(api.notebookHead({...N,vocabularyHeadwordMode:'complete'},v),full[3]);
 assert.equal(JSON.stringify(v),before);
 assert.equal(api.notebookRows(N,[v])[0].meaning,'enviar');
 const e={lid:77,head:full[0],trad:'enviar',on:false};
 assert.equal(api.examHead(E,e),legacy[3]);
 assert.equal(api.examHead({...E,vocabularyHeadwordMode:'complete'},e),full[3]);
 assert.equal(api.examRows(E,[e])[0].on,false);
});
test('teacher entries, preferred forms and stale identities are protected',()=>{
 const v={headword:full[0],collatinusLid:77,collatinusSource:true};
 assert.equal(api.notebookHead(N,{...v,collatinusPreferred:true}),full[0]);
 assert.equal(api.notebookHead(N,{...v,collatinusLid:78}),full[0]);
 assert.equal(api.notebookHead(N,{...v,headword:'mitto, corrección'}),'mitto, corrección');
 assert.equal(api.examHead(E,{lid:77,head:full[0],eHead:true}),full[0]);
 assert.equal(api.examHead(E,{lid:77,head:full[0],manual:true}),full[0]);
 assert.equal(api.examHead(E,{lid:77,head:'mitto (pp. de mitto)',atlForm:true}),'mitto (pp. de mitto)');
});
test('quantity mode and homographic old ID-less heads',()=>{
 const v={headword:full[0],collatinusSource:true};
 assert.equal(api.notebookHead({...N,vocabularyQuantityMode:'todas'},v),legacy[1]);
 assert.equal(createVerbHeads([[1,full,legacy,legacy],[2,full,legacy,legacy]]).notebookHead(N,v),full[0]);
});
test('Latin italic, class and unknown/absence roman',()=>{
 assert.deepEqual(headRuns('timeo, timui – (2ª)'),[
  {text:'timeo',italic:true},{text:', ',italic:false},{text:'timui',italic:true},
  {text:' –',italic:false},{text:' (2ª)',italic:false}]);
 assert.ok(headRuns('quatio, ?, quassum (mx.)').some(x=>x.text==='?'&&!x.italic));
 assert.equal(headRuns('arma, –orum')[0].italic,true);
});

test('packed registry retains every form and is decoded only at first lookup',()=>{
 const row=[77,full,legacy,legacy],packed=packVerbRow(row);
 assert.deepEqual(unpackVerbRow(packed),row);
 let loads=0;
 const lazy=createVerbHeads(()=>{loads++;return [unpackVerbRow(packed)];});
 assert.equal(loads,0);
 assert.equal(lazy.examHead(E,{head:'docente',manual:true,lid:77}),'docente');
 assert.equal(loads,0);
 assert.equal(lazy.examHead(E,{head:full[0],lid:77}),legacy[3]);
 assert.equal(lazy.notebookHead(N,{headword:full[0],collatinusSource:true}),legacy[3]);
 assert.equal(lazy.examHead(E,{head:full[0],lid:77}),legacy[3]);
 assert.equal(loads,1);
 assert.throws(()=>unpackVerbRow([77,'0',full]),/incompatible/);
});

test('saved gloss-only corrections remain reversible; a manually edited head is protected',()=>{
  const notebook={headword:full[0],collatinusLid:77,collatinusSource:true,origin:'manual',locked:true,meaning:'enviar soldados'};
  assert.equal(api.notebookAutomatic(notebook),true);
  assert.equal(api.notebookHead(N,notebook),legacy[3]);
  assert.equal(api.notebookHead({...N,vocabularyHeadwordMode:'complete'},notebook),full[3]);
  assert.equal(api.notebookAutomatic({...notebook,collatinusHeadEdited:true}),false);
  assert.equal(api.notebookHead(N,{...notebook,collatinusHeadEdited:true}),full[0]);
  const exam={lid:77,head:full[0],trad:'enviar soldados',preferred:true,atlAutomaticHead:true};
  assert.equal(api.examAutomatic(exam),true);
  assert.equal(api.examHead(E,exam),legacy[3]);
  assert.equal(api.examHead({...E,vocabularyHeadwordMode:'complete'},exam),full[3]);
  assert.equal(api.examHead(E,{...exam,atlAutomaticHead:false}),full[0]);
  assert.equal(api.examHead(E,{...exam,eHead:true}),full[0]);
});
