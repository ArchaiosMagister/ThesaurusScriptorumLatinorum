import { openBankManagement, useSinglePanel, openShellSettings } from './scrinium-ui.mjs';
import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {isolateAnalysis} from './isolated-analysis.mjs';
const root='/ThesaurusScriptorumLatinorum/';
const modules=root+'modulos/cuaderno-integrado/';
const scope=process.env.SCRINIUM_ACCEPTANCE_SCOPE ?? 'synthetic';
const teaching=scope==='teaching';
const source=teaching?JSON.parse(await readFile(new URL('../data/pau/bank.json',import.meta.url),'utf8')):null;
const expected=teaching?source.exchange.bank.payload.corpus.texts.length:{synthetic:3,local:956,'public-pau':814,'r30-public':1219,'r30-editorial':1219}[scope];
const r30 = teaching || scope === 'r30-public' || scope === 'r30-editorial';
const aliasCount=teaching?source.commonOptions.length:25;
if(!expected)throw Error('Alcance de aceptación inválido');
test.beforeEach(({context})=>isolateAnalysis(context));
const frameOf=page=>page.frameLocator('#panel-cuaderno iframe');
async function clickAndReload(page, selector) {
 await Promise.all([
   page.waitForEvent('framenavigated', frame => frame === page.mainFrame()),
   page.locator(selector).click()
 ]);
}
async function mockDropbox(context, envelope) {
 const calls = [];
 await context.exposeBinding('acceptanceDropbox', (_, url, header) => {
   const route = new URL(url).pathname;
   if (route === '/2/files/download' && header && JSON.parse(header).path === '/thesaurus-withdrawals-v1.json') {
     calls.push('registro de bajas');
     return { status: 409, json: {error:{path:{'.tag':'not_found'}}} };
   }
   calls.push(route);
   if (route === '/oauth2/token') return { status: 200, json: { access_token: 'fixture-token', expires_in: 3600 } };
   if (route === '/2/files/download') return envelope
     ? { status: 200, headers: { 'Dropbox-API-Result': JSON.stringify({rev:'fixture-revision'}) }, json: envelope }
     : { status: 409, json: {error:{'.tag':'path',path:{'.tag':'not_found'}}} };
   return { status: 500, json: {} };
 });
 await context.addInitScript(() => {
   if (window.top !== window) return;
   localStorage.setItem('atl-v1:dropbox:connection', JSON.stringify({
     id:'acceptance-test', account:'fixture-account', appKey:'fixture-app', refresh:'fixture-refresh'
   }));
   localStorage.setItem('atl-v1:dropbox:auto', 'false');
   const request = window.fetch.bind(window);
   window.fetch = async (url, options) => {
     if (typeof url !== 'string' || !/^https:\/\/(?:api|content)\.dropboxapi\.com\//.test(url)) return request(url, options);
     const { status, headers, json } = await window.acceptanceDropbox(url, new Headers(options.headers).get('Dropbox-API-Arg'));
     return new Response(JSON.stringify(json), { status, headers });
   };
 });
 return calls;
}
async function state(frame){
 return frame.locator('html').evaluate(async(_,modules)=>{
   const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
   const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
   const {data, commonOptions}=await loadRatifiedRelease();
   const repo=new WorkspaceRepository();
   const {corpus}=await repo.loadCorpus();
   const journal=await repo.readRatifiedSeed();
   const texts=corpus.texts.filter(t=>t.selectividad?.model!=='Modelo orientativo');
   return {count:texts.length,pau:texts.filter(t=>t.bankProvenance==='selectividad').length,
     active:journal?.active===true,certified:data.productionCertified,scope:data.r30Scope ?? data.r29Scope,
     journalSchema:journal?.provenanceSchema, aliases: commonOptions?.length, teachingBank:data.teachingBank===true, journalTeachingBank:journal?.teachingBank===true, states:data.totals,
     targets:data.targets.length,concepts:data.concepts.size,
     modelInData:[...data.texts.values()].some(t=>t.selectividad?.model==='Modelo orientativo'),
     veto:[...data.annotations.values()].filter(a=>a.profile.precautionaryBlockers?.length).every(a=>data.placements.get(a.id).every(p=>p.status==='bloqueado'))};
 },modules);
}
test('la candidata incorpora el banco y conserva las acciones inmutables PAU',async({page})=>{
 await page.goto(root);
  await useSinglePanel(page);
 const frame=frameOf(page),bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(expected);
 const actual=await state(frame);
 expect(actual).toMatchObject({count:expected,pau:scope==='synthetic'?3:r30?expected:814,active:true,certified:scope==='synthetic'||scope==='r30-public',concepts:teaching?89:87,targets:57,modelInData:false,veto:true});
 if(scope!=='synthetic')expect(actual.scope).toBe(r30?'public-pau':scope);
 if(r30) expect(actual).toMatchObject({journalSchema:3,aliases:aliasCount});
 if(teaching) {
   expect(actual.teachingBank).toBe(true);
   expect(actual.states.no_auditado).toBe(0);
   expect(actual.states.indeterminado).toBe(0);
 }
 const cards=bank.locator('.atl-bank-card');
 if(teaching) await expect(bank.locator('.cuaderno-bank-result-count')).toContainText('1157');
 else if(r30) await expect(bank.locator('.cuaderno-bank-result-count')).toContainText(String(
   new Set(await frame.locator('html').evaluate(async (_, modules) => {
     const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
     return (await loadRatifiedRelease()).seed.texts.map(text=>text.latin.normalize('NFC').replace(/\s+/gu,' ').trim());
   }, modules)).size));
 await expect(cards.first()).toBeVisible();
 await cards.first().click();
 const reader=frame.locator('.modal .atl-bank-reader');
 await expect(reader).toBeVisible();
 for(const name of ['Editar ficha','Etiquetar','Quitar del banco'])
   await expect(reader.getByRole('button',{name,exact:true})).toHaveCount(0);
 await expect(reader.getByRole('button',{name:'Usar como examen'})).toBeVisible();
 await expect(reader.getByRole('button',{name:'Usar para cuaderno'})).toBeVisible();
 await frame.getByRole('button',{name:'Volver al listado'}).click();
 const done=bank.getByRole('checkbox',{name:/^Hecho:/}).first();
 const progressName=await done.getAttribute('aria-label');
 expect(progressName).toBeTruthy();
 await done.check();
 await expect(done).toBeChecked();
 await expect(done).toBeEnabled();
 await page.reload();
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 await expect(bank.getByRole('checkbox',{name:progressName,exact:true})).toBeChecked();
 expect((await state(frame)).count).toBe(expected);
});
test('el creador trimestral abre con el banco incorporado',async({page})=>{
 test.setTimeout(180000);
 await page.goto(root);
 const frame=frameOf(page);
 await page.getByRole('tab',{name:'Cuadernos'}).click();
 const entry = frame.getByRole('button',{name:'Crear cuaderno por trimestres',exact:true});
 if (teaching) await entry.evaluate(button => {
   localStorage.setItem('atl-v1:programacion:12345678-1234-1234-1234-123456789abc',
     JSON.stringify({revision:1,program:{title:'Programación anterior',version:99}}));
   button.click();
   button.click();
 });
 else await entry.click();
 const panel=frame.locator('.quarterly-dialog');
 await expect(panel.getByRole('heading',{name:'Configuración'})).toBeVisible({timeout:90000});
 expect((await state(frame)).count).toBe(expected);
 if (teaching) {
   await panel.getByText('Programaciones guardadas incompatibles (1)').click();
   await expect(panel.getByText(/Programación anterior/)).toBeVisible();
   await panel.getByLabel('Periodo', {exact:true}).selectOption('1');
   await panel.getByText('Preferencias de selección', {exact:true}).click();
   await expect(panel.getByLabel(/Excluir textos reservados para examen/)).toBeChecked();
   await panel.getByLabel(/Excluir textos reservados para examen/).uncheck();
   await panel.getByLabel('Variar los autores').check();
   await panel.getByLabel('Preferir textos sin uso registrado').check();
   await panel.getByLabel('Equilibrar extensión y riqueza gramatical').check();
   await panel.getByLabel('Dificultad progresiva').check();
   await panel.getByRole('button', {name:'Siguiente', exact:true}).click();
   // The wizard has separate bounded storage and solver phases. Wait for
   // the actual result rather than expiring during a legitimate calculation.
   // An error is still a failure, never an acceptable alternative result.
   await expect.poll(async()=>{
     if(await panel.locator('.quarterly-selected').count()) return 'selección';
     const status=await panel.locator('.quarterly-status').textContent();
     if(status && /No se pudo|ha excedido|incompleta|inválida|no pudo demostrar/i.test(status))
       throw Error(status);
     return status ?? '';
   },{timeout:115000,message:'El creador trimestral debe devolver textos válidos'}).toBe('selección');
   await expect(panel.locator('.quarterly-selected').first()).toBeVisible();
   await expect(panel).toHaveCount(1);
 }
});
test('migración real desde R16 conserva las fichas y cuadernos históricos',async({page,context})=>{
 test.skip(scope!=='local'||!process.env.SCRINIUM_ACCEPTANCE_R16_SEED,'Requiere la semilla privada R16 verificada');
 const old=JSON.parse(await readFile(process.env.SCRINIUM_ACCEPTANCE_R16_SEED,'utf8'));
 expect(old.texts).toHaveLength(401);
 const source=old.texts.find(t=>t.bankProvenance==='personal'),model=old.texts.find(t=>t.selectividad?.model==='Modelo orientativo');
 const prior=structuredClone(old);
 source.title+=' · modificación local';
 old.notebooks.push({id:'historic.book',title:'Histórico',textIds:[source.id,model.id]});
 await context.route('**/acceptance-blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
 await page.goto(root+'acceptance-blank');
 await page.evaluate(async({modules,old,prior})=>{
   const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
   const repo=new WorkspaceRepository();
   const current=await repo.loadCorpus();
   await repo.saveCorpus(old,current.revision,{previous:undefined,journal:{active:true,provenanceSchema:1,
     releaseSha256:'59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe',
     retained:0,conflicts:[],classified:[],additions:prior.texts,tags:prior.tags}});
 },{modules,old,prior});
 await page.goto(root);
 const frame=frameOf(page);
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(956);
 const stored=await frame.locator('html').evaluate(async(_,modules)=>{
  const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
  const repo=new WorkspaceRepository();
  return {corpus:(await repo.loadCorpus()).corpus,journal:await repo.readRatifiedSeed()};
 },modules);
 expect(stored.corpus.texts.slice(0,401)).toEqual(old.texts);
 expect(stored.corpus.notebooks).toEqual(old.notebooks);
 expect(stored.journal.provenanceSchema).toBe(2);
 expect(stored.journal.active).toBe(true);
});

test('migración IndexedDB: conserva edición local, modelo histórico y diario tras recargar',async({page,context})=>{
 test.skip(scope!=='synthetic','Prueba de transacción independiente del banco real');
 await context.route('**/acceptance-blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
 await page.goto(root+'acceptance-blank');
 const old=await page.evaluate(async modules=>{
   const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
   const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
   const {seed}=await loadRatifiedRelease();
   const first=seed.texts[0];
   const personal={...first,id:'fixture.personal',title:'Edición local intacta',latin:'Roma est.',tagIds:[],bankProvenance:'personal'};
   delete personal.selectividad;
   const model={...first,id:'fixture.model',title:'Modelo histórico',selectividad:{...first.selectividad,model:'Modelo orientativo'}};
   const corpus={...seed,texts:[first,personal,model],notebooks:[{id:'historic.book',title:'Histórico',textIds:[first.id,personal.id,model.id]}]};
   const repo=new WorkspaceRepository(),current=await repo.loadCorpus();
   await repo.saveCorpus(corpus,current.revision,{previous:undefined,journal:{active:true,provenanceSchema:1,
     releaseSha256:'a'.repeat(64),retained:0,conflicts:[],classified:[],additions:[first,model],tags:seed.tags}});
   return (await repo.loadCorpus()).corpus;
 },modules);
 await page.goto(root);
 const frame=frameOf(page);
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(4);
 const read=()=>frame.locator('html').evaluate(async(_,modules)=>{
   const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
   const repo=new WorkspaceRepository();
   return {corpus:(await repo.loadCorpus()).corpus,journal:await repo.readRatifiedSeed()};
 },modules);
 const result=await read();
 expect(result.corpus.texts.slice(0,3)).toEqual(old.texts);
 expect(result.corpus.notebooks).toEqual(old.notebooks);
 expect(result.corpus.texts).toHaveLength(5);
 expect(result.journal.releaseSha256).not.toBe('a'.repeat(64));
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 await expect(bank.locator('.atl-bank-card')).toHaveCount(3);
 await expect(bank.getByText('Modelo histórico',{exact:true})).toHaveCount(0);
 await page.reload();
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}}).toBe(4);
 expect(await read()).toEqual(result);
});

