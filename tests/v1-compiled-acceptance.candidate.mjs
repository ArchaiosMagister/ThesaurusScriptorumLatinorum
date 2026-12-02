// Tests against the actual private candidate; no browser/production certification.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import '../vendor/cuaderno/node_modules/fake-indexeddb/auto/index.mjs';
import { WorkspaceRepository } from '../dist-candidate/modulos/cuaderno-integrado/storage/workspace-repository.js';
import { emptyCorpus } from '../dist-candidate/modulos/cuaderno-integrado/core/model.js';
import { validateCorpus } from '../dist-candidate/modulos/cuaderno-integrado/core/validation.js';
import { validateEdition } from '../dist-candidate/modulos/cuaderno-integrado/core/edition-validation.js';
import { createEdition, placementFromCorpus } from '../dist-candidate/modulos/cuaderno-integrado/core/edition-factory.js';
import { applyParsedTeacherDocx } from '../dist-candidate/modulos/cuaderno-integrado/core/docx-import-apply.js';
import { createNotebookBackup, readNotebookBackup } from '../dist-candidate/modulos/cuaderno-integrado/storage/workspace-backup.js';
import { createNotebookDocx, notebookExportWarnings } from '../dist-candidate/modulos/cuaderno-integrado/export/notebook-documents.js';
import { installRatifiedSeed, deactivateRatifiedSeed } from '../dist-candidate/modulos/cuaderno-integrado/ui/ratified-install.js';
import { releaseSha256 } from '../dist-candidate/modulos/cuaderno-integrado/ui/ratified-release-config.js';
import { sha256, validateRatifiedPackage } from '../dist-candidate/modulos/cuaderno-integrado/ui/ratified-data.js';
import { prepareLocalSeed, bindLocalRatifiedTexts } from '../dist-candidate/modulos/cuaderno-integrado/ui/ratified-bank.js';
import { compileQuarterlyProgram, defaultQuarterlyProgram, quarterlyGuide, quarterlyPositions } from '../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-program.js';
import { quarterlySelectionConflict, manualQuarterlyConflict, quarterlyRescueReasons, recoverQuarterlyNotebook, summarizeQuarterly, solveQuarterly, quarterlySolverInput, validatedQuarterlyReply } from '../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-selection.js';
import { ratifiedGuide, guideMarkdown } from '../dist-candidate/modulos/cuaderno-integrado/ui/ratified-plan.js';
import { selectividadLabel } from '../dist-candidate/modulos/cuaderno-integrado/ui/atl-bank-curriculum.js';
import highs from 'highs';
import { serialize } from 'node:v8';
const stamp='2026-11-29T00:00:00.000Z';
const canarias='pau.national.seed.canarias-2027-modelo.a';
const bytes=await readFile(new URL('../dist-candidate/modulos/cuaderno-integrado/ui/ratified-release-'+releaseSha256+'.json',import.meta.url));
assert.equal(await sha256(bytes),releaseSha256);
const bundle=JSON.parse(bytes), audited=await validateRatifiedPackage(bundle);
const seed=validateCorpus(prepareLocalSeed(audited,bundle.exchange));
const data={...audited,texts:new Map(seed.texts.map(t=>[t.id,t]))};
const {solve}=await highs();
const withoutOptimizationStatus = ({ solverStatus, ...report }) => report;
let n=0; const next=()=>`test.${++n}`;
const original={id:canarias,title:'Edición personal anterior',latin:'Gallia est omnis divisa.',source:{author:null,work:null,reference:null},tagIds:[],createdAt:stamp,updatedAt:stamp};
const personal={...original,id:'doc.personal',title:'Ficha personal',latin:'Roma urbs est.'};
const personalEdition=createEdition({id:'ed.personal',legacyNotebookId:null,title:'Cuaderno personal',timestamp:stamp,placements:[placementFromCorpus(personal,next(),stamp,next)]});

