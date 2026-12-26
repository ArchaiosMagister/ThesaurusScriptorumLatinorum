import { openShellSettings } from './scrinium-ui.mjs';
import { expect, test } from './isolated-bank.mjs';
import { openNotebookAdd } from './scrinium-ui.mjs';

test.use({ serviceWorkers: 'block' });

const path = '/ThesaurusScriptorumLatinorum/';
const title = 'Edición de lecturas';
const first = 'Cum Caesar venit, milites manserunt.\nCum amicis Zorvalix ambulat.';
const second = 'Legiones castra muniunt. Hostes redeunt.';

async function add(frame, name, latin) {
  await openNotebookAdd(frame);
  await frame.getByRole('button', { name: 'Pegar texto', exact: true }).click();
  const paste = frame.locator('.original-paste');
  await paste.getByRole('textbox', { name: 'Título', exact: true }).fill(name);
  await paste.getByRole('textbox', { name: 'Texto latino', exact: true }).fill(latin);
  await paste.getByRole('button', { name: 'Añadir al cuaderno', exact: true }).click();
  // Wait for the asynchronous source/edition save, not a fixed five-second CI budget.
  await expect(paste).toBeHidden({ timeout: 20000 });
  await expect(frame.getByRole('textbox', { name: 'Título del texto' })).toHaveValue(name);
}

async function setup(page) {
  await page.goto(path + '#cuadernos');
  const frame = page.frameLocator('#panel-cuaderno iframe');
  page.once('dialog', prompt => prompt.accept(title));
  await frame.getByRole('button', { name: 'Nuevo cuaderno', exact: true }).click();
  await add(frame, 'Primer pasaje', first);
  await add(frame, 'Segundo pasaje', second);
  return frame;
}

function readStored(frame) {
  return frame.locator('html').evaluate(async (_, title) => {
    const { WorkspaceRepository } = await import('../storage/workspace-repository.js');
    return (await new WorkspaceRepository().listEditions()).find(row => row.edition.title === title).edition;
  }, title);
}

async function openWord(frame, word, index, info) {
  const button = frame.locator('.edition-words').getByRole('button', { name: new RegExp('^' + word + '(?: ·|$)') }).nth(index);
  if (info.project.name === 'iPhone') await button.tap();
  else if (info.project.name === 'iPad') await button.click();
  else await button.press('Enter');
  return button;
}

test('el teclado táctil ajusta el espacio editorial y los diálogos sin alterar el zoom', async ({ page }) => {
  await page.goto(path + '#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  const field = frame.locator('textarea[data-k="texto"]');
  await field.fill('Caesar in Galliam venit.');
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const visual = (height, scale = 1) => page.evaluate(({ height, scale }) => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: height },
      scale: { configurable: true, value: scale },
    });
    visualViewport.dispatchEvent(new Event('resize'));
  }, { height, scale });
  const panel = page.locator('#panel-examinator');
  const bottom = () => panel.evaluate(control => control.getBoundingClientRect().bottom);
  const originalBottom = await bottom();
  await visual(430);
  await expect.poll(bottom).toBe(touch ? 430 : originalBottom);
  await expect(field).toBeFocused();
  if (touch) {
    await expect(page.locator('header')).toBeHidden();
    await expect(frame.locator('html')).toHaveAttribute('data-app-keyboard', '');
    await expect(frame.locator('body > header')).toBeHidden();
  }
  // Closing the actual keyboard restores navigation; do not click a hidden toolbar.
  await visual(originalBottom);
  await expect.poll(bottom).toBe(originalBottom);
  await expect(page.locator('header')).toBeVisible();
  await openShellSettings(page);
  await page.locator('#app-backup').click();
  const dialog = page.locator('#backup-dialog');
  await expect(dialog).toBeVisible();
  if (touch) {
    // Focus an editable control in the shell dialog, then simulate its keyboard.
    const input = dialog.locator('input:not([type=hidden]):not([type=checkbox]):not([type=file])').first();
    if (await input.count() && await input.isVisible()) {
      await input.focus();
      await visual(430);
      await expect.poll(() => dialog.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(430);
    }
  }
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await visual(365, 1.5);
  await expect.poll(bottom).toBe(originalBottom);
  await expect(field).toHaveValue('Caesar in Galliam venit.');
});

