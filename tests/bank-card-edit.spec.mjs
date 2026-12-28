import { useSinglePanel, openShellSettings } from './scrinium-ui.mjs';
import { closeBankFilters, editBankCard, openBankAdd, openBankFilters, openBankManagement, selectBankFilter } from './scrinium-ui.mjs';
import { expect, test } from './isolated-bank.mjs';

test('el margen superior coincide con la banda del título en los tres temas', { tag: '@banco-docente' }, async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  await page.evaluate(() => {
    const root = document.documentElement;
    root.style.setProperty('--app-safe-top', '47px');
    root.style.setProperty('--app-safe-left', '24px');
    root.style.setProperty('--app-safe-right', '21px');
    root.style.setProperty('--app-safe-bottom', '15px');
  });
  for (const theme of ['light', 'dark', 'oled']) {
    await openShellSettings(page);
    await page.locator('#app-theme').selectOption(theme);
    const actual = await page.locator('header').evaluate(header => {
      const frame = document.querySelector('#panel-cuaderno iframe').getBoundingClientRect();
      const nav = header.querySelector('nav');
      const rail = nav.getAttribute('aria-orientation') === 'vertical' ? nav.offsetWidth : 0;
      const bottomBar = getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0;
      return {
        rail, bottomBar,
        top: header.getBoundingClientRect().top,
        body: getComputedStyle(document.body).backgroundColor,
        main: getComputedStyle(document.querySelector('main')).backgroundColor,
        title: getComputedStyle(header.querySelector('h1')).backgroundColor,
        frameMargins: [frame.left, innerWidth - frame.right, document.body.clientHeight - frame.bottom],
      };
    });
    expect(actual.top).toBe(47);
    expect(actual.body).toBe(actual.title);
    expect(actual.frameMargins).toEqual([24 + actual.rail, 21, actual.bottomBar || 15]);
    if (actual.bottomBar) expect(actual.bottomBar).toBeGreaterThanOrEqual(44 + 15);
    if (theme === 'oled') expect(actual.main).toBe('rgb(0, 0, 0)');
  }
});

test('la tarjeta abre el lector y su menú permite editar', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  await useSinglePanel(page);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  const modal = frame.locator('.modal').last();
  await modal.getByRole('textbox', { name: 'Título' }).fill('Texto de prueba');
  await modal.getByRole('textbox', { name: 'Texto latino' }).fill('Gallia est omnis divisa in partes tres.');
  await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  const card = bank.locator('.atl-bank-card');
  await editBankCard(card);
  await expect(modal.locator('.atl-bank-edit-form')).toBeVisible();
  await expect(modal.getByRole('textbox', { name: 'Texto latino' })).toHaveValue('Gallia est omnis divisa in partes tres.');
  await expect(frame.locator('.modal .atl-bank-reader')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Cancelar' }).click();
  await bank.getByRole('button', { name: 'Abrir ficha de «Texto de prueba»' }).click();
  await expect(frame.locator('.modal .atl-bank-reader')).toBeVisible();
  await frame.getByRole('button', { name: 'Volver al listado' }).click();
});

