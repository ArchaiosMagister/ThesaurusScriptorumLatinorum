import { test as base, expect, chromium, webkit, devices } from '@playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { buildRootWorker } from '../scripts/root-pwa.mjs';

// Installed PWAs use persistent profiles. The CacheStorage semantics of
// ephemeral WebKit test contexts differ from installed applications:
// https://github.com/microsoft/playwright/issues/41618
const test = base.extend({
  requireReadableCache: [false, { option: true }],
  page: async ({ browserName, requireReadableCache }, use) => {
    const profile = await mkdtemp(join(tmpdir(), 'scrinium-pwa-profile-'));
    let context, webKitBrowser;
    try {
      const { defaultBrowserType, ...device } = devices['iPhone 13'];
      // Playwright's macOS WebKit build has no default persistent context.
      // Linux WebKit persistent profiles may expose cache names with zero entries.
      // Use the in-memory store only for the two-window test requiring old bytes.
      if (browserName === 'webkit' && (process.platform === 'darwin' || requireReadableCache)) {
        webKitBrowser = await webkit.launch();
        context = await webKitBrowser.newContext(device);
      } else context = await (browserName === 'webkit' ? webkit : chromium).launchPersistentContext(profile, {
        ...(browserName === 'webkit' ? device : { viewport: { width: 1440, height: 900 } }),
        headless: true
      });
      const page = context.pages()[0] ?? await context.newPage();
      await use(page);
    } finally {
      try { await context?.close(); await webKitBrowser?.close(); }
      finally { await rm(profile, { recursive: true, force: true }); }
    }
  }
});

const path = '/ThesaurusScriptorumLatinorum/';
const dependency = 'modulos/cuaderno-integrado/ui/boot-dependency.js';
const shell = ['manifest.webmanifest', 'shell-ui.js', 'styles.css', 'ui-tokens.css', 'pwa.js',
  'backup-ui.js', 'maintenance.js', 'recovery-history.js', 'backup-store.js', 'workspace-restore-journal.js', 'exam-file-validation.js', 'exam-draft-lock.js', 'ratified-journal.js', 'dropbox-sync.js',
  'dropbox-plan.js', 'dropbox-recovery-copy.js', 'curriculum-templates.js', 'partial-backup.js', 'pau-progress.js',
  'pau-corpus-policy.js', 'pau-storage.js', 'teacher-records.js', 'exam-format-model.js', 'bank-collections-model.js', 'exam-variants.js', 'exam-versions-model.js', 'passage-comparison.js', 'latin-preview.js', 'global-search.js', 'global-search-model.js', 'usage-history.js', 'usage-history-model.js', 'lexical-history-model.js', 'lexical-history.js', 'lexical-history.css'];

async function build(root, version) {
  for (const name of ['index.html', 'recuperar.html', 'startup.js'])
    await writeFile(join(root, name), await readFile(new URL('../app/' + name, import.meta.url)));
  for (const name of shell) await writeFile(join(root, name), name.endsWith('.webmanifest') ? '{}' : '');
  for (const name of ['pwa.js', 'dropbox-plan.js', 'ratified-journal.js'])
    await writeFile(join(root, name), await readFile(new URL('../app/' + name, import.meta.url)));
  await mkdir(dirname(join(root, dependency)), { recursive: true });
  await writeFile(join(root, dependency), 'export const version = ' + JSON.stringify(version) + ';');
  await writeFile(join(root, 'navigation.js'), [
    "import { version } from './" + dependency + "';",
    "import { updateApplication } from './pwa.js';",
    "document.getElementById('app-update').addEventListener('click', async () => { const status = document.getElementById('app-status'); const show = message => { status.hidden = false; status.textContent = message; }; try { show(await updateApplication(async () => {}, show)); } catch (error) { show(error.message); } });",
    "if (document.documentElement.dataset.scriniumStartup === 'recovering') throw Error('recovery');",
    "if (sessionStorage.getItem('fail-boot-once')) { sessionStorage.removeItem('fail-boot-once'); throw Error('interrupción'); }",
    "document.documentElement.dataset.testVersion = version;",
    "document.getElementById('tab-banco').addEventListener('click', () => { document.documentElement.dataset.clicked = 'yes'; });",
    "document.getElementById('app-status').hidden = true;"
  ].join('\n'));
  await buildRootWorker(root);
}

