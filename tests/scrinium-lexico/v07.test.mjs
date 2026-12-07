import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecognizer,tokenize} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {createLexicalDocument} from '../../scripts/scrinium-lexico/integration.mjs';
import {createContextualGaffiot,createGaffiotLookup} from '../../scripts/scrinium-lexico/gaffiot.mjs';
import {adaptCollatinus,mapPreviewHit,lexicalPreferenceKey,planCollatinusCoverage,projectLegacyVisibility,examLegacyProtected,notebookLegacyProtected,formatIntegratedGloss,createReadingCardBridge,projectIntegratedVocabulary} from '../../scripts/scrinium-lexico/scrinium-bridge.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const engine=makeRecognizer(json('phrases.json'),json('names.json'));
const candidate=(lid,lemma,morphos=['ablativo singular'])=>({lid,lemma,im:'indicación',pos:'n',morphos,trad:'glosa española'});
const cPrimus=candidate(10,'primus',['ablativo singular femenino','nominativo plural neutro']);
const cLux=candidate(11,'lux',['ablativo singular']);
const cCaesar=candidate(12,'Caesar');
const cVenio=candidate(13,'venio',['perfecto','presente']);
const cIter=candidate(14,'iter');
const cMagnus=candidate(15,'magnus');
const cAlt=candidate(16,'luceo',['imperativo']);
const byWord={prima:cPrimus,luce:cLux,lux:cLux,caesar:cCaesar,cæsar:cCaesar,venit:cVenio,itineribus:cIter,magnis:cMagnus,iter:cIter};
// Synthetic fixtures reproduce the audited token/candidate contract, not engine output.
const rawTokens=latin=>tokenize(latin).map((t,i)=>{const c=byWord[t.word.toLowerCase()];return {w:t.abbreviation?t.word.slice(0,-1):t.word,s:t.start,e:t.abbreviation?t.end-1:t.end,sent:0,pb:'',cands:c?[structuredClone(c)]:[],sel:c?{lid:c.lid,morpho:c.morphos[0]}:null};});
const hit=(latin,i)=>{const t=tokenize(latin)[i];return {previewLatin:latin,start:t.start,end:t.abbreviation?t.end-1:t.end,word:t.abbreviation?t.word.slice(0,-1):t.word};};
const doc=latin=>createLexicalDocument({engine,documentId:'fixture',latin});
const acceptFirst=(d,offset=0)=>{const m=d.openContext(offset);return d.accept(m.suggestions[0].occurrenceId);};
const bridge=(latin,opts={})=>createReadingCardBridge({engine,documentId:'fixture',latin,...opts});
const dictRows=[{id:1,latin_raw:'lux',latin:'lux',french:'lumière'},{id:2,latin_raw:'primus',latin:'primus',french:'premier'}];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