test('el editor navega solo por resultados filtrados y protege los cambios', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', {name:'Banco de textos propios'});
  const modal = frame.locator('.modal').last();
  for(const [title,latin,author] of [
    ['A primero','Gallia est omnis divisa in partes tres.','César'],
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
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  await editBankCard(bank.locator('.atl-bank-card').filter({hasText:'A primero'}));
  await expect(modal.locator('.atl-edit-position')).toHaveText('1 de 2');
  await expect(modal.getByRole('button',{name:'Anterior',exact:true})).toBeDisabled();
  await modal.getByRole('button',{name:'Siguiente',exact:true}).click();
  await expect(modal.getByRole('textbox',{name:'Título didáctico'})).toHaveValue('C tercero');
  await expect(modal.getByRole('button',{name:'Siguiente',exact:true})).toBeDisabled();
  await modal.getByRole('textbox',{name:'Título didáctico'}).fill('C corregido');
  page.once('dialog',dialog=>dialog.dismiss());
  await modal.getByRole('button',{name:'Anterior',exact:true}).click();
  await expect(modal.getByRole('textbox',{name:'Título didáctico'})).toHaveValue('C corregido');
  page.once('dialog',dialog=>dialog.accept());
  await modal.getByRole('button',{name:'Anterior',exact:true}).click();
  await expect(modal.getByRole('textbox',{name:'Título didáctico'})).toHaveValue('A primero');
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(bank.locator('.atl-bank-card').filter({hasText:'C corregido'})).toBeVisible();
});

test('fallo de validación al navegar no deja un destino pendiente',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 const modal=frame.locator('.modal').last();
 for(const [title,latin] of [['A uno','Roma magna est.'],['B dos','Gallia clara est.']]){
  await openBankAdd(bank);
  await bank.getByRole('button',{name:'Pegar texto'}).click();
  await modal.getByRole('textbox',{name:'Título',exact:true}).fill(title);
  await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill(latin);
  await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 }
 await editBankCard(bank.locator('.atl-bank-card').filter({hasText:'A uno'}));
 await modal.getByRole('textbox',{name:'Título didáctico'}).fill('');
 page.once('dialog',d=>d.accept());
 await modal.getByRole('button',{name:'Siguiente',exact:true}).click();
 await expect(frame.locator('.toast').last()).toContainText('obligatorios');
 page.once('dialog',d=>d.accept());
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(modal).toBeHidden();
 await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
});

test('la ficha PAU conserva la dificultad y no ofrece edición ni retirada',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 await useSinglePanel(page);
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 await openBankAdd(bank);
 await bank.getByRole('button',{name:'Pegar texto'}).click();
 const modal=frame.locator('.modal').last();
 await modal.getByRole('textbox',{name:'Título',exact:true}).fill('Clasificación reversible');
 await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Roma magna est.');
 await modal.getByRole('button',{name:'Guardar en el banco'}).click();
 await editBankCard(bank.locator('.atl-bank-card'));
 await modal.getByRole('combobox',{name:'Dificultad docente'}).selectOption('5');
 await modal.getByRole('checkbox',{name:'Selectividad',exact:true}).check();
 await modal.getByRole('spinbutton',{name:'Año de Selectividad'}).fill('2026');
 await modal.getByRole('button',{name:'Guardar cambios'}).click();
 await bank.locator('.atl-bank-card').click();
 await expect(modal.locator('.atl-reader-difficulty')).toContainText('5');
 await expect(modal.getByRole('button',{name:'Usar como examen',exact:true})).toBeVisible();
 await expect(modal.getByRole('button',{name:'Usar para cuaderno',exact:true})).toBeVisible();
 await expect(modal.getByRole('button',{name:'Editar ficha',exact:true})).toBeHidden();
 await expect(modal.getByRole('button',{name:'Quitar del banco',exact:true})).toBeHidden();
});


test('el campo latino de la ficha crece y encoge según el texto y el ancho disponible', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  const shortText = 'Roma magna est.';
  const longText = Array(12).fill('Gallia est omnis divisa in partes tres.').join('\n');
  for (const [title, latin] of [['A breve', shortText], ['B extenso', longText]]) {
    await openBankAdd(bank);
    await bank.getByRole('button', { name: 'Pegar texto' }).click();
    await modal.getByRole('textbox', { name: 'Título', exact: true }).fill(title);
    await modal.getByRole('textbox', { name: 'Texto latino', exact: true }).fill(latin);
    await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  }
  await editBankCard(bank.locator('.atl-bank-card').filter({ hasText: 'A breve' }));
  const latin = modal.getByRole('textbox', { name: 'Texto latino', exact: true });
  const dimensions = () => latin.evaluate(node => ({
    height: node.getBoundingClientRect().height,
    overflow: node.scrollHeight - node.clientHeight
  }));
  await expect.poll(async () => (await dimensions()).height).toBeLessThan(115);
  const shortHeight = (await dimensions()).height;
  await modal.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(latin).toHaveValue(longText);
  await expect.poll(async () => (await dimensions()).height).toBeGreaterThan(shortHeight + 100);
  await expect.poll(async () => (await dimensions()).overflow).toBeLessThanOrEqual(2);
  await latin.fill(shortText);
  await expect.poll(async () => (await dimensions()).height).toBeLessThan(115);
  const wrapped = Array(12).fill('Gallia est omnis divisa in partes tres.').join(' ');
  await latin.fill(wrapped);
  const wideHeight = (await dimensions()).height;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await dimensions()).height).toBeGreaterThan(wideHeight);
  await expect.poll(async () => (await dimensions()).overflow).toBeLessThanOrEqual(2);
});