test('Cuadernos conserva lecturas, vocabulario manual y anclajes al editar y cambiar de pasaje', async ({ page }, info) => {
  const frame = await setup(page);
  const nav = frame.getByRole('navigation', { name: 'Navegación de textos del cuaderno' });
  const picker = nav.getByRole('combobox');
  await expect(nav.getByText('Texto 2 de 2')).toBeVisible();
  await nav.getByRole('button', { name: 'Anterior', exact: true }).click();
  await expect(nav.getByText('Texto 1 de 2')).toBeVisible();
  const field = frame.getByRole('textbox', { name: 'Texto latino', exact: true });
  const words = frame.locator('.edition-words');
  await expect(field).toHaveValue(first);
  expect(await words.textContent()).toBe(first);
  await expect(frame.locator('.edition-word-count')).toHaveText('9 palabras');

  await openWord(frame, 'Cum', 1, info);
  await frame.getByRole('menuitem', { name: 'Subrayar', exact: true }).click();
  await expect(words.locator('button.u').filter({ hasText: /^Cum$/ })).toHaveCount(1);

  const word = await openWord(frame, 'Cum', 0, info);
  await frame.getByRole('menuitem', { name: 'Abrir Lexicon Classicum' }).click();
  const reading = frame.getByRole('dialog', { name: 'Lematización de Cum' });
  const choices = reading.getByRole('combobox', { name: 'Lectura de esta palabra' });
  await expect(choices).toBeVisible();
  await expect(choices.locator('option')).not.toHaveCount(1);
  const alternative = await choices.evaluate(select => [...select.options].find(option => option.value && !option.selected)?.value);
  expect(alternative).toBeDefined();
  await choices.selectOption(alternative);
  await reading.getByRole('button', { name: 'Guardar lectura' }).click();
  await expect(reading.getByRole('status')).toHaveText('Lectura guardada.');
  await reading.getByRole('button', { name: 'Cerrar ficha' }).click();
  if (info.project.name === 'escritorio') await expect(word).toBeFocused();
  await expect(word).toHaveAccessibleName(/lectura elegida/);
  await openWord(frame, 'Cum', 0, info);
  await frame.getByRole('menuitem', { name: 'Etiquetar gramaticalmente' }).click();
  const grammar = frame.getByRole('dialog', { name: 'Etiquetar gramaticalmente' });
  await grammar.getByRole('combobox', { name: 'Etiqueta gramatical' }).selectOption({ index: 1 });
  await grammar.getByRole('button', { name: 'Asignar al fragmento' }).click();
  await expect(word).toHaveAccessibleName(/etiqueta gramatical/);

  await openWord(frame, 'Zorvalix', 0, info);
  await frame.getByRole('menuitem', { name: 'Abrir Lexicon Classicum' }).click();
  const unknown = frame.getByRole('dialog', { name: 'Lematización de Zorvalix' });
  await expect(unknown).toContainText('No hay análisis');
  await unknown.getByRole('button', { name: 'Cerrar ficha' }).click();
  await openWord(frame, 'Zorvalix', 0, info);
  await frame.getByRole('menuitem', { name: 'Añadir al vocabulario' }).click();
  const vocabulary = frame.getByRole('dialog', { name: 'Añadir al vocabulario' });
  await vocabulary.getByRole('textbox', { name: 'Significado en español' }).fill('Entrada docente');
  await vocabulary.getByRole('button', { name: 'Incorporar al vocabulario' }).click();
  await expect(vocabulary).toBeHidden();
  await expect(words.getByRole('button', { name: /Zorvalix ·.*vocabulario/ })).toBeVisible();

  await frame.getByRole('textbox', { name: 'Título del texto' }).fill('Lectura corregida');
  await frame.getByRole('textbox', { name: 'Autor', exact: true }).fill('César');
  await frame.getByRole('textbox', { name: 'Obra', exact: true }).fill('De bello Gallico');
  await frame.getByRole('textbox', { name: 'Pasaje o referencia' }).fill('I, 1');
  await field.fill(first + ' Ita.');
  await expect(frame.locator('.edition-word-count')).toHaveText('10 palabras');
  await expect.poll(() => field.evaluate(area => [area.matches(':focus'), area.selectionStart]))
    .toEqual([true, first.length + 5]);
  await nav.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(field).toHaveValue(second);
  await picker.selectOption({ index: 0 });
  await expect(field).toHaveValue(first + ' Ita.');
  await frame.getByRole('button', { name: 'Actualizar con Collatinus', exact: true }).click();
  await expect.poll(async () => (await readStored(frame)).placements[0].vocabulary
    .find(entry => entry.meaning === 'Entrada docente')?.included).toBe(true);

  await frame.getByRole('button', { name: 'Mis cuadernos', exact: true }).click();
  await page.reload();
  await frame.getByRole('button', { name: 'Abrir cuaderno «' + title + '»' }).click();
  await expect(field).toHaveValue(first + ' Ita.');
  await expect(words.getByRole('button', { name: /^Cum ·.*lectura elegida/ })).toHaveCount(1);
  const saved = (await readStored(frame)).placements[0];
  expect(saved.text).toMatchObject({ title: 'Lectura corregida', author: 'César', work: 'De bello Gallico', reference: 'I, 1' });
  expect(saved.grammarReview).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'reading', exact: 'Cum', startUtf16: 0 })]));
  expect(saved.text.markup).toEqual(expect.arrayContaining([expect.objectContaining({ exact: 'Cum', startUtf16: first.lastIndexOf('Cum') })]));

  await frame.getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  await frame.getByRole('button', { name: 'Subir Segundo pasaje', exact: true }).click();
  await expect.poll(async () => (await readStored(frame)).placements.map(p => p.text.title))
    .toEqual(['Segundo pasaje', 'Lectura corregida']);
});

