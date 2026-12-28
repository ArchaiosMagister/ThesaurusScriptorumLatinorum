import { useSinglePanel } from './scrinium-ui.mjs';
import { orderBank, closeBankFilters, openBankAdd, openBankFilters, selectBankFilter } from './scrinium-ui.mjs';
import {isolateAnalysis} from './isolated-analysis.mjs';
import {expect,test} from '@playwright/test';
import { isolateBank } from './isolated-bank.mjs';

test.beforeEach(async ({context}) => isolateBank(context, ['national']));

test('el banco inicial PAU CV se instala una vez, persiste y protege las fichas',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 await useSinglePanel(page);
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos', {exact:true})).toBeVisible({timeout:30000});
 const author=bank.getByRole('combobox',{name:'Filtrar textos por autor',includeHidden:true});
 await expect(author.locator('option').filter({hasText:/^Julio César$/})).toHaveCount(0);
 await expect(author.locator('option').filter({hasText:/^César$/})).toHaveCount(1);
 await selectBankFilter(bank, 'bibliography', author, {label:'César'});
 await expect(bank.getByText('Mostrando 43 de 88 textos',{exact:true})).toBeVisible();
 await selectBankFilter(bank, 'bibliography', author, 'all');
 await selectBankFilter(bank, 'characteristics', bank.getByRole('combobox',{name:'Filtrar textos por curso'}), '2bach');
 await expect(bank.getByText('Mostrando 88 de 88 textos', {exact:true})).toBeVisible();
 await bank.getByRole('searchbox',{name:/Buscar/}).first().fill('CATÓN RECIBE EL GOBIERNO');
 const card=bank.locator('.atl-bank-card').filter({hasText:'CATÓN RECIBE EL GOBIERNO'});
 await expect(card).toHaveCount(1);
 await card.click();
 const modal=frame.locator('.modal').last();
 await expect(modal.getByRole('heading',{name:'CATÓN RECIBE EL GOBIERNO DE LA HISPANIA CITERIOR'})).toBeVisible();
 await expect(modal.locator('.atl-reader-latin')).toContainText(/qu(?:æ|ae)stor fuerat/);
 await expect(modal.getByRole('button',{name:'Editar ficha',exact:true})).toBeHidden();
 await modal.getByRole('button',{name:'Volver al listado',exact:true}).click();
 await bank.getByRole('searchbox',{name:/Buscar/}).first().fill('');
 await page.reload();
 await expect(bank.getByText('Mostrando 88 de 88 textos', {exact:true})).toBeVisible();
 await bank.getByRole('searchbox',{name:/Buscar/}).first().fill('CATÓN RECIBE EL GOBIERNO');
 await card.click();
 await expect(modal.getByRole('button',{name:'Quitar del banco',exact:true})).toBeHidden();
 await modal.getByRole('button',{name:'Volver al listado',exact:true}).click();
 await page.reload();
 await expect(bank.getByRole('searchbox',{name:/Buscar/}).first()).toHaveValue('CATÓN RECIBE EL GOBIERNO');
 await expect(card).toHaveCount(1);
 await bank.getByRole('searchbox',{name:/Buscar/}).first().fill('');
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible();
});

test('una ficha PAU guardada con el nombre anterior se normaliza sin perder datos',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 const result=await frame.locator('html').evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  const {validateCorpus}=await import('../core/validation.js');
  const {corpus}=await new IndexedDbCorpusRepository().load();
  const text=corpus.texts.find(t=>t.source.author==='Julio César');
  const old={...text,source:{...text.source,author:'César'},teacherDocx:{...text.teacherDocx,author:'César'}};
  const next=validateCorpus({...corpus,texts:[old]}).texts[0];
  const own={...old};delete own.selectividad;delete own.teacherDocx;
  const personal=validateCorpus({...corpus,texts:[own]}).texts[0];
  return {author:next.source.author,doc:next.teacherDocx.author,same:JSON.stringify(next)===JSON.stringify(text),personal:personal.source.author};
 });
 expect(result).toEqual({author:'Julio César',doc:'Julio César',same:true,personal:'César'});
});

