import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLexical,extractExamLexicalUses,extractNotebookLexicalUses,buildLexicalIndex,lexicalMatches,lexicalRisk,rankLexicalCandidates,lexicalEntry,validateLexicalUses,portableLexicalUses,notebookOptionEntries} from '../app/lexical-history-model.js';
const passage={texto:'amo',textAnalyzed:'amo',prev:[{txt:'amavit',lplain:'amo'}],evol:[{w:'caelum'}],pref:['deshacer'],latin:['ex æquo'],vocab:[{lemma:'amo'}]};
test('A/B común, B independiente y ausencia de selección de traducción',()=>{
  const common={...passage,textoB:{texto:'aliud'}};
  assert.equal(extractExamLexicalUses(common,[{position:'Texto B'}]).length,4);
  assert.ok(extractExamLexicalUses(common).every(e=>e.position==='Común'));
  const split={...common,textoB:{...passage,atlPauLexical:true,evol:[{w:'mare'}]}};
  assert.equal(extractExamLexicalUses(split,[{position:'Texto B'}]).find(e=>e.kind==='phonetics').value,'mare');
  assert.equal(extractExamLexicalUses(split,[{position:'Literatura'}]).length,0);
  assert.ok(!extractExamLexicalUses({...passage,textAnalyzed:'old'}).some(e=>e.kind==='preverb'));
});
test('cuaderno: solo opciones activas y bases preverbiales, no respuestas ni anclas pendientes',()=>{
  const option={enabled:true,kind:'preverb',statement:{origin:'generated',value:'De *duxit* (3) y *fert* (2).'},preverbBaseIds:['duco','fero'],slots:[{value:'reducir'}]};
  const edition={placements:[{text:{latin:'duxit'},questions:[
    {enabled:true,kind:'choice',options:[option,{kind:'phonetics',enabled:true,slots:[{value:'caelum'},{value:'mare',sourceAnchor:{reviewRequired:true}}]},{kind:'prefix',enabled:false,slots:[{value:'deshacer'}]}]},
    {enabled:false,kind:'choice',options:[option]}
  ]}]};
  const entries=extractNotebookLexicalUses(edition);
  assert.deepEqual(entries.map(e=>[e.value,e.lemma]),[['duxit','duco'],['fert','fero'],['caelum',undefined]]);
  assert.ok(validateLexicalUses(entries));
});
test('cohorte, léxico confirmado, normalización, orden y duplicados A/B',()=>{
  assert.equal(normalizeLexical(' CÆLUM '),'caelum');
  const e=lexicalEntry('phonetics','cælum','Texto A');
  const base={status:'held',year:'2026-2027',level:'latin-ii',title:'Examen'};
  const index=buildLexicalIndex([
    ['atl-v1:docente:exam:one',{...base,lexicalUses:[e,{...e,position:'Texto B'}]}],
    ['atl-v1:docente:exam:old',{...base,year:'2025-2026',lexicalUses:[lexicalEntry('phonetics','mare')]}],
    ['atl-v1:docente:exam:draft',{...base,status:'prepared',lexicalUses:[lexicalEntry('phonetics','lactem')]}],
    ['atl-v1:docente:notebook:two',{...base,status:'delivered',lexicalUses:[lexicalEntry('phonetics','lactem')]}],
    ['atl-v1:docente:exam:missing',base]
  ]);
  assert.equal(index.missing.length,1);
  assert.equal(index.rows.length,3);
  assert.deepEqual(index.rows[0].positions,['Texto A','Texto B']);
  const scope={year:base.year,level:base.level};
  assert.equal(lexicalMatches(index,lexicalEntry('phonetics','caelum'),scope).length,1);
  assert.equal(lexicalRisk(index,e,{}),0);
  assert.deepEqual(rankLexicalCandidates(index,['caelum','lactem','mare'],v=>lexicalEntry('phonetics',v),scope),['mare','lactem','caelum']);
  assert.ok(!validateLexicalUses([{kind:'unknown',value:'x',position:1}]));
});

test('un acento castellano no identifica palabras distintas y los homónimos acreditados no se fusionan',()=>{
  const base={status:'held',year:'2026-2027',level:'latin-ii'};
  const index=buildLexicalIndex([['atl-v1:docente:exam:1',{...base,lexicalUses:[lexicalEntry('prefix','reúno'),lexicalEntry('preverb','serit','Léxico','sero, sevi')]}]]);
  assert.equal(lexicalMatches(index,lexicalEntry('prefix','reuno')).length,0);
  assert.equal(lexicalMatches(index,lexicalEntry('preverb','serit','Léxico','sero, serui')).length,0);
  assert.equal(lexicalMatches(index,lexicalEntry('preverb','serit')).length,1);
});

