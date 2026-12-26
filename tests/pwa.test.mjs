import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, webcrypto } from 'node:crypto';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildRootWorker } from '../scripts/root-pwa.mjs';

const shell = ['index.html', 'manifest.webmanifest', 'navigation.js', 'latin-preview.js', 'shell-ui.js', 'styles.css', 'ui-tokens.css', 'pwa.js',
  'backup-ui.js', 'maintenance.js', 'recovery-history.js', 'backup-store.js', 'workspace-restore-journal.js', 'exam-file-validation.js', 'exam-draft-lock.js', 'ratified-journal.js', 'dropbox-sync.js', 'dropbox-plan.js', 'dropbox-recovery-copy.js', 'curriculum-templates.js', 'partial-backup.js', 'pau-progress.js', 'pau-corpus-policy.js', 'pau-storage.js', 'teacher-records.js', 'exam-format-model.js', 'bank-collections-model.js', 'exam-variants.js', 'exam-versions-model.js', 'passage-comparison.js', 'global-search.js', 'global-search-model.js', 'usage-history.js', 'usage-history-model.js', 'lexical-history-model.js', 'lexical-history.js', 'lexical-history.css'];

function memoryCaches(network) {
  const databases = new Map();
  const asUrl = value => typeof value === 'string' ? value : value.url;
  return {
    async keys() { return [...databases.keys()]; },
    async delete(name) { return databases.delete(name); },
    async open(name) {
      if (!databases.has(name)) {
        const entries = new Map();
        databases.set(name, {
          async match(key) {
            const entry = entries.get(asUrl(key));
            if (entry) return new Response(entry.bytes.slice(0), entry.options);
          },
          async put(key, response) {
            entries.set(asUrl(key), { bytes: await response.arrayBuffer(),
              options: { status: response.status, headers: response.headers } });
          },
          async delete(key) { return entries.delete(asUrl(key)); },
          async keys() { return [...entries.keys()].map(url=>({url})); },
          async addAll(requests) {
            // Cache.addAll is atomic for each batch.
            const results = await Promise.all(requests.map(async request => {
              const response = await network(request);
              if (!response.ok) throw Error('HTTP ' + response.status);
              return [request.url, response];
            }));
            for (const [url, response] of results) await this.put(url, response);
          }
        });
      }
      return databases.get(name);
    }
  };
}

function simulatedWorker(source, caches, scope, network, windows = []) {
  const handlers = new Map();
  const self = {
    registration: { scope },
    clients: { async claim() {}, async matchAll() { return windows; } },
    async skipWaiting() {},
    addEventListener(name, listener) { handlers.set(name, listener); }
  };
  runInNewContext(source, { self, caches, Response, Request, URL, crypto: webcrypto, fetch: network });
  return async (type, data = null) => {
    const tasks = [], messages = [];
    const event = {
      data,
      source: { id: 'current' },
      request: type === 'fetch' ? new Request(data) : undefined,
      respondWith(task) { tasks.push(task.then(value => messages.push(value))); },
      ports: [{ postMessage(message) { messages.push(message); } }],
      waitUntil(task) { tasks.push(task); }
    };
    handlers.get(type)(event);
    await Promise.all(tasks);
    return messages.at(-1);
  };
}

