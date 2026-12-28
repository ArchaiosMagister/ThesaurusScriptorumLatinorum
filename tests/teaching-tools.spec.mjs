import { isolateAnalysis } from './isolated-analysis.mjs';
import {test,expect} from '@playwright/test';
import {openNotebookAdd} from './scrinium-ui.mjs';
test.use({serviceWorkers:'block'});
const path='/ThesaurusScriptorumLatinorum/';
test('lectura en paralelo y recientes',async({page},info)=>{
  // Esta prueba usa el menú y la selección. El análisis automático repinta
  // la lista y sustituye el párrafo durante la interacción de teclado.
  await isolateAnalysis(page.context());
  if(info.project.name==='iPhone'){
    await page.goto(path);
    const frame=page.frameLocator('#panel-cuaderno iframe');
    await frame.locator('.atl-bank-card').first().waitFor();
    await expect(frame.locator('.study-toggle')).toBeHidden();
    await frame.locator('.atl-bank-card').first().click();
    await expect(frame.locator('.atl-bank-reader')).toBeVisible();
    return;
  }
  await page.goto(path);
  const frame=page.frameLocator('#panel-cuaderno iframe');
  const split = frame.locator('.study-toggle');
  await expect(frame.locator('.study-pane')).toBeVisible();
  await expect(frame.locator('.atl-card-pau-year').first()).toHaveText(/^[A-Z]{2,4} · \d{4}$/);
  if(info.project.name==='iPad')await page.setViewportSize({width:1180,height:820});
  const select = frame.getByRole('button',{name:'Seleccionar',exact:true}).first();
  expect((await split.boundingBox()).height).toBe((await select.boundingBox()).height);
  await expect(split).toHaveAttribute('aria-pressed','true');
  const pane=frame.locator('.study-pane');
  await expect(pane).toBeVisible();
  const latin=pane.locator('.atl-reader-latin');
  const first=await pane.innerText();
  const top=await pane.boundingBox();
  const row=await frame.locator('.study-split > .atl-bank-list').boundingBox();
  expect(Math.abs(top.y-row.y)).toBeLessThan(2);
  await expect(pane.locator('.atl-reader-tags').first()).toBeVisible();
  const toggle=pane.getByRole('button',{name:'Ligaduras æ/œ'});
  await toggle.click();
  const previews = frame.locator('.cuaderno-home-text-snippet');
  await expect(previews.filter({hasText:/ae|oe/i}).first()).toBeAttached();
  const original=await latin.textContent();
  await toggle.click();
  await expect(previews.filter({hasText:/ae|Ae|AE|oe|Oe|OE/})).toHaveCount(0);
  await expect(previews.filter({hasText:/[æœ]/i}).first()).toBeAttached();
  const display=await latin.textContent();
  expect(display.replaceAll('æ','ae').replaceAll('œ','oe')).toEqual(original.replaceAll('æ','ae').replaceAll('œ','oe'));
  if(info.project.name==='escritorio'){
    await latin.click({button:'right',position:{x:12,y:30}});
    await expect(frame.getByRole('menuitem',{name:'Abrir Lexicon Classicum'})).toBeVisible();
    await page.keyboard.press('Escape');
  }
  // Seleccionar una palabra visible en el lector activo del iframe.
  const lexicon = frame.getByRole('menuitem',{name:'Abrir Lexicon Classicum'});
  await expect(lexicon).toBeHidden();
  await expect(latin).toHaveAttribute('aria-keyshortcuts', 'Shift+F10');
  await latin.click();
  await latin.focus();
  await expect(latin).toBeFocused();
  const selected = await latin.evaluate(field => {
    const walk = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walk.nextNode())) {
      const match = /\p{L}{3,}/u.exec(node.data);
      if (!match) continue;
      const selection = window.getSelection();
      selection.setBaseAndExtent(node, match.index, node, match.index + match[0].length);
      return selection.toString();
    }
  });
  expect(selected).toMatch(/^\p{L}{3,}$/u);
  await latin.press('Shift+F10');
  await expect(lexicon).toBeVisible();
  await latin.press('Escape');
  await frame.locator('.atl-bank-card').nth(1).click();
  expect(await pane.innerText()).not.toBe(first);
  const bounds=await pane.boundingBox();
  await expect.poll(async () => (await frame.locator('.atl-bank-card').first().boundingBox())?.width).toBeGreaterThan(300);
  expect(bounds.x).toBeGreaterThan(300);
  expect(bounds.x+bounds.width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.locator('#app-search').click();
  await expect(page.locator('.recent-list')).toBeVisible({timeout:15000});
  await page.locator('#global-close').click();
  const tag=pane.locator('.study-tag').first();
  if(await tag.count()){
    const label=await tag.textContent();
    await tag.click();
    await expect(frame.locator('.atl-bank-active-tags')).toContainText(label);
  }
  await pane.getByText('Ficha completa').click();
  await expect(frame.locator('.modal-bg')).toBeVisible();
});
test('clase, índice y acciones',async({page})=>{
  await page.goto(path+'#cuadernos');
  const frame=page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog',d=>d.accept('Aula'));
  await frame.getByText('Nuevo cuaderno',{exact:true}).click();
  await openNotebookAdd(frame);
  await frame.getByRole('button',{name:'Pegar texto',exact:true}).click();
  const form=frame.locator('.original-paste');
  await form.getByRole('textbox',{name:'Título',exact:true}).fill('Lectura');
  await form.getByRole('textbox',{name:'Texto latino',exact:true}).fill('Caesar in Galliam venit.');
  await form.getByText('Añadir al cuaderno',{exact:true}).click();
  await frame.getByText('Modo clase',{exact:true}).click();
  await expect(frame.locator('.classroom')).toContainText('Caesar in Galliam');
  await frame.getByText('Salir del modo clase').click();
  await frame.getByText('Índice',{exact:true}).click();
  await frame.locator('.placement-index [aria-current]').click();
  await frame.locator('.notebook-tools').getByText('Acciones del pasaje').click();
  await expect(page.locator('.passage-tools p[lang=la]')).toHaveText('Cæsar in Galliam venit.');
});
test('revisión del examen',async({page})=>{
  await page.goto(path+'#examinator');
  const f=page.frameLocator('#panel-examinator iframe');
  await f.locator('#exam-review').waitFor({state:'attached'});
  if(!await f.locator('#exam-review').isVisible())await f.locator('#btnMobileMenu').click();
  const pdf=await f.locator('#btnPdf').boundingBox();
  expect(pdf.x+pdf.width).toBeLessThanOrEqual(page.viewportSize().width+1);
  await f.locator('#exam-review').click();
  await expect(f.locator('.modal')).toContainText('sin pasaje latino');
});
test('grupo y calendario del historial',async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('atl-v1:docente:exam:aula',JSON.stringify({title:'Prueba',documentId:'aula',year:'2026-2027',level:'latin-ii',evaluation:'1',group:'B',date:'2026-10-12',recordedAt:'2026-10-12T10:00:00Z',type:'partial',status:'held',passages:[{latin:'Gallia est omnis divisa.',bibliography:{author:'César',title:'Galia'}}]}));
  });
  await page.goto(path+'#historial');
  await page.locator('.teaching-overview > summary').click();
  await expect(page.locator('.teaching-overview')).toContainText('Latín II · B');
  await page.locator('.history-calendar button').click();
  await expect(page.locator('#history-list')).toContainText('Prueba');
});

