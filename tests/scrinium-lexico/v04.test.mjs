import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecognizer,tokenize,selectionAt} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {createSelectionSession} from '../../scripts/scrinium-lexico/selection.mjs';
import {formatVocabularyEntry} from '../../scripts/scrinium-lexico/vocabulary-format.mjs';
import {createLocalGaffiot} from '../../scripts/scrinium-lexico/gaffiot-store.mjs';
import {createGaffiotWorkerClient} from '../../scripts/scrinium-lexico/gaffiot-worker-client.mjs';
import {createGaffiotLookup,createContextualGaffiot} from '../../scripts/scrinium-lexico/gaffiot.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const phrases=json('phrases.json'),names=json('names.json'),engine=makeRecognizer(phrases,names);
const members=(text,...indices)=>indices.map(i=>{const t=tokenize(text)[i];return {start:t.start,end:t.end,exact:t.word};});
for(const [text,headword] of [['L Caesar','L. Cæsar, –aris'],['Cn Pompeius','Cn. Pompeius, –i'],['T Labienum','T. Labienus, –i']])test('Abreviatura sin punto: '+text,()=>{
 const r=engine.detect(text);assert.equal(r.automatic.length,0);assert.equal(r.unresolvedNames.length,0);assert.equal(r.suggestions[0].headword,headword);assert.equal(r.suggestions[0].exact,text);
});
test('Prenombre declinado desconocido, sin inventar lectura',()=>{
 const r=engine.detect('Lucii Novicii');assert.equal(r.automatic.length,0);assert.equal(r.unresolvedNames[0].exact,'Lucii Novicii');assert.ok(!('meaning'in r.unresolvedNames[0]));
});
for(const [text,id,ending] of [['Primaque luce','phrase:prima-luce','-que'],['magnis itineribusque','phrase:magnis-itineribus','-que'],['prima luceve','phrase:prima-luce','-ve'],['L. Cæsaremque','name:lucius-caesar','-que'],['prima lucene','phrase:prima-luce','-ne']])test('Enclítica provisional: '+text,()=>{
 const s=createSelectionSession(engine,text),r=s.detect();assert.equal(r.automatic.length,0);const h=r.suggestions.find(h=>h.id===id);assert.ok(h);assert.equal(h.enclitics.length,1);const e=h.enclitics[0];assert.equal(e.lemma,ending);assert.equal(text.slice(e.start,e.end),e.exact);assert.equal(s.plan({mode:'all'}).enclitics.length,0);s.accept(h.occurrenceId);assert.equal(s.plan().enclitics[0].lemma,ending);assert.equal(s.plan().groups[0].exact,text);assert.equal(formatVocabularyEntry(s.plan().groups[0]).quoteStyle,'double');
});
test('No segmentar palabras sin patrón o con discordancia',()=>{
 for(const t of ['ubique venit','prima lucesque','L. Cæsaribusque','Lucius Cæsaremque','magnaque urbs']){const r=engine.detect(t);assert.equal(r.automatic.length+r.suggestions.length,0,t);}
});
test('No cruzar puntuación con enclítica ni abreviatura sin punto',()=>{
 for(const t of ['primaque, luce','Cn, Pompeius'])assert.equal(engine.detect(t).suggestions.length,0,t);
});
test('Solapamientos cruzados se proponen en vez de elegir arbitrariamente',()=>{
 const mk=(id,lemma)=>({id:'phrase:'+id,lemma,headword:lemma,meaning:id,mode:'auto',category:'test',patterns:[lemma]});
 const r=makeRecognizer([mk('a','alfa beta'),mk('b','beta gamma')],[]).detect('alfa beta gamma');assert.equal(r.automatic.length,0);assert.equal(r.suggestions.length,2);assert.ok(r.suggestions.every(h=>h.reason.includes('solapadas')));
});
test('Grupo manual desconocido, discontinuo, con comillas dobles y edición independiente',()=>{
 const text='Marcus subito Novicius venit. Marcus Novicius.';const s=createSelectionSession(engine,text);
 const a=s.groupManual({kind:'name',members:members(text,0,2),headword:'Marcus, –i Novicius, –i',meaning:'Marco Novicio'});
 assert.equal(a.exact,'Marcus subito Novicius');assert.equal(s.plan().groups.length,1);assert.equal(formatVocabularyEntry(a).quotedMeaning,'"Marco Novicio"');
 const p=s.plan({mode:'all'});assert.ok(p.individuals.some(t=>t.word==='subito'));assert.ok(p.individuals.some(t=>t.start>text.indexOf('.')));
 const edited=s.edit(a.occurrenceId,{meaning:'Marco Novicio (otro)'});assert.equal(edited.occurrenceId,a.occurrenceId);assert.equal(a.meaning,'Marco Novicio');
 const state=s.snapshot(),t=createSelectionSession(engine,text);t.restore(state);assert.deepEqual(t.plan().groups,s.plan().groups);const leaked=t.plan();leaked.groups[0].meaning='manipulado';assert.equal(t.plan().groups[0].meaning,edited.meaning);
});
test('Grupo manual de expresión: un lema castellano no cambia las comillas',()=>{
 const text='novam rem';const s=createSelectionSession(engine,text);const a=s.groupManual({kind:'phrase',members:members(text,0,1),headword:'nova res',meaning:'novedad'});assert.equal(formatVocabularyEntry(a).quotedMeaning,'"novedad"');
});
test('Grupo manual rechaza una sola palabra, duplicados, orden inverso, límites falsos, puntuación y rangos protegidos',()=>{
 const text='prima luce, Cæsar venit.';const s=createSelectionSession(engine,text,{protectedRanges:[{start:12,end:17}]});
 const options={kind:'phrase',headword:'x y',meaning:'x'};
 for(const ms of [members(text,0),members(text,0,0),members(text,1,0),[{start:1,end:5,exact:'rima'},...members(text,1)],members(text,0,2),members(text,0,3)])assert.throws(()=>s.groupManual({...options,members:ms}));
 assert.equal(s.plan().groups.length,0);
 const free=createSelectionSession(engine,text);assert.throws(()=>free.groupManual({...options,members:members(text,1,2)}));
});
test('Separar manualmente bloquea subagrupaciones ocultas, también tras restaurar; otra aparición intacta',()=>{
 const text='Prima luce. Prima luce.';const s=createSelectionSession(engine,text);const first=s.detect().automatic[0];
 const a=s.groupManual({kind:'phrase',members:members(text,0,1),headword:'prima luce',meaning:'al alba'});s.separate(a.occurrenceId);assert.equal(s.detect().automatic.length,1);assert.notEqual(s.detect().automatic[0].occurrenceId,first.occurrenceId);
 const t=createSelectionSession(engine,text);t.restore(s.snapshot());assert.equal(t.detect().automatic.length,1);const b=t.groupManual({kind:'phrase',members:members(text,0,1),headword:'prima luce',meaning:'al alba'});assert.equal(t.plan().groups[0].occurrenceId,b.occurrenceId);
});
test('Snapshot v1 sigue siendo legible; restauración inválida no destruye decisiones actuales',()=>{
 const text='Prima luce';const s=createSelectionSession(engine,text);s.accept(s.detect().automatic[0].occurrenceId);const state=s.snapshot();const old={version:1,latin:text,accepted:state.accepted,excluded:[]};const t=createSelectionSession(engine,text);t.restore(old);assert.equal(t.plan().groups.length,1);const bad=structuredClone(state);bad.accepted[0].members[0].exact='falso';assert.throws(()=>t.restore(bad));assert.equal(t.plan().groups.length,1);
});
const row=(id,latin)=>({id,latin_raw:latin,latin,french:'entrée synthétique'});
const blob=rows=>new Blob([JSON.stringify(rows)]);
// An in-memory test seam models committed snapshots, not the actual IndexedDB implementation.
function memoryStore(){let saved,serial=0,reads=0;return {get reads(){return reads;},async readSnapshot(){reads++;return saved;},async status(){return {installed:!!saved};},async importOriginal({file,requested}){assert.equal(requested,true);saved={revision:String(++serial),blob:file};return {rows:JSON.parse(await file.text()).length};},async remove(){saved=undefined;}};}
test('Dos instancias ven las sustituciones y borrados sin caché obsoleta',async()=>{
 const store=memoryStore(),a=await createLocalGaffiot({store}),b=await createLocalGaffiot({store});
 await assert.rejects(()=>a.consult({surface:'lux'}));assert.equal(store.reads,0);
 await a.importOriginal({requested:true,file:blob([row(1,'lux')])});assert.equal((await b.consult({requested:true,surface:'lux'})).entries.length,1);
 await a.importOriginal({requested:true,file:blob([row(2,'nox')])});assert.equal((await b.consult({requested:true,surface:'lux'})).entries.length,0);assert.equal((await b.consult({requested:true,surface:'nox'})).entries.length,1);
 await a.remove({requested:true});await assert.rejects(()=>b.consult({requested:true,surface:'nox'}),/Importe primero/);
});
test('Sustitución durante una consulta morfológica no devuelve resultados mezclados',async()=>{
 const store=memoryStore();let release,started;const ready=new Promise(r=>started=r);const wait=new Promise(r=>release=r);
 const a=await createLocalGaffiot({store,resolve:async()=>{started();await wait;return ['lux'];}}),b=await createLocalGaffiot({store});await b.importOriginal({requested:true,file:blob([row(1,'lux')])});
 const pending=a.consultAt({requested:true,latin:'Lux',members:members('Lux',0)});await ready;await b.importOriginal({requested:true,file:blob([row(2,'nox')])});release();await assert.rejects(pending,/ha cambiado/);assert.equal((await a.consult({requested:true,surface:'nox'})).entries.length,1);
});
test('Gaffiot busca la forma superficial si falla el resolver, sin declararla lema',async()=>{
 const g=createContextualGaffiot(createGaffiotLookup(async()=>[row(1,'lux')]),{resolve:async()=>{throw Error('offline');}});
 const r=await g.consultAt({requested:true,latin:'Lux',members:members('Lux',0)});assert.equal(r.components[0].status,'surface-only');assert.equal(r.components[0].morphologyUnavailable,true);assert.equal(r.components[0].entries.length,1);
});
test('Gaffiot rechaza selecciones parciales aunque coincidan con un lema',async()=>{
 let loads=0;const g=createContextualGaffiot(createGaffiotLookup(async()=>{loads++;return [row(1,'lux')];}));await assert.rejects(()=>g.consultAt({requested:true,latin:'luxque',members:[{start:0,end:3,exact:'lux'}]}));assert.equal(loads,0);
});
class FakeWorker{
 constructor(){this.listeners={};this.messages=[];this.terminated=false;}
 addEventListener(type,fn){this.listeners[type]=fn;}
 postMessage(data){this.messages.push(data);}
 emit(data){this.listeners.message({data});}
 terminate(){this.terminated=true;}
}
test('Worker diferido, respuestas fuera de orden, error y cierre',async()=>{
 let created=0,w;const c=createGaffiotWorkerClient({createWorker:()=>{created++;return w=new FakeWorker();}});
 await assert.rejects(()=>c.consult({surface:'lux'}));assert.equal(created,0);
 const a=c.consult({requested:true,surface:'lux'}),b=c.status();assert.equal(created,1);assert.equal(w.messages.length,2);
 w.emit({id:w.messages[1].id,ok:true,value:{installed:true}});w.emit({id:w.messages[0].id,ok:false,error:{name:'QuotaExceededError',message:'cuota'}});
 assert.deepEqual(await b,{installed:true});await assert.rejects(a,{name:'QuotaExceededError',message:'cuota'});
 const p=c.status();c.close();await assert.rejects(p,/cerrado/);assert.equal(w.terminated,true);await assert.rejects(()=>c.status(),/cerrado/);
});
test('Un worker de Gaffiot bloqueado se libera y la consulta puede reintentarse', async () => {
 const workers = [];
 const client = createGaffiotWorkerClient({
   createWorker() { const worker = new FakeWorker(); workers.push(worker); return worker; },
   timeout: () => 10
 });
 const failedLookup = client.consult({requested:true, surface:'lux'});
 const failedStatus = client.status();
 await Promise.all([assert.rejects(failedLookup,/no ha respondido a tiempo/), assert.rejects(failedStatus,/no ha respondido a tiempo/)]);
 assert.equal(workers[0].terminated,true);
 const recovered = client.status();
 workers[0].emit({id:workers[1].messages[0].id,ok:true,value:{installed:false}});
 workers[1].emit({id:workers[1].messages[0].id,ok:true,value:{installed:true}});
 assert.deepEqual(await recovered,{installed:true});
 client.close();
});
test('Una lectura confirmada sobrevive a un repertorio revisado sin perder edición',()=>{
 const text='Prima luce';const s=createSelectionSession(engine,text);s.accept(s.detect().automatic[0].occurrenceId,{meaning:'al alba'});const state=s.snapshot();
 const newer=createSelectionSession(makeRecognizer([],[]),text);newer.restore(state);assert.equal(newer.plan().groups[0].meaning,'al alba');assert.equal(newer.plan().groups[0].detached,true);assert.equal(newer.plan().groups[0].id,'phrase:prima-luce');
 const again=createSelectionSession(makeRecognizer([],[]),text);again.restore(newer.snapshot());assert.equal(again.plan().groups[0].meaning,'al alba');
 const bad=structuredClone(state);bad.accepted[0].occurrenceId='phrase:forged@0-5,6-10';assert.throws(()=>newer.restore(bad));assert.equal(newer.plan().groups[0].meaning,'al alba');
});
test('Escaneo resumido conserva totales completos sin volcar todas las concordancias',async()=>{
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath}=await import('node:url');const {spawnSync}=await import('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'scrinium-summary-'));try{
 const path=join(dir,'bank.json'),texts=Array.from({length:15},(_,i)=>({id:String(i),latin:'Prima luce M. Novicius venit.'}));
 writeFileSync(path,JSON.stringify({annotations:texts.map(t=>({id:t.id,PAU:true})),bank:{payload:{corpus:{texts}}}}));
 const out=spawnSync(process.execPath,[fileURLToPath(new URL('../../scripts/scrinium-lexico/scan-corpus.mjs',import.meta.url)),path,'--summary'],{encoding:'utf8'});assert.equal(out.status,0,out.stderr);const r=JSON.parse(out.stdout);assert.equal(r.cards,15);assert.equal(r.totals.automatic,15);assert.equal(r.totals.unresolvedNames,15);assert.equal(r.concordances.length,10);assert.equal(r.unresolvedNames.length,10);assert.equal(r.summaryOnly,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