test('la PWA reanuda un paquete incompleto y migra solo recursos con igual SHA-256', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tsl-pwa-cache-'));
  const scope = 'https://example.test/ThesaurusScriptorumLatinorum/';
  const assets = Array.from({ length: 10 }, (_, index) =>
    'modulos/examinator/asset-' + String(index).padStart(2, '0') + '.js');
  try {
    for (const path of [...shell, ...assets, 'modulos/examinator/sw.js']) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), 'contenido de ' + path);
    }
    let deny = 'modulos/examinator/asset-09.js';
    let corrupt = null;
    const requests = [];
    const network = async request => {
      const path = new URL(request.url).pathname.slice(new URL(scope).pathname.length);
      requests.push(path);
      if (path === deny) return new Response('bloqueado', { status: 503 });
      if (path === corrupt) return new Response('bytes de otra versión');
      return new Response(await readFile(join(root, path || 'index.html')));
    };
    const caches = memoryCaches(network);
    await buildRootWorker(root);
    const oldSource = await readFile(join(root, 'sw.js'), 'utf8');
    const digestMatch = oldSource.match(/const digests = (\{[^\n;]+\});/);
    assert.ok(digestMatch, 'el Service Worker incluye huellas individuales');
    const hashes = JSON.parse(digestMatch[1]);
    assert.equal(hashes['./' + assets[0]],
      createHash('sha256').update('contenido de ' + assets[0]).digest('hex'));
    assert.equal(hashes['./modulos/examinator/sw.js'], undefined,
      'no se añade un segundo Service Worker al paquete');

    const first = simulatedWorker(oldSource, caches, scope, network);
    await first('install');
    assert.equal((await caches.keys()).length, 1);
    const initialStatus = await first('message','cache-status');
    assert.equal(initialStatus.ok,true);
    assert.ok(initialStatus.present < initialStatus.total);
    assert.equal(initialStatus.marker,false);
    const interrupted = await first('message', 'prepare-offline');
    assert.equal(interrupted.ok, false);
    const oldCache = await caches.open((await caches.keys())[0]);
    assert.equal(await oldCache.match(new URL('offline-disponible', scope).href), undefined,
      'no debe darse por completo el paquete si falla un lote');

    deny = null;
    corrupt = assets[9];
    const invalid = await first('message', 'prepare-offline');
    assert.equal(invalid.ok, false, 'una respuesta HTTP 200 con contenido diferente se rechaza');
    assert.equal(await oldCache.match(new URL('offline-disponible', scope).href), undefined);
    await assert.rejects(first('fetch', new URL(assets[9] + '?v=1', scope).href), /no válido/);
    corrupt = null;
    const online = await first('fetch', new URL(assets[9], scope).href);
    assert.equal(await online.text(), 'contenido de ' + assets[9]);
    const resumed = await first('message', 'prepare-offline');
    assert.deepEqual({ ok: resumed.ok, downloaded: resumed.downloaded, reused: resumed.reused },
      { ok: true, downloaded: 1, reused: 9 });
    const again = await first('message', 'prepare-offline');
    assert.deepEqual({ ok: again.ok, downloaded: again.downloaded, reused: again.reused },
      { ok: true, downloaded: 0, reused: 10 });
    const rootUrl = new URL('./', scope).href;
    const indexUrl = new URL('index.html', scope).href;
    await oldCache.delete(rootUrl);
    deny = 'index.html';
    assert.equal(await (await first('fetch', rootUrl)).text(), 'contenido de index.html');
    await oldCache.put(rootUrl, await oldCache.match(indexUrl));
    await oldCache.delete(indexUrl);
    assert.equal(await (await first('fetch', indexUrl)).text(), 'contenido de index.html');
    await oldCache.put(rootUrl, new Response('documento sin la huella de esta revisión'));
    await assert.rejects(first('fetch', indexUrl), /no válido/);
    deny = null;
    await oldCache.delete(rootUrl);
    // Simulate eviction after the ready marker was written.
    const requestCount = requests.length;
    const beforeEviction = await first('message','cache-status');
    assert.equal(beforeEviction.marker,true);
    // The root fallback reads the alternate response without recreating either alias.
    assert.equal(beforeEviction.present,beforeEviction.total-2);
    await oldCache.delete(new URL('styles.css', scope).href);
    const afterEviction = await first('message','cache-status');
    assert.equal(afterEviction.marker,true,'a surviving marker does not imply all assets exist');
    assert.equal(afterEviction.present,beforeEviction.present-1);
    assert.equal(requests.length,requestCount,'diagnostic never fetches or repairs');
    await oldCache.delete(new URL(assets[9], scope).href);
    deny = assets[9];
    assert.equal((await first('message', 'prepare-offline')).ok, false);
    assert.equal(await oldCache.match(new URL('offline-disponible', scope).href), undefined);
    assert.ok(await oldCache.match(new URL('styles.css', scope).href));
    deny = null;
    assert.equal((await first('message', 'prepare-offline')).downloaded, 1);
    assert.ok(await oldCache.match(new URL('offline-disponible', scope).href));
    const completeStatus = await first('message','cache-status');
    assert.equal(completeStatus.present,completeStatus.total);
    assert.equal(completeStatus.marker,true);
    const unchanged = assets[8];
    const originalRequests = requests.filter(path => path === unchanged).length;

    await writeFile(join(root, assets[0]), 'nueva revisión del primer fichero');
    await buildRootWorker(root);
    const newSource = await readFile(join(root, 'sw.js'), 'utf8');
    assert.notEqual(oldSource, newSource, 'cambiar un recurso cambia la revisión');
    deny = unchanged; // La migración debe funcionar sin acceder al servidor para este archivo.
    // Another device has only opened the editor, without preparing offline mode.
    const partial = memoryCaches(network);
    const warm = await partial.open('atl-app:' + scope + ':partial');
    const url = path => new URL(path, scope).href;
    for (const path of [unchanged, assets[0]]) await warm.put(url(path), await oldCache.match(url(path)));
    await warm.put(url(assets[1]), new Response('datos dañados'));
    const update = simulatedWorker(newSource, partial, scope, network);
    await update('install');
    await update('activate');
    const updated = await partial.open((await partial.keys())[0]);
    assert.equal((await update('message', 'cache-status')).marker, false);
    assert.equal(await (await update('fetch', url(unchanged))).text(), 'contenido de ' + unchanged);
    assert.equal(await updated.match(url(assets[0])), undefined);
    assert.equal(await updated.match(url(assets[1])), undefined);

    const next = simulatedWorker(newSource, caches, scope, network);
    await next('install');
    assert.equal(requests.filter(path => path === unchanged).length, originalRequests);
    assert.equal(requests.filter(path => path === assets[0]).length, 2,
      'solo se descarga de nuevo el archivo que ha cambiado');
    const names = await caches.keys();
    assert.equal(names.length, 2, 'el paquete viejo no se borra durante la instalación');
    const newCache = await caches.open(names[1]);
    assert.equal(await (await newCache.match(new URL(unchanged, scope).href)).text(),
      'contenido de ' + unchanged);
    const otherWindows = [{ id: 'other', url: scope, frameType: 'top-level' },
      { id: 'current', url: scope, frameType: 'top-level' }];
    const guarded = simulatedWorker(newSource, caches, scope, network, otherWindows);
    const blocked = await guarded('message', 'activate');
    assert.equal(blocked.ok, false);
    otherWindows[0] = { id: 'legacy', url: new URL('modulos/examinator/index.html', scope).href };
    assert.equal((await guarded('message', 'activate')).ok, false);
    assert.equal((await guarded('message', 'activation-policy')).policy, 'exclusive-window-v1');
    otherWindows[0].frameType = 'nested';
    assert.equal((await guarded('message', 'activate')).ok, true);
    const foreignName = 'atl-app:https://example.test/ScholaClassica/:otra-revision';
    const foreignUrl = 'https://example.test/ScholaClassica/prueba.js';
    await (await caches.open(foreignName)).put(foreignUrl, new Response('intacto'));
    await next('activate');
    assert.deepEqual((await caches.keys()).sort(), [names[1], foreignName].sort(),
      'al activar se limpia solo la caché antigua de Scrinium');
    assert.equal(await (await (await caches.open(foreignName)).match(foreignUrl)).text(), 'intacto',
      'una PWA del mismo origen conserva tanto su caché como sus recursos');
    const ready = JSON.parse(await (await newCache.match(new URL('offline-disponible', scope).href)).text());
    assert.match(ready.digests['./' + assets[0]], /^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test('la identidad PWA es exclusiva y permanece dentro del ámbito publicado', async () => {
  const manifest = JSON.parse(await readFile(new URL('../app/manifest.webmanifest', import.meta.url), 'utf8'));
  const url = new URL('https://example.test/ThesaurusScriptorumLatinorum/manifest.webmanifest');
  const start = new URL(manifest.start_url, url);
  assert.equal(new URL(manifest.id, start.origin).pathname, '/ThesaurusScriptorumLatinorum/');
  assert.equal(start.href, new URL(manifest.scope, url).href);
});

test('la caché inicial incluye todas las dependencias estáticas transitivas de la cabecera', async () => {
  const root = await mkdtemp(join(tmpdir(), 'scrinium-static-shell-'));
  try {
    const bridge = 'modulos/cuaderno-integrado/ui/bridge.js';
    const model = 'modulos/cuaderno-integrado/core/model.js';
    const optional = 'modulos/cuaderno-integrado/ui/optional.js';
    for (const path of [...shell, bridge, model, optional]) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), '// ' + path);
    }
    await writeFile(join(root, 'navigation.js'), "import { x } from './" + bridge + "';\nvoid import('./" + optional + "');\n");
    await writeFile(join(root, bridge), "export {\n  x\n} from '../core/model.js';\n");
    await writeFile(join(root, model), "export const x = 1;");
    await buildRootWorker(root);
    const source = await readFile(join(root, 'sw.js'), 'utf8');
    const initial = JSON.parse(source.match(/const shell = (\[[^\n;]+\]);/)[1]);
    const remaining = JSON.parse(source.match(/const files = (\[[^\n;]+\]);/)[1]);
    assert.ok(initial.includes('./' + bridge));
    assert.ok(initial.includes('./' + model));
    assert.ok(!remaining.includes('./' + bridge));
    assert.ok(!remaining.includes('./' + model));
    assert.ok(remaining.includes('./' + optional));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test('todas las dependencias estáticas locales de app pertenecen al paquete inicial de la PWA', async () => {
  const app = new URL('../app/', import.meta.url);
  const local = (await readdir(app, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.js')).map(entry => entry.name);
  const root = await mkdtemp(join(tmpdir(), 'scrinium-real-shell-inventory-'));
  try {
    await mkdir(join(root, 'modulos'));
    for (const name of shell) await writeFile(join(root, name), '// ' + name);
    // Construct the exact graph of relative root-to-root imports in the real
    // app. Compiled dependencies under modulos are covered by the other test.
    for (const name of local) {
      const source = await readFile(new URL(name, app), 'utf8');
      const dependencies = [...source.matchAll(/(?:^|\n)[\t ]*(?:import[\t ]+(?:[^;'"]*?\bfrom[\t \r\n]+)?|export[\t ]+(?:\*[^;'"]*?|\{[^}]*\})[\t \r\n]+from[\t \r\n]+)(['"])(\.\/[^'"/\r\n]+\.js)\1/g)];
      const imports = dependencies.map(match => 'import ' + JSON.stringify(match[2]) + ';');
      if (shell.includes(name)) await writeFile(join(root, name), imports.join('\n') + '\n');
    }
    await buildRootWorker(root);
    const worker = await readFile(join(root, 'sw.js'), 'utf8');
    const initial = JSON.parse(worker.match(/const shell = (\[[^\n;]+\]);/)[1]);
    const digests = JSON.parse(worker.match(/const digests = (\{[^\n;]+\});/)[1]);
    assert.ok(initial.includes('./shell-ui.js'));
    assert.match(digests['./shell-ui.js'], /^[a-f0-9]{64}$/);
    assert.ok(initial.includes('./exam-file-validation.js'));
    assert.match(digests['./exam-file-validation.js'], /^[a-f0-9]{64}$/);
    await writeFile(join(root, 'navigation.js'), "import './unlisted-ui.js';\n");
    await assert.rejects(() => buildRootWorker(root), /Dependencia estática fuera del paquete PWA.*unlisted-ui\.js/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('la política CSP firma exclusivamente el arranque incrustado de ambas páginas',async()=>{
 const root=await mkdtemp(join(tmpdir(),'scrinium-csp-'));
 try{
  await mkdir(join(root,'modulos'));
  for(const name of shell) await writeFile(join(root,name),'// '+name);
  for(const name of ['index.html','recuperar.html','startup.js'])
   await writeFile(join(root,name),await readFile(new URL('../app/'+name,import.meta.url)));
  await buildRootWorker(root);
  for(const name of ['index.html','recuperar.html']){
   const html=await readFile(join(root,name),'utf8');
   const csp=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/u)[1];
   const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)];
   assert.equal(scripts.length,1);
   const hash=createHash('sha256').update(scripts[0][1]).digest('base64');
   assert.ok(csp.includes("script-src 'self' 'sha256-"+hash+"';"));
   assert.ok(!csp.match(/script-src[^;]*'unsafe-(?:inline|eval)'/u));
   assert.ok(csp.includes("base-uri 'none'"));
   assert.ok(csp.includes("object-src 'none'"));
   assert.ok(csp.includes("frame-src 'self'"));
   assert.ok(csp.includes("connect-src 'self' https://api.dropboxapi.com https://content.dropboxapi.com"));
   assert.ok(html.indexOf('Content-Security-Policy')<scripts[0].index);
   assert.ok(!html.includes('<script src="./startup.js">'));
  }
  // An upstream edit that accidentally drops the policy must fail the build.
  for(const name of ['index.html','recuperar.html']){
   const html=await readFile(new URL('../app/'+name,import.meta.url),'utf8');
   await writeFile(join(root,name),html.replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/u,''));
  }
  await assert.rejects(()=>buildRootWorker(root),/Política de scripts de arranque ausente/);
 }finally{await rm(root,{recursive:true,force:true});}
});
