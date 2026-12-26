import {test,expect} from '@playwright/test';
import {openNotebookAdd} from './scrinium-ui.mjs';
test.use({serviceWorkers:'block'});
const path='/ThesaurusScriptorumLatinorum/';
test('lectura en paralelo y recientes',async({page},info)=>{
  if(info.project.name==='iPhone'){
    await page.goto(path);
    const frame=page.frameLocator('#panel-cuaderno iframe');
    await frame.locator('.atl-bank-card').first().waitFor();
    await expect(frame.locator('.study-toggle')).toBeHidden();
    await frame.locator('.atl-bank-card').first().click();
    await expect(frame.locator('.atl-bank-reader')).toBeVisible();
    return;
  }
  if(info.project.name==='iPad')await page.setViewportSize({width:1180,height:820});
  await page.goto(path);
  const frame=page.frameLocator('#panel-cuaderno iframe');
  await frame.locator('.study-toggle').click();
  const pane=frame.locator('.study-pane');
  await expect(pane).toBeVisible();
  const first=await pane.innerText();
  await frame.locator('.atl-bank-card').nth(1).click();
  expect(await pane.innerText()).not.toBe(first);
  const bounds=await pane.boundingBox();
  expect((await frame.locator('.atl-bank-card').first().boundingBox()).width).toBeGreaterThan(300);
  expect(bounds.x).toBeGreaterThan(300);
  expect(bounds.x+bounds.width).toBeLessThanOrEqual(page.viewportSize().width);
  await page.locator('#app-search').click();
  await expect(page.locator('.recent-list')).toBeVisible({timeout:15000});
  await page.locator('#global-close').click();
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
  await expect(page.locator('.passage-tools')).toContainText('Caesar in Galliam');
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
