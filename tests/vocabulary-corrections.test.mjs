import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreNotebookVocabulary, restoreExamVocabulary } from '../scripts/vocabulary-corrections.mjs';

function fixture(){
  const at='2026-12-08T12:00:00.000Z';
  const base={id:'first',lemma:'mitto',headword:'mitto, docente',meaning:'corrección',note:'docente',
    origin:'manual',locked:true,reviewState:'manual',provenance:null,included:true,order:0,
    collatinusSource:true,collatinusLid:77,collatinusPreferred:true,collatinusHeadEdited:true,explicitSelection:true};
  const other={...base,id:'second',lemma:'sum',collatinusLid:78,order:1,included:false};
  let edition={id:'edition',placements:[{id:'p',text:{latin:'mittit et est'},vocabularyQuantityMode:'modelo',
    vocabularyHeadwordMode:'dictionary',vocabulary:[base,other]}]};
  const entries=[{lid:77,lemma:'mitto',headword:'mitto, –is, –ere, misi, missum',meaning:'enviar',note:'  '},
    {lid:78,lemma:'sum',headword:'sum, es, esse, fui',meaning:' ',note:''}];
  const events=[],forgotten=[];
  const validate=next=>{
    for(const v of next.placements[0].vocabulary){
      if(!v.headword.trim() || v.meaning === '' || v.note === '') throw Error('entrada inválida');
    }
    events.push('validate');return next;
  };
  const args={placementId:'p',entryId:'first',getEdition:()=>edition,getPlacement:()=>edition.placements[0],
    analyze:async(_p,ignore)=>{assert.equal(ignore,true);return entries;},validate,now:()=>at,key:s=>s.toLowerCase(),
    prepareForget:entry=>{events.push('prepare');return ()=>{forgotten.push(entry.lemma);events.push('forget');};},
    invalidate:()=>events.push('invalidate'),
    commit:next=>{edition=next;events.push('commit');return true;}};
  return {args,entries,events,forgotten,get edition(){return edition;}};
}
test('reset normalises empty note, preserves identity, selection, unrelated rows and formatting',async()=>{
  const f=fixture(),oldOther=structuredClone(f.edition.placements[0].vocabulary[1]);
  assert.equal(await restoreNotebookVocabulary(f.args),true);
  const p=f.edition.placements[0],v=p.vocabulary[0];
  assert.equal(v.meaning,'enviar');assert.equal(v.note,null);assert.equal(v.origin,'generated');
  assert.equal(v.locked,false);assert.equal(v.collatinusHeadEdited,false);assert.equal(v.collatinusPreferred,false);
  assert.equal(v.id,'first');assert.equal(v.included,true);assert.equal(v.explicitSelection,true);
  assert.equal(p.vocabularyHeadwordMode,'dictionary');assert.deepEqual(p.vocabulary[1],oldOther);
  assert.deepEqual(f.forgotten,['mitto']);assert.deepEqual(f.events,['validate','prepare','invalidate','commit','forget']);
});
test('invalid or missing candidate leaves document and preferences intact',async()=>{
  const f=fixture(),before=JSON.stringify(f.edition);
  f.entries[0].headword='  ';
  await assert.rejects(restoreNotebookVocabulary(f.args),/entrada inválida/);
  assert.equal(JSON.stringify(f.edition),before);
  f.entries.shift();
  await assert.rejects(restoreNotebookVocabulary(f.args),/no encuentra/);
  assert.equal(JSON.stringify(f.edition),before);assert.deepEqual(f.events,[]);assert.deepEqual(f.forgotten,[]);
});
test('reset never overwrites a newer edit or applies a stale reading',async()=>{
  const f=fixture();
  let resolve;
  const pending=restoreNotebookVocabulary({...f.args,analyze:()=>new Promise(r=>{resolve=r;})});
  f.edition.placements[0].vocabulary[0].meaning='edición posterior';
  resolve(f.entries);
  assert.equal(await pending,false);
  assert.equal(f.edition.placements[0].vocabulary[0].meaning,'edición posterior');
  assert.deepEqual(f.forgotten,[]);
});
test('two independent resets do not cancel each other',async()=>{
  const f=fixture();
  const result=await Promise.all([restoreNotebookVocabulary(f.args),
    restoreNotebookVocabulary({...f.args,entryId:'second'})]);
  assert.deepEqual(result,[true,true]);
  assert.deepEqual(f.forgotten,['mitto','sum']);
  assert.equal(f.edition.placements[0].vocabulary[1].meaning,null);
  assert.equal(f.edition.placements[0].vocabulary[1].included,false);
});
test('invalid preference plan leaves the edition unchanged',async()=>{
  const f=fixture(),before=JSON.stringify(f.edition);
  await assert.rejects(restoreNotebookVocabulary({...f.args,prepareForget:()=>{throw Error('lista dañada');}}),/lista dañada/);
  assert.equal(JSON.stringify(f.edition),before);
  assert.deepEqual(f.events,['validate']);
});
test('failed document commit never deletes the preference',async()=>{
  const f=fixture();
  await assert.rejects(restoreNotebookVocabulary({...f.args,commit:async()=>false}),/corrección preferente se conserva/);
  assert.deepEqual(f.forgotten,[]);
  assert.deepEqual(f.events,['validate','prepare','invalidate']);
});
test('preference write failure after a durable reset preserves the old preference and reports the partial result',async()=>{
  const f=fixture();
  await assert.rejects(restoreNotebookVocabulary({...f.args,prepareForget:()=>()=>{throw Error('cuota');}}),/Entrada restablecida.*cuota/);
  assert.equal(f.edition.placements[0].vocabulary[0].meaning,'enviar');
  assert.deepEqual(f.forgotten,[]);
  assert.deepEqual(f.events,['validate','invalidate','commit']);
});