test('acceso rápido Solo Selectividad se combina con autor y se sincroniza con los demás filtros',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 const modal=frame.locator('.modal').last();
 await openBankAdd(bank);
 await bank.getByRole('button',{name:'Pegar texto'}).click();
 await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Texto ajeno a PAU');
 await modal.getByRole('textbox',{name:'Autor',exact:true}).fill('Julio César');
 await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Gallia est omnis divisa in partes tres.');
 await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 await expect(bank.getByText('Mostrando 89 de 89 textos',{exact:true})).toBeVisible();
 const shortcut=bank.getByRole('button',{name:'Selectividad',exact:true});
 await expect(shortcut).toHaveAttribute('aria-pressed','false');
 await shortcut.click();
 await expect(shortcut).toHaveAttribute('aria-pressed','true');
 await expect(bank.getByText('Mostrando 88 de 89 textos',{exact:true})).toBeVisible();
 await selectBankFilter(bank, 'bibliography', bank.getByRole('combobox',{name:'Filtrar textos por autor'}), {label:'César'});
 await expect(bank.getByText('Mostrando 43 de 89 textos',{exact:true})).toBeVisible();
 await bank.getByRole('button', {name:'Todos', exact:true}).click();
 await expect(bank.getByText('Mostrando 44 de 89 textos',{exact:true})).toBeVisible();
 await shortcut.click();
 await expect(shortcut).toHaveAttribute('aria-pressed','true');
 await expect(bank.getByText('Mostrando 43 de 89 textos',{exact:true})).toBeVisible();

});

test('orden por año PAU y convocatoria visible en las tarjetas y la ficha',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 await useSinglePanel(page);
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 await bank.getByRole('button',{name:'Selectividad',exact:true}).click();
 const sort=bank.getByRole('combobox',{name:/Ordenar/});
 await orderBank(bank, sort, 'exam-year-asc');
 const first=bank.locator('.atl-bank-card').first();
 await expect(first).toContainText('Selectividad · 2006 · Ordinaria (junio) · Opción A');
 await orderBank(bank, sort, 'exam-year-desc');
 await expect(first).toContainText('Selectividad · 2026 · Ordinaria · Opción A');
 await first.click();
 await expect(frame.locator('.modal').last().locator('.atl-reader-exam').filter({hasText:'Ordinaria · Opción A'})).toBeVisible();
});

test('una copia integral antigua no puede retirar una ficha del catálogo PAU de fábrica',async({page,browser})=>{
 await isolateAnalysis(page.context());
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 await frame.locator('html').evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  const repo=new IndexedDbCorpusRepository();
  const {corpus,revision}=await repo.load();
  await repo.save({...corpus,texts:corpus.texts.slice(1)},revision);
 });
 const backup=await page.evaluate(async()=> (await import('./backup-store.js')).captureBackup());
 const context=await browser.newContext();
 await isolateAnalysis(context);
 await isolateBank(context, ['national']);
 try {
  const target=await context.newPage();
  await target.goto(page.url());
  const targetBank=target.frameLocator('#panel-cuaderno iframe').getByRole('region',{name:'Banco de textos propios'});
  await expect(targetBank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
  const result=await target.evaluate(async backup=>{
   const {readBackupFile,planRestore,restoreBackup}=await import('./backup-store.js');
   const payload=await readBackupFile(JSON.stringify(backup));
   const plan=await planRestore(payload);
   if(plan.conflicts.length) return {conflicts:plan.conflicts};
   if(!plan.pristineReplacement) return {replacement:false};
   await restoreBackup(payload,plan);
   return {replacement:true,conflicts:[]};
  },backup);
  expect(result).toEqual({replacement:true,conflicts:[]});
  await target.reload();
  await expect(targetBank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible();
 } finally {await context.close();}
});