test('la búsqueda permanece visible y la lista se desplaza sin mover la ficha', {tag:'@banco-docente'}, async({page},info)=>{
  await page.goto(path);
  const frame=page.frameLocator('#panel-cuaderno iframe');
  await frame.locator('.atl-bank-card').first().waitFor();
  const search=frame.locator('.atl-search-toolbar .cuaderno-bank-search input');
  const editor=frame.locator('#editor');
  if(info.project.name!=='iPhone') await frame.locator('.study-toggle').click();
  await editor.evaluate(el=>el.scrollTop=900);
  expect(await editor.evaluate(el=>el.scrollTop)).toBeGreaterThan(500);
  await expect(search).toBeInViewport({ratio:0.99});
  if(info.project.name==='iPhone')return;
  await editor.evaluate(el=>el.scrollTop=0);
  await frame.locator('.study-toggle').click();
  if(info.project.name==='iPad')await page.setViewportSize({width:1180,height:820});
  await expect(frame.locator('.study-toggle')).toHaveAttribute('aria-pressed','true');
  const pane=frame.locator('.study-body');
  await expect(pane).toBeInViewport({ratio:0.99});
  const initial=await pane.boundingBox();
  const text=await pane.innerText();
  const list=frame.locator('.atl-bank-list');
  await list.evaluate(el=>el.scrollTop=900);
  expect(await list.evaluate(el=>el.scrollTop)).toBeGreaterThan(500);
  await expect(search).toBeInViewport({ratio:0.99});
  expect(await pane.boundingBox()).toEqual(initial);
  expect(await pane.innerText()).toBe(text);
  expect(await pane.evaluate(el=>el.scrollTop)).toBe(0);
  await search.fill('Caesar');
  await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBe(0);
});

test('la ficha reúne los detalles y conserva el ancho del listado', async ({page},info) => {
  test.skip(info.project.name !== 'escritorio');
  await page.setViewportSize({width:1920,height:1000});
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const divider = frame.locator('.listWidth');
  await expect(frame.locator('.study-body .study-difficulty')).toBeVisible({timeout:30000});
  await expect(frame.locator('.study-analysis-toggle')).toHaveCount(0);
  await expect(frame.locator('.study-body .atl-reader-tags:not(.atl-reader-automatic)')).toBeVisible();
  await expect(frame.locator('.atl-card-citation .citation-author').first()).toBeVisible();
  await divider.press('ArrowRight');
  await page.reload();
  await expect(divider).toHaveAttribute('aria-valuenow','38',{timeout:30000});
  await expect(frame.locator('.study-body .study-extra')).toBeVisible();
});