function examFixture(){
 const item={lid:41,head:'docente',trad:'glosa',note:'nota',on:true,eTrad:true},other={lid:42,head:'otra',on:false};
 const token={sel:{lid:41,morpho:'n'}};
 const passage={texto:'liber',textAnalyzed:'liber',tokens:[token],qty:'modelo',vocabItems:[item,other]};
 const events=[],baseline=[{collatinusLid:41,trad:'glosa'}];
 const args={passage,item,belongs:p=>p===passage,analyze:async(lid,qty,tokens)=>{
  assert.equal(lid,41);assert.equal(qty,'modelo');assert.equal(tokens,passage.tokens);
  return {lid,head:'liber, libri',trad:'libro',note:''};
 },capturePreferences:()=>baseline,prepareForget:(v,t,c,b)=>{assert.equal(b,baseline);events.push('prepare');return()=>events.push('forget');},
 save:()=>{events.push('save');return true;},changed:()=>events.push('changed')};
 return {args,passage,item,other,events};
}
test('Examinator saves the restored row before forgetting its preference and preserves other rows',async()=>{
 const f=examFixture();
 assert.equal(await restoreExamVocabulary(f.args),true);
 assert.deepEqual(f.events,['prepare','save','forget','changed']);
 assert.equal(f.passage.vocabItems[0].trad,'libro');
 assert.equal(f.passage.vocabItems[0].on,true);
 assert.equal(f.passage.vocabItems[1],f.other);
});
test('Examinator failed persistence rolls back the row and preserves the preference',async()=>{
 const f=examFixture();
 await assert.rejects(restoreExamVocabulary({...f.args,save:()=>false}),/corrección preferente se conserva/);
 assert.equal(f.passage.vocabItems[0],f.item);
 assert.deepEqual(f.events,['prepare']);
});
test('Examinator preference failure after persistence is explicitly partial',async()=>{
 const f=examFixture();
 await assert.rejects(restoreExamVocabulary({...f.args,prepareForget:()=>()=>{throw Error('cuota');}}),/Entrada restablecida.*cuota/);
 assert.equal(f.passage.vocabItems[0].trad,'libro');
 assert.deepEqual(f.events,['save','changed']);
});
test('Examinator pending reset cannot overwrite a later edit or removed passage',async()=>{
 for(const mode of ['edit','remove','qty']){
  const f=examFixture();
  let resolve,live=true;
  const pending=restoreExamVocabulary({...f.args,belongs:()=>live,analyze:()=>new Promise(r=>resolve=r)});
  if(mode==='edit')f.item.trad='posterior';
  if(mode==='remove')live=false;
  if(mode==='qty')f.passage.qty='largas';
  resolve({lid:41,head:'liber, libri',trad:'libro'});
  assert.equal(await pending,false);
  assert.deepEqual(f.events,[]);
  assert.equal(f.passage.vocabItems[0],f.item);
 }
});