async function fixture(work) {
  const old = await mkdtemp(join(tmpdir(), 'scrinium-pwa-old-'));
  const next = await mkdtemp(join(tmpdir(), 'scrinium-pwa-new-'));
  await build(old, 'one');
  await build(next, 'two');
  let current = old, denyUpdate = false, denyNetwork = false;
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (denyNetwork) return res.writeHead(503).end();
      // A real, same-origin HTTP resource belonging to a different PWA.
      if (url.pathname === '/OtraAplicacion/prueba.js')
        return res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'max-age=3600' }).end('intacto');
      if (!url.pathname.startsWith(path)) return res.writeHead(404).end();
      const name = url.pathname.slice(path.length) || 'index.html';
      if (denyUpdate && name === 'sw.js') return res.writeHead(503).end();
      const type = name.endsWith('.js') ? 'text/javascript' :
        name.endsWith('.html') ? 'text/html; charset=utf-8' :
        name.endsWith('.css') ? 'text/css' : 'application/json';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(await readFile(join(current, name)));
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await work('http://127.0.0.1:' + server.address().port + path, {
      deploy(block = false) { current = next; denyUpdate = block; },
      allowUpdate() { denyUpdate = false; },
      disconnect() { denyNetwork = true; }
    });
  } finally {
    server.close();
    server.closeAllConnections();
    await Promise.all([old, next].map(root => rm(root, { recursive: true, force: true })));
  }
}

async function firstVisit(page, url, browserName) {
  // The actual root registers after navigation. This tiny runtime only replaces
  // the editor, so register its generated worker explicitly.
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-test-version', 'one');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  // Populate and verify the unrelated origin cache after controller activation,
  // not while WebKit is switching to the first controlled client.
  await page.evaluate(async () => {
    localStorage.setItem('test-docente', 'conservar');
    const cache = await caches.open('atl-app:' + location.origin + '/OtraAplicacion/:otra-revision');
    const key = new URL('/OtraAplicacion/prueba.js', location.origin).href;
    const response = await fetch(key);
    if (!response.ok) throw Error('No se pudo obtener el recurso de la otra PWA.');
    await cache.put(key, response);
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('scrinium-prueba-docente', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('cuadernos');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('cuadernos', 'readwrite');
        tx.objectStore('cuadernos').put('cuaderno conservado', 'id');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  });
  await assertPreserved(page, browserName);
}

async function assertPreserved(page, browserName) {
  // WebKit's headless test runner has exhibited unreadable CacheStorage entries
  // even in the initial document before any deployment or activation.
  // Verify the foreign namespace and both stores of user data in both engines;
  // verify the foreign response bytes in Chromium and the actual worker's
  // activate-handler unit test, where that independent fixture is reliable.
  const checkBytes = browserName === 'chromium';
  await expect.poll(() => page.evaluate(async checkBytes => {
    const key = new URL('/OtraAplicacion/prueba.js', location.origin).href;
    const names = await caches.keys();
    const cacheName = 'atl-app:' + location.origin + '/OtraAplicacion/:otra-revision';
    const cache = names.includes(cacheName) ? await caches.open(cacheName) : null;
    const notebook = await new Promise((resolve, reject) => {
      const open = indexedDB.open('scrinium-prueba-docente');
      open.onupgradeneeded = () => { open.transaction.abort(); resolve(null); };
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('cuadernos')) { db.close(); resolve(null); return; }
        const read = db.transaction('cuadernos').objectStore('cuadernos').get('id');
        read.onsuccess = () => { db.close(); resolve(read.result); };
        read.onerror = () => { db.close(); reject(read.error); };
      };
    });
    return {
      data: localStorage.getItem('test-docente'),
      notebook,
      otherCacheExists: Boolean(cache),
      ...(checkBytes ? { other: await (await cache?.match(key))?.text() } : {})
    };
  }, checkBytes), { timeout: 5000 }).toEqual({
    data: 'conservar', notebook: 'cuaderno conservado', otherCacheExists: true,
    ...(checkBytes ? { other: 'intacto' } : {})
  });
}