test('la vista previa ajusta el interlineado del cuaderno desde una misma preferencia', async ({ page }) => {
  const frame = await setup(page);
  const mobile = frame.locator('.edition-mobile-switch').getByRole('button', { name: 'Vista previa' });
  if (await mobile.isVisible()) await mobile.click();
  const preview = frame.locator('.edition-preview');
  await expect(preview.locator('.edition-paper')).toHaveCount(1);
  await preview.getByRole('button', { name: 'Ver cuaderno completo' }).click();
  await expect(preview.locator('.edition-paper')).toHaveCount(2);
  const paper = preview.locator('.edition-paper').first();
  const geometry = () => paper.evaluate(el => {
    const heading = el.querySelector('.edition-paper-head');
    const latin = el.querySelector('.edition-latin');
    const range = document.createRange();
    range.selectNodeContents(latin);
    const rects = [...range.getClientRects()].filter(rect => rect.width);
    return { gap: rects[0].top - heading.getBoundingClientRect().bottom,
      lines: rects.at(-1).top - rects[0].top };
  });
  const spacing = preview.getByRole('spinbutton', { name: 'Interlineado latino del cuaderno (+pt)', exact: true });
  await spacing.fill('0');
  const initial = await geometry();
  await spacing.fill('15');
  const increased = await geometry();
  // WebKit redondea glifos y alturas al mostrar una hoja ampliada o reducida.
  expect(Math.abs(initial.gap - increased.gap)).toBeLessThan(1.5);
  expect(increased.lines).toBeGreaterThan(initial.lines + 5);
  await frame.getByRole('button', { name: 'Formato y ajustes' }).click();
  const advanced = frame.locator('.atl-organize-format').getByRole('spinbutton', {
    name: 'Espacio adicional entre líneas (pt)'
  });
  await expect(advanced).toHaveValue('15');
  await expect.poll(async () => {
    const { format } = await readStored(frame);
    return Math.round(format.lineSpacingPt - format.fontSizePt * 1.2);
  }).toBe(15);
  await advanced.fill('0');
  if (await mobile.isVisible()) await mobile.click();
  await expect(spacing).toHaveValue('0');
});


