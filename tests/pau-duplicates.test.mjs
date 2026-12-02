import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPauDuplicates,pauDocumentaryKey} from '../scripts/pau-national-storage.js';
import {pauCvIdentity} from '../scripts/pau-cv-seed.js';
import {updatePauProgress} from '../app/pau-progress.js';
const source={id:'pau.national.seed.navarra.a',latin:'Roma est.',createdAt:'2026-01-01',selectividad:{community:'Navarra',year:2025,session:'Ordinaria',option:'A'}};
const copy={...source,id:'doc.import',createdAt:'2025-01-01',notes:'Anotación docente',tagIds:['custom.a']};
test('agrupa solo la misma fuente documental sin mutar ni descartar originales',()=>{
 const rows=[copy,source,{...copy,id:'doc.variant',latin:'Roma est!'},
 {...copy,id:'doc.other',selectividad:{...copy.selectividad,option:'B'}},
 {...copy,id:'doc.series',selectividad:{...copy.selectividad,series:'2'}},
 {...copy,id:'doc.unknown',selectividad:{...copy.selectividad,session:undefined}},
 {...copy,id:'doc.own',selectividad:undefined}];
 const before=structuredClone(rows);
 const result=groupPauDuplicates(rows,pauCvIdentity);
 assert.deepEqual([...result.hiddenIds],['doc.import']);
 assert.deepEqual(result.membersById.get(source.id),[source,copy]);
 assert.equal(result.active.length,rows.length-1);
 assert.deepEqual(rows,before);
 assert.deepEqual(groupPauDuplicates([...rows].reverse(),pauCvIdentity).membersById.get(source.id),[source,copy]);
});
test('CV distingue reservas, opciones, fechas y textos distintos',()=>{
 const cv={id:'pau.cv.2025.junio.a',latin:'Gallia est.',selectividad:{community:'Comunidad Valenciana',year:2025},pauCv:'2025 JUNIO / A'};
 const normal={...cv,id:'doc.cv',pauCv:'2025 ORDINARIA / A'};
 const reserve={...cv,id:'doc.reserve',pauCv:'2025 JUNIO (reserva) / A'};
 const wrong={...cv,id:'doc.wrong',pauCv:'2024 JUNIO / A'};
 const result=groupPauDuplicates([normal,reserve,wrong,cv],pauCvIdentity);
 assert.deepEqual([...result.hiddenIds],[normal.id]);
 assert.equal(pauDocumentaryKey(wrong,pauCvIdentity),'');
 assert.ok(result.active.includes(reserve));
});
test('una acción docente aplica el estado a los miembros sin cambiar otros registros',()=>{
 const unrelated={...source,id:'doc.other'};
 const rows=[[copy.id,{done:true}],[unrelated.id,{done:true}]];
 const result=new Map(updatePauProgress(rows,[source,copy,unrelated],source.id,false,[copy.id]));
 assert.equal(result.get(copy.id).done,false);
 assert.equal(result.get(unrelated.id).done,true);
 assert.equal(rows[0][1].done,true);
});
