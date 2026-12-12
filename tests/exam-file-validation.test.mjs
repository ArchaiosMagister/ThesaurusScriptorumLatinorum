
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExamStructure, assertExamArchiveRevision } from '../app/exam-file-validation.js';

const text = 'Caesar venit.';
const token = { i:0,s:0,e:6,w:'Caesar',cands:[{lid:1,lemma:'Caesar',morphos:['nominativo singular']}],sel:{lid:1,morpho:'nominativo singular'} };
const good = {texto:text,textAnalyzed:text,tokens:[token],subr:[{cat:'sustantivo',toks:[0]}],vocabItems:[{lid:1,head:'Caesar',trad:'César'}]};
test('accept legacy sparse documents, reduced remote references and pending analysis',()=>{
  for (const state of [{texto:'A'},{texto:'A',textoB:{texto:'B'},literatura:{texto:'C'}},good,
    {...good,texto:'C.'},{...good,atlContextPending:text, tokens:[{...token,group:[0,1]}]}])
    assert.equal(validateExamStructure(state),state);
});
test('reject malformed nested morphological data and unsafe indices in both passages',()=>{
  for (const changed of [{...token,i:5},{...token,cands:[null]},{...token,cands:[{...token.cands[0],lid:'bad'}]},
    {...token,cands:[{...token.cands[0],morphos:'bad'}]},{...token,sel:{lid:1,morpho:[]}},{...token,group:[99]}]) {
    const bad={...good,tokens:[changed]};
    assert.throws(()=>validateExamStructure(bad),/análisis morfológico/);
    assert.throws(()=>validateExamStructure({...good,textoB:bad}),/análisis morfológico/);
  }
  assert.throws(()=>validateExamStructure({...good,subr:[{cat:'bad" attribute="',toks:[0]}]}),/subrayados/);
  assert.throws(()=>validateExamStructure({...good,subr:[{cat:'n',toks:[9]}]}),/subrayados/);
  assert.throws(()=>validateExamStructure({...good,vocabItems:[{lid:'1'}]}),/vocabulario/);
});
test('validate anchors and prevent nested passages without altering source Latin',()=>{
  const anchor={startUtf16:0,endUtf16:6,exact:'Caesar'};
  assert.equal(validateExamStructure({...good,atlSyntax:anchor}).texto,text);
  assert.throws(()=>validateExamStructure({...good,textoB:{...good,atlSpelling:[{...anchor,exact:'Cicero'}]}}),/grafías/);
  assert.throws(()=>validateExamStructure({...good,literatura:{texto:'Cicero',subr:[{cat:'editorial',toks:[],anchor}]}}),/subrayados editoriales/);
  assert.throws(()=>validateExamStructure({...good,textoB:{...good,textoB:good}}),/opciones anidadas/);
});

test('archive revision comparison rejects obsolete, withdrawn and ambiguous legacy saves',()=>{
 const id='archive',a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 const snapshot={texto:'Roma',atlArchiveId:id,atlArchiveRevision:b};
 assertExamArchiveRevision(undefined,id,snapshot,null);
 assert.throws(()=>assertExamArchiveRevision(undefined,id,snapshot,a),/origen/);
 const stored={id,snapshot:{texto:'Caesar',atlArchiveId:id,atlArchiveRevision:a}};
 assertExamArchiveRevision(stored,id,snapshot,a);
 assert.throws(()=>assertExamArchiveRevision(stored,id,snapshot,null),/distinta/);
 assert.throws(()=>assertExamArchiveRevision({...stored,syncSuppressed:true},id,snapshot,a),/retirada/);
 assert.throws(()=>assertExamArchiveRevision({...stored,usageOnly:true},id,snapshot,a),/retirada/);
 assertExamArchiveRevision({id,snapshot:{examinator:1,texto:'Roma'}},id,snapshot,null);
 assert.throws(()=>assertExamArchiveRevision({id,snapshot:{texto:'Caesar'}},id,snapshot,null),/antiguo/);
 assert.throws(()=>validateExamStructure({texto:'Roma',atlArchiveId:id,atlArchiveRevision:'bad'}),/revisión/);
});