test('un análisis retrasado no repinta el texto activo ni aplica decisiones de otro pasaje', async ({ page }) => {
  await page.route('**/ui/atl-repertorios.js', async route => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({ response, body: source.replace('async function analyzeLatin(latin) {', `async function analyzeLatin(latin) {
      if (latin.startsWith('Interim '))
        await new Promise(resolve => (window.releaseOldAnalyses ??= []).push(resolve));`) });
  });
  const frame = await setup(page);
  const selector = frame.getByRole('combobox', { name: 'Ir a texto del cuaderno' });
  await selector.selectOption({ label: 'Primer pasaje' });
  const field = frame.getByRole('textbox', { name: 'Texto latino', exact: true });
  await expect(field).toHaveValue(first);
  await field.fill('Interim ' + first);
  const html = frame.locator('html');
  await expect.poll(() => html.evaluate(() => window.releaseOldAnalyses?.length ?? 0)).toBeGreaterThan(1);
  await selector.selectOption({ label: 'Segundo pasaje' });
  await expect(field).toHaveValue(second);
  const latest = second + ' Pax.';
  await field.fill(latest);
  await html.evaluate(() => window.releaseOldAnalyses.splice(0).forEach(release => release()));
  await expect(frame.locator('.edition-words-status')).toBeHidden();
  await expect(field).toBeFocused();
  expect(await frame.locator('.edition-words').textContent()).toBe(latest);
  await expect.poll(async () => (await readStored(frame)).placements.map(p => p.text.latin))
    .toEqual(['Interim ' + first, latest]);
});

test('Cuadernos mantiene estable el guardado y accesibles los controles de organización y portada', async ({ page }) => {
  test.setTimeout(120000);
  const frame = await setup(page);
  await page.setViewportSize({ width: 320, height: 760 });
  const header = frame.locator('header.atl-notebook-header');
  await expect(header).toBeVisible();
  const status = header.locator('.cuaderno-header-save-state');
  await expect(status).toBeVisible();
  const widths = await status.evaluate(node => {
    const previous = node.textContent, previousState = node.getAttribute('data-state');
    try {
      return [['pending','Pendiente'], ['saving','Guardando…'], ['saved','Guardado'], ['error','Error']].map(([state,label]) => {
        node.dataset.state = state;
        node.textContent = label;
        return node.getBoundingClientRect().width;
      });
    } finally {
      node.textContent = previous;
      if (previousState === null) node.removeAttribute('data-state');
      else node.setAttribute('data-state', previousState);
    }
  });
  expect(Math.min(...widths)).toBeGreaterThan(0);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
  const bounds = await header.evaluate(root => {
    const box = root.getBoundingClientRect();
    return [...root.querySelectorAll('#btnOpen,#btnNew,#btnSave,#btnSettings,.atl-notebook-add > summary,.cuaderno-header-exports > summary')].map(control => {
      const r = control.getBoundingClientRect();
      return { label: control.textContent, fits: r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1 };
    });
  });
  expect(bounds).toHaveLength(6);
  for (const control of bounds) expect(control.fits, control.label).toBe(true);
  await frame.getByRole('button', { name: 'Organizar cuaderno', exact: true }).click();
  const organizer = frame.locator('.atl-organize-main');
  await expect(organizer).toBeVisible();
  const rows = await organizer.locator('.atl-organize-row').evaluateAll(rows => rows.map(row => {
    const box = row.getBoundingClientRect(), touch = matchMedia('(any-pointer: coarse)').matches;
    return [...row.querySelectorAll('button,select')].map(control => {
      const r = control.getBoundingClientRect();
      return { label: control.textContent, fits: r.left >= box.left - 1 && r.right <= box.right + 1,
        touchSize: !touch || r.height >= 43 };
    });
  }).flat());
  expect(rows.length).toBeGreaterThan(0);
  for (const control of rows) {
    expect(control.fits, control.label).toBe(true);
    expect(control.touchSize, control.label).toBe(true);
  }
  const format = frame.locator('.atl-organize-format');
  await format.locator(':scope > summary').click();
  const cover = format.locator('.edition-cover-editor');
  await expect(cover).toBeVisible();
  if (await cover.getAttribute('open') === null) await cover.locator(':scope > summary').click();
  const gallery = cover.locator('.edition-cover-options');
  await expect(gallery).toBeVisible();
  const photos = await gallery.evaluate(root => {
    const touch = matchMedia('(any-pointer: coarse)').matches;
    return [...root.querySelectorAll('.edition-cover-choice')].map(card => {
      const box = card.getBoundingClientRect(), control = card.querySelector('button'), r = control.getBoundingClientRect();
      return { label: control.textContent, fits: r.left >= box.left - 1 && r.right <= box.right + 1,
        touchSize: !touch || r.height >= 43 };
    });
  });
  expect(photos).toHaveLength(3);
  for (const photo of photos) {
    expect(photo.fits, photo.label).toBe(true);
    expect(photo.touchSize, photo.label).toBe(true);
  }
});