test('Selectividad: marcar hecho, filtrar, conservar al recargar y reiniciar todos', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  for (const [title, latin, pau] of [['A PAU','Roma magna est.',true], ['B PAU','Gallia clara est.',true], ['C ordinario','Italia pulchra est.',false]]) {
    await openBankAdd(bank);
    await bank.getByRole('button', { name: 'Pegar texto' }).click();
    await modal.getByRole('textbox', { name: 'Título', exact: true }).fill(title);
    await modal.getByRole('textbox', { name: 'Texto latino', exact: true }).fill(latin);
    await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
    if (pau) {
      await editBankCard(bank.locator('.atl-bank-card').filter({ hasText: title }));
      await modal.getByRole('checkbox', { name: 'Selectividad', exact: true }).check();
      await modal.getByRole('button', { name: 'Guardar cambios' }).click();
    }
  }
  const first = bank.getByRole('checkbox', { name: 'Hecho: A PAU' });
  const second = bank.getByRole('checkbox', { name: 'Hecho: B PAU' });
  await expect(bank.getByRole('checkbox', { name: 'Hecho: C ordinario' })).toHaveCount(0);
  await first.check();
  await expect(first).toBeChecked();
  await expect(first).toBeEnabled();
  await second.check();
  await expect(second).toBeChecked();
  await expect(second).toBeEnabled();
  await page.reload();
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await openBankFilters(bank, 'grammar');
  await openBankFilters(bank, 'pau');
  const progress = bank.getByRole('combobox', { name: 'Filtrar por estado de Selectividad' });
  await progress.selectOption('done');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  await closeBankFilters(bank);
  const reset = bank.getByRole('button', { name: 'Reiniciar todos los «Hecho»' });
  await openBankManagement(bank);
  page.once('dialog', d => d.dismiss());
  await reset.click();
  await expect(first).toBeChecked();
  await openBankManagement(bank);
  page.once('dialog', d => d.accept());
  await reset.click();
  await expect(bank.locator('.atl-bank-card')).toHaveCount(0);
  await selectBankFilter(bank, 'pau', progress, 'todo');
  await expect(bank.locator('.atl-bank-card')).toHaveCount(2);
  await expect(first).not.toBeChecked();
  await expect(second).not.toBeChecked();
});

test('los filtros gramaticales se ajustan a la pantalla estrecha sin desbordar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const bank = page.frameLocator('#panel-cuaderno iframe').getByRole('region', { name: 'Banco de textos propios' });
  await openBankFilters(bank, 'grammar');
  const panel = bank.locator('.atl-grammar-filters');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
  const groups = panel.locator('.atl-filter-family');
  await expect(groups.first()).toBeVisible();
  await panel.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' }).fill('ablativo absoluto');
  await expect(panel.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true })).toBeVisible();
  await panel.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  await expect(panel.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true })).toBeChecked();
});