test('A22 · migración real compilada en IndexedDB simulado: idempotencia, edición, eliminación y rollback',async()=>{
 const db=new WorkspaceRepository('v1-migration-test');
 await db.saveCorpus({...emptyCorpus(),texts:[original,personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.preexistente',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 const first=await installRatifiedSeed(db,emptyCorpus(),seed);
 const installed=await db.loadCorpus();
 assert.equal(installed.corpus.texts.length,402); assert.deepEqual(first.conflicts,[canarias]);
 const db2=new WorkspaceRepository('v1-migration-test');
 await installRatifiedSeed(db2,emptyCorpus(),seed);
 assert.equal((await db2.loadCorpus()).revision,installed.revision);
 const removed='supplement.sall.cat.50.5';
 const changed={...installed.corpus.texts.find(t=>t.id.startsWith('doc.')&&t.id!==personal.id),title:'Editado después de migración'};
 const added={...personal,id:'doc.new',title:'Nuevo texto posterior'};
 await db2.saveCorpus({...installed.corpus,texts:[...installed.corpus.texts.filter(t=>t.id!==removed).map(t=>t.id===changed.id?changed:t),added]},installed.revision);
 await installRatifiedSeed(db2,emptyCorpus(),seed);
 assert.equal((await db2.loadCorpus()).corpus.texts.some(t=>t.id===removed),false);
 await deactivateRatifiedSeed(db2,emptyCorpus());
 const result=await db2.snapshot();
 assert.deepEqual(result.corpus.corpus.texts,[original,personal,changed,added]);
 assert.deepEqual(result.editions[0].edition,personalEdition);
 assert.equal((await db2.readRatifiedSeed()).active,false);
 await installRatifiedSeed(db2,emptyCorpus(),seed);
 assert.deepEqual((await db2.loadCorpus()).corpus.texts,result.corpus.corpus.texts);
});

test('A17/A21/A23 · planificación compilada, guía, marcas, procedencia, Word y JSON nativos',async()=>{
 const p=defaultQuarterlyProgram(data); p.rescue=true; p.terms[0].title='Primera evaluación personalizada';
 const runtime=compileQuarterlyProgram(data,p), {plan}=solveQuarterly(runtime,solve);
 assert.deepEqual([plan.covered,plan.selected.length,plan.rescued],[56,32,8]);
 const specimen=plan.selected.find(t=>t.id===canarias); assert.ok(specimen);
 const rest=plan.selected.filter(t=>t.id!==canarias);
 assert.equal(quarterlySelectionConflict(runtime,rest,canarias,specimen.position,false),undefined);
 assert.match(quarterlySelectionConflict(runtime,plan.selected,canarias,specimen.position,false),/coincidente/);
 assert.ok(summarizeQuarterly(runtime,rest).missing>=plan.missing);
 const guide=quarterlyGuide(runtime,plan.selected,ratifiedGuide);
 assert.equal(guide.sections.length,20); assert.ok(guide.tips.length);
 for(const section of guide.sections) for(const c of section.concepts) {
   assert.ok(['fondo','progresivo'].includes(runtime.concepts.get(c.id).role));
   for(const ex of c.examples){assert.ok(plan.selected.some(t=>t.id===ex.id));assert.equal(data.texts.get(ex.id).latin.slice(ex.startUtf16,ex.endUtf16),ex.exact);}
 }
 assert.match(guideMarkdown(guide),/Gramática de fondo/);
 // Same compiled factories and transformation as curriculum composer; DOM wiring remains untested.
 const placements=plan.selected.map(item=>{
   const text=data.texts.get(item.id),place=placementFromCorpus(text,next(),stamp,next);
   const doc=text.teacherDocx;
   const content=doc?applyParsedTeacherDocx(place,{...doc,title:text.title,latin:text.latin,author:text.source.author,work:text.source.work,reference:text.source.reference},next):place;
   return {...content,period:(item.position[2]?'refuerzo-':'trimestre-')+item.position[0],curriculumBlock:item.position[1],literaryForm:text.literaryForm,...(item.pau&&{text:{...content.text,title:text.title+' · '+selectividadLabel(text)}})};
 });
 const edition=validateEdition({...createEdition({id:'ed.plan',legacyNotebookId:null,title:'Cuaderno testigo',timestamp:stamp,placements}),allowPoetry:false,curriculumProgram:JSON.stringify(p)});
 const backup=await createNotebookBackup(edition,seed),restored=(await readNotebookBackup(backup)).edition;
 assert.deepEqual(restored,edition);
 const witness=restored.placements.find(t=>t.source.sourceId===canarias);
 assert.deepEqual(witness.text.markup.map(m=>[m.exact,m.kind]),[['His rebus','facsimile-bold'],['Coacto','facsimile-bold']]);
 const warnings=notebookExportWarnings(restored);
 assert.ok(warnings.some(w=>w.includes('Faltan términos')));
 assert.ok(warnings.some(w=>w.includes('Faltan palabras seleccionadas')));
 console.log('A23 · avisos del borrador testigo:',warnings.length);
 const wordBytes=createNotebookDocx(restored);
 if(process.env.THESAURUS_ACCEPTANCE_DOCX) await writeFile(process.env.THESAURUS_ACCEPTANCE_DOCX,wordBytes);
 const docx=new TextDecoder().decode(wordBytes);
 assert.match(docx,/Primera evaluación personalizada/);
 assert.doesNotMatch(docx,/>Primer trimestre<\/w:t>/);
 for(const word of ['His rebus','Coacto']) assert.match(docx,new RegExp('<w:rPr>[^<]*(?:<[^>]+>)*?<w:b/>(?:<[^>]+>)*?</w:rPr><w:t[^>]*>'+word));
 assert.match(docx,/Canarias/);
});

test('A20/A22 · copia integral real compilada, restauración de programación y diario de migración',async()=>{
 class StorageMock {
   getItem(key){return Object.hasOwn(this,key)?this[key]:null;}
   setItem(key,value){this[key]=String(value);}
   removeItem(key){delete this[key];}
 }
 Object.defineProperty(globalThis,'localStorage',{value:new StorageMock(),configurable:true});
 const db=new WorkspaceRepository();
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.preexistente',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 await installRatifiedSeed(db,emptyCorpus(),seed);
 const {loadQuarterlyPrograms}=await import('../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-program.js');
 const {captureBackup,readBackupFile,previewExactRestore,restoreExact}=await import('../dist-candidate/backup-store.js');
 const templates=loadQuarterlyPrograms(localStorage,data.concepts);
 const p=defaultQuarterlyProgram(data);p.title='Programación conservada';p.rescue=true;
 const record=templates.save(p,undefined,()=>crypto.randomUUID());
 const originalJournal=await db.readRatifiedSeed();
 const copy=await captureBackup();
 const payload=await readBackupFile(JSON.stringify(copy));
 const workspace=payload.databases['atl-v1:cuaderno-textos-latinos-workspace'];
 assert.deepEqual(workspace.meta.find(([key])=>key==='migration-ratified-v1')[1].value,originalJournal);
 assert.deepEqual(JSON.parse(payload.preferences['atl-v1:programacion:'+record.id]).program,p);
 templates.save({...p,title:'Cambio local'},record,()=>crypto.randomUUID());
 await deactivateRatifiedSeed(db,emptyCorpus());
 assert.equal((await db.readRatifiedSeed()).active,false);
 const baseline=await previewExactRestore(payload);
 await restoreExact(payload,baseline);
 assert.deepEqual(await db.readRatifiedSeed(),originalJournal);
 assert.deepEqual(templates.list(),[record]);
 assert.equal((await captureBackup()).contentHash,copy.contentHash);
 assert.deepEqual((await db.listEditions())[0].edition,personalEdition);
 assert.equal((await db.loadCorpus()).corpus.texts.length,402);
 await deactivateRatifiedSeed(db,emptyCorpus());
 assert.deepEqual((await db.loadCorpus()).corpus.texts,[personal]);
 assert.deepEqual((await db.listEditions())[0].edition,personalEdition);
});


test('A17/A18/A20 · edición manual y recuperación parcial con el banco compilado', async()=>{
 const p=defaultQuarterlyProgram(data); p.rescue=true;
 const runtime=compileQuarterlyProgram(data,p), {plan}=solveQuarterly(runtime,solve);
 const reasons=quarterlyRescueReasons(runtime,plan.selected);
 assert.equal(reasons.size,8); assert.ok([...reasons.values()].every(x=>x.length));
 const item=plan.selected.find(x=>x.id===canarias), rest=plan.selected.filter(x=>x.id!==item.id);
 assert.equal(manualQuarterlyConflict(runtime,rest,item.id,item.position,false),undefined);
 assert.match(manualQuarterlyConflict(runtime,plan.selected,item.id,item.position,false),/coincidente/);
 const without=summarizeQuarterly(runtime,rest);
 assert.ok(without.missing > plan.missing || without.missingBlocks > plan.missingBlocks);
 assert.deepEqual(summarizeQuarterly(runtime,[...rest,item]),withoutOptimizationStatus(plan));
 const alternative=[...runtime.texts.keys()].flatMap(id=>quarterlyPositions(runtime,id).map(position=>({id,position})))
   .find(x=>x.id!==item.id&&!manualQuarterlyConflict(runtime,rest,x.id,x.position,false,without));
 assert.ok(alternative);
 assert.equal(summarizeQuarterly(runtime,[...rest,alternative]).selected.length,plan.selected.length);
 const move=plan.selected.flatMap(x=>quarterlyPositions(runtime,x.id).filter(pos=>String(pos)!==String(x.position))
   .map(position=>({id:x.id,position}))).find(x=>!manualQuarterlyConflict(runtime,plan.selected.filter(y=>y.id!==x.id),x.id,x.position,false));
 assert.ok(move);
 assert.equal(summarizeQuarterly(runtime,[...plan.selected.filter(x=>x.id!==move.id),move]).selected.length,plan.selected.length);
 const placements=plan.selected.map(({id,position})=>({...placementFromCorpus(data.texts.get(id),next(),stamp,next),
   period:(position[2]?'refuerzo-':'trimestre-')+position[0],curriculumBlock:position[1]}));
 const book=validateEdition({...createEdition({id:'ed.recovery',legacyNotebookId:null,title:'Cuaderno recuperable',timestamp:stamp,placements}),
   curriculumProgram:JSON.stringify(p),allowPoetry:false});
 const original=structuredClone(book);
 const exact=recoverQuarterlyNotebook(data,book,compileQuarterlyProgram);
 assert.deepEqual(summarizeQuarterly(exact.data,exact.selection),withoutOptimizationStatus(plan)); assert.deepEqual(exact.omitted,[]);
 const modified=plan.selected.find(x=>x.id!==item.id);
 const live=seed.texts.filter(x=>x.id!==item.id).map(x=>x.id===modified.id?{...x,latin:x.latin+' Mutatum.'}:x);
 const partial=recoverQuarterlyNotebook(bindLocalRatifiedTexts(data,live),book,compileQuarterlyProgram);
 assert.equal(partial.selection.length,plan.selected.length-2);
 assert.deepEqual(new Set(partial.omitted.map(x=>x.id)),new Set([item.id,modified.id]));
 assert.ok(partial.omitted.every(x=>/eliminada o con latín modificado/.test(x.reason)));
 assert.deepEqual(book,original);
});

test('A22 · una copia Dropbox anterior a la migración no puede borrar el diario local',async()=>{
 const {readSyncData,syncTargetRows,applySyncData}=await import('../dist-candidate/backup-store.js');
 const db=new WorkspaceRepository();
 const before=await readSyncData();
 const name='atl-v1:cuaderno-textos-latinos-workspace';
 const journal=await db.readRatifiedSeed(); assert.ok(journal);
 const old=structuredClone(before.data);
 old.editor[name].meta=old.editor[name].meta.filter(([key])=>key!=='migration-ratified-v1');
 assert.throws(()=>syncTargetRows(old,before.rows),/registro de migración/);
 await assert.rejects(applySyncData(old,before.rows),/registro de migración/);
 assert.deepEqual((await readSyncData()).rows,before.rows);
 assert.deepEqual(await db.readRatifiedSeed(),journal);
 assert.deepEqual(syncTargetRows(before.data,before.rows),before.rows);
});


test('R6 · payload real del Worker reducido y equivalente al motor completo', () => {
 const p=defaultQuarterlyProgram(data); p.rescue=true;
 const runtime=compileQuarterlyProgram(data,p);
 const slim=structuredClone(quarterlySolverInput(runtime));
 const full=solveQuarterly(runtime,solve);
 assert.deepEqual(solveQuarterly(slim,solve),full);
 assert.equal(full.plan.rescued,8);
 const r5 = {...slim, annotations: new Map([...runtime.annotations].map(([id,row])=>[id,{PAU:row.PAU,featureStates:Object.fromEntries(Object.entries(row.featureStates).map(([id,feature])=>[id,{state:feature.state}]))}])), placements:new Map([...runtime.placements].map(([id,rows])=>[id,rows.map(({slot,status})=>({slot,status}))]))};
 const sizes = [serialize(r5).length, serialize(slim).length];
 console.log('R6 · bytes serializados R5/R6:', sizes.join(' / '));
 assert.ok(sizes[1] < sizes[0]);
 assert.deepEqual(solveQuarterly(slim,solve,true),solveQuarterly(runtime,solve,true));
});


test('guardado confirmado: un fallo posterior al commit no permite duplicar el cuaderno', async () => {
 const source = await readFile(new URL('../dist-candidate/modulos/cuaderno-integrado/ui/atl-edition.js', import.meta.url), 'utf8');
 const start = source.indexOf('    async function createNotebookNamed(');
 const end = source.indexOf('    /** Añadir al cuaderno ACTIVO', start);
 assert.ok(start >= 0 && end > start);
 const { runInNewContext } = await import('node:vm');
 const messages = []; let commits = 0; let rejectCommit = false;
 const context = { flush: async () => true, now: () => stamp, freshId: () => 'ed.committed',
   createEdition, editions: [], setMessage: message => messages.push(message),
   workspace: { commitEdition: async (id, rev, event, factory) => { if (rejectCommit) throw Error('no escrito'); commits++; return { edition: factory() }; } },
   changeEdition: async () => { throw Error('vista no disponible'); } };
 const create = runInNewContext(source.slice(start, end) + '\ncreateNotebookNamed;', context);
 assert.equal(await create('Cuaderno guardado'), 'ed.committed');
 assert.equal(commits, 1);
 assert.match(messages.at(-1), /se ha guardado/);
 rejectCommit = true;
 assert.equal(await create('Cuaderno no guardado'), null);
 assert.equal(commits, 1);
 assert.match(messages.at(-1), /No se ha creado/);
});


test('R8 · respuesta real de HiGHS compacta reconstruida y validada antes de pintar', () => {
  const p=defaultQuarterlyProgram(data); p.rescue=true;
  const runtime=compileQuarterlyProgram(data,p);
  for(const allowPoetry of [false,true]) {
    const result=solveQuarterly(quarterlySolverInput(runtime),solve,allowPoetry);
    const verified=validatedQuarterlyReply(runtime,{id:1,result},allowPoetry);
    assert.deepEqual(verified,result);
    const bad=structuredClone(result); bad.plan.selected.push(bad.plan.selected[0]);
    assert.throws(()=>validatedQuarterlyReply(runtime,{id:1,result:bad},allowPoetry), /incompatible/);
  }
});

test('R9 · ciclo JSON y copia integral de una programación máxima con caracteres multibyte', async () => {
  const previous = globalThis.localStorage;
  class StorageMock {
    getItem(key) { return Object.hasOwn(this, key) ? this[key] : null; }
    setItem(key, value) { this[key] = String(value); }
    removeItem(key) { delete this[key]; }
  }
  Object.defineProperty(globalThis, 'localStorage', {value:new StorageMock(),configurable:true});
  try {
    const {loadQuarterlyPrograms, serializeQuarterlyProgram, maxBlocks} = await import('../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-program.js');
    const {captureBackup,readBackupFile} = await import('../dist-candidate/backup-store.js');
    const p = defaultQuarterlyProgram(data);
    for (const term of p.terms) {
      term.title = '漢'.repeat(140);
      while (term.blocks.length < maxBlocks) term.blocks.push({title:'Bloque',goals:[]});
      for (const block of term.blocks) block.title = '漢'.repeat(140);
    }
    const json = serializeQuarterlyProgram(p,data.concepts);
    assert.ok(new TextEncoder().encode(json).length > 50000);
    const templates=loadQuarterlyPrograms(localStorage,data.concepts);
    const record=templates.save(JSON.parse(json),undefined,()=>crypto.randomUUID());
    const copy=await captureBackup();
    const payload=await readBackupFile(JSON.stringify(copy));
    assert.deepEqual(JSON.parse(payload.preferences['atl-v1:programacion:'+record.id]).program,p);
    assert.deepEqual(templates.list(),[record]);
  } finally {
    Object.defineProperty(globalThis,'localStorage',{value:previous,configurable:true});
  }
});

test('R9 · IndexedDB bloqueado: rechazo, cancelación de la actualización tardía y reintento', {timeout:5000}, async () => {
  const {openLocalDatabase}=await import('../dist-candidate/recovery-history.js');
  const name='tsl-r9-blocked-'+crypto.randomUUID();
  const initial=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('first');
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  let upgradeCount=0, late;
  const factory={open(...args){const req=indexedDB.open(...args);late=new Promise(resolve=>{
    req.addEventListener('error',resolve,{once:true});req.addEventListener('success',resolve,{once:true});
  });return req;}};
  const opening=openLocalDatabase(name,db=>{upgradeCount++;db.createObjectStore('second');},'bloqueado',factory,2);
  await assert.rejects(opening,/bloqueado/);
  initial.close(); await late;
  assert.equal(upgradeCount,0);
  const retry=await openLocalDatabase(name,db=>db.createObjectStore('second'),'bloqueado',indexedDB,2);
  assert.equal(retry.version,2);assert.ok(retry.objectStoreNames.contains('second'));retry.close();
});

// R10: use independent databases to exercise the public partial-backup API.
async function isolatedBackupTest(work) {
  const {default: Factory}=await import('../vendor/cuaderno/node_modules/fake-indexeddb/build/esm/FDBFactory.js');
  const previous=indexedDB, storage=globalThis.localStorage;
  const reset=()=>{globalThis.indexedDB=new Factory();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(key){return Object.hasOwn(this,key)?this[key]:null;},setItem(key,value){this[key]=String(value);},removeItem(key){delete this[key];}
  }});};
  try {reset();await work(reset);} finally {globalThis.indexedDB=previous;Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});}
}

