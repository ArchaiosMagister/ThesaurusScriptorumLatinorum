import { openShellSettings } from './scrinium-ui.mjs';
import { openBankAdd } from './scrinium-ui.mjs';
import { expect,test } from './isolated-bank.mjs';
test('copias y formularios comparten controles legibles en los tres temas',async({page})=>{
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const frame=page.frameLocator('#panel-cuaderno iframe');
 const bank=frame.getByRole('region',{name:'Banco de textos propios'});
 for(const theme of ['light','dark','oled']){
  await openShellSettings(page);
  await page.locator('#app-theme').selectOption(theme);
  await openShellSettings(page);
  await page.locator('#app-backup').click();
  const dialog=page.locator('#backup-dialog');
  await expect(dialog.getByRole('heading',{name:'Exportar',exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Recuperar copia'})).toBeDisabled();
  const root=await dialog.evaluate(el=>({overflow:el.scrollWidth-el.clientWidth,radius:parseFloat(getComputedStyle(el).borderRadius)}));
  expect(root.overflow).toBeLessThanOrEqual(1);
  expect(root.radius).toBeGreaterThanOrEqual(10);
  await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  await openBankAdd(bank);
  await bank.getByRole('button',{name:'Pegar texto'}).click();
  const modal=frame.locator('.modal').last();
  const field=modal.getByRole('textbox',{name:'Título',exact:true});
  await expect(field).toBeVisible();
  const appearance=await field.evaluate(el=>({radius:parseFloat(getComputedStyle(el).borderRadius),height:el.getBoundingClientRect().height,foreground:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));
  expect(appearance.radius).toBeGreaterThanOrEqual(7);
  expect(appearance.height).toBeGreaterThanOrEqual(40);
  expect(appearance.foreground).not.toBe(appearance.background);
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
 }
});

test('la descarga de emergencia conserva originales dañados y no permite restaurarlos automáticamente',async({page})=>{
 const {readFile}=await import('node:fs/promises');
 await page.goto('/ThesaurusScriptorumLatinorum/');
 const keys=await page.evaluate(async()=>{
  const {preserveDamagedTeacherRecord}=await import('./recovery-history.js');
  const valid='atl-v1:docente:profile:rescue-valid', broken='atl-v1:docente:profile:rescue-broken';
  const withdrawal='atl-v1:docente-retirado:atl-v1:docente:profile:rescue-withdrawn';
  const credential='atl-v1:dropbox:connection';
  const good=JSON.stringify({title:'Ficha conservada',favorite:true,note:''});
  localStorage.setItem(valid,good);
  localStorage.setItem(broken,'{registro dañado');
  localStorage.setItem(withdrawal,good);
  localStorage.setItem(credential,JSON.stringify({refresh:'secret-fixture-not-a-token'}));
  await preserveDamagedTeacherRecord({key:broken,raw:'original anterior'});
  return {valid,broken,withdrawal,credential,good};
 });
 await openShellSettings(page);
 await page.locator('#app-backup').click();
 const dialog=page.locator('#backup-dialog');
 await expect(dialog.locator('#backup-export-summary')).toContainText('Recuperación de emergencia');
 await expect(dialog.locator('#backup-export')).toBeDisabled();
 await dialog.getByText('Recuperación de emergencia',{exact:true}).click();
 const pending=page.waitForEvent('download');
 await dialog.getByRole('button',{name:'Descargar datos de emergencia'}).click();
 const download=await pending;
 expect(download.suggestedFilename()).toMatch(/^Scrinium-emergencia-.*\.json$/u);
 const buffer=await readFile(await download.path());
 const copy=JSON.parse(buffer.toString());
 expect(copy.format).toBe('administrator-textorum-latinorum-emergency');
 expect(copy.restorable).toBe(false);
 expect(copy.preferences[keys.valid]).toBe(keys.good);
 expect(copy.preferences[keys.broken]).toBe('{registro dañado');
 expect(copy.preferences[keys.withdrawal]).toBe(keys.good);
 expect(Object.hasOwn(copy.preferences,keys.credential)).toBe(false);
 expect(buffer.toString()).not.toContain('secret-fixture-not-a-token');
 expect(copy.databases['atl-v1:teacher-recovery'].stores.records.some(([,row])=>row.key===keys.broken&&row.raw==='original anterior')).toBe(true);
 await dialog.locator('#backup-file').setInputFiles({name:'emergencia.json',mimeType:'application/json',buffer});
 await expect(dialog.locator('#backup-preview')).toContainText('recuperación manual');
 await expect(dialog.getByRole('button',{name:'Recuperar copia'})).toBeDisabled();
 expect(await page.evaluate(({valid,broken,withdrawal})=>[valid,broken,withdrawal].map(key=>localStorage.getItem(key)),keys))
  .toEqual([keys.good,'{registro dañado',keys.good]);
});

test('una copia integral conserva los originales reparados incluso al recuperar una versión anterior',async({page,baseURL})=>{
 // Navigate directly to the isolated same-origin page. Visiting the app first
 // cancels in-flight module loads on navigation; WebKit may then reject the
 // same module when imported here. No editor or startup writer is needed.
 const blank=new URL('/ThesaurusScriptorumLatinorum/acceptance-backup-originals',baseURL).href;
 await page.route(blank,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Recuperación de originales</title>'}));
 await page.goto(blank);
 const result=await page.evaluate(async()=>{
  const backup=await import('./backup-store.js');
  const r=await import('./recovery-history.js');
  const name=r.teacherRecoveryName;
  const old=await backup.captureBackup({track:false});
  const first=await r.preserveDamagedTeacherRecord({key:'atl-v1:docente:profile:old',raw:'{original dañado'});
  const incoming=await backup.captureBackup({track:false});
  // Simulate transfer to another device with a different recovery archive.
  const db=await r.openLocalDatabase(name,d=>d.createObjectStore('records',{keyPath:'id'}),'Bloqueado');
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('records','readwrite');
   tx.objectStore('records').delete(first);
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
  db.close();
  const second=await r.preserveDamagedExamDraft('borrador antiguo');
  for(const copy of [incoming,old]){
   const payload=await backup.readBackupFile(JSON.stringify(copy));
   await backup.restoreExact(payload,await backup.previewExactRestore(payload));
  }
  const rows=await r.readDamagedTeacherOriginals();
  return {oldHadArchive:Object.hasOwn(old.payload.databases,name),
   incoming:incoming.payload.databases[name].records.map(([id,row])=>[id,row.raw]),
   restored:rows.map(row=>[row.id,row.raw]).sort(),first,second,
   current:localStorage.getItem('atl-v1:docente:profile:old')};
 });
 expect(result.oldHadArchive).toBe(false);
 expect(result.incoming).toEqual([[result.first,'{original dañado']]);
 expect(result.restored).toEqual([[result.first,'{original dañado'],[result.second,'borrador antiguo']].sort());
 expect(result.current).toBeNull();
});
