import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import { restoreNotebookVocabulary } from '../scripts/vocabulary-corrections.mjs';
import { preferredLemmaKey } from '../scripts/preferred-identity.mjs';
import { notebookCandidateKey, notebookVocabularyIndex, putPreferredVocabulary, preferredFor, vocabularyIdentity } from '../dist/modulos/cuaderno-integrado/core/vocabulary-preferences.js';
import { validateVocabularyEntry } from '../dist/modulos/cuaderno-integrado/core/edition-validation.js';
import {unpackCollatinus,loadMotor} from '../scripts/scrinium-lexico/verb-audit.mjs';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const sandbox={};
vm.runInNewContext(await read('dist/modulos/shared/scrinium-lexico/verb-headwords.js'),sandbox);
const X=loadMotor(await read('vendor/examinator/js/motor.js'),unpackCollatinus(await read('vendor/examinator/js/datos.js')));
const core=X.lat('/app/data'),api=sandbox.ScriniumVerbHeads;
const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'');
test('real motor: canonical dictionary cases and complete reversible format',()=>{
 for(const [key,want] of Object.entries({amo:'amo (1ª)',audio:'audio (4ª)',do:'do, dedi, datum (1ª)',mitto:'mitto, misi, missum (3ª)',capio:'capio, cepi, captum (mx.)',sum:'sum, fui – (irr.)',proficiscor:'proficiscor, profectus sum (3ª)',influo:'influo, influxi, influxum (3ª)'})){
   const l=core.lemmes.get(key),head=X.enunciado(l,'ninguna');
   const row={head,lid:l.uid};
   assert.equal(plain(api.examHead({qty:'ninguna',vocabularyHeadwordMode:'dictionary'},row)),want,key);
   assert.equal(api.examHead({qty:'ninguna',vocabularyHeadwordMode:'complete'},row),head,key);
 }
});
test('both editors and exports use same registry and offline cache',async()=>{
 for(const p of ['dist/modulos/examinator/js/atl-exam-editor.js','dist/modulos/cuaderno-integrado/ui/atl-edition.js']){
  const s=await read(p);
  assert.match(s,/atl-verb-switch|makeSwitch/);
  assert.match(s,/vocabularyHeadwordMode/);
 }
 assert.match(await read('dist/modulos/cuaderno-integrado/export/notebook-documents.js'),/ScriniumVerbHeads\.headRuns/);
 assert.match(await read('dist/modulos/examinator/js/render.js'),/ScriniumVerbHeads\.headRuns/);
 assert.match(await read('dist/sw.js'),/verb-headwords\.js/);
});

test('Cuadernos: reiniciar una entrada con aclaración vacía pasa el validador real y conserva las demás',async()=>{
  const at='2026-12-08T12:00:00.000Z';
  const corrected={id:'word.reset',lemma:'mitto',headword:'mitto, corrección',meaning:'enviar soldados',
    note:'aclaración docente',included:true,order:0,provenance:null,reviewState:'manual',origin:'manual',
    locked:true,collatinusSource:true,collatinusLid:77,collatinusPreferred:true,collatinusHeadEdited:true,
    explicitSelection:true,glossesSeparated:true};
  const other={...corrected,id:'word.other',lemma:'Caesar',headword:'Caesar, –aris',order:1,collatinusLid:78};
  const p={id:'place.reset',text:{latin:'Caesar mittit.'},vocabulary:[
    validateVocabularyEntry(corrected,'corrected'),validateVocabularyEntry(other,'other')]};
  let edition={id:'edition.reset',placements:[p]};
  const previousOther=structuredClone(p.vocabulary[1]);
  const forgotten=[], events=[];
  let candidate={lid:77,lemma:'mitto',headword:'mitto, –is, –ere, misi, missum',meaning:'enviar',note:''};
  const args={placementId:p.id,entryId:corrected.id,getEdition:()=>edition,getPlacement:()=>edition.placements[0],
    analyze:async(_p,ignore)=>{assert.equal(ignore,true);return [candidate];},
    validate:next=>{const valid={...next,placements:next.placements.map(p=>({...p,
      vocabulary:p.vocabulary.map((v,i)=>validateVocabularyEntry(v,'vocabulary.'+i))}))};
      events.push('validated');return valid;},
    now:()=>at,key:s=>s.toLowerCase(),
    prepareForget:entry=>{events.push('prepared');return ()=>{forgotten.push(entry.lemma);events.push('forgotten');};},
    invalidate:()=>events.push('invalidated'),commit:next=>{edition=next;events.push('committed');return true;}};
  const before=JSON.stringify(edition);
  candidate={...candidate,headword:' '};
  await assert.rejects(restoreNotebookVocabulary(args),/texto inválido/);
  assert.equal(JSON.stringify(edition),before);
  assert.deepEqual(forgotten,[]);
  candidate={...candidate,headword:'mitto, –is, –ere, misi, missum'};
  assert.equal(await restoreNotebookVocabulary(args),true);
  assert.deepEqual(events,['validated','prepared','invalidated','committed','forgotten']);
  assert.deepEqual(forgotten,['mitto']);
  const [reset,unchanged]=edition.placements[0].vocabulary;
  assert.equal(reset.meaning,'enviar');assert.equal(reset.note,null);
  assert.equal(reset.origin,'generated');assert.equal(reset.locked,false);
  assert.equal(reset.collatinusPreferred,false);assert.equal(reset.collatinusHeadEdited,false);
  assert.equal(reset.included,true);assert.equal(reset.explicitSelection,true);
  assert.deepEqual(unchanged,previousOther);
});


test('real dictionary homonyms remain separate in the compiled Cuadernos preference and matching APIs',()=>{
  const homonyms=[...core.lemmes.values()].filter(lemma=>preferredLemmaKey(X.headOf(lemma))==='liber');
  assert.ok(homonyms.length>=2,'the real dictionary must contain distinct liber lexemes');
  const [a,b]=homonyms;
  const make=(lemma,meaning)=>({lemma:X.headOf(lemma),headword:X.enunciado(lemma,'modelo'),meaning,note:'',
    glossesSeparated:false,collatinusLid:lemma.uid});
  const first=make(a,'primera glosa docente'),second=make(b,'segunda glosa docente');
  const rows=putPreferredVocabulary(putPreferredVocabulary([],first),second);
  assert.equal(rows.length,2);
  assert.equal(preferredFor(rows,first.lemma,a.uid)?.meaning,first.meaning);
  assert.equal(preferredFor(rows,second.lemma,b.uid)?.meaning,second.meaning);
  const candidates=[a,b].map(lemma=>({lemma:X.headOf(lemma),lid:lemma.uid,preferredLemmaUnique:false}));
  assert.notEqual(notebookCandidateKey(candidates[0],vocabularyIdentity),notebookCandidateKey(candidates[1],vocabularyIdentity));
  assert.equal(notebookVocabularyIndex([first],candidates[1],vocabularyIdentity),-1);
  assert.equal(notebookVocabularyIndex(rows,candidates[1],vocabularyIdentity),1);
});

test('ambos motores separan la aclaración del nombre y respetan sinónimos',async()=>{
 for(const path of ['examinator/js','cuaderno-integrado/examinator-cuadernos/collatinus']){
  const motor=loadMotor(await read('dist/modulos/'+path+'/motor.js'),unpackCollatinus(await read('vendor/examinator/js/datos.js')));
  assert.deepEqual({...motor.shortGloss('Aureliano, emperador romano')},{trad:'Aureliano',note:'emperador romano'});
  assert.equal(motor.shortGloss('Esparta, Lacedemonia').trad,'Esparta, Lacedemonia');
 }
});