test('R10 · intercambio parcial de etiquetas editoriales: cotejar solo almacenes afectados', async()=>isolatedBackupTest(async()=>{
 const api=await import('../dist-candidate/backup-store.js');
 const db=new WorkspaceRepository();
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.preexistente',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 const partial=await api.capturePartial('tag-exchange','selected',[personal.id]);
 partial.proposals[0].tagIds=['gram.relativo'];
 const envelope=await api.readPartial(JSON.stringify(partial));
 const plan=await api.planPartial(envelope);
 assert.equal(plan.changes,1);assert.deepEqual(plan.conflicts,[]);
 await api.restorePartial(envelope,plan);
 assert.deepEqual((await db.loadCorpus()).corpus.texts[0].tagIds,['gram.relativo']);
 assert.deepEqual((await db.listEditions())[0].edition,personalEdition);
}));

test('R10 · importar cuaderno con identificador anterior a otro existente',async()=>isolatedBackupTest(async(reset)=>{
 const api=await import('../dist-candidate/backup-store.js');
 const db=new WorkspaceRepository();
 const incoming={...personalEdition,id:'ed.a'};
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(incoming.id,0,{command:'test.import',targetId:incoming.id,timestamp:stamp},()=>incoming);
 const envelope=await api.readPartial(JSON.stringify(await api.capturePartial('notebooks')));
 reset();
 const target=new WorkspaceRepository();
 const existing={...personalEdition,id:'ed.z'};
 await target.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await target.commitEdition(existing.id,0,{command:'test.local',targetId:existing.id,timestamp:stamp},()=>existing);
 const plan=await api.planPartial(envelope);
 assert.equal(plan.changes,1);assert.deepEqual(plan.conflicts,[]);
 await api.restorePartial(envelope,plan);
 assert.deepEqual((await target.listEditions()).map(row=>row.edition.id).sort(),['ed.a','ed.z']);
}));

