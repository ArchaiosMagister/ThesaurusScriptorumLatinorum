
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

test('validate token content, ordering, selected identity and visual ligatures',()=>{
  const valid = {...good,tokens:[{...token,lig:'Cæsar'}]};
  assert.equal(validateExamStructure(valid),valid);
  for (const [w,lig] of [['CAESAR','CÆSAR'],['prōelium','prœlium'],['quae','quæ'],
    ['poeta','poeta'],['Cæsar','Cæsar'],['Caesar',''],['a\u0304eris','æris']]) {
    const row={texto:w,tokens:[{...token,s:0,e:w.length,w,lig}]};
    assert.equal(validateExamStructure(row),row);
  }
  const badTokens=[
    [{...token,w:'Cicero'}],
    [{...token,lig:'Roma'}],
    [{...token,lig:'cæsar'}],
    [{...token,lig:'Caesār'}],
    [{...token,sel:{lid:999,morpho:token.sel.morpho}}],
    [token,{...token,i:1}],
    [{...token,i:0,s:7,e:12,w:'venit'},{...token,i:1}]
  ];
  for (const tokens of badTokens) {
    const bad={...good,tokens};
    assert.throws(()=>validateExamStructure(bad),/análisis morfológico/);
    assert.throws(()=>validateExamStructure({...good,textoB:bad}),/análisis morfológico/);
  }
  assert.throws(()=>validateExamStructure({...good,subr:[{cat:'n',toks:[0,0]}]}),/subrayados/);
});

test('validate old analysis against its original text and projected pending tokens against the new text',()=>{
  const old={...good,texto:'Roma venit.'};
  assert.equal(validateExamStructure(old),old);
  const pending={...good,texto:'In Caesar venit.',atlContextPending:'In Caesar venit.',
    tokens:[{...token,s:3,e:9}]};
  assert.equal(validateExamStructure(pending),pending);
  assert.throws(()=>validateExamStructure({...pending,tokens:[token]}),/análisis morfológico/);
  assert.throws(()=>validateExamStructure({...good,texto:'Ante Caesar venit.',tokens:[{...token,s:5,e:11}]}),/análisis morfológico/);
});