test('Cuadernos deshace y rehace el último cambio guardado sin alterar los demás pasajes',async({page})=>{
 const frame=await setup(page);
 const root=frame.locator('html');
 const field=frame.getByRole('textbox',{name:'Título del texto',exact:true});
 const stored=()=>readStored(frame);
 const original=await stored();
 const id=original.id;
 const readHistory=()=>root.evaluate(async(_,id)=>{
   const {WorkspaceRepository}=await import('../storage/workspace-repository.js');
   const workspace=new WorkspaceRepository();
   return {snapshot:await workspace.loadEdition(id),events:await workspace.history(id)};
 },id);
 const controls=frame.getByRole('group',{name:'Historial de edición del cuaderno'});
 await field.fill('Segundo pasaje revisado');
 await expect.poll(async()=>(await stored()).placements[1].text.title).toBe('Segundo pasaje revisado');
 const changed=await readHistory();
 const last=changed.events.at(-1);
 expect(last.before.placements[1].text.title).toBe('Segundo pasaje');
 expect(last.after.placements[1].text.title).toBe('Segundo pasaje revisado');
 await controls.getByRole('button',{name:'Deshacer',exact:true}).click();
 await expect(field).toHaveValue('Segundo pasaje');
 await expect.poll(async()=>(await readHistory()).snapshot.revision).toBe(changed.snapshot.revision+1);
 expect(await stored()).toEqual(last.before);
 await controls.getByRole('button',{name:'Rehacer',exact:true}).click();
 await expect(field).toHaveValue('Segundo pasaje revisado');
 await expect.poll(async()=>(await readHistory()).snapshot.revision).toBe(changed.snapshot.revision+2);
 expect(await stored()).toEqual(last.after);
 const final=await readHistory();
 expect(final.events.slice(0,changed.events.length)).toEqual(changed.events);
 expect(final.events.slice(-2).map(event=>[event.command,event.targetId])).toEqual([['undo',last.id],['redo',last.id]]);
 // Real repository CAS and backup validation; no UI-only mock.
 const result=await root.evaluate(async(_,id)=>{
   const {WorkspaceRepository,validateWorkspaceSnapshot}=await import('../storage/workspace-repository.js');
   const workspace=new WorkspaceRepository(),before=await workspace.loadEdition(id);
   const other=(await workspace.listEditions()).filter(row=>row.edition.id!==id);
   let stale=false,forged=false;
   try{await workspace.undoLast(id,before.revision-1,new Date().toISOString());}catch(error){stale=error.name==='WorkspaceConflictError';}
   const restored=await workspace.undoLast(id,before.revision,new Date().toISOString(),JSON.stringify(before.edition));
   const snapshot=await workspace.snapshot();
   validateWorkspaceSnapshot(snapshot);
   try{
     const altered=structuredClone(snapshot),event=altered.history.find(e=>e.editionId===id&&e.sequence===restored.revision);
     event.targetId='evt.forged';
     validateWorkspaceSnapshot(altered);
   }catch{forged=true;}
   const redone=await workspace.redoLast(id,restored.revision,new Date().toISOString(),JSON.stringify(restored.edition));
   const branch=await workspace.undoLast(id,redone.revision,new Date().toISOString());
   await workspace.commitEdition(id,branch.revision,{command:'ui.edit',targetId:id,timestamp:new Date().toISOString()},
     old=>({...old,title:'Nueva rama'}));
   let abandoned=false;
   try{await workspace.redoLast(id,branch.revision+1,new Date().toISOString());}catch{abandoned=true;}
   return {stale,forged,abandoned,redone:redone.edition,otherUnchanged:JSON.stringify(other)===
     JSON.stringify((await workspace.listEditions()).filter(row=>row.edition.id!==id))};
 },id);
 expect(result).toMatchObject({stale:true,forged:true,abandoned:true,otherUnchanged:true,redone:last.after});
});

