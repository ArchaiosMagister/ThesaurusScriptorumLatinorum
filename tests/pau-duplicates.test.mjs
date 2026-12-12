import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPauDuplicates,groupPauPassages,pauDocumentaryKey,samePauPassage,classifyDuplicateAuditPairs,filterDuplicateAuditPairs} from '../scripts/pau-national-storage.js';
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

test('la auditoría oculta únicamente parejas de una misma ficha PAU y conserva los cruces',()=>{
 const first={...source,title:'Texto PAU A',latin:'Roma magna est.'};
 const second={...first,id:'doc.pau.b',title:'Texto PAU B',selectividad:{...first.selectividad,option:'B'}};
 const variant={...first,id:'doc.pau.var',title:'Variante PAU',latin:'Roma magna est!',selectividad:{...first.selectividad,option:'C'}};
 const own={id:'doc.own',title:'Texto propio',latin:first.latin,origin:{kind:'own'}};
 const own2={...own,id:'doc.own2'};
 const legacy={...first,id:'doc.cv',title:'PAU CV histórica',pauCv:'2026 JUNIO / A',selectividad:undefined,latin:'Alia res.'};
 const provenance={...legacy,id:'doc.provenance',pauCv:undefined,bankProvenance:'selectividad',latin:'Alia causa.'};
 const model={...legacy,id:'doc.model',pauCv:undefined,selectividad:{model:'Modelo orientativo'}};
 const rows=[first,second,variant,own,own2,legacy,provenance,model];
 const groups=groupPauPassages(rows,pauCvIdentity);
 const sources=new Map(rows.map(row=>[row.id,row]));
 const pair=(a,b,kind='identical')=>({firstId:a.id,secondId:b.id,firstTitle:a.title,secondTitle:b.title,kind,sharedWords:3});
 const pairs=[pair(first,second),pair(second,variant),pair(second,own),pair(own,own2),
  pair(legacy,own,'overlap'),pair(provenance,own,'citation'),pair(model,own,'citation')];
 const before=structuredClone(pairs);
 const classified=classifyDuplicateAuditPairs(pairs,sources,groups);
 assert.deepEqual(classified.map(row=>[row.origin,row.unified]),[
  ['pau',true],['pau',false],['mixed',false],['own',false],
  ['mixed',false],['mixed',false],['mixed',false]]);
 const ids=options=>filterDuplicateAuditPairs(classified,options).map(row=>row.firstId+' / '+row.secondId);
 assert.equal(ids({}).length,6);
 assert.equal(ids({showUnified:true}).length,7);
 assert.deepEqual(ids({scope:'pau'}),[second.id+' / '+variant.id]);
 assert.equal(ids({scope:'pau',showUnified:true}).length,2);
 assert.equal(ids({scope:'without-pau'}).length,5);
 assert.equal(ids({scope:'without-pau',showUnified:true}).length,5);
 assert.equal(ids({scope:'mixed',showUnified:true}).length,4);
 assert.deepEqual(ids({scope:'own'}),[own.id+' / '+own2.id]);
 assert.deepEqual(pairs,before);
 assert.equal(groups.active.length,6);
});