test('R10 · copia parcial de un cuaderno no contiene el diario integral ni textos ajenos',async()=>isolatedBackupTest(async()=>{
 const api=await import('../dist-candidate/backup-store.js');
 const db=new WorkspaceRepository();
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.partial',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 await installRatifiedSeed(db,emptyCorpus(),seed);
 const partial=await api.capturePartial('notebooks','selected',[personalEdition.id]);
 assert.ok(!partial.payload.workspace.meta.some(([key])=>key==='migration-ratified-v1'));
 assert.deepEqual(partial.payload.workspace.corpus[0][1].corpus.texts.map(t=>t.id),[personal.id]);
 assert.ok((await api.readPartial(JSON.stringify(partial))).payload.workspace.editions.length===1);
 assert.ok((await db.readRatifiedSeed()).active);
}));

// R11: lifecycle tests against the compiled storage and UI, with simulated DOM and IDB.
test('R11 · exportar un cuaderno tras añadir una etiqueta de fragmento a su ficha de origen',async()=>isolatedBackupTest(async(reset)=>{
 const api=await import('../dist-candidate/backup-store.js');
 const {span}=await import('../scripts/latin-context-edit.js');
 const {fingerprintForMark}=await import('../dist-candidate/modulos/cuaderno-integrado/core/edition-validation.js');
 const db=new WorkspaceRepository();
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.create',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 const {corpus,revision}=await db.loadCorpus();
 const tag={id:'custom.fragment',label:'Etiqueta nueva de fragmento',kind:'custom',parentId:null};
 const range={start:0,end:4};
 const modified={...personal,grammaticalSpans:[{...span(personal.latin,range),textFingerprint:fingerprintForMark(personal.latin,range.start,range.end),reviewRequired:false,id:'span.new',tagIds:[tag.id]}]};
 await db.saveCorpus({...corpus,tags:[tag],texts:[modified]},revision);
 const copy=await api.capturePartial('notebooks','selected',[personalEdition.id]);
 assert.ok(copy.payload.workspace.corpus[0][1].corpus.tags.some(t=>t.id===tag.id));
 const envelope=await api.readPartial(JSON.stringify(copy));
 reset();const target=new WorkspaceRepository();
 const plan=await api.planPartial(envelope);assert.deepEqual(plan.conflicts,[]);assert.equal(plan.changes,1);
 await api.restorePartial(envelope,plan);
 assert.deepEqual((await target.listEditions())[0].edition,personalEdition);
 assert.deepEqual((await target.loadCorpus()).corpus.texts[0].grammaticalSpans,modified.grammaticalSpans);
}));