test('la PWA pública importa R29 privado sin petición de red y lo recupera tras recargar',async({page})=>{
 test.skip(scope!=='public-pau'||!process.env.SCRINIUM_ACCEPTANCE_PRIVATE_JSON,'Requiere el JSON privado R29 fuera del repositorio');
 const outbound=[];
 page.on('request',req=>{if(req.url().includes('local-audit-'))outbound.push(req.url());});
 await page.goto(root);
 const frame=frameOf(page),bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(814);
 await bank.getByRole('button',{name:'Importación y administración'}).click();
 const chooser=page.waitForEvent('filechooser');
 await bank.getByRole('button',{name:'Importar auditoría privada R29'}).click();
 await (await chooser).setFiles(process.env.SCRINIUM_ACCEPTANCE_PRIVATE_JSON);
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(956);
 expect((await state(frame)).scope).toBe('local');
 expect((await state(frame)).certified).toBe(false);
 await page.reload();
 await expect.poll(async()=>{try{return (await state(frame)).count}catch{return 0}},{timeout:90000}).toBe(956);
 expect(outbound).toEqual([]);
});

test('actualizar R30 al banco docente conserva el espacio local sin importar auditorías',async({page,context})=>{
 test.skip(!teaching,'Requiere la fuente docente versionada');
 await context.route('**/acceptance-blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
 const oldAuditRequests=[];
 page.on('request',req=>{if(req.url().includes('local-audit-'))oldAuditRequests.push(req.url());});
 await page.goto(root+'acceptance-blank');
 const old=await page.evaluate(async modules=>{
   const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
   const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
   const {seed,data}=await loadRatifiedRelease();
   const recovered=seed.texts.find(t=>data.annotations.get(t.id)?.profile?.reviewBasis==='lectura_contextual_docente'&&t.tagIds.length);
   if(!recovered)throw Error('Falta una ficha con etiquetas recuperadas');
   const priorRows=seed.texts.map(t=>t.id===recovered.id?{...t,tagIds:[]}:t);
   const personal={id:'fixture.personal.teaching',title:'Texto personal anterior',latin:'Roma est.',source:{author:null,work:null,reference:null},
     tagIds:[],origin:{kind:'own'},bankProvenance:'personal',createdAt:'2026-11-29T00:00:00.000Z',updatedAt:'2026-11-29T00:00:00.000Z',literaryForm:'prose'};
   const notebooks=[{id:'historic.teaching',title:'Cuaderno conservado',textIds:[personal.id,recovered.id]}];
   const repo=new WorkspaceRepository(),current=await repo.loadCorpus();
   const ids=seed.texts.map(t=>t.id);
   await repo.saveCorpus({...seed,texts:[...priorRows,personal],notebooks},current.revision,{previous:undefined,
     journal:{active:true,provenanceSchema:3,releaseSha256:'c7c1faefde60d3ac273c476ffbaa529289ca75ec45c79c956ce8df704b3bff2b',
       seedIds:ids,factoryPauIds:ids,retained:ids.length,conflicts:[],classified:[],additions:[],tags:seed.tags}});
   const before=(await repo.loadCorpus()).corpus;
   return {personal:before.texts.find(t=>t.id===personal.id),notebooks:before.notebooks,recoveredId:recovered.id,canonicalTags:recovered.tagIds};
 },modules);
 await page.goto(root);
 const frame=frameOf(page);
 await expect.poll(async()=>{try{const current=await state(frame);return current.journalTeachingBank?current.count:0}catch{return 0}},{timeout:90000}).toBe(expected+1);
 const result=await frame.locator('html').evaluate(async(_,args)=>{
   const {WorkspaceRepository}=await import(args.modules+'storage/workspace-repository.js');
   const {loadRatifiedRelease}=await import(args.modules+'ui/ratified-install.js');
   const {projectAuditedTags}=await import(args.modules+'ui/ratified-bank.js');
   const repo=new WorkspaceRepository(),corpus=(await repo.loadCorpus()).corpus;
   const release=await loadRatifiedRelease();
   const stored=corpus.texts.find(t=>t.id===args.recoveredId);
   return {personal:corpus.texts.find(t=>t.id==='fixture.personal.teaching'),notebooks:corpus.notebooks,
     tags:projectAuditedTags(stored,release.data.texts.get(stored.id)).tagIds,journal:await repo.readRatifiedSeed(),
     releaseSha256:release.releaseSha256};
 },{modules,recoveredId:old.recoveredId});
 expect(result.personal).toEqual(old.personal);
 expect(result.notebooks).toEqual(old.notebooks);
 expect(result.tags).toEqual(old.canonicalTags);
 expect(result.journal).toMatchObject({active:true,teachingBank:true,releaseSha256:result.releaseSha256,provenanceSchema:3});
 expect(oldAuditRequests).toEqual([]);
});

test('las estadísticas PAU abren los textos de un concepto y de una combinación', async ({page}) => {
 test.skip(!teaching, 'Requiere el banco docente');
 await page.goto(root);
 const frame = frameOf(page);
 const bank = frame.getByRole('region', {name:'Banco de textos propios'});
 await bank.getByRole('button', {name:'Selectividad', exact:true}).click();
 await openBankManagement(bank);
 const statistics = bank.getByRole('button', {name:'Estadísticas gramaticales'});
 await expect(statistics).toBeVisible({timeout:90000});
 await statistics.click();
 const panel = frame.locator('.atl-teacher-history');
 const concepts = panel.locator('details').filter({hasText:'Textos PAU por concepto'});
 await expect(concepts.locator('li')).toHaveCount(89);
 await concepts.locator('summary').click();
 await expect(concepts.getByRole('button',{name:'Comparativo · 244 textos',exact:true})).toBeVisible();
 await expect(concepts.getByRole('button',{name:'Superlativo · 280 textos',exact:true})).toBeVisible();
 await concepts.getByRole('button',{name:'Comparativo · 244 textos',exact:true}).click();
 await expect(frame.locator('.modal .atl-bank-reader')).toBeVisible();
 await frame.getByRole('button', {name:'Volver al listado'}).click();
 await openBankManagement(bank);
 await statistics.click();
 const pairs = panel.locator('details').filter({hasText:'Combinaciones de dos conceptos más frecuentes'});
 await pairs.locator('summary').click();
 await expect(pairs.getByRole('button')).toHaveCount(10);
 await pairs.getByRole('button').first().click();
 await expect(frame.locator('.modal .atl-bank-reader')).toBeVisible();
});


test('Dropbox recupera datos anteriores al nuevo banco docente sin perder su diario ni el cuaderno histórico',async({page,context})=>{
 test.skip(!teaching,'Requiere el banco docente');
 await context.route('**/acceptance-blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
 await page.goto(root);
 const frame=frameOf(page);
 await expect.poll(async()=>{try{return (await state(frame)).journalTeachingBank}catch{return false}},{timeout:90000}).toBe(true);
 await page.goto(root+'acceptance-blank');
 const result=await page.evaluate(async({root})=>{
   const {readSyncData,syncTargetRows,applySyncData,syncFingerprint}=await import(root+'backup-store.js');
   const name='atl-v1:cuaderno-textos-latinos-workspace', key='migration-ratified-v1';
   const before=await readSyncData();
   const local=before.rows[name].corpus[0][1].corpus;
   const journal=before.rows[name].meta.find(([id])=>id===key)[1].value;
   const official=local.texts.find(t=>journal.factoryPauIds.includes(t.id)&&t.tagIds.length);
   if(!official)throw Error('Falta una ficha PAU etiquetada');
   const old=structuredClone(before.data);
   const stores=old.editor[name];
   const earlier=stores.meta.find(([id])=>id===key)[1].value;
   earlier.releaseSha256='a'.repeat(64);
   const corpus=stores.corpus[0][1].corpus;
   // Simulate a verified historical export with a different property order
   // (the catalogue definitions and every tag ID are unchanged).
   corpus.tags=local.tags.map(({id,label,kind,parentId})=>({parentId,kind,label,id}));
   if(JSON.stringify(corpus.tags)===JSON.stringify(local.tags))throw Error('La prueba no reprodujo el orden histórico de las etiquetas.');
   const personal={id:'fixture.dropbox.personal',title:'Texto personal de Dropbox',latin:'Roma est.',
     source:{author:null,work:null,reference:null},tagIds:[],origin:{kind:'own'},bankProvenance:'personal',
     createdAt:'2026-11-29T00:00:00.000Z',updatedAt:'2026-11-29T00:00:00.000Z',literaryForm:'prose'};
   const historical={...official,title:official.title+' (copia anterior)'};
   corpus.texts=corpus.texts.filter(t=>t.id!==official.id);
   corpus.texts.push(personal,historical);
   corpus.notebooks.push({id:'historic.dropbox',title:'Cuaderno de Dropbox',textIds:[personal.id,official.id]});
   const missing=structuredClone(old);
   missing.editor[name].meta=missing.editor[name].meta.filter(([id])=>id!==key);
   const planned=syncTargetRows(old,before.rows);
   const incompatible=structuredClone(old);
   const usedTag=incompatible.editor[name].corpus[0][1].corpus.tags.find(t=>t.id===official.tagIds[0]);
   usedTag.label='Definición realmente distinta';
   let differentTagRefused=false;
   try{syncTargetRows(incompatible,before.rows)}catch(error){differentTagRefused=/etiqueta PAU incompatible|incompatible de etiqueta PAU/.test(error.message)}
   const plannedMissing=syncTargetRows(missing,before.rows);
   const identical=await syncFingerprint(planned)===await syncFingerprint(plannedMissing);
   const historicalR29=structuredClone(old);
   const previous=historicalR29.editor[name].meta.find(([id])=>id===key)[1].value;
   previous.provenanceSchema=2;
   previous.releaseSha256='1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097';
   previous.seedIds=['fixture.r29.retired'];
   previous.retained=0;previous.additions=[];previous.conflicts=[];previous.classified=[];previous.tags=[];
   delete previous.factoryPauIds;delete previous.teachingBank;
   const historicalR16=structuredClone(historicalR29);
   const legacy=historicalR16.editor[name].meta.find(([id])=>id===key)[1].value;
   legacy.provenanceSchema=1;
   legacy.releaseSha256='59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe';
   delete legacy.seedIds;
   const historicCompatible=await syncFingerprint(syncTargetRows(historicalR29,before.rows))===await syncFingerprint(planned) &&
     await syncFingerprint(syncTargetRows(historicalR16,before.rows))===await syncFingerprint(planned);
   const alien=structuredClone(old);
   const unknown=alien.editor[name].meta.find(([id])=>id===key)[1].value;
   unknown.seedIds=['foreign.id'];unknown.factoryPauIds=['foreign.id'];unknown.additions=[];unknown.conflicts=[];unknown.classified=[];unknown.retained=0;
   let refused=false;
   try{syncTargetRows(alien,before.rows)}catch(error){refused=/registro de migración incompatible/.test(error.message)&&/Local:/.test(error.message)&&/Dropbox:/.test(error.message)}
   const unchanged=await syncFingerprint((await readSyncData()).rows)===await syncFingerprint(before.rows);
   await applySyncData(historicalR29,before.rows);
   const after=await readSyncData();
   const saved=after.rows[name].corpus[0][1].corpus;
   const book=saved.notebooks.find(b=>b.id==='historic.dropbox');
   const revision=saved.textRevisions.find(r=>r.id===book.retainedTexts.find(t=>t.textId===official.id).revisionId);
   return {identical,historicCompatible,refused,unchanged,differentTagRefused,
     journal:await syncFingerprint(after.rows[name].meta.find(([id])=>id===key)[1].value)===await syncFingerprint(journal),
     personal:saved.texts.find(t=>t.id===personal.id)?.latin===personal.latin,
     official:await syncFingerprint(saved.texts.find(t=>t.id===official.id))===await syncFingerprint(official),
     historical:await syncFingerprint(revision.text)===await syncFingerprint(historical),
     idempotent:await syncFingerprint(syncTargetRows(old,after.rows))===await syncFingerprint(after.rows)};
 },{root});
 expect(result).toEqual({identical:true,historicCompatible:true,refused:true,unchanged:true,differentTagRefused:true,journal:true,personal:true,official:true,historical:true,idempotent:true});
});

test('Dropbox compara datos docentes de dos instalaciones sin publicar los cambios del diario local', async ({page,context}) => {
 test.skip(!teaching,'Requiere el banco docente');
 await page.goto(root);
 await expect.poll(async () => { try { return (await state(frameOf(page))).journalTeachingBank; } catch { return false; } },
   {timeout:90000}).toBe(true);
 const fixture = await page.evaluate(async root => {
   const { readSyncData, syncFingerprint } = await import(root+'backup-store.js');
   const before = await readSyncData();
   const data = structuredClone(before.data);
   const workspace = data.editor['atl-v1:cuaderno-textos-latinos-workspace'];
   const journal = workspace.meta.find(([key]) => key === 'migration-ratified-v1')[1].value;
   journal.retained = journal.retained ? journal.retained - 1 : 1;
   workspace.corpus[0][1].revision += 2;
   workspace.meta.find(([key]) => key === 'workspace-revision')[1].value += 2;
   return { envelope:{format:'thesaurus-dropbox-v1', data, hash:await syncFingerprint(data)},
     localHash:await syncFingerprint(before.data), storageHash:await syncFingerprint(before.rows) };
 }, root);
 expect(fixture.envelope.hash).not.toBe(fixture.localHash);
 const calls = await mockDropbox(context,fixture.envelope);
 await page.goto(root+'?dropbox-fixture=1#examinator');
 await page.locator('#app-dropbox-sync').click();
 await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.', {timeout:30000});
 expect(calls).toEqual(['/oauth2/token','/2/files/download','registro de bajas']);
 expect(await page.evaluate(async root => {
   const { readSyncData, syncFingerprint } = await import(root+'backup-store.js');
   return syncFingerprint((await readSyncData()).rows);
 }, root)).toBe(fixture.storageHash);
});

test('Dropbox rechaza un cuaderno curricular inválido antes de la primera escritura', async ({page,context}) => {
 test.skip(!teaching,'Requiere el banco docente');
 const calls = await mockDropbox(context,null);
 await page.goto(root+'#examinator');
 await page.evaluate(async modules => {
   const { WorkspaceRepository } = await import(modules+'storage/workspace-repository.js');
   const { createEdition } = await import(modules+'core/edition-factory.js');
   const id = 'fixture.invalid-quarterly';
   const timestamp = '2026-11-29T00:00:00.000Z';
   const edition = createEdition({ id, legacyNotebookId:null, title:'Secuencia dañada', timestamp, placements:[] });
   const repo = new WorkspaceRepository();
   await repo.commitEdition(id,0,{command:'fixture',targetId:id,timestamp}, () => ({
     ...edition, curriculumProgram: JSON.stringify({sequenceVersion:29})
   }));
 }, modules);
 await page.locator('#app-dropbox-sync').click();
 await expect(page.locator('#app-status')).toHaveText('La versión de la secuencia del cuaderno es incompatible.');
 expect(calls).toEqual(['/oauth2/token','/2/files/download','registro de bajas']);
 expect(await page.evaluate(async modules => {
   const { WorkspaceRepository } = await import(modules+'storage/workspace-repository.js');
   return (await new WorkspaceRepository().loadEdition('fixture.invalid-quarterly')).revision;
 }, modules)).toBe(1);
});

test('Dropbox termina una escritura local interrumpida entre registros docentes', async ({page,context}) => {
 test.skip(!teaching,'Requiere el banco docente');
 await context.route('**/acceptance-blank', route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
 await page.goto(root+'acceptance-blank');
 const fixture = await page.evaluate(async root => {
   const {readSyncData,syncTargetRows,syncFingerprint} = await import(root+'backup-store.js');
   const {saveSyncState} = await import(root+'recovery-history.js');
   const first = 'atl-v1:docente:profile:fixture.first', second = 'atl-v1:docente:profile:fixture.second';
   const original = {title:'Ficha personal', favorite:false, note:'Nota anterior'};
   const revised = {...original,note:'Nota guardada'};
   for (const key of [first, second]) localStorage.setItem(key,JSON.stringify(original));
   const before = await readSyncData();
   const data = {...before.data,teacher:[[first,revised],[second,revised]]};
   const after = syncTargetRows(data,before.rows);
   const hashes = async rows => Object.fromEntries(await Promise.all(
     Object.entries(rows).map(async ([name,value])=>[name,await syncFingerprint(value)])));
   const teacherRows = rows => Promise.all(rows.map(async ([key,row])=>[key,await syncFingerprint(row)]));
   const hash = await syncFingerprint(data);
   await saveSyncState('checkpoint-pending:fixture-app:fixture-account',{
     hash,applyLocal:true,revision:'fixture-revision',previousHash:hash,
     before:await hashes(before.rows),after:await hashes(after),
     preferences:{teacher:{before:await teacherRows(before.rows.teacher),after:await teacherRows(after.teacher)}}
   });
   localStorage.setItem(first,JSON.stringify(revised));
   const reviewKey = 'atl-v1:cuaderno-banco-review-v1:revision-durante-recuperacion:' + 'd'.repeat(64);
   const review = { rejected: ['revision-local'], corrected: [], pending: [], version: 1 };
   localStorage.setItem(reviewKey, JSON.stringify(review));
   return {envelope:{format:'thesaurus-dropbox-v1',data,hash},original,revised,first,second,reviewKey,review};
 }, root);
 const calls = await mockDropbox(context,fixture.envelope);
 await page.goto(root+'#examinator');
 expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),fixture.second)).toEqual(fixture.original);
 await clickAndReload(page, '#app-dropbox-sync');
 await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.', {timeout:30000});
 expect(await page.evaluate(async ({root,first,second,reviewKey}) => {
   const {readSyncState} = await import(root+'recovery-history.js');
   return {first:JSON.parse(localStorage.getItem(first)),second:JSON.parse(localStorage.getItem(second)),
     review:JSON.parse(localStorage.getItem(reviewKey)),
     pending:await readSyncState('checkpoint-pending:fixture-app:fixture-account')};
 },{root,first:fixture.first,second:fixture.second,reviewKey:fixture.reviewKey})).toEqual({
   first:fixture.revised,second:fixture.revised,review:fixture.review,pending:null
 });
 expect(calls).toEqual(['/oauth2/token','/2/files/download','registro de bajas']);
});


