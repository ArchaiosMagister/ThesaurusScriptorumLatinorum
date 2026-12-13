import test from 'node:test';
import assert from 'node:assert/strict';
import { captureExamFormat, applyExamFormat, validateExamFormat, validateExamFormatProfile, formatTitleKey, examFormatKeys } from '../app/exam-format-model.js';
import { isTeacherKey, validateTeacherRow, isTeacherWithdrawalKey } from '../app/teacher-records.js';
import { mergeUsages, withoutWithdrawn } from '../app/dropbox-plan.js';
import { integrateExamFormatProfiles } from '../scripts/exam-format-profile-integration.mjs';
import { readFile } from 'node:fs/promises';

const format={fuente:'Gentium Book Plus',tamano:10.5,interlineado:3,interlineadoPuntos:31.5,
 espacioVocabularioPuntos:0,espacioPreguntas:0.4,hueco:2.6};
const row={title:'Examen espacioso',format,recordedAt:'2026-12-13T10:00:00.000Z'};
const id='atl-v1:docente:format:fixture';
test('un perfil es un registro docente independiente y estrictamente limitado al formato',()=>{
 assert.equal(isTeacherKey(id),true);
 assert.equal(isTeacherWithdrawalKey('atl-v1:docente-retirado:'+id),true);
 assert.deepEqual(validateTeacherRow(id,row),row);
 assert.deepEqual(validateExamFormatProfile(row),row);
 for(const invalid of [{...format,texto:'Roma'}, {...format,fuente:'<script>'}, {...format,tamano:Infinity},
  {...format,interlineado:0},{...format,interlineadoPuntos:11},{...format,espacioVocabularioPuntos:-1},
  {...format,espacioPreguntas:11},{...format,hueco:'2.6'}])
  assert.throws(()=>validateExamFormat(invalid),/Formato de examen inválido/);
 assert.throws(()=>validateTeacherRow(id,{...row,passages:[]}),/Perfil de formato inválido/);
 assert.throws(()=>validateExamFormatProfile({...row,title:' '}));
 assert.equal(formatTitleKey('  Examen   ESPACIOSO '),'examen espacioso');
});
test('el perfil preserva A y B completos y distingue 0 de automático y el multiplicador heredado',()=>{
 const A={texto:'Gallia est.',textoB:{texto:'Roma est.',tokens:[1],vocabItems:[{head:'Roma'}]},pref:['uno'],literatura:{texto:'texto'}};
 const original=JSON.stringify(A);
 const legacy={...format,interlineadoPuntos:null,espacioVocabularioPuntos:null};
 const renderer={
  fontSize:s=>s.tamano,legacyLatinLineSpacing:s=>s.interlineado,exactLatinLineSpacingPt:s=>s.interlineadoPuntos,
  vocabGapPt:s=>s.espacioVocabularioPuntos,questionSpace:s=>s.espacioPreguntas,q4Space:s=>s.hueco
 };
 assert.deepEqual(captureExamFormat(legacy,renderer),legacy);
 assert.deepEqual(captureExamFormat(format,renderer),format);
 applyExamFormat(A,format);
 assert.deepEqual(Object.fromEntries(examFormatKeys.map(k=>[k,A[k]])),format);
 for(const key of examFormatKeys) delete A[key];
 assert.equal(JSON.stringify(A),original);
 assert.throws(()=>applyExamFormat(A,{...format,extra:'x'}));
 assert.equal(JSON.stringify(A),original);
});
test('las bajas y la reconciliación genéricas de Dropbox conservan el perfil independiente',()=>{
 const other='atl-v1:docente:format:other';
 const second={...row,title:'Otro'};
 assert.deepEqual(mergeUsages([[id,row]],[[other,second]],new Map(),JSON.stringify),[[id,row],[other,second]]);
 assert.deepEqual(withoutWithdrawn({teacher:[[id,row],[other,second]]},{teacher:[id]}).teacher,[[other,second]]);
});
test('la integración se ancla al ajuste nativo sin cambiar los motores versionados',async()=>{
 const source=await readFile(new URL('../vendor/examinator/js/start.js',import.meta.url),'utf8');
 const integrated=integrateExamFormatProfiles(source);
 assert.match(integrated,/void mountFormatProfiles\(b,S\)/);
 assert.match(integrated,/if \(e\.target\.closest\('\.atl-format-profiles'\)\) return;/);
 assert.throws(()=>integrateExamFormatProfiles(source.replace('  function settings() {','  function newSettings() {')));
});
