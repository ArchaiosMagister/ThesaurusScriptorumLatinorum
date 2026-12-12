import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPauDuplicates,groupPauPassages,pauDocumentaryKey,samePauPassage} from '../scripts/pau-national-storage.js';
import {pauCvIdentity} from '../scripts/pau-cv-seed.js';
import {matchesPauFilters} from '../scripts/bank-curriculum.js';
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

test('una copia histórica de la misma convocatoria conserva su título sin reemplazar el título oficial',()=>{
 const official={...source,title:'Escaramuzas entre César y Ariovisto',tagIds:[]};
 const historical={...copy,title:'Importación docente anterior'};
 const result=groupPauPassages([historical,official],pauCvIdentity);
 assert.deepEqual(result.active.map(row=>row.title),[official.title]);
 assert.deepEqual(result.membersById.get(copy.id),[official,historical]);
});

test('una nueva convocatoria se añade a la ficha por igualdad completa y conserva sus propios filtros',()=>{
 const first={...source,title:'Roma permanece en pie',latin:'Rōma est.\nPopulus adest.',tagIds:['custom.old']};
 const imported={...first,id:'doc.new',title:'El pueblo está presente en Roma',latin:'Ro\u0304ma est. Populus adest.',
  selectividad:{...first.selectividad,community:'La Rioja',year:2026,session:'Extraordinaria'},tagIds:['custom.new']};
 const different=[
  {...first,id:'doc.punctuation',latin:'Rōma est! Populus adest.'},
  {...first,id:'doc.variant',latin:'Roma est. Populus adest.'},
  {...first,id:'doc.partial',latin:'Rōma est.'},
  {...first,id:'doc.own',selectividad:undefined}
 ];
 const group=groupPauPassages([first,imported,...different],pauCvIdentity);
 const inverse=groupPauPassages([imported,first,...different],pauCvIdentity);
 assert.deepEqual(group.membersById.get(imported.id),[first,imported]);
 assert.deepEqual(inverse.membersById.get(imported.id),[first,imported]);
 assert.deepEqual(group.active.map(text=>text.id),[first.id,...different.map(text=>text.id)]);
 assert.deepEqual(group.active[0].tagIds,['custom.old','custom.new']);
 assert.deepEqual(first.tagIds,['custom.old']);
 const matches=criteria=>group.membersById.get(first.id).some(item=>matchesPauFilters(item,criteria));
 assert.ok(matches({examCommunity:'La Rioja',examYear:'2026',examSession:'Extraordinaria'}));
 assert.ok(!matches({examCommunity:'La Rioja',examYear:'2025'}));
 assert.ok(samePauPassage(first,imported.latin,'historical.copy'));
 assert.ok(!samePauPassage(first,different[1].latin,'historical.copy'));
});