test('al reabrir tras un despliegue, activa la versión completa antes de iniciar la navegación', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    server.deploy();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', { timeout: 35000 });
    await page.getByRole('tab', { name: 'Banco de textos' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-clicked', 'yes');
    await assertPreserved(page, browserName);
  });
});

test('un fallo transitorio justo después de activar se recupera sin cerrar la ventana', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    await page.evaluate(() => sessionStorage.setItem('fail-boot-once', '1'));
    server.deploy();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', { timeout: 35000 });
    expect(await page.evaluate(() => sessionStorage.getItem('atl-v1:boot-retry'))).toBeNull();
    await assertPreserved(page, browserName);
  });
});

test.describe('Actualización con otra ventana activa', () => {
  test.use({ requireReadableCache: true });
test('una sincronización en otra ventana no deja el arranque en espera ni activa la actualización tarde', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    const other = await page.context().newPage();
    try {
      await other.goto(url);
      await expect(other.locator('html')).toHaveAttribute('data-test-version', 'one');
      await expect.poll(() => page.evaluate(async path => {
        const response = await caches.match(new URL(path, location.href).href);
        return response?.text();
      }, dependency)).toBe('export const version = "one";');
      await other.evaluate(() => new Promise(resolve => {
        void navigator.locks.request('atl-v1:dropbox', () => new Promise(release => {
          window.releaseSync = release;
          resolve();
        }));
      }));
      // Keep the lock in the other tab while reloading the foreground client.
      await page.bringToFront();
      server.deploy();
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-test-version', 'one', { timeout: 15000 });
      page.once('dialog', dialog => dialog.accept());
      await page.locator('#app-update').click();
      await expect(page.locator('#app-status')).toContainText('Hay un guardado en curso');
      await other.evaluate(() => window.releaseSync());
      await page.locator('#tab-banco').click();
      await expect(page.locator('html')).toHaveAttribute('data-clicked', 'yes');
      await assertPreserved(page, browserName);
    } finally { await other.close(); }
  });
});
});

test('la actualización sigue disponible si falla una importación de la cabecera', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    await page.evaluate(async dependency => {
      const prefix = 'atl-app:' + new URL('./', location.href).href + ':';
      for (const name of await caches.keys()) if (name.startsWith(prefix))
        await (await caches.open(name)).delete(new URL(dependency, location.href).href);
    }, dependency);
    server.deploy(true);
    await page.reload();
    await expect(page.locator('#startup-recovery')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('#app-status')).toContainText('No se pudo iniciar');
    server.allowUpdate();
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', { timeout: 45000 });
    await assertPreserved(page, browserName);
  });
});

test('la página independiente recupera una instalación sin borrar el espacio docente', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    server.deploy();
    await page.goto(url + 'recuperar.html');
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', { timeout: 45000 });
    await assertPreserved(page, browserName);
  });
});

base('la portada abre sin red cuando se pierde una de las dos entradas de caché', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    async function evict(path) {
      return page.evaluate(async ({ url, path }) => {
        const prefix = 'atl-app:' + url + ':';
        const names = (await caches.keys()).filter(name => name.startsWith(prefix));
        const cache = await caches.open(names[0]);
        return cache.delete(new URL(path, url).href);
      }, { url, path });
    }
    expect(await evict('./')).toBe(true);
    server.disconnect();
    if (browserName === 'chromium') await page.context().setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'one');
    await assertPreserved(page, browserName);
  });
});