test('Cuadernos recupera una versión histórica como nueva revisión y conserva las posteriores',async({page})=>{
 const frame=await setup(page),root=frame.locator('html');
 const field=frame.getByRole('textbox',{name:'Título del texto',exact:true});
 const initial=await readStored(frame),id=initial.id;
 const read=()=>root.evaluate(async(_,id)=>{
   const {WorkspaceRepository}=await import('../storage/workspace-repository.js');
   const ws=new WorkspaceRepository();return {current:await ws.loadEdition(id),events:await ws.history(id)};
 },id);
 const first=await read();
 await field.fill('Pasaje cambiado para versión');
 await expect.poll(async()=>(await readStored(frame)).placements[1].text.title).toBe('Pasaje cambiado para versión');
 const second=await read();
 const controls=frame.getByRole('group',{name:'Historial de edición del cuaderno'});
 await controls.getByRole('button',{name:'Versiones…',exact:true}).click();
 const modal=frame.locator('.modal:has(.atl-notebook-versions)');
 await expect(modal).toBeVisible();
 await modal.getByRole('combobox',{name:'Revisión del cuaderno'}).selectOption(String(first.current.revision));
 await expect(modal.locator('.atl-notebook-version-preview')).toContainText('Segundo pasaje');
 await modal.getByRole('button',{name:'Recuperar como nueva revisión',exact:true}).click();
 await expect(modal).toBeHidden();
 await expect(field).toHaveValue('Segundo pasaje');
 const restored=await read();
 expect(restored.current.revision).toBe(second.current.revision+1);
 expect(restored.current.edition).toEqual(initial);
 expect(restored.events.slice(0,second.events.length)).toEqual(second.events);
 expect(restored.events.at(-1)).toMatchObject({command:'ui.restore-version',targetId:'rev.'+first.current.revision,
   before:second.current.edition,after:first.current.edition});
 const validated=await root.evaluate(async(_,id)=>{
  const {WorkspaceRepository,validateWorkspaceSnapshot}=await import('../storage/workspace-repository.js');
  const ws=new WorkspaceRepository(),snapshot=await ws.snapshot();
  validateWorkspaceSnapshot(snapshot);
  const event=snapshot.history.filter(e=>e.editionId===id).at(-1);event.targetId='rev.999999';
  try{validateWorkspaceSnapshot(snapshot);return false;}catch{return true;}
 },id);
 expect(validated).toBe(true);
 await controls.getByRole('button',{name:'Deshacer',exact:true}).click();
 await expect(field).toHaveValue('Pasaje cambiado para versión');
});