import { planNotebookDelivery, validateTeacherRow } from '../app/teacher-records.js';
test('un cambio de preguntas crea otra entrega explícita, no altera una entrega anterior al corregir metadatos',()=>{
  const edition={id:'cuaderno',title:'Cuaderno de prueba',academicStatus:'delivered',academicYear:'2026-2027',notebookCourse:'2bach',academicEvaluation:'1',
    placements:[{text:{latin:'Roma est.'},source:{},questions:[{kind:'choice',enabled:true,options:[{kind:'phonetics',enabled:true,slots:[{value:'caelum'}]}]}]}]};
  const stamp='2026-12-15T12:00:00.000Z';
  const [key,record]=planNotebookDelivery(edition,[],true,stamp);
  validateTeacherRow(key,record);
  assert.equal(record.lexicalUses[0].value,'caelum');
  const next=structuredClone(edition);next.title='Título corregido';next.placements[0].questions[0].options[0].slots[0].value='mare';
  const correction=planNotebookDelivery(next,[[key,record]],false,'2026-12-15T13:00:00.000Z');
  assert.equal(correction[0],key);assert.equal(correction[1].lexicalUses[0].value,'caelum');
  const delivery=planNotebookDelivery(next,[[key,record]],true,'2026-12-15T13:00:00.000Z');
  assert.ok(delivery[0]!==key);assert.equal(delivery[1].lexicalUses[0].value,'mare');
  assert.equal(record.lexicalUses[0].value,'caelum');
});

test('formato de importación nacional: bases expresas, sin inventar lemas ni extraer prosa',()=>{
  const option={enabled:true,kind:'preverb',statement:{origin:'manual',locked:true,value:'Modificación preverbial: fert, tulit, duxit'},slots:[{value:'reducir'}]};
  const entries=notebookOptionEntries(option,2);
  assert.deepEqual(entries.map(e=>e.value),['fert','tulit','duxit']);
  assert.ok(entries.every(e=>e.position===2&&!e.lemma));
  assert.deepEqual(notebookOptionEntries({...option,statement:{...option.statement,value:'Modificación preverbial: a partir del segundo verbo.'}}),[]);
});
test('el índice no duplica una misma forma entre A y B aunque una opción carezca de lema',()=>{
  const r={status:'held',year:'2026-2027',level:'latin-ii'};
  const index=buildLexicalIndex([['atl-v1:docente:exam:a',{...r,lexicalUses:[
    lexicalEntry('preverb','duxit','Texto A'),lexicalEntry('preverb','duxit','Texto B','duco')
  ]}]]);
  assert.equal(index.rows.length,1);
  assert.deepEqual(index.rows[0].positions,['Texto A','Texto B']);
  assert.equal(lexicalRisk(index,lexicalEntry('preverb','ducit','Léxico','duco'),r),2);
});
test('el índice léxico admite casillas válidas de cuaderno y no bloquea la entrega si excede sus límites',()=>{
  const scope={status:'held',year:'2026-2027',level:'latin-ii'};
  const long=lexicalEntry('phonetics','a'.repeat(1000));
  assert.ok(portableLexicalUses([long]));
  assert.equal(portableLexicalUses([lexicalEntry('phonetics','a'.repeat(1001))]),undefined);
  assert.equal(buildLexicalIndex([['atl-v1:docente:exam:x',scope]]).missing.length,1);
  const edition={id:'cuaderno-largo',title:'Cuaderno de prueba',academicStatus:'delivered',academicYear:'2026-2027',notebookCourse:'2bach',academicEvaluation:'1',
    placements:[{text:{latin:'Roma est.'},source:{},questions:[{kind:'choice',enabled:true,options:[{kind:'phonetics',enabled:true,slots:[{value:long.value}]}]}]}]};
  const [key,record]=planNotebookDelivery(edition,[],true,'2026-12-15T12:00:00.000Z');
  validateTeacherRow(key,record);assert.equal(record.lexicalUses[0].value,long.value);
});
test('un documento de repaso cuenta como entrega y retirarlo elimina la coincidencia',()=>{
  const key='atl-v1:docente:notebook:repaso',entry=lexicalEntry('prefix','rehacer');
  const scope={year:'2026-2027',level:'latin-ii'};
  const row={...scope,status:'delivered',editor:'examinator',purpose:'repaso',lexicalUses:[entry]};
  assert.equal(lexicalRisk(buildLexicalIndex([[key,row]]),entry,scope),1);
  assert.equal(lexicalRisk(buildLexicalIndex([]),entry,scope),0);
  assert.deepEqual(rankLexicalCandidates(buildLexicalIndex([[key,row]]),['rehacer','deshacer'],word=>lexicalEntry('prefix',word),scope,'exams'),['rehacer','deshacer']);
  assert.deepEqual(rankLexicalCandidates(buildLexicalIndex([[key,row]]),['rehacer','deshacer'],word=>lexicalEntry('prefix',word),scope,'all'),['deshacer','rehacer']);
});