test('los filtros mantienen posición y estado inequívoco al activarlos y restablecerlos',async({page})=>{
 await isolateAnalysis(page.context());
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 const tools=bank.locator('.atl-filter-tools');
 const pau=tools.getByRole('button',{name:'Selectividad',exact:true});
 const more=tools.getByRole('button',{name:/^Filtros \(/});
 const positions=async()=>tools.locator('button').evaluateAll(items=>items.map(el=>{
   const box=el.getBoundingClientRect(), panel=el.closest('.atl-bank-search-panel').getBoundingClientRect();
   return [box.x-panel.x,box.y-panel.y,box.width,box.height];
 }));
 const original=await positions();
 await pau.click();
 await expect(pau).toHaveAttribute('aria-pressed','true');
 expect(await positions()).toEqual(original);
 await openBankFilters(bank, 'pau');
 await expect(more).toHaveAttribute('aria-expanded','true');
 await bank.getByRole('combobox',{name:'Filtrar por año de Selectividad'}).selectOption('2026');
 await expect(more.locator('.atl-filter-count')).toHaveText('2');
 await bank.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
 await closeBankFilters(bank);
 await expect(pau).toHaveAttribute('aria-pressed','false');
 await expect(more.locator('.atl-filter-count')).toHaveText('0');
 expect(await positions()).toEqual(original);

});

test('Excluir Selectividad alterna con Solo Selectividad, sincroniza filtros y restablece la vista',async({page})=>{
 await isolateAnalysis(page.context());
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 await openBankAdd(bank);
 await bank.getByRole('button',{name:'Pegar texto'}).click();
 const modal=frame.locator('.modal').last();
 await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Texto de práctica no PAU');
 await modal.getByRole('textbox',{name:'Autor',exact:true}).fill('Julio César');
 await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Gallia magna est.');
 await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 await expect(bank.getByText('Mostrando 89 de 89 textos',{exact:true})).toBeVisible();
 const only=bank.getByRole('button',{name:'Selectividad',exact:true});
 const exclude=bank.getByRole('button',{name:'No PAU',exact:true});
 const more=bank.getByRole('button',{name:/^Filtros \(/});
 await exclude.click();
 await expect(exclude).toHaveAttribute('aria-pressed','true');
 await expect(only).toHaveAttribute('aria-pressed','false');
 await expect(bank.getByText('Mostrando 1 de 89 textos',{exact:true})).toBeVisible();
 await expect(bank.locator('.atl-bank-card')).toHaveCount(1);
 await only.click();
 await expect(exclude).toHaveAttribute('aria-pressed','false');
 await expect(only).toHaveAttribute('aria-pressed','true');
 await expect(bank.getByText('Mostrando 88 de 89 textos',{exact:true})).toBeVisible();
 const year=bank.getByRole('combobox',{name:'Filtrar por año de Selectividad'});
 await selectBankFilter(bank, 'pau', year, '2026');
 await exclude.click();
 await openBankFilters(bank, 'pau');
 await expect(year).toHaveValue('');
 await year.selectOption('2026');
 await closeBankFilters(bank);
 await expect(exclude).toHaveAttribute('aria-pressed','false');
 await expect(bank.getByText('Mostrando 4 de 89 textos',{exact:true})).toBeVisible();
 await exclude.click();
 await expect(exclude).toHaveAttribute('aria-pressed','true');
 await selectBankFilter(bank, 'bibliography', bank.getByRole('combobox',{name:'Filtrar textos por autor'}), {label:'César'});
 await expect(bank.getByText('Mostrando 1 de 89 textos',{exact:true})).toBeVisible();
 await bank.getByRole('button',{name:'Quitar filtro «Excluir Selectividad»'}).click();
 await expect(exclude).toHaveAttribute('aria-pressed','false');
 await openBankFilters(bank);
 await bank.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
 await closeBankFilters(bank);
 await expect(bank.getByText('Mostrando 89 de 89 textos',{exact:true})).toBeVisible();

});
test('Gestionar selección mantiene la posición y tamaño del encabezado al abrirse',async({page})=>{
 await isolateAnalysis(page.context());
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const bank=page.frameLocator('#panel-cuaderno iframe').getByRole('region',{name:'Banco de textos propios'});
 await expect(bank.getByText('Mostrando 88 de 88 textos',{exact:true})).toBeVisible({timeout:30000});
 const details=bank.locator('.cuaderno-bank-bulk');
 const toggle=details.getByRole('button',{name:/^(Seleccionar|Salir de la selección)$/});
 await expect(bank.getByRole('checkbox',{name:/Seleccionar texto:/})).toHaveCount(0);
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-pressed','true');
 await expect(details.getByRole('button',{name:'Seleccionar resultados (88)',exact:true})).toBeVisible();
 await expect(bank.getByRole('checkbox',{name:/Seleccionar texto:/}).first()).toBeVisible();
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-pressed','false');
 await expect(bank.getByRole('checkbox',{name:/Seleccionar texto:/})).toHaveCount(0);
});
