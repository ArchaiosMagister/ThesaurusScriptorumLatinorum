import { test, expect } from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const root='/ThesaurusScriptorumLatinorum/';
const modules=root+'modulos/cuaderno-integrado/';
const scope=process.env.SCRINIUM_ACCEPTANCE_SCOPE;
const dataDir=process.env.SCRINIUM_ACCEPTANCE_DATA;
if(!['public-pau','local'].includes(scope)||!dataDir)throw Error('Falta el alcance o el directorio de datos verificado.');
const expected=scope==='local'?956:814;
const privateHash='e1ea4b91770d416377c7c3bd98e4a812ef35481e54941ccf9288d06f530a3275';
const legacyHash='59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe';
const bankFile=join(dataDir,'banco-R29-privado.json');
const frameOf=page=>page.frameLocator('#panel-cuaderno iframe');
const bankOf=page=>frameOf(page).getByRole('region',{name:'Banco de textos propios'});
async function snapshot(page) {
 return page.evaluate(async modules=>{
  const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
  const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
  const {IndexedDbCorpusRepository}=await import(modules+'storage/indexeddb-corpus-repository.js');
  const {combineNotebookCorpora}=await import(modules+'storage/workspace-backup.js');
  const {data}=await loadRatifiedRelease();
  const {r29DocumentaryRows}=await import(modules+'ui/r29-documentary.js');
  const documentary=r29DocumentaryRows.every(([id,hash,pdf,page,bold,underlines,ref,warning])=>{
   const t=data.texts.get(id);return t&&bold.every(([exact,startUtf16,endUtf16])=>t.facsimileBold?.some(x=>x.exact===exact&&x.startUtf16===startUtf16&&x.endUtf16===endUtf16))&&underlines.every(([exact,startUtf16,endUtf16])=>t.teacherDocx?.underlines.some(x=>x.exact===exact&&x.startUtf16===startUtf16&&x.endUtf16===endUtf16))&&(!ref||t.source.reference===ref)&&(!warning||t.teacherDocx?.warnings.includes(warning));
  });
  const repo=new WorkspaceRepository(),editorial=await repo.loadCorpus();
  const historical=await new IndexedDbCorpusRepository().load();
  const combined=combineNotebookCorpora(editorial.corpus,historical.corpus);
  const {isPauModel}=await import('/ThesaurusScriptorumLatinorum/pau-corpus-policy.js');
  const active=combined.texts.filter(t=>!isPauModel(t));
  const journal=await repo.readRatifiedSeed();
  return {count:active.length,pau:active.filter(t=>t.selectividad||t.pauCv||t.teacherDocx?.nationalPau).length,
   documentary,scope:data.r29Scope,certified:data.productionCertified,concepts:data.concepts.size,goals:data.targets.length,
   audited:data.texts.size,active:journal?.active===true,digest:journal?.releaseSha256,
   blocked:[...data.annotations.values()].filter(a=>a.profile.precautionaryBlockers?.length).every(a=>data.placements.get(a.id).every(p=>p.status==='bloqueado')),
   noModels:[...data.texts.values()].every(t=>!isPauModel(t))};
 },modules);
}
async function waitBank(page,n,audited=n){
 await expect.poll(async()=>{try{const s=await snapshot(page);return [s.active,s.count,s.audited]}catch{return null}}, {timeout:120000,intervals:[500,1000,2000]}).toEqual([true,n,audited]);
}
async function readStored(page) {
 return page.evaluate(async modules=>{
  const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
  const repo=new WorkspaceRepository();
  return {corpus:(await repo.loadCorpus()).corpus,journal:await repo.readRatifiedSeed(),snapshot:await repo.snapshot()};
 },modules);
}
async function admin(page){
 const menu=bankOf(page).locator('details.atl-management');
 if(await menu.getAttribute('open')===null)await menu.locator('summary[aria-label="Gestión del banco"]').click();
}
async function chooseFile(page,button,path) {
 const event=page.waitForEvent('filechooser');
 await bankOf(page).getByRole('button',{name:button,exact:true}).click();
 await (await event).setFiles(path);
}
async function openWizard(page){
 await page.getByRole('tab',{name:'Cuadernos'}).click();
 await frameOf(page).getByRole('button',{name:'Crear cuaderno por trimestres',exact:true}).click();
 await expect(frameOf(page).locator('.quarterly-dialog').getByRole('heading',{name:'Elige las lecturas del curso'})).toBeVisible({timeout:120000});
}
test.beforeEach(async({context})=>{
 // A fresh browser context only; no access to the user's real PWA or Dropbox.
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  return url.origin==='http://127.0.0.1:8126'?route.continue():route.abort();
 });
 await context.route('**/acceptance-blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture local</title>'}));
});
test('R29: censo exacto, etiquetas, inmutabilidad, progreso y acceso trimestral',async({page})=>{
 await page.goto(root); await waitBank(page,expected);
 expect(await snapshot(page)).toMatchObject({scope,certified:false,concepts:87,goals:57,pau:814,blocked:true,noModels:true,documentary:true});
 const bank=bankOf(page),frame=frameOf(page);
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 await bank.locator('.atl-bank-card').first().click();
 const reader=frame.locator('.atl-bank-reader'); await expect(reader).toBeVisible();
 for(const name of ['Editar ficha','Etiquetar','Quitar del banco'])await expect(reader.getByRole('button',{name,exact:true})).toHaveCount(0);
 await expect(reader.getByRole('button',{name:'Usar como examen'})).toBeVisible();
 await expect(reader.getByRole('button',{name:'Usar para cuaderno'})).toBeVisible();
 await frame.getByRole('button',{name:'Volver al listado'}).click();
 const done=bank.getByRole('checkbox',{name:/^Hecho:/}).first();const label=await done.getAttribute('aria-label');
 await done.check();await expect(done).toBeEnabled();await expect(done).toBeChecked();
 await page.reload();await waitBank(page,expected);
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 await expect(bank.getByRole('checkbox',{name:label,exact:true})).toBeChecked();
 await openWizard(page);
});
if(scope==='public-pau')test('Importación privada R29: ampliación, rechazo de archivo falso y recuperación tras recarga',async({page})=>{
 const outbound=[];page.on('request',req=>{if(req.url().includes('local-audit-'))outbound.push(1);});
 await page.goto(root);await waitBank(page,814);
 const before=await readStored(page);await admin(page);
 const chooser=page.waitForEvent('filechooser');await bankOf(page).getByRole('button',{name:'Importar auditoría privada R29',exact:true}).click();
 await(await chooser).setFiles({name:'alterado.json',mimeType:'application/json',buffer:Buffer.from('{}')});
 await expect(frameOf(page).getByText(/El archivo no coincide con una auditoría autorizada/)).toBeVisible();
 const afterInvalid=await readStored(page);expect(afterInvalid.corpus).toEqual(before.corpus);expect(afterInvalid.journal).toEqual(before.journal);
 await admin(page);await chooseFile(page,'Importar auditoría privada R29',bankFile);await waitBank(page,956);
 expect(await snapshot(page)).toMatchObject({scope:'local',certified:false,digest:privateHash,pau:814});
 const after=await readStored(page);expect(after.corpus.texts.slice(0,before.corpus.texts.length)).toEqual(before.corpus.texts);
 const recovery=await page.evaluate(async root=>(await (await import(root+'recovery-history.js')).listRecoveryCopies()).length,root);
 expect(recovery).toBeGreaterThan(0);
 await page.reload();await waitBank(page,956);expect((await readStored(page)).corpus).toEqual(after.corpus);expect(outbound).toEqual([]);
});
test('Migración R16 real: edición propia, retirada, modelo histórico y cuaderno trimestral conservados',async({page})=>{
 const old=JSON.parse(await readFile(join(dataDir,'semilla-R16.json'),'utf8'));
 const fixture=JSON.parse(await readFile(join(dataDir,'cuaderno-R16-prueba.json'),'utf8'));
 expect(old.texts).toHaveLength(401);
 const baseline=structuredClone(old);
 const usedId=fixture.placements[0].source.sourceId;
 const personal=old.texts.filter(t=>t.bankProvenance==='personal'&&t.id!==usedId);
 const modified=personal[0],withdrawn=personal[1];
 const models=old.texts.filter(t=>['pau.national.seed.extremadura-2027-modelo.texto',
  'pau.national.seed.extremadura-2025-ordinaria.texto','pau.national.seed.extremadura-2026-ordinaria.texto'].includes(t.id));
 expect(models).toHaveLength(3);
 modified.title+=' · modificación docente de prueba';
 old.texts=old.texts.filter(t=>t.id!==withdrawn.id);
 old.notebooks.push({id:'historic.book',title:'Histórico',textIds:[modified.id,...models.map(model=>model.id)]});
 await page.goto(root+'acceptance-blank');
 const saved=await page.evaluate(async({modules,old,baseline,fixture,legacyHash})=>{
  const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
  const repo=new WorkspaceRepository(),current=await repo.loadCorpus();
  await repo.saveCorpus(old,current.revision,{previous:undefined,journal:{active:true,provenanceSchema:1,releaseSha256:legacyHash,retained:0,conflicts:[],classified:[],additions:baseline.texts,tags:baseline.tags}});
  const edition=await repo.commitEdition(fixture.id,0,{command:'create',targetId:fixture.id,timestamp:fixture.createdAt},()=>fixture);
  return {corpus:(await repo.loadCorpus()).corpus,edition:edition.edition};
 },{modules,old,baseline,fixture,legacyHash});
 // The old curricular snapshot must not be revalidated against R29. The
 // authenticated historical archive is staged via the actual file picker.
 await page.goto(root);await admin(page);
 await chooseFile(page,'Importar auditoría histórica',join(dataDir,'auditoria-historica-R16.json'));
 await expect(frameOf(page).getByText(/Auditoría histórica disponible localmente/)).toBeVisible();
 await page.reload();await waitBank(page,955,expected);
 let result=await readStored(page);
 expect(result.corpus.texts.slice(0,saved.corpus.texts.length)).toEqual(saved.corpus.texts);
 expect(result.corpus.notebooks).toEqual(saved.corpus.notebooks);
 expect(result.corpus.texts.some(t=>t.id===withdrawn.id)).toBe(false);
 expect(result.snapshot.editions[0].edition).toEqual(saved.edition);
 expect(result.journal.provenanceSchema).toBe(2);
 if(scope==='public-pau'){
  await admin(page);await chooseFile(page,'Importar auditoría privada R29',bankFile);await waitBank(page,955,956);
  result=await readStored(page);expect(result.corpus.texts.some(t=>t.id===withdrawn.id)).toBe(false);expect(result.snapshot.editions[0].edition).toEqual(saved.edition);
 }
 await page.reload();await waitBank(page,955,956);
 const reread=await readStored(page);expect(reread.corpus).toEqual(result.corpus);expect(reread.snapshot.editions).toEqual(result.snapshot.editions);
});
test('Recursos offline: service worker real, descarga, desconexión y reapertura',async({page,context,request})=>{
 await page.goto(root);await waitBank(page,expected);
 const summary=await page.evaluate(async root=>{
  const {requestOfflinePreparation}=await import(root+'pwa.js');
  const reg=await navigator.serviceWorker.ready;
  return requestOfflinePreparation(reg,navigator.serviceWorker.ready,180000);
 },root);
 expect(summary.ok).toBe(true);
 await page.reload();await waitBank(page,expected);
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
 await context.unrouteAll();
 expect((await request.post('/acceptance-offline')).ok()).toBe(true);
 try{
  await expect(request.get(root,{maxRetries:0})).rejects.toThrow();
  await page.reload();
  await waitBank(page,expected);
  await openWizard(page);
 }finally{await request.post('/acceptance-online');}
});