test('Correspondencia UTF-16 de vista previa con ligaduras, abreviaturas y repeticiones',()=>{
 const latin='L. Caesar venit. Caesar venit.',preview='L. Cæsar venit. Cæsar venit.';
 assert.deepEqual(mapPreviewHit(latin,hit(preview,0)),{start:0,end:2,exact:'L.'});
 assert.deepEqual(mapPreviewHit(latin,hit(preview,3)),{start:17,end:23,exact:'Caesar'});
 assert.deepEqual(mapPreviewHit('😀 Cæsar\r\nvenit',hit('😀 Caesar\nvenit',1)),{start:10,end:15,exact:'venit'});
});
test('No reasigna pulsaciones sobre palabras iguales en un texto distinto ni sobre una parte de palabra',()=>{
 for(const preview of ['Caesar fugit. Caesar venit.','Caesar venit. Cæsar venit!','Caesar venit.\n\nCaesar venit.','caesar venit. Caesar venit.'])assert.throws(()=>mapPreviewHit('Caesar venit. Caesar venit.',hit(preview,2)),/no equivalentes/);
 assert.throws(()=>mapPreviewHit('Caesar',{start:0,end:3,word:'Cae'}),/completo/);
 assert.throws(()=>mapPreviewHit('Caesar',{start:-1,end:6,word:'r'}),/no válida/);
});
test('Adapta análisis Collatinus con diferencias de ligadura; conserva candidatos, homógrafos y lectura seleccionada sin ratificarla',()=>{
 const latin='Cæsar prima luce',analysisLatin='Caesar prima luce',tokens=rawTokens(analysisLatin);
 tokens[2].cands.push(cAlt);tokens[2].manualReading=true;
 const a=adaptCollatinus({latin,analysisLatin,tokens});assert.equal(a.missing.length,0);assert.equal(a.unmapped.length,0);
 assert.equal(a.morphology[0].w,'Cæsar');assert.equal(a.morphology[1].s,6);assert.equal(a.morphology[2].s,12);
 const readings=a.candidatesByStart[12];assert.equal(readings.length,2);assert.equal(readings[0].selected,true);assert.equal(readings[0].manualReading,true);assert.equal(readings[1].selected,false);assert.equal(readings[1].lemma,'luceo');assert.equal(a.morphology[1].manualReading,false);assert.deepEqual(a.morphology[1].cands[0].morphos,cPrimus.morphos);
 readings[0].morphos.push('changed');assert.equal(tokens[2].cands[0].morphos.length,1);
});
test('No acepta análisis de otra revisión, offsets parciales, duplicados ni candidatos inválidos',()=>{
 const latin='Prima luce';assert.throws(()=>adaptCollatinus({latin,analysisLatin:'Prima nocte',tokens:rawTokens('Prima nocte')}),/no equivalentes/);
 const ts=rawTokens(latin);ts.push(structuredClone(ts[0]));ts[1].e--;ts[1].w='luc';
 const a=adaptCollatinus({latin,tokens:ts});assert.equal(a.records.length,0);assert.equal(a.unmapped.length,3);assert.equal(a.missing.length,2);
 const bad=rawTokens(latin);bad[0].cands[0].morphos=undefined;bad[1].sel={lid:999,morpho:'nominativo'};const b=adaptCollatinus({latin,tokens:bad});assert.equal(b.unmapped.length,2);assert.equal(b.records.length,0);
});
test('El nombre abreviado se detecta con el hit y los offsets del lector Collatinus',()=>{
 const latin='L. Cæsar venit.',preview='L. Caesar venit.',b=bridge(latin);
 const m=b.open(hit(preview,0),{analysisLatin:preview,tokens:rawTokens(preview)});
 assert.equal(m.anchor.exact,'L.');assert.equal(m.suggestions[0].kind,'name');assert.equal(m.suggestions[0].exact,'L. Cæsar');assert.equal(m.analysisIncomplete,false);
});
test('Abrir y cerrar la ficha existente nunca consulta ni inicializa Gaffiot; la consulta usa todos los candidatos disponibles',async()=>{
 const latin='Prima luce',ts=rawTokens(latin);ts[1].cands.push(cAlt);let consults=0,loads=0;
 const dictionary=createContextualGaffiot(createGaffiotLookup(async()=>{loads++;return dictRows;}));
 const b=bridge(latin,{dictionary:{async consultAt(args){consults++;return dictionary.consultAt(args);}}});
 let m=b.open(hit(latin,0),{tokens:ts});b.close();m=b.open(hit(latin,1),{tokens:ts});assert.equal(loads+consults,0);
 await assert.rejects(b.consult({menuId:m.menuId}),/expresa/);assert.equal(loads+consults,0);
 const answer=await b.consult({requested:true,menuId:m.menuId});assert.equal(consults,1);assert.equal(loads,1);assert.equal(answer.result.components[0].readings.length,2);assert.equal(answer.result.components[0].readings[0].candidate.selected,true);assert.deepEqual(answer.result.components[0].readings[1].matchedOrdinals,[]);assert.equal(b.plan().groups.length,0);
});
test('Una consulta de grupo reutiliza el análisis de todo el texto, no vuelve a llamar a Collatinus',async()=>{
 const latin='Prima luce',b=bridge(latin,{dictionary:createContextualGaffiot(createGaffiotLookup(async()=>dictRows))});
 const m=b.open(hit(latin,0),{tokens:rawTokens(latin)}),result=await b.consult({requested:true,menuId:m.menuId,occurrenceId:m.suggestions[0].occurrenceId});
 assert.deepEqual(result.result.components.map(c=>c.readings[0].candidate.lid),[10,11]);assert.deepEqual(result.morphologyUnavailableAt,[]);
});
test('Si falta Collatinus, la consulta explícita es superficial y no inventa un lema',async()=>{
 const latin='Lux',b=bridge(latin,{dictionary:createContextualGaffiot(createGaffiotLookup(async()=>dictRows))}),m=b.open(hit(latin,0));
 const result=await b.consult({requested:true,menuId:m.menuId});assert.equal(m.analysisIncomplete,true);assert.deepEqual(result.morphologyUnavailableAt,[0]);assert.equal(result.result.components[0].status,'surface-only');
});
test('Al abrir otra palabra o cerrar la ficha, los resultados y errores tardíos quedan descartados',async()=>{
 const latin='Prima luce',gates=[],b=bridge(latin,{dictionary:{consultAt(){const gate=deferred();gates.push(gate);return gate.promise;}}});
 const a=b.open(hit(latin,0),{tokens:rawTokens(latin)}),p=b.consult({requested:true,menuId:a.menuId});
 const c=b.open(hit(latin,1),{tokens:rawTokens(latin)});gates[0].resolve({});await assert.rejects(p,{code:'STALE_LEXICAL_REQUEST'});
 const q=b.consult({requested:true,menuId:c.menuId});b.close();gates[1].reject(Error('antiguo'));await assert.rejects(q,{code:'STALE_LEXICAL_REQUEST'});
});
test('Un cambio externo de documento invalida también un resultado o error tardío',async()=>{
 const latin='Prima luce',gates=[];let current=true;const b=bridge(latin,{current:()=>current,dictionary:{consultAt(){const gate=deferred();gates.push(gate);return gate.promise;}}});
 const m=b.open(hit(latin,0),{tokens:rawTokens(latin)}),p=b.consult({requested:true,menuId:m.menuId});current=false;gates[0].reject(Error('antiguo'));await assert.rejects(p,{code:'STALE_LEXICAL_REQUEST'});assert.throws(()=>b.accept({menuId:m.menuId,occurrenceId:m.suggestions[0].occurrenceId}),{code:'STALE_LEXICAL_REQUEST'});b.dispose();
});
test('Las confirmaciones y separaciones sobreviven a aperturas y nuevos análisis de la misma revisión',()=>{
 const latin='Prima luce. Prima luce.',b=bridge(latin),ts=rawTokens(latin);let m=b.open(hit(latin,0),{tokens:ts});const id=m.suggestions[0].occurrenceId;
 b.accept({menuId:m.menuId,occurrenceId:id,manual:{meaning:'al alba'}});assert.throws(()=>b.accept({menuId:m.menuId,occurrenceId:id}),{code:'STALE_LEXICAL_REQUEST'});
 b.close();m=b.open(hit(latin,1),{tokens:ts});assert.equal(m.confirmed.meaning,'al alba');
 b.separate({menuId:m.menuId,occurrenceId:id});m=b.open(hit(latin,0),{tokens:ts});assert.equal(m.confirmed,null);assert.equal(m.suggestions.length,0);
 m=b.open(hit(latin,2),{tokens:ts});assert.equal(m.suggestions.length,1);assert.notEqual(m.suggestions[0].occurrenceId,id);
});
test('Una agrupación de otra aparición no se puede aceptar desde la ficha abierta',()=>{
 const latin='Prima luce. Prima luce.',b=bridge(latin),ts=rawTokens(latin);const a=b.open(hit(latin,0),{tokens:ts}),c=b.open(hit(latin,2),{tokens:ts});assert.throws(()=>b.accept({menuId:c.menuId,occurrenceId:a.suggestions[0].occurrenceId}),/ajena/);
});
test('La capa nueva no propone expresiones en adiciones editoriales entre corchetes',()=>{
 const latin='[Prima luce] prima luce',b=bridge(latin),ts=rawTokens(latin);assert.equal(b.open(hit(latin,0),{tokens:ts}).suggestions.length,0);assert.equal(b.open(hit(latin,2),{tokens:ts}).suggestions.length,1);
});
test('Identidad del grupo no colisiona por primera palabra, nombre abreviado ni glosa editada',()=>{
 const a={kind:'phrase',entryId:'phrase:prima-luce'},b={kind:'phrase',entryId:'phrase:prima-acies'},c={kind:'name',entryId:'name:lucius-caesar'},d={kind:'name',entryId:'name:lucius-cornelius-sulla'};
 assert.equal(new Set([a,b,c,d].map(lexicalPreferenceKey)).size,4);assert.equal(lexicalPreferenceKey({...c,headword:'L. Cæsar',meaning:'César'}),lexicalPreferenceKey({...c,headword:'Lucius Cæsar',meaning:'Lucio César'}));assert.throws(()=>lexicalPreferenceKey({kind:'word',entryId:'word:lux'}));
});
test('Cobertura por aparición: solo oculta un lid cuando todas sus ocurrencias están en grupos confirmados',()=>{
 const latin='Prima luce. Lux. Prima luce.',d=doc(latin),a=adaptCollatinus({latin,tokens:rawTokens(latin)});
 assert.deepEqual(planCollatinusCoverage(a,d.plan({mode:'all'})).coveredOnlyLids,[]);
 acceptFirst(d);assert.deepEqual(planCollatinusCoverage(a,d.plan({mode:'all'})).coveredOnlyLids,[]);
 acceptFirst(d,17);const p=planCollatinusCoverage(a,d.plan({mode:'all'}));assert.deepEqual(p.coveredOnlyLids,[10]);assert.equal(p.entries.find(x=>x.lid===11).occurrences.length,3);assert.equal(p.entries.find(x=>x.lid===11).occurrences.filter(x=>x.covered).length,2);
});
test('Si todos los componentes están agrupados, la vista puede ocultarlos sin borrar ni cambiar las entradas',()=>{
 const latin='Prima luce.',d=doc(latin);acceptFirst(d);const p=planCollatinusCoverage(adaptCollatinus({latin,tokens:rawTokens(latin)}),d.plan({mode:'all'}));assert.deepEqual(p.coveredOnlyLids,[10,11]);
 const rows=[{lid:10,on:true,head:'primus'},{lid:11,on:true,eTrad:true,trad:'corrección'},{lid:10,manual:true},{lid:10,preferred:true},{lid:10,explicitSelection:true},{head:'sin identidad'}],old=structuredClone(rows);
 const projected=projectLegacyVisibility(rows,p,{lidOf:r=>r.lid,isProtected:examLegacyProtected});assert.deepEqual(projected.map(r=>r.hiddenByGroup),[true,false,false,false,false,false]);assert.deepEqual(rows,old);assert.equal(projected[0].row,rows[0]);
 const n={origin:'generated',collatinusSource:true,reviewState:'needs-review',locked:false};assert.equal(notebookLegacyProtected(n),false);assert.equal(notebookLegacyProtected({...n,locked:true}),true);assert.equal(notebookLegacyProtected({...n,reviewState:'verified'}),true);assert.equal(notebookLegacyProtected({...n,collatinusSource:false}),true);
});
test('Una forma verbal compuesta de Collatinus y las correspondencias incompletas no se ocultan',()=>{
 const latin='Prima luce.',d=doc(latin);acceptFirst(d);const tokens=rawTokens(latin);tokens[1].group=[0,1];const p=planCollatinusCoverage(adaptCollatinus({latin,tokens}),d.plan({mode:'all'}));assert.deepEqual(p.coveredOnlyLids,[]);
 const incomplete=planCollatinusCoverage(adaptCollatinus({latin,tokens:tokens.slice(0,1)}),d.plan({mode:'all'}));assert.equal(incomplete.complete,false);assert.deepEqual(incomplete.coveredOnlyLids,[]);
});
test('Una enclítica no queda oculta al agrupar un componente',()=>{
 const latin='Prima luceque.',d=doc(latin);const m=d.openContext(0),h=m.suggestions.find(s=>s.enclitics?.length);assert.ok(h);d.accept(h.occurrenceId);const ts=rawTokens(latin);ts[1].cands=[cLux];ts[1].sel={lid:11,morpho:cLux.morphos[0]};const p=planCollatinusCoverage(adaptCollatinus({latin,tokens:ts}),d.plan({mode:'all'}));assert.deepEqual(p.coveredOnlyLids,[10]);
});
test('Las nuevas comillas dependen de la unidad latina; se mantienen glosas separadas y renderizado histórico',()=>{
 const legacy=(v,separate)=>`legacy:${v}:${separate}`;assert.equal(formatIntegratedGloss({meaning:'"antigua"',glossesSeparated:true},legacy),'legacy:"antigua":true');
 assert.equal(formatIntegratedGloss({meaning:'fue enviado',kind:'word'}),'‘fue enviado’');assert.equal(formatIntegratedGloss({meaning:'César',kind:'name'}),'"César"');assert.equal(formatIntegratedGloss({meaning:'al alba | al amanecer',kind:'phrase',glossesSeparated:true}),'"al alba" "al amanecer"');assert.equal(formatIntegratedGloss({meaning:'al alba | al amanecer',kind:'phrase'}),'"al alba | al amanecer"');assert.equal(formatIntegratedGloss({meaning:null,kind:'phrase'}),null);
});