test('en iPhone los grupos se pliegan, buscar abre coincidencias y limpiar etiquetas mantiene otros filtros', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const bank = page.frameLocator('#panel-cuaderno iframe').getByRole('region', { name: 'Banco de textos propios' });
  await openBankFilters(bank, 'characteristics');
  await bank.getByRole('combobox', { name: 'Filtrar textos por curso' }).selectOption('1bach');
  await openBankFilters(bank, 'grammar');
  const panel = bank.locator('.atl-grammar-filters');
  const forms = panel.locator('[data-family="infinitive"]');
  await expect(forms.locator(':scope > summary')).toBeVisible();
  await expect(forms).not.toHaveAttribute('open', '');
  await panel.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' }).fill('infinitivo de presente');
  await expect(forms).toHaveAttribute('open', '');
  await forms.getByRole('checkbox', { name: 'Forma de infinitivo' }).check();
  await forms.getByRole('combobox', { name: 'Tiempo del infinitivo' }).selectOption('presente');
  await expect(panel.locator('.atl-grammar-count')).toHaveText('1 etiqueta activa');
  await panel.getByRole('searchbox', { name: 'Buscar etiquetas gramaticales' }).fill('');
  await panel.getByRole('button', { name: 'Desplegar todas' }).click();
  await expect(forms.getByRole('checkbox', { name: 'Forma de infinitivo' })).toBeChecked();
  await panel.getByRole('button', { name: 'Plegar todas', exact: true }).click();
  await expect(forms).not.toHaveAttribute('open', '');
  await expect(panel.locator('.atl-grammar-count')).toHaveText('1 etiqueta activa');
  await panel.getByRole('button', { name: 'Limpiar etiquetas' }).click();
  await expect(panel.locator('.atl-grammar-count')).toHaveText('Ninguna etiqueta activa');
  await expect(bank.getByRole('combobox', { name: 'Filtrar textos por curso' })).toHaveValue('1bach');
  await bank.getByRole('button', { name: 'Ver resultados' }).click();
  await expect(bank.getByRole('button', { name: /^Filtros \(/ })).toHaveAttribute('aria-expanded', 'false');
});


test('la ficha conserva navegación y guardado accesibles durante la lectura de un texto largo en iPhone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await modal.getByRole('textbox', { name: 'Título', exact: true }).fill('Pasaje extenso');
  await modal.getByRole('textbox', { name: 'Autor', exact: true }).fill('César');
  await modal.getByRole('textbox', { name: 'Texto latino', exact: true }).fill(Array(30).fill('Gallia est omnis divisa in partes tres.').join('\n'));
  await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  await editBankCard(bank.locator('.atl-bank-card'));
  const body = modal.locator('.mb');
  const latin = modal.getByRole('textbox', { name: 'Texto latino', exact: true });
  const snippet = bank.locator('.cuaderno-home-text-snippet');
  const typography = node => {
    const { fontFamily, fontStyle } = getComputedStyle(node);
    return { fontFamily, fontStyle };
  };
  expect(await latin.evaluate(typography)).toEqual(await snippet.evaluate(typography));
  await expect(modal.locator('.atl-edit-citation')).toContainText('César');
  expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
  const footer = modal.locator('.atl-edit-footer');
  await expect(footer.getByRole('button', { name: 'Guardar cambios' })).toBeInViewport();
  const initial = await footer.boundingBox();
  await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(footer.getByRole('button', { name: 'Guardar cambios' })).toBeInViewport();
  const after = await footer.boundingBox();
  expect(Math.abs(initial.y - after.y)).toBeLessThan(2);
  await footer.getByRole('button', { name: 'Detalles', exact: true }).click();
  await expect(modal.getByRole('heading', { name: 'Detalles de la ficha' })).toBeFocused();
  await modal.getByRole('textbox', { name: 'Autor', exact: true }).fill('Julio César');
  await modal.getByRole('button', { name: 'Volver al texto' }).click();
  await expect(modal.getByRole('heading', { name: 'Texto latino', exact: true })).toBeFocused();
  await expect(modal.locator('.atl-edit-citation')).toHaveText('Julio César');
  const revised = 'Gallia est omnis divisa.\n\nHorum omnium fortissimi sunt Belgae.';
  await latin.fill(revised);
  await expect(modal.locator('.atl-edit-word-count')).toHaveText('9 palabras');
  await expect(footer.getByRole('status')).toHaveText('Cambios sin guardar');
  await footer.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(modal).toBeHidden();
  await page.reload();
  await editBankCard(bank.locator('.atl-bank-card'));
  await expect(latin).toHaveValue(revised);
});


