import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {makeRecognizer,tokenize,isWordGap} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {createSelectionSession} from '../../scripts/scrinium-lexico/selection.mjs';
import {indexGaffiot,inspectGaffiot,createGaffiotLookup,createContextualGaffiot,downloadOriginalGaffiot,originalGaffiot} from '../../scripts/scrinium-lexico/gaffiot.mjs';
import {createDictionaryStore} from '../../scripts/scrinium-lexico/gaffiot-store.mjs';
import {createLexicalDocument,projectVocabularyGroups} from '../../scripts/scrinium-lexico/integration.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const engine=makeRecognizer(json('phrases.json'),json('names.json'));
const members=(text,...indices)=>indices.map(i=>{const t=tokenize(text)[i];return {index:t.index,start:t.start,end:t.end,exact:t.word};});
const row=(id,latin_raw)=>({id,latin_raw,latin:latin_raw,french:'entrée synthétique'});
const fixture=[row(1,'lux'),row(2,'primus'),row(3,'prima'),row(4,'1 Caesar'),row(5,'2 Caesar'),row(6,'prima luce')];
const lookup=()=>createGaffiotLookup(async()=>fixture);
const context=()=>createContextualGaffiot(lookup());
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

test('Los saltos de línea simples no separan un grupo; los párrafos sí',()=>{
 for(const gap of [' ','\t','\n','\r\n','\u2028']){assert.equal(isWordGap(gap),true);assert.equal(engine.detect('Prima'+gap+'luce').automatic.length,1);}
 for(const gap of ['\n\n','\r\n \r\n','\u2029','\u2028\u2028',', ','']){assert.equal(isWordGap(gap),false);assert.equal(engine.detect('Prima'+gap+'luce').automatic.length,0);}
 assert.equal(engine.detect('L.\n\nCaesar').automatic.length,0);
});
test('Agrupación manual y consulta canónica no atraviesan párrafos',async()=>{
 const latin='prima\n\nluce',ms=members(latin,0,1);const s=createSelectionSession(engine,latin);
 assert.throws(()=>s.groupManual({kind:'phrase',members:ms,headword:'prima luce',meaning:'al alba'}));
 let loads=0;const g=createContextualGaffiot(createGaffiotLookup(async()=>{loads++;return fixture;}));
 await assert.rejects(()=>g.consultAt({requested:true,latin,members:ms,groupLemma:'prima luce'}));assert.equal(loads,0);
 const result=await g.consultAt({requested:true,latin,members:ms});assert.equal(result.group.status,'no-group-query');assert.equal(result.components.length,2);
});
test('Política prudente detecta sin incorporar nada; aceptación expresa y separación independientes',()=>{
 const latin='Prima luce L. Caesar contendit. Prima luce.';
 const s=createSelectionSession(engine,latin,{automaticPolicy:'suggest-only'});const r=s.detect();
 assert.equal(r.automatic.length,0);assert.equal(r.suggestions.length,3);assert.ok(r.suggestions.every(h=>h.experimentalMode==='auto'));
 assert.equal(s.plan({mode:'all'}).groups.length,0);assert.equal(s.plan({mode:'all'}).individuals.length,7);
 const first=r.suggestions[0];s.accept(first.occurrenceId);assert.equal(s.plan().groups.length,1);
 s.separate(first.occurrenceId);assert.equal(s.plan({mode:'all'}).groups.length,0);assert.equal(s.detect().suggestions.length,2);
 assert.throws(()=>engine.detect(latin,{automaticPolicy:'typo'}));
});
test('La política prudente muestra alternativas anidadas que ocultaba el agrupamiento experimental',()=>{
 const mk=(id,pattern)=>({id:'phrase:'+id,headword:pattern,lemma:pattern,meaning:id,mode:'auto',patterns:[pattern]});
 const e=makeRecognizer([mk('a','alfa beta gamma'),mk('b','beta gamma')],[]);const a=e.detect('alfa beta gamma');assert.equal(a.automatic.length,1);
 const b=e.detect('alfa beta gamma',{automaticPolicy:'suggest-only'});assert.equal(b.automatic.length,0);assert.equal(b.suggestions.length,2);
});
test('La restauración de una agrupación confirmada funciona al pasar de experimental a prudente',()=>{
 const latin='Prima luce';const a=createSelectionSession(engine,latin);a.accept(a.detect().automatic[0].occurrenceId,{meaning:'al alba'});
 const b=createSelectionSession(engine,latin,{automaticPolicy:'suggest-only'});b.restore(a.snapshot());assert.equal(b.plan().groups[0].meaning,'al alba');assert.equal(b.contextAt(0).confirmed.status,'confirmed');
});
test('Gaffiot mantiene candidatos sin coincidencias y lecturas distintas del mismo lema',async()=>{
 const g=lookup(),r=await g.consult({requested:true,surface:'lucis',candidates:[{lemma:'lux',lid:1,case:'gen'},{lemma:'lux',lid:2,case:'nom'},{lemma:'fictus',lid:3}]});
 assert.equal(r.status,'ambiguous');assert.equal(r.morphologyAmbiguous,true);assert.equal(r.readings.length,3);assert.deepEqual(r.readings.map(x=>x.matchedOrdinals),[[0],[0],[]]);assert.equal(r.readings[1].candidate.lid,2);assert.equal(r.entries.length,1);
 const same=await g.consult({requested:true,candidates:[{lemma:'lux',lid:1},{lemma:'lux',lid:2}]});assert.equal(same.status,'dictionary-match');assert.equal(same.morphologyAmbiguous,true);
});
test('Coincidencia superficial no se presenta como validación del candidato morfológico',async()=>{
 const g=lookup(),r=await g.consult({requested:true,surface:'prima',candidates:['nonexistent']});
 assert.equal(r.status,'surface-only');assert.equal(r.usedSurface,true);assert.deepEqual(r.readings[0].matchedOrdinals,[]);assert.equal(r.entries[0].record.id,3);
 const other=await g.consult({requested:true,surface:'prima',candidates:['primus']});assert.equal(other.entries[0].record.id,2);assert.equal(other.surfaceEntries[0].record.id,3);assert.equal(other.usedSurface,false);
});
test('Consultas vacías, candidatos mal formados y candidatos ajenos se rechazan antes de indexar',async()=>{
 let loads=0;const g=createGaffiotLookup(async()=>{loads++;return fixture;});
 for(const input of [{},{candidates:null},{candidates:[{}]},{candidates:['']},{surface:5}])await assert.rejects(()=>g.consult({requested:true,...input}));
 const ctx=createContextualGaffiot(g),latin='prima luce';
 for(const candidatesByStart of [{999:['lux']},{0:[{}]},null])await assert.rejects(()=>ctx.consultAt({requested:true,latin,members:members(latin,0,1),candidatesByStart}));
 assert.equal(loads,0);
});
test('El índice y los resultados no permiten mutar los registros originales ni consultas futuras',async()=>{
 const source=[row(1,'lux'),row(1,'lux')],before=structuredClone(source),index=indexGaffiot(source);
 assert.deepEqual(inspectGaffiot(source),{size:2,duplicateIds:[1]});
 index.lookup('lux')[0].french='alterado';index.lookupMatches('lux')[1].record.french='alterado';
 assert.deepEqual(source,before);source[0].french='externo';assert.equal(index.lookup('lux')[0].french,before[0].french);
 const g=lookup(),a=await g.consult({requested:true,surface:'lux'});a.entries[0].record.french='alterado';const b=await g.consult({requested:true,surface:'lux'});assert.equal(b.entries[0].record.french,fixture[0].french);
});
test('Las respuestas contextuales incluyen anclajes exactos también para homógrafos y abreviaturas',async()=>{
 const latin='L. Caesar',ms=members(latin,0,1),r=await context().consultAt({requested:true,latin,members:ms});
 assert.deepEqual(r.members,ms);assert.deepEqual(r.components.map(c=>c.member),ms);assert.equal(r.components[0].status,'abbreviation');assert.equal(r.components[1].entries.length,2);
});
test('Proyección separa identidad, variantes editoriales y ocurrencias sin tocar palabras individuales',()=>{
 const latin='L. Caesar venit. Lucius Caesar venit. L. Caesar venit. Prima luce venit. Prima luce.';
 const s=createSelectionSession(engine,latin);const p=projectVocabularyGroups(s.plan({mode:'all'}));
 const names=p.groups.filter(x=>x.kind==='name');assert.equal(names.length,2);assert.equal(names[0].entryId,names[1].entryId);assert.notEqual(names[0].variantKey,names[1].variantKey);assert.equal(names[0].occurrences.length,2);assert.equal(names[1].occurrences.length,1);
 const phrase=p.groups.find(x=>x.kind==='phrase');assert.equal(phrase.occurrences.length,2);assert.equal(phrase.quotedMeaning,'"al amanecer"');assert.ok(phrase.runs[0].italic);assert.equal(p.individuals.length,4);
 const original=s.plan({mode:'all'});p.individuals[0].word='x';assert.equal(s.plan({mode:'all'}).individuals[0].word,original.individuals[0].word);
});
test('Dos traducciones manuales distintas del mismo lema no se sobreescriben',()=>{
 const s=createSelectionSession(engine,'Prima luce. Prima luce.');const [a,b]=s.detect().automatic;
 s.accept(a.occurrenceId,{meaning:'al alba'});s.accept(b.occurrenceId,{meaning:'al amanecer'});
 const rows=projectVocabularyGroups(s.plan()).groups;assert.equal(rows.length,2);assert.equal(rows[0].entryId,rows[1].entryId);assert.notEqual(rows[0].variantKey,rows[1].variantKey);
});
test('Adaptador sin llamadas al abrir o detectar; Collatinus bajo petición, anclajes y formato',async()=>{
 let resolves=0,consults=0;const g=context(),latin='Prima luce L. Caesar venit.';
 const d=createLexicalDocument({engine,documentId:'card1',latin,dictionary:{async consultAt(args){consults++;return g.consultAt(args);}},resolve:async({member})=>{resolves++;return [member.exact==='Prima'?'primus':'lux'];}});
 const menu=d.openContext(1);assert.equal(menu.automatic,null);assert.ok(menu.suggestions.length);assert.equal(d.plan({mode:'all'}).groups.length,0);assert.equal(resolves+consults,0);
 await assert.rejects(()=>d.consult({menuId:menu.menuId}));assert.equal(resolves+consults,0);
 const r=await d.consult({requested:true,menuId:menu.menuId,occurrenceId:menu.suggestions[0].occurrenceId,candidatesByStart:{0:['primus'],999:['falsus']}});
 assert.equal(resolves,1);assert.equal(consults,1);assert.equal(r.documentId,'card1');assert.equal(r.result.group.status,'dictionary-match');assert.equal(r.result.components[1].entries[0].record.id,1);
 assert.equal(d.plan().groups.length,0);d.accept(menu.suggestions[0].occurrenceId);assert.equal(d.plan().groups[0].quoteStyle,'double');await assert.rejects(()=>d.consult({requested:true,menuId:menu.menuId}));
});
test('Respuesta antigua de Collatinus no llega al Gaffiot si cambia el menú',async()=>{
 const gate=deferred();let calls=0;const d=createLexicalDocument({engine,documentId:'card1',latin:'Prima luce',resolve:()=>gate.promise,dictionary:{async consultAt(){calls++;return {};}}});
 const a=d.openContext(0),p=d.consult({requested:true,menuId:a.menuId});d.openContext(6);gate.resolve(['primus']);await assert.rejects(p,/menú/);assert.equal(calls,0);
});
test('Consultas fuera de orden, cierre o cambio de documento no devuelven un resultado obsoleto',async()=>{
 const gates=[];const d=createLexicalDocument({engine,documentId:'card1',latin:'Prima luce',dictionary:{consultAt(){const g=deferred();gates.push(g);return g.promise;}}});
 const a=d.openContext(0),first=d.consult({requested:true,menuId:a.menuId}),second=d.consult({requested:true,menuId:a.menuId});
 gates[1].resolve({new:true});assert.deepEqual((await second).result,{new:true});gates[0].resolve({old:true});await assert.rejects(first,{name:'StaleLexicalRequestError',code:'STALE_LEXICAL_REQUEST'});
 const third=d.consult({requested:true,menuId:a.menuId});d.dispose();gates[2].reject(Error('error antiguo'));await assert.rejects(third,/cerrado/);
 const e=createLexicalDocument({engine,documentId:'card2',latin:'Prima luce',dictionary:context()});const b=e.openContext(0);assert.notEqual(a.menuId,b.menuId);await assert.rejects(()=>e.consult({requested:true,menuId:a.menuId}));
});
test('Fallo del resolver offline: consulta superficial sin convertir el francés en glosa',async()=>{
 const d=createLexicalDocument({engine,documentId:'card1',latin:'Lux',resolve:async()=>{throw Error('sin conexión');},dictionary:context()});
 const m=d.openContext(0),r=await d.consult({requested:true,menuId:m.menuId});assert.deepEqual(r.morphologyUnavailableAt,[0]);assert.equal(r.result.components[0].status,'surface-only');assert.equal(d.plan().groups.length,0);assert.ok(!('meaning'in r.result.components[0]));
});
test('Las copias de estado son de un documento y una revisión, no se reasignan silenciosamente',()=>{
 const a=createLexicalDocument({engine,documentId:'a',latin:'Prima luce'});const hit=a.openContext(0).suggestions[0];a.accept(hit.occurrenceId,{meaning:'al alba'});const saved=a.snapshot();
 const b=createLexicalDocument({engine,documentId:'b',latin:'Prima luce'});assert.throws(()=>b.restore(saved),/otro documento/);
 const changed=createLexicalDocument({engine,documentId:'a',latin:'Prima nocte'});assert.throws(()=>changed.restore(saved),/revisión/);
 const same=createLexicalDocument({engine,documentId:'a',latin:'Prima luce'});same.restore(saved);assert.equal(same.plan().groups[0].meaning,'al alba');
});
test('La apertura IndexedDB bloqueada falla de forma recuperable y cierra una apertura tardía',async()=>{
 const req={};let closed=0;const store=createDictionaryStore({indexedDB:{open(){return req;}}});const pending=store.status();req.onblocked();await assert.rejects(pending,/bloquea/);req.result={close(){closed++;}};req.onsuccess();assert.equal(closed,1);
});
test('Cola de auditoría deduplica solo textos exactos, conserva fichas y huellas y no certifica',()=>{
 const dir=mkdtempSync(join(tmpdir(),'lexico-audit-'));try{
 const path=join(dir,'bank.json'),texts=[{id:'a',latin:'Prima luce'},{id:'b',latin:'Prima luce'},{id:'c',latin:'prima luce'},{id:'d',latin:'Prima luce'}];const raw=JSON.stringify({annotations:[{id:'a',PAU:true},{id:'b',PAU:true},{id:'c',PAU:true},{id:'d',PAU:false}],bank:{payload:{corpus:{texts}}}});
 writeFileSync(path,raw);const run=()=>spawnSync(process.execPath,[fileURLToPath(new URL('../../scripts/scrinium-lexico/audit-corpus.mjs',import.meta.url)),path],{encoding:'utf8'});const result=run();assert.equal(result.status,0,result.stderr);const report=JSON.parse(result.stdout);
 assert.equal(report.cards,3);assert.equal(report.uniqueExactTexts,2);assert.equal(report.duplicateCards,1);assert.equal(report.counts.automatic,2);assert.equal(report.weightedCounts.automatic,3);assert.equal(report.review.length,2);assert.ok(report.review.every(r=>r.decision==='pending'));assert.deepEqual(report.review.find(r=>r.cardIds.length===2).cardIds,['a','b']);assert.equal(report.certified,false);assert.equal(report.textCoverage.length,2);assert.ok(report.textCoverage.every(x=>x.candidateCount===1));assert.equal(report.fingerprints.bank,createHash('sha256').update(raw).digest('hex'));assert.equal(readFileSync(path,'utf8'),raw);assert.equal(run().stdout,result.stdout);
 writeFileSync(path,JSON.stringify({annotations:[{id:'missing',PAU:true}],bank:{payload:{corpus:{texts}}}}));assert.notEqual(run().status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('Descarga voluntaria: edición fijada, bytes originales y huella de blob verificada', async () => {
 const bytes=Buffer.from(JSON.stringify(fixture),'utf8');
 const blobSha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 const source={url:'https://example.invalid/gaffiot.json',bytes:bytes.length,blobSha};
 let requests=0;
 const fetcher=async (url,options)=>{
   requests++;assert.equal(url,source.url);assert.equal(options.credentials,'omit');
   assert.equal(options.cache,'no-store');assert.equal(options.mode,'cors');
   return new Response(bytes);
 };
 await assert.rejects(downloadOriginalGaffiot({fetcher,source}),/expresa/);
 assert.equal(requests,0);
 const file=await downloadOriginalGaffiot({requested:true,fetcher,source});
 assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
 assert.equal(requests,1);
 const audited=json('gaffiot-observations-v05.json');
 assert.equal(originalGaffiot.blobSha,audited.blobSha);
 assert.equal(originalGaffiot.bytes,26712708);
 assert.match(originalGaffiot.url,/\/f88dc7480d44e6f3713e46770ef2c473fee77694\/gaffiot\.json$/);
 await assert.rejects(downloadOriginalGaffiot({requested:true,source,fetcher:async()=>new Response('error',{status:503})}),/Importar JSON/);
 await assert.rejects(downloadOriginalGaffiot({requested:true,source,fetcher:async()=>{throw Error('offline');}}),/Importar JSON/);
 await assert.rejects(downloadOriginalGaffiot({requested:true,source,fetcher:async()=>new Response(bytes.subarray(0,-1))}),/incompleta/);
 const corrupted=Buffer.from(bytes);corrupted[0]^=1;
 await assert.rejects(downloadOriginalGaffiot({requested:true,source,fetcher:async()=>new Response(corrupted)}),/huella/);
});
