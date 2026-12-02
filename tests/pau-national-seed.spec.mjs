import { expect, test } from '@playwright/test';
import { isolateAnalysis } from './isolated-analysis.mjs';

test.beforeEach(async ({context}) => isolateAnalysis(context));

test('el banco inicial reúne las 17 comunidades y conserva metadatos y etiquetas y restaura bajas del catálogo oficial', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', {name:'Banco de textos propios'});
  const search = bank.getByRole('searchbox', {name:/Buscar/}).first();
  await search.fill('Escaramuzas entre César y Ariovisto');
  const card = bank.locator('.atl-bank-card').filter({hasText:'Escaramuzas entre César y Ariovisto'});
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('2026 · Ordinaria · Examen oficial · Opción B · Navarra');
  await expect(card).toContainText(/\/[5]/u);
  await card.click();
  await expect(frame.locator('.modal').last().getByRole('link', {name:'Consultar el examen original'})).toBeVisible();
  await expect(frame.locator('.modal').last().getByRole('button', {name:'Editar ficha',exact:true})).toBeHidden();
  await frame.locator('.modal').last().getByRole('button', {name:'Volver al listado',exact:true}).click();

  const report = await frame.locator('html').evaluate(async () => {
    const {IndexedDbCorpusRepository} = await import('../storage/indexeddb-corpus-repository.js');
    const {allGrammarTags} = await import('../core/grammar-tags.js');
    const {isPristineSeed} = await import('../ui/atl-pau-cv-seed.js');
    const {isPristinePauFactory} = await import('../ui/pau-national-seed.js');
    const {default:signatures} = await import('../ui/atl-pau-national-signatures.js');
    const repo = new IndexedDbCorpusRepository();
    const {corpus,revision} = await repo.load();
    const factory = isPristinePauFactory(corpus, signatures, isPristineSeed, allGrammarTags(corpus));
    const removed = corpus.texts.find(text => text.id === 'pau.national.seed.navarra-2026-ordinaria.b');
    const texts = corpus.texts.filter(text => text.id !== removed.id);
    const edited = {...corpus,texts};
    const modified = isPristinePauFactory(edited, signatures, isPristineSeed, allGrammarTags(edited));
    await repo.save(edited,revision);
    return {factory,modified,finalUt:removed.tagIds.includes('gram.ut.final'),regions:new Set(corpus.texts.map(text => text.selectividad?.community)).size};
  });
  expect(report).toEqual({factory:true,modified:false,finalUt:true,regions:17});
  await page.reload();
  await search.fill('Escaramuzas entre César y Ariovisto');
  await expect(card).toHaveCount(1);
});

test('Examinator encuentra el catálogo al abrirse directamente', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  await frame.getByRole('button', {name:'Banco de textos…',exact:true}).click();
  await frame.getByRole('searchbox', {name:'Buscar en el banco de textos'}).fill('La caída de Troya');
  const passage = frame.getByRole('button', {name:/La caída de Troya.*La Rioja/u});
  await expect(passage).toHaveCount(1);
  await passage.click();
  await expect.poll(() => frame.locator('html').evaluate(() => window.M.S.texto)).toMatch(/Troia seu Ilium/u);
});

test('la ficha PAU abre Examinator directamente sin mutar el original', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', {name:'Banco de textos propios'});
  await bank.getByRole('searchbox', {name:/Buscar/}).first().fill('Escaramuzas entre César y Ariovisto');
  await bank.locator('.atl-bank-card').filter({hasText:'Escaramuzas entre César y Ariovisto'}).click();
  const reader = frame.locator('.modal').last();
  const original = await reader.locator('.atl-reader-latin').textContent();
  await reader.getByRole('button', {name:'Usar como examen',exact:true}).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await expect.poll(() => exam.locator('html').evaluate(() => window.M?.S?.texto)).not.toBe('');
  await expect.poll(() => exam.locator('html').evaluate(() => window.M?.S?.atlBankSource?.id)).toBe('pau.national.seed.navarra-2026-ordinaria.b');
  await page.getByRole('tab', {name:'Banco de textos'}).click();
  await bank.locator('.atl-bank-card').filter({hasText:'Escaramuzas entre César y Ariovisto'}).click();
  await expect(frame.locator('.modal').last().locator('.atl-reader-latin')).toHaveText(original);
});


test('la separación PAU migra los dos repositorios v1 sin alterar la vista lógica',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const result=await page.evaluate(async()=>{
    const {IndexedDbCorpusRepository}=await import('./modulos/cuaderno-integrado/storage/indexeddb-corpus-repository.js');
    const {WorkspaceRepository}=await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
    const {validateCorpus}=await import('./modulos/cuaderno-integrado/core/validation.js');
    const {PAU_STORE,pauTransaction,pauObjectStore}=await import('./pau-storage.js');
    const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const completed=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    const date='2026-01-01T00:00:00.000Z';
    const base={title:'Texto',latin:'Roma est.',source:{author:null,work:null,reference:null},tagIds:[],createdAt:date,updatedAt:date};
    const corpus=validateCorpus({schemaVersion:1,texts:[{...base,id:'doc.a'},
      {...base,id:'doc.pau',selectividad:{year:2025,community:'Aragón',session:'Ordinaria',option:'A'}},
      {...base,id:'doc.b'}],tags:[],notebooks:[]});
    const results=[];
    for(const editorial of [false,true]){
      const name='atl-pau-migration-test-'+editorial;
      const opening=indexedDB.open(name,1);
      opening.onupgradeneeded=()=>{
        for(const store of editorial?['corpus','editions','history','meta']:['corpus'])
          opening.result.createObjectStore(store,{keyPath:'key'});
      };
      let db=await req(opening);
      const tx=db.transaction(editorial?['corpus','meta']:['corpus'],'readwrite');
      const done=completed(tx);
      tx.objectStore('corpus').put({key:'current',revision:3,corpus});
      if(editorial)tx.objectStore('meta').put({key:'workspace-revision',value:3});
      await done;db.close();
      const repo=editorial?new WorkspaceRepository(name):new IndexedDbCorpusRepository(name);
      const load=()=>editorial?repo.loadCorpus():repo.load();
      const save=(value,revision)=>editorial?repo.saveCorpus(value,revision):repo.save(value,revision);
      const before=await load();
      db=await req(indexedDB.open(name));
      const read=db.transaction(['corpus',PAU_STORE],'readonly');
      const [personal,pau]=await Promise.all([req(read.objectStore('corpus').get('current')),req(read.objectStore(PAU_STORE).get('current'))]);
      db.close();
      const next=validateCorpus({...before.corpus,texts:before.corpus.texts.map(t=>t.id==='doc.b'?{...t,title:'Editado'}:t)});
      await save(next,before.revision);
      const after=await load();
      db=await req(indexedDB.open(name));
      const rollback=pauTransaction(db,'corpus','readwrite');
      const aborted=new Promise(resolve=>{rollback.onabort=resolve;});
      pauObjectStore(rollback,'corpus').clear();
      rollback.abort();await aborted;db.close();
      const restored=await load();
      results.push({before:JSON.stringify(before.corpus)===JSON.stringify(corpus),revision:before.revision,
        personal:personal.corpus.texts.map(t=>t.id),official:pau.entries.map(e=>e[1].id),
        after:JSON.stringify(after.corpus)===JSON.stringify(next),rollback:JSON.stringify(after)===JSON.stringify(restored)});
    }
    return results;
  });
  const expected={before:true,revision:3,personal:['doc.a','doc.b'],official:['doc.pau'],after:true,rollback:true};
  expect(result).toEqual([expected,expected]);
});