test('el año PAU se destaca en la tarjeta sin afectar a textos ordinarios', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame=page.frameLocator('#panel-cuaderno iframe');
  const bank=frame.getByRole('region',{name:'Banco de textos propios'});
  const modal=frame.locator('.modal').last();
  for(const [title,latin,pau] of [['A examen','Roma magna est.',true],['B ordinario','Gallia clara est.',false]]){
    await openBankAdd(bank);
    await bank.getByRole('button',{name:'Pegar texto'}).click();
    await modal.getByRole('textbox',{name:'Título',exact:true}).fill(title);
    await modal.getByRole('textbox',{name:'Texto latino',exact:true}).fill(latin);
    await modal.getByRole('button',{name:'Guardar en el banco'}).click();
    if(pau){
      await editBankCard(bank.locator('.atl-bank-card').filter({hasText:title}));
      await modal.getByRole('checkbox',{name:'Selectividad',exact:true}).check();
      await modal.getByRole('spinbutton',{name:'Año de Selectividad'}).fill('2025');
      await modal.getByRole('button',{name:'Guardar cambios'}).click();
    }
  }
  const card=bank.locator('.atl-bank-card').filter({hasText:'A examen'});
  const year=card.locator('.atl-card-pau-year');
  await expect(year).toBeVisible();
  await expect(year).toHaveText('2025');
  await expect(year).toHaveAttribute('aria-label','Año de Selectividad: 2025');
  await expect(card.locator('.atl-card-difficulty')).toBeVisible();
  await expect(bank.locator('.atl-bank-card').filter({hasText:'B ordinario'}).locator('.atl-card-pau-year')).toHaveCount(0);
});

test('la ficha muestra los diptongos confirmados y conserva el original al editar', async ({page}) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.getByRole('region', { name: 'Banco de textos propios' });
  const modal = frame.locator('.modal').last();
  const latin = modal.getByRole('textbox', { name: 'Texto latino', exact: true });
  const reading = modal.locator('.atl-edit-latin-render');
  const original = 'Caesar proelium narrat. […] Poeta Cæsarem laudat.';
  const title = 'Caesar, lectura en castellano';
  await openBankAdd(bank);
  await bank.getByRole('button', { name: 'Pegar texto' }).click();
  await modal.getByRole('textbox', { name: 'Título', exact: true }).fill(title);
  await latin.fill(original);
  await modal.getByRole('button', { name: 'Guardar en el banco' }).click();
  await editBankCard(bank.locator('.atl-bank-card'));
  await expect(reading).toHaveText('Cæsar prœlium narrat. […] Poeta Cæsarem laudat.');
  await expect(reading.locator('.edition-roman')).toHaveText('[…]');
  await expect(latin).toHaveValue(original);
  await expect(modal.getByRole('textbox', { name: 'Título didáctico' })).toHaveValue(title);
  await expect(modal.locator('.atl-edit-dirty')).toHaveText('Sin cambios');
  await latin.focus();
  await expect(reading).toHaveText(original);
  const revised = 'CAESAR proelium vincit. […] Poeta Cæsarem laudat.';
  await latin.fill(revised);
  await latin.blur();
  await expect(reading).toHaveText('CÆSAR prœlium vincit. […] Poeta Cæsarem laudat.');
  await modal.getByRole('button', { name: 'Guardar cambios' }).click();
  await editBankCard(bank.locator('.atl-bank-card'));
  await expect(latin).toHaveValue(revised);
  await expect(reading).toHaveText('CÆSAR prœlium vincit. […] Poeta Cæsarem laudat.');
});