// Exercise the actual backup dialog callbacks without pretending to run Safari.
test('R11 · una confirmación de incorporación no puede convertirse en sustitución integral durante la espera',async()=>isolatedBackupTest(async(reset)=>{
 const api=await import('../dist-candidate/backup-store.js');
 localStorage.setItem('atl-v1:examinator.fuente','Palatino');
 const portable=JSON.stringify(await api.captureBackup());
 reset();
 localStorage.setItem('atl-v1:examinator.tamano','12');
 const {setupBackup}=await import('../dist-candidate/backup-ui.js');
 class Element {
   constructor(){this.events={};this.children=[];this.disabled=false;this.checked=false;this.hidden=false;this.textContent='';this.value='';}
   addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
   emit(type,event){return Promise.all((this.events[type]??[]).map(fn=>fn(event)));}
   replaceChildren(...children){this.children=children;}
   append(...children){this.children.push(...children);}
   querySelectorAll(){return []; }
 }
 const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
 const globals={document:globalThis.document,window:globalThis.window,sessionStorage:globalThis.sessionStorage,location:globalThis.location};
 let unblock,entered,enter,hold=false,reloads=0;const confirms=[];
 try{
  globalThis.document={getElementById:node,createElement:()=>new Element()};
  globalThis.window={confirm(message){confirms.push(message);return true;}};
  globalThis.sessionStorage={getItem:()=>null,setItem:()=>{}};
  globalThis.location={reload(){reloads++;}};
  const gate=new Promise(r=>unblock=r);entered=new Promise(r=>enter=r);
  setupBackup(async()=>{if(hold){enter();await gate;}},()=>{},()=>{});
  const file=node('backup-file');file.files=[new Blob([portable])];await file.emit('change');
  for(let i=0;file.disabled&&i<500;i++)await new Promise(r=>setTimeout(r,2));
  assert.equal(file.disabled,false);assert.equal(node('backup-exact-label').hidden,false);assert.equal(node('backup-restore').disabled,false);
  hold=true;const restoring=node('backup-restore').emit('click');await entered;
  node('backup-exact').checked=true;await node('backup-exact').emit('change');
  let cancelled=false;await node('backup-dialog').emit('cancel',{preventDefault(){cancelled=true;}});assert.equal(cancelled,true);
  unblock();await restoring;
  assert.match(confirms[0],/Recuperar los datos/);
  assert.equal(reloads,1,node('backup-preview').textContent);
  assert.equal(localStorage.getItem('atl-v1:examinator.tamano'),'12','La importación ordinaria no debe borrar la preferencia local');
  assert.equal(localStorage.getItem('atl-v1:examinator.fuente'),'Palatino');
 }finally{unblock?.();for(const [key,value]of Object.entries(globals)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}));

test('R11 segunda pasada · una cuota agotada para el historial auxiliar no impide rescatar el trabajo',async()=>isolatedBackupTest(async()=>{
 const api=await import('../dist-candidate/backup-store.js');
 const db=new WorkspaceRepository();
 await db.saveCorpus({...emptyCorpus(),texts:[personal]},0);
 await db.commitEdition(personalEdition.id,0,{command:'test.create',targetId:personalEdition.id,timestamp:stamp},()=>personalEdition);
 const set=localStorage.setItem.bind(localStorage);
 Object.defineProperty(localStorage,'setItem',{value(key,value){
   if(key==='atl-v1:backup-ancestry')throw new DOMException('Cuota agotada','QuotaExceededError');
   set(key,value);
 }});
 let warning=false;const backup=await api.captureBackup({onTrackingFailure:()=>{warning=true;}});
 assert.equal(warning,true);
 const payload=await api.readBackupFile(JSON.stringify(backup));
 assert.equal(payload.databases['atl-v1:cuaderno-textos-latinos-workspace'].editions.length,1);
 const row=await db.loadEdition(personalEdition.id);
 const modified={...row.edition,title:'Modificado después de exportar'};
 await db.commitEdition(personalEdition.id,row.revision,{command:'test.rename',targetId:personalEdition.id,timestamp:stamp},()=>modified);
 const baseline=await api.previewExactRestore(payload);
 await api.restoreExact(payload,baseline);
 assert.deepEqual((await db.listEditions())[0].edition,personalEdition);
 assert.equal((await api.captureBackup({track:false})).contentHash,backup.contentHash);
}));

// R11: end-to-end *storage* lifecycle across separate simulated devices;
// actual application functions, real ratified bank, no claim of browser E2E.
test('R11 · simulación docente encadenada: programación, selección, edición, Word, copia, traslado y conflicto de revisión',async()=>isolatedBackupTest(async(reset)=>{
 const api=await import('../dist-candidate/backup-store.js');
 const {loadQuarterlyPrograms}=await import('../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-program.js');
 const db=new WorkspaceRepository();await installRatifiedSeed(db,emptyCorpus(),seed);
 const p=defaultQuarterlyProgram(data);p.rescue=true;p.terms[0].title='Evaluación de otoño';
 const record=loadQuarterlyPrograms(localStorage,data.concepts).save(p,undefined,()=>crypto.randomUUID());
 const runtime=compileQuarterlyProgram(data,p),{plan}=solveQuarterly(runtime,solve);
 const originalSelection=plan.selected;
 const omitted=originalSelection[0]; const manual=originalSelection.filter(x=>x.id!==omitted.id);
 assert.equal(manualQuarterlyConflict(runtime,manual,omitted.id,omitted.position,false),undefined);
 const restoredSelection=[...manual,omitted];assert.deepEqual(summarizeQuarterly(runtime,restoredSelection),withoutOptimizationStatus(plan));
 const placements=plan.selected.map(({id,position})=>({...placementFromCorpus(data.texts.get(id),next(),stamp,next),period:(position[2]?'refuerzo-':'trimestre-')+position[0],curriculumBlock:position[1]}));
 const book=validateEdition({...createEdition({id:'ed.lifecycle',legacyNotebookId:null,title:'Cuaderno de prueba',timestamp:stamp,placements}),curriculumProgram:JSON.stringify(p),allowPoetry:false});
 await db.commitEdition(book.id,0,{command:'test.create',targetId:book.id,timestamp:stamp},()=>book);
 const modified=validateEdition({...book,title:'Cuaderno revisado'});
 await db.commitEdition(book.id,1,{command:'test.rename',targetId:book.id,timestamp:stamp},()=>modified);
 assert.match(new TextDecoder().decode(createNotebookDocx(modified)),/Evaluación de otoño/);
 const portable=await api.capturePartial('notebooks','selected',[book.id]);
 const backup=await api.captureBackup();const full=await api.readBackupFile(JSON.stringify(backup));
 const corrupted=structuredClone(backup);corrupted.payload.preferences['atl-v1:examinator.fuente']='Manipulada';
 await assert.rejects(api.readBackupFile(JSON.stringify(corrupted)),/huella/);
 // A stale confirmation must never replace subsequent edits.
 const baseline=await api.previewExactRestore(full);
 const row=await db.loadEdition(book.id);
 const third=validateEdition({...row.edition,title:'Edición posterior a la vista previa'});
 await db.commitEdition(book.id,row.revision,{command:'test.rename2',targetId:book.id,timestamp:stamp},()=>third);
 await assert.rejects(api.restoreExact(full,baseline),/cambiaron/);
 assert.deepEqual((await db.loadEdition(book.id)).edition,third);
 // Transfer to a clean simulated device, then reimport without duplication.
 reset();const target=new WorkspaceRepository();
 const incoming=await api.readPartial(JSON.stringify(portable));
 const partialPlan=await api.planPartial(incoming);assert.deepEqual(partialPlan.conflicts,[]);
 await api.restorePartial(incoming,partialPlan);
 assert.deepEqual((await target.loadEdition(book.id)).edition,modified);
 const repeat=await api.planPartial(incoming);assert.equal(repeat.changes,0);assert.deepEqual(repeat.conflicts,[]);
 // Full restore adds back the programming, migration journal and complete bank.
 const targetBaseline=await api.previewExactRestore(full);await api.restoreExact(full,targetBaseline);
 assert.equal((await api.captureBackup({track:false})).contentHash,backup.contentHash);
 assert.deepEqual((await target.loadEdition(book.id)).edition,modified);
 assert.ok((await target.readRatifiedSeed()).active);
 assert.deepEqual(loadQuarterlyPrograms(localStorage,data.concepts).list(),[record]);
 assert.equal((await target.loadCorpus()).corpus.texts.length,401);
}));

test('R17 · la secuencia sellada comprueba latín, ubicación, aceptación y referencias bifurcadas', async () => {
  const { assertQuarterlyEdition } = await import('../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-edition.js');
  const program = defaultQuarterlyProgram(data);
  program.rescue = true;
  const runtime = compileQuarterlyProgram(data, program);
  const { plan } = solveQuarterly(runtime, solve);
  Object.assign(program, { sequenceVersion: 17, acceptance: { partial: true, recoveryOmissions: 0,
    missingBlocks: plan.missingBlocks, missingQuotas: plan.missing, missingTexts: plan.missingTexts,
    missingBlockPositions: plan.blocks.filter(block => block.introductionMissing).map(block => block.position) } });
  const placements = plan.selected.map(({ id, position }) => ({
    ...placementFromCorpus(data.texts.get(id), next(), stamp, next), literaryForm: data.texts.get(id).literaryForm,
    period: 'trimestre-' + position[0], curriculumBlock: position[1]
  }));
  const edition = validateEdition({ ...createEdition({ id: 'ed.verificada', legacyNotebookId: null,
    title: 'Secuencia íntegra', timestamp: stamp, placements }), allowPoetry: false, curriculumProgram: JSON.stringify(program) });
  const verify = (book, configuration = program) => assertQuarterlyEdition(data, book, configuration, runtime);
  assert.deepEqual(verify(edition).map(entry => entry.id), plan.selected.map(entry => entry.id));
  const moved = structuredClone(edition);
  const item = moved.placements.find(p => p.period === 'trimestre-1' && p.curriculumBlock === 5);
  item.curriculumBlock = 1;
  assert.throws(() => verify(moved), /admisible|vetad|bloque|ubicación|orden/iu);
  const corrupted = structuredClone(edition);
  corrupted.placements[0].text.latin += ' Mutatum.';
  assert.throws(() => verify(corrupted), /auditada/);
  assert.throws(() => verify(edition, { ...program, acceptance: { ...program.acceptance, partial: false } }), /carencias/);
  const fork = structuredClone(edition);
  const linked = fork.placements.find(p => p.source.sourceId === canarias);
  linked.source.sourceId = 'doc.bifurcada';
  assert.throws(() => verify(fork), /auditada/);
  const mapped = { ...program, auditedSources: { [linked.id]: canarias } };
  assert.deepEqual(verify(fork, mapped), verify(edition));
  assert.deepEqual(recoverQuarterlyNotebook(data, { ...fork, curriculumProgram: JSON.stringify(mapped) }, compileQuarterlyProgram).omitted, []);
});

test('R17 · objetivos enormes se resuelven por prioridades demostradas', () => {
  const program = defaultQuarterlyProgram(data);
  program.scope = 1;
  program.terms[0].count = 401;
  program.terms[0].reinforcement = 401;
  program.terms[0].blocks.forEach(block => {
    block.count = 401;
    block.goals.forEach(goal => { goal.quota = 401; });
  });
  const runtime = compileQuarterlyProgram(data, program);
  let calls = 0;
  const { plan } = solveQuarterly(runtime, (lp, options) => {
    calls++;
    return solve(lp, options);
  });
  assert.equal(calls, 4);
  assert.equal(plan.solverStatus, 'Optimal');
  assert.equal(plan.complete, false);
  assert.equal(plan.selected.length, new Set(plan.selected.map(item => item.id)).size);
  assert.equal(plan.terms[0].count + plan.terms[0].reinforcement, plan.selected.length);
  assert.ok(plan.missingTexts > 0);
});
