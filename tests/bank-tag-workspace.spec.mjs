import { editBankCard, openBankAdd, selectBankFilter, tagBankCard } from './scrinium-ui.mjs';
import {test,expect} from './isolated-bank.mjs';
test('etiquetado con texto y catálogo visibles, selección persistente y filtros', async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await openBankAdd(bank);
 await bank.getByRole('button',{name:'Pegar texto'}).click();
 const modal=frame.locator('.modal').last();
 await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Texto para etiquetar');
 await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Caesar, acceptis litteris, profectus est.');
 await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 await tagBankCard(bank, 'Texto para etiquetar');
 await expect(modal).toHaveClass(/atl-bank-tag-modal/);
 await expect(modal.locator('.cuaderno-review-passage')).toContainText('acceptis litteris');
 await expect(modal.locator('.cuaderno-bank-manual')).toHaveAttribute('open','');
 const search=modal.getByRole('searchbox',{name:'Buscar etiqueta en el catálogo'});
 await search.fill('ablativo absoluto');
 const checkbox=modal.locator('.cuaderno-bank-tag-options').getByRole('checkbox',{name:/Ablativo absoluto/i}).first();
 await checkbox.check();
 await expect(modal.locator('.cuaderno-bank-current')).toContainText(/Ablativo absoluto/i);
 await modal.getByRole('button',{name:'Guardar etiquetas',exact:true}).click();
 await expect(modal).toBeHidden();
 await tagBankCard(bank, 'Texto para etiquetar');
 await expect(modal.locator('.cuaderno-bank-current')).toContainText(/Ablativo absoluto/i);
});

test('etiquetar recorre los resultados filtrados y guarda antes de avanzar', async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 const modal=frame.locator('.modal').last();
 for(const [title,latin,author] of [
  ['A primero','Caesar, acceptis litteris, profectus est.','César'],
  ['B excluido','Senatus populusque Romanus.','Cicerón'],
  ['C tercero','Caesar exercitum in Galliam ducit.','César']
 ]){
  await openBankAdd(bank);
  await bank.getByRole('button',{name:'Pegar texto'}).click();
  await modal.getByRole('textbox',{name:'Título',exact:true}).fill(title);
  await modal.getByRole('textbox',{name:'Autor',exact:true}).fill(author);
  await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill(latin);
  await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 }
 await selectBankFilter(bank, 'bibliography', bank.getByRole('combobox',{name:'Filtrar textos por autor'}), {label:'César'});
 await tagBankCard(bank, 'A primero');
 await expect(modal.locator('.atl-edit-position')).toHaveText('1 de 2');
 await expect(modal.getByRole('button',{name:'Anterior',exact:true})).toBeDisabled();
 await modal.getByRole('searchbox',{name:'Buscar etiqueta en el catálogo'}).fill('ablativo absoluto');
 await modal.locator('.cuaderno-bank-tag-options').getByRole('checkbox',{name:/Ablativo absoluto/i}).first().check();
 page.once('dialog',dialog=>dialog.dismiss());
 await modal.getByRole('button',{name:'Siguiente',exact:true}).click();
 await expect(modal.locator('.atl-tag-heading h3')).toHaveText('A primero');
 page.once('dialog',dialog=>dialog.accept());
 await modal.getByRole('button',{name:'Siguiente',exact:true}).click();
 await expect(modal.locator('.atl-tag-heading h3')).toHaveText('C tercero');
 await expect(modal.locator('.atl-edit-position')).toHaveText('2 de 2');
 await expect(modal.getByRole('button',{name:'Siguiente',exact:true})).toBeDisabled();
 await modal.getByRole('button',{name:'Anterior',exact:true}).click();
 await expect(modal.locator('.atl-tag-heading h3')).toHaveText('A primero');
 await expect(modal.locator('.cuaderno-bank-current')).toContainText(/Ablativo absoluto/i);
 const stored=await frame.locator('html').evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  const {corpus}=await new IndexedDbCorpusRepository().load();
  return corpus.texts.find(t=>t.title==='A primero').tagIds;
 });
 expect(stored.length).toBeGreaterThan(0);
});

test('una edición concurrente de etiquetas no se sobrescribe',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 const modal=frame.locator('.modal').last();
 await openBankAdd(bank);
 await bank.getByRole('button',{name:'Pegar texto'}).click();
 await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Etiquetas simultáneas');
 await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Caesar, acceptis litteris, profectus est.');
 await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 await tagBankCard(bank, 'Etiquetas simultáneas');
 await modal.getByRole('searchbox',{name:'Buscar etiqueta en el catálogo'}).fill('ablativo absoluto');
 await modal.locator('.cuaderno-bank-tag-options').getByRole('checkbox',{name:/Ablativo absoluto/i}).first().check();
 await frame.locator('html').evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  const {attachGrammarTags}=await import('../core/grammar-tags.js');
  const repo=new IndexedDbCorpusRepository();
  const {corpus,revision}=await repo.load();
  await repo.save(attachGrammarTags(corpus,corpus.texts[0].id,['gram.participio']),revision);
 });
 await modal.getByRole('button',{name:'Guardar etiquetas',exact:true}).click();
 await expect(frame.locator('.toast').last()).toContainText('cambiaron en otra pestaña');
 await expect(modal).toBeVisible();
 const tags=await frame.locator('html').evaluate(async()=>{
  const {IndexedDbCorpusRepository}=await import('../storage/indexeddb-corpus-repository.js');
  return (await new IndexedDbCorpusRepository().load()).corpus.texts[0].tagIds;
 });
 expect(tags).toEqual(['gram.participio']);
});


test('editar etiquetas desde la ficha guarda cambios y vuelve a la ficha actualizada', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', {name:'Banco de textos propios'});
  const modal = frame.locator('.modal').last();
  await openBankAdd(bank);
  await bank.getByRole('button',{name:'Pegar texto'}).click();
  await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Ficha de etiquetas');
  await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Caesar, acceptis litteris, profectus est.');
  await modal.getByRole('button',{name:'Guardar en el banco'}).click();
  await editBankCard(bank.locator('.atl-bank-card'));
  await modal.getByRole('textbox',{name:'Título didáctico'}).fill('Ficha corregida');
  page.once('dialog', d => d.dismiss());
  await modal.getByRole('button',{name:'Editar etiquetas',exact:true}).click();
  await expect(modal.getByRole('textbox',{name:'Título didáctico'})).toHaveValue('Ficha corregida');
  page.once('dialog', d => d.accept());
  await modal.getByRole('button',{name:'Editar etiquetas',exact:true}).click();
  await expect(modal).toHaveClass(/atl-bank-tag-modal/);
  await expect(modal.locator('.mh')).toContainText('Ficha corregida');
  await modal.getByRole('searchbox',{name:'Buscar etiqueta en el catálogo'}).fill('ablativo absoluto');
  await modal.locator('.cuaderno-bank-tag-options').getByRole('checkbox',{name:/Ablativo absoluto/i}).first().check();
  await modal.getByRole('button',{name:'Guardar etiquetas',exact:true}).click();
  await expect(modal).toHaveClass(/atl-bank-editor-modal/);
  await expect(modal.getByRole('textbox',{name:'Título didáctico'})).toHaveValue('Ficha corregida');
  await expect(modal.locator('.atl-text-grammar .atl-reader-tags').first()).toContainText('Ablativo absoluto');
  await modal.getByRole('button',{name:'Editar etiquetas',exact:true}).click();
  await expect(modal).toHaveClass(/atl-bank-tag-modal/);
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(modal).toHaveClass(/atl-bank-editor-modal/);
});