test('La proyección de regeneración vive fuera de la ficha y conserva las decisiones tras reconstruir las filas por lid',()=>{
 const latin='Prima luce. Lux.',b=bridge(latin),ts=rawTokens(latin),m=b.open(hit(latin,0),{tokens:ts});
 b.accept({menuId:m.menuId,occurrenceId:m.suggestions[0].occurrenceId,manual:{meaning:'al alba'}});const saved=b.snapshot();b.close();
 const input={engine,documentId:'fixture',latin,tokens:ts,saved,lidOf:r=>r.lid,isProtected:examLegacyProtected};
 const rows=[{lid:10,head:'primus',on:true},{lid:11,head:'lux',on:true}];const first=projectIntegratedVocabulary({...input,rows});
 const refreshed=[{lid:10,head:'primus, -a, -um',on:true},{lid:11,head:'lux, lucis',on:false}];
 const second=projectIntegratedVocabulary({...input,rows:refreshed});
 assert.equal(first.plan.groups[0].meaning,'al alba');assert.deepEqual(second.plan.groups,first.plan.groups);assert.deepEqual(second.legacy.map(r=>r.hiddenByGroup),[true,false]);assert.equal(second.legacy[1].row.on,false);assert.deepEqual(second.snapshot,saved);
 assert.throws(()=>projectIntegratedVocabulary({...input,latin:'Prima nocte.',tokens:rawTokens('Prima nocte.'),rows}),/revisión/);
});
test('Metadatos de agrupación no interpretables impiden cualquier supresión automática',()=>{
 const latin='Prima luce.',d=doc(latin);acceptFirst(d);const tokens=rawTokens(latin);tokens[1].group=[999];const coverage=planCollatinusCoverage(adaptCollatinus({latin,tokens}),d.plan({mode:'all'}));assert.equal(coverage.complete,false);assert.deepEqual(coverage.coveredOnlyLids,[]);
});

test('Una alternativa morfológica independiente conserva el lid de una fila antigua',()=>{
 const latin='Prima luce. Venit.',d=doc(latin);acceptFirst(d);const tokens=rawTokens(latin);tokens[2].cands.push(cLux);
 const coverage=planCollatinusCoverage(adaptCollatinus({latin,tokens}),d.plan({mode:'all'}));assert.deepEqual(coverage.coveredOnlyLids,[10]);assert.equal(coverage.entries.find(e=>e.lid===11).occurrences[1].reason,'independent-alternative');
});
test('No presupone el significado de group; la indexación de participantes requiere contrato explícito',()=>{
 const latin='Prima luce. Venit.',d=doc(latin);acceptFirst(d);const tokens=rawTokens(latin);tokens[2].group=[2];
 const uncertain=planCollatinusCoverage(adaptCollatinus({latin,tokens}),d.plan({mode:'all'}));assert.equal(uncertain.complete,false);assert.deepEqual(uncertain.coveredOnlyLids,[]);
 const known=planCollatinusCoverage(adaptCollatinus({latin,tokens,groupIndexContract:'token-index'}),d.plan({mode:'all'}));assert.equal(known.complete,true);assert.deepEqual(known.coveredOnlyLids,[10,11]);
});