test('un solo clic actualiza una ventana abierta y confirma la revisión publicada', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    const old = await page.evaluate(async () => (await (await fetch('./version.json', {cache:'no-store'})).json()).revision);
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    const release = await page.evaluate(async () => (await import('./pwa.js')).releaseVersion);
    await expect(page.locator('#app-status')).toContainText('versión ' + release);
    server.deploy();
    page.on('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', { timeout: 45000 });
    const current = await page.evaluate(async () => (await (await fetch('./version.json', {cache:'no-store'})).json()).revision);
    expect(current).not.toBe(old);
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.locator('#app-status')).toContainText('versión ' + release);
    await assertPreserved(page, browserName);
  });
});

test('dos ventanas mantienen la versión en uso hasta que la otra ventana se cierra', async ({ page, browserName }) => {
  await fixture(async (url, server) => {
    await firstVisit(page, url, browserName);
    const other = await page.context().newPage();
    try {
      await other.goto(url);
      await expect(other.locator('html')).toHaveAttribute('data-test-version', 'one');
      server.deploy();
      page.on('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
      await expect(page.locator('#app-status')).toContainText('Cierra las otras ventanas', {timeout: 35000});
      await expect(other.locator('html')).toHaveAttribute('data-test-version', 'one');
      await expect(page.locator('html')).toHaveAttribute('data-test-version', 'one');
      await assertPreserved(other, browserName);
    } finally { await other.close(); }
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-test-version', 'two', {timeout: 35000});
    await assertPreserved(page, browserName);
  });
});

test('la cabecera ejecuta el arranque firmado pero bloquea scripts y manejadores en línea no autorizados',async({page})=>{
 await fixture(async url=>{
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-test-version','one');
  await page.evaluate(()=>{
   window.testBlockedScripts=[];
   document.addEventListener('securitypolicyviolation',event=>{
    window.testBlockedScripts.push({directive:event.effectiveDirective,uri:event.blockedURI});
   });
   const injected=document.createElement('script');
   injected.textContent="document.documentElement.dataset.injectedScript='executed'";
   document.body.append(injected);
   const button=document.createElement('button');
   button.setAttribute('onclick',"document.documentElement.dataset.injectedHandler='executed'");
   document.body.append(button);
   button.click();
   button.remove();
   injected.remove();
  });
  await expect.poll(()=>page.evaluate(()=>window.testBlockedScripts.filter(item=>item.directive.startsWith('script-src')).length)).toBeGreaterThanOrEqual(2);
  expect(await page.locator('html').getAttribute('data-injected-script')).toBeNull();
  expect(await page.locator('html').getAttribute('data-injected-handler')).toBeNull();
  await page.getByRole('tab',{name:'Banco de textos'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-clicked','yes');
 });
});

// As in the previous eviction test, use a fresh context: the Linux WebKit
// persistent runner can make CacheStorage unreadable even after successful put.
base('el diagnóstico de caché distingue la descarga completa de la expulsión posterior',async({page,browserName})=>{
 await fixture(async url=>{
  await firstVisit(page,url,browserName);
  const result=await page.evaluate(async dependency=>{
   const request=message=>new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(Error('Sin respuesta: '+message));},15000);
    channel.port1.onmessage=({data})=>{
     if(data?.progress)return;
     clearTimeout(timer);channel.port1.close();resolve(data);
    };
    navigator.serviceWorker.controller.postMessage(message,[channel.port2]);
   });
   const initial=await request('cache-status');
   const prepared=await request('prepare-offline');
   const complete=await request('cache-status');
   const cache=await caches.open('atl-app:'+new URL('./',location.href).href+':'+complete.revision);
   const deleted=await cache.delete(new URL(dependency,location.href).href);
   const partial=await request('cache-status');
   return {initial,prepared,complete,deleted,partial};
  },dependency);
  expect(result.initial.ok).toBe(true);
  expect(result.prepared.ok).toBe(true);
  expect(result.complete.present).toBe(result.complete.total);
  expect(result.complete.marker).toBe(true);
  expect(result.deleted).toBe(true);
  expect(result.partial.present).toBe(result.complete.total-1);
  expect(result.partial.marker).toBe(true);
 });
});