for (const method of ['sincronización', 'restauración directa', 'importación', 'copia integral']) {
  test('Dropbox actualiza R29 desde Examinator mediante ' + method + ' y conserva sus datos', async ({page,context,hasTouch})=>{
    test.skip(!teaching,'Requiere el banco docente');
    await context.route('**/acceptance-blank', route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'}));
    await page.goto(root+'acceptance-blank');
    const fixture = await page.evaluate(async ({root,modules,method})=>{
      const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
      const {loadRatifiedRelease}=await import(modules+'ui/ratified-install.js');
      const {captureBackup,readSyncData,syncFingerprint,needsTeachingBankForDropbox,migrateTeachingBankForDropbox}=await import(root+'backup-store.js');
      const release=await loadRatifiedRelease();
      const {seed}=release;
      const degree=id=>id.startsWith('gram.ratified.grado.');
      const tags=seed.tags.filter(t=>!degree(t.id));
      const prior=seed.texts.slice(0,814).map(t=>({...t,tagIds:t.tagIds.filter(id=>!degree(id))}));
      const ids=prior.map(t=>t.id);
      const personal={id:'fixture.r29.local',title:'Mi texto personal',latin:'Roma est.',
        source:{author:null,work:null,reference:null},tagIds:[],origin:{kind:'own'},bankProvenance:'personal',
        createdAt:'2026-11-29T00:00:00.000Z',updatedAt:'2026-11-29T00:00:00.000Z',literaryForm:'prose'};
      const notebooks=[{id:'historic.r29.sync',title:'Cuaderno R29',textIds:[personal.id,prior[0].id]}];
      const repo=new WorkspaceRepository(), current=await repo.loadCorpus();
      await repo.saveCorpus({...seed,tags,texts:[...prior,personal],notebooks},current.revision,{previous:undefined,
        journal:{active:true,provenanceSchema:2,releaseSha256:'1957edaaf1ad18564b59d6063b7aed080030e057dbe4f7adef157b01ea408097',
          seedIds:ids,retained:ids.length,conflicts:[],classified:[],additions:[],tags}});
      const name='atl-v1:cuaderno-textos-latinos-workspace', key='migration-ratified-v1';
      const before=await readSyncData();
      const remote=structuredClone(before.data);
      const factory=seed.texts.filter(t=>t.bankProvenance==='selectividad').map(t=>t.id);
      remote.editor[name].meta.find(([id])=>id===key)[1].value={
        active:true,provenanceSchema:3,teachingBank:true,releaseSha256:release.releaseSha256,
        seedIds:factory,factoryPauIds:factory,retained:factory.length,conflicts:[],classified:[],additions:[],tags:seed.tags};
      const remoteOnly={...personal,id:'fixture.r29.remote',title:'Mi texto de Dropbox',latin:'Roma magna est.'};
      remote.editor[name].corpus[0][1].corpus={...seed,tags,texts:[prior[0],personal,remoteOnly],notebooks};
      const incompatible=structuredClone(remote);
      incompatible.editor[name].meta.find(([id])=>id===key)[1].value.releaseSha256='f'.repeat(64);
      if(!needsTeachingBankForDropbox(remote,before.rows))throw Error('La precondición histórica no se reconoció.');
      let rejected=false;
      try{await migrateTeachingBankForDropbox(incompatible,before.rows)}catch(error){rejected=/banco docente distinto/.test(error.message)}
      if(!rejected||await syncFingerprint((await readSyncData()).rows)!==await syncFingerprint(before.rows))
        throw Error('Se aceptó un banco ajeno o se modificó el almacenamiento antes de verificarlo.');
      localStorage.setItem('atl-v1:dropbox:connection',JSON.stringify({id:'migration-fixture',account:'fixture-account',appKey:'fixture-app',refresh:'fixture-refresh'}));
      localStorage.setItem('atl-v1:dropbox:auto','false');
      const envelope = {format:'thesaurus-dropbox-v1',data:remote,hash:await syncFingerprint(remote)};
      let full, localProgram;
      if (method === 'copia integral') {
        const original = await captureBackup({track:false});
        const payload = {...original.payload, databases:{...original.payload.databases,...remote.editor}};
        const signed = {exportedAt:original.exportedAt, ancestors:[], contentHash:await syncFingerprint(payload), payload, teacherRecords:true};
        const sha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(signed)));
        const sha256 = Array.from(new Uint8Array(sha), byte => byte.toString(16).padStart(2,'0')).join('');
        full = {format:original.format, version:original.version, ...signed, sha256};
        const {defaultQuarterlyProgram} = await import(modules+'ui/quarterly-program.js');
        localProgram = ['atl-v1:programacion:12345678-1234-1234-1234-123456789abc',
          JSON.stringify({revision:1, program:defaultQuarterlyProgram(release.data)})];
        localStorage.setItem(...localProgram);
      }
      return {envelope,full,localProgram,personal,remoteOnly,notebooks,digest:release.releaseSha256};
    },{root,modules,method});
    const calls = await mockDropbox(context, fixture.envelope);
    const direct = method === 'restauración directa';
    const online = direct || method === 'sincronización';
    const openDropbox = async () => {
      await openShellSettings(page);
      await page.locator('#app-backup').click();
      await page.locator('#app-dropbox').click();
    };
    const inspectCopy = async () => {
      await openShellSettings(page);
      await page.locator('#app-backup').click();
      await expect(page.locator('#backup-exact')).toBeHidden();
      await expect(page.locator('#backup-exact')).toBeDisabled();
      // Hold the real file read so this assertion covers the transient
      // verification state, not just the initial appearance of the dialog.
      if (method === 'copia integral') await page.evaluate(() => {
        const previous = Object.getOwnPropertyDescriptor(File.prototype, 'text');
        const original = File.prototype.text;
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        window.scriniumBackupReadHeld = false;
        window.scriniumReleaseBackupRead = () => {
          if (previous) Object.defineProperty(File.prototype, 'text', previous);
          else delete File.prototype.text;
          delete window.scriniumReleaseBackupRead;
          delete window.scriniumBackupReadHeld;
          release();
        };
        Object.defineProperty(File.prototype, 'text', {
          configurable: true, writable: true,
          async value(...args) {
            window.scriniumBackupReadHeld = true;
            await gate;
            return original.apply(this, args);
          }
        });
      });
      try {
        await page.locator('#backup-file').setInputFiles({
          name:'copia.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(fixture.full ?? fixture.envelope))
        });
        if (method === 'copia integral') {
          await expect.poll(() => page.evaluate(() => window.scriniumBackupReadHeld)).toBe(true);
          await expect(page.locator('#backup-preview')).toHaveText('Verificando la copia…');
          await expect(page.locator('#backup-exact')).toBeHidden();
          await expect(page.locator('#backup-exact')).toBeDisabled();
          await expect(page.locator('#backup-restore')).toBeDisabled();
          await expect(page.locator('#backup-file')).toBeDisabled();
        }
      } finally {
        if (method === 'copia integral') await page.evaluate(() => window.scriniumReleaseBackupRead?.());
      }
    };
    const confirmations = [];
    let cancelReplacement = false;
    page.on('dialog', async dialog => {
      confirmations.push({type:dialog.type(), message:dialog.message()});
      if (cancelReplacement) {
        cancelReplacement = false;
        await dialog.dismiss();
      } else await dialog.accept();
    });
    await page.goto(root+'#examinator');
    await expect(page.locator('#app-dropbox-sync')).toBeEnabled();
    const schema=async()=>page.evaluate(async modules=>{
      const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
      return (await new WorkspaceRepository().readRatifiedSeed())?.provenanceSchema;
    },modules);
    expect(await schema()).toBe(2);
    if (method === 'sincronización') await clickAndReload(page, '#app-dropbox-sync');
    else if (direct) {
      await openDropbox();
      await clickAndReload(page, '#dropbox-restore-remote');
    } else {
      await inspectCopy();
      await page.getByRole('button', { name: 'Actualizar banco docente', exact: true }).waitFor();
      await expect(page.locator('#backup-preview')).toContainText('Actualiza primero el banco docente');
      await expect(page.locator('#backup-restore')).toHaveText('Actualizar banco docente');
      await expect(page.locator('#backup-exact')).toBeHidden();
      await expect(page.locator('#backup-exact')).toBeDisabled();
      await clickAndReload(page, '#backup-restore');
    }
    await expect.poll(async()=>{try{return await schema()}catch{return null}},{timeout:90000}).toBe(3);
    const migrationMessage = {
      'sincronización':'Pulsa «Sincronizar ahora» de nuevo.',
      'restauración directa':'Vuelve a pulsar «Sustituir este dispositivo por Dropbox».'
    };
    await expect(page.locator('#app-status')).toContainText('Banco docente actualizado. ' +
      (migrationMessage[method] ?? 'Vuelve a abrir la copia'),{timeout:30000});
    expect(calls).toEqual(online ? ['/oauth2/token','/2/files/download'] : []);
    const result=await page.evaluate(async ({root,modules,fixture})=>{
      const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
      const {readSyncData,syncTargetRows,needsTeachingBankForDropbox,syncFingerprint}=await import(root+'backup-store.js');
      const {listRecoveryCopies}=await import(root+'recovery-history.js');
      const repo=new WorkspaceRepository(), journal=await repo.readRatifiedSeed();
      const {corpus}=await repo.loadCorpus();
      const before=await readSyncData();
      const planned=syncTargetRows(fixture.envelope.data,before.rows);
      const name='atl-v1:cuaderno-textos-latinos-workspace';
      return {journal:{active:journal.active,teachingBank:journal.teachingBank,digest:journal.releaseSha256},
        count:corpus.texts.length,personal:corpus.texts.find(t=>t.id===fixture.personal.id),notebooks:corpus.notebooks,
        canRestore:planned[name].corpus[0][1].corpus.texts.some(t=>t.id===fixture.personal.id),
        noSecondMigration:!needsTeachingBankForDropbox(fixture.envelope.data,before.rows),
        protected:(await listRecoveryCopies()).some(copy=>copy.reason==='Antes de actualizar el banco ratificado'),
        unchanged:await syncFingerprint((await readSyncData()).rows)===await syncFingerprint(before.rows)};
    },{root,modules,fixture});
    expect(result).toEqual({journal:{active:true,teachingBank:true,digest:fixture.digest},count:expected+1,
      personal:fixture.personal,notebooks:fixture.notebooks,canRestore:true,noSecondMigration:true,protected:true,unchanged:true});
    if (direct) {
      await openDropbox();
      await clickAndReload(page, '#dropbox-restore-remote');
      await expect(page.locator('#app-status')).toHaveText('Sincronización con Dropbox completada.', {timeout:30000});
      expect(calls.filter(route=>route==='/2/files/download')).toHaveLength(3);
      expect(calls).not.toContain('/2/files/upload');
    }
    if (!online) {
      await inspectCopy();
      if (method === 'copia integral') {
        const exact = page.locator('#backup-exact');
        const apply = page.locator('#backup-restore');
        const preview = page.locator('#backup-preview');
        // Wait for the verified plan, not for an accidentally visible label.
        await exact.waitFor();
        await expect(exact).toBeEnabled();
        await expect(exact).not.toBeChecked();
        await expect(page.locator('#backup-file')).toBeEnabled();
        const regularDisabled = await apply.isDisabled();
        const regularPreview = await preview.textContent();
        if (hasTouch) await exact.tap();
        else await exact.check();
        await expect(exact).toBeChecked();
        await expect(apply).toHaveText('Sustituir espacio local');
        await expect(apply).toBeEnabled();
        await expect(preview).toContainText('Se guardará una copia de recuperación');
        // Reversible choice: removing the check restores the regular preview,
        // including its original enabled/disabled state, without writing data.
        if (hasTouch) await exact.tap();
        else await exact.uncheck();
        await expect(exact).not.toBeChecked();
        await expect(apply).toHaveText('Recuperar copia');
        if (regularDisabled) await expect(apply).toBeDisabled();
        else await expect(apply).toBeEnabled();
        await expect(preview).toHaveText(regularPreview);
        if (hasTouch) await exact.tap();
        else await exact.check();
        await expect(exact).toBeChecked();
        await expect(apply).toHaveText('Sustituir espacio local');
        await expect(apply).toBeEnabled();
        // Cancel the destructive action once. The native confirmation is a
        // required safety gate, not an incidental dialog accepted by the test.
        cancelReplacement = true;
        await apply.click();
        expect(confirmations.at(-1)).toEqual({type:'confirm',message:'¿Sustituir el espacio local por esta copia integral? Se guardará primero una copia de recuperación.'});
        await expect(exact).toBeChecked();
        await expect(apply).toBeEnabled();
        expect(await page.evaluate(async ({modules,id})=>{
          const {WorkspaceRepository}=await import(modules+'storage/workspace-repository.js');
          return (await new WorkspaceRepository().loadCorpus()).corpus.texts.some(t=>t.id===id);
        },{modules,id:fixture.remoteOnly.id})).toBe(false);
      } else await expect(page.locator('#backup-restore')).toHaveText('Recuperar copia de Dropbox');
      await clickAndReload(page, '#backup-restore');
      if (method === 'copia integral') {
        expect(confirmations.at(-1)).toEqual({type:'confirm',message:'¿Sustituir el espacio local por esta copia integral? Se guardará primero una copia de recuperación.'});
      }
      await expect(page.locator('#app-status')).toHaveText(method === 'copia integral'
        ? 'Copia recuperada y verificada.' : 'Copia de Dropbox recuperada en este dispositivo.');
      expect(await page.evaluate(async ({modules, id}) => {
        const { WorkspaceRepository } = await import(modules+'storage/workspace-repository.js');
        return (await new WorkspaceRepository().loadCorpus()).corpus.texts.find(text => text.id === id);
      }, {modules, id:fixture.remoteOnly.id})).toEqual(fixture.remoteOnly);
      if (fixture.localProgram) {
        const [key, value] = fixture.localProgram;
        expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(value);
      }
      expect(calls).toEqual([]);
    }
  });
}
