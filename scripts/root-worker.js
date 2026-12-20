const shell = ATL_SHELL;
const files = ATL_FILES;
const digests = ATL_DIGESTS;
const prefix = 'atl-app:' + self.registration.scope + ':';
const revision = ATL_REVISION;
const cacheName = prefix + revision;
const marker = new URL('./offline-disponible', self.registration.scope).href;
const urls = new Set([...shell, ...files].map(path => new URL(path, self.registration.scope).href));
const assetUrl = path => new URL(path, self.registration.scope).href;
let preparing;
const preparationPorts = new Set();
const paths = new Map([...shell, ...files].map(path => [assetUrl(path), path]));
const digestFor = path => digests[path === './' ? './index.html' : path];

async function matchesDigest(response, path) {
  if (!response?.ok || !digestFor(path)) return false;
  const bytes = await response.clone().arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('') === digestFor(path);
}

async function verifiedFetch(path) {
  const response = await fetch(new Request(assetUrl(path), { cache: 'reload' }));
  if (!await matchesDigest(response, path))
    throw new Error('Recurso no válido para esta versión: ' + path);
  return response;
}

// Verify the entire batch before writing: an interrupted batch is retried.
async function addVerified(cache, paths) {
  const responses = await Promise.all(paths.map(path => verifiedFetch(path)));
  for (let index = 0; index < paths.length; index++)
    await cache.put(assetUrl(paths[index]), responses[index]);
}

/**
 * A completed pack from the previous worker can donate unchanged responses.
 * Old packs marked merely "ready" have no per-file fingerprints: for those,
 * redownload instead of assuming that a URL still refers to identical bytes.
 */
async function previousPack() {
  const names = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== cacheName).reverse();
  let partial;
  for (const name of names) {
    const cache = await caches.open(name);
    const ready = await cache.match(marker);
    if (!ready) {
      partial ??= cache;
      continue;
    }
    let hashes = null;
    try {
      const stored = await ready.json();
      if (stored && stored.digests && typeof stored.digests === 'object' &&
          !Array.isArray(stored.digests)) hashes = stored.digests;
    } catch { /* Las versiones anteriores guardaban 'ready' sin huellas. */ }
    return { cache, hashes, complete: true };
  }
  return partial && { cache: partial, complete: false };
}

// Most installations only cache the sections they actually use. Carry those
// resources over too, without claiming that the offline pack is complete.
async function installShell(cache, previous) {
  const warm = new Set(previous && !previous.complete
    ? (await previous.cache.keys()).map(request => request.url) : []);
  const needed = [...shell, ...files.filter(path => warm.has(assetUrl(path)))];
  for (let offset = 0; offset < needed.length; offset += 6) {
    await Promise.all(needed.slice(offset, offset + 6).map(async path => {
      const url = assetUrl(path);
      const old = previous && await previous.cache.match(url);
      const reusable = old && await matchesDigest(old, path).catch(() => false);
      if (shell.includes(path)) {
        await cache.put(url, reusable ? old : await verifiedFetch(path));
        return;
      }
      // Optional runtime entries must never prevent an update on a full disk.
      if (reusable) await cache.put(url, old).catch(() => {});
    }));
  }
}

async function downloadPack(previous = null) {
  if (preparing) return preparing;
  preparing = (async () => {
    const cache = await caches.open(cacheName);
    // A browser can evict individual entries after a successful download.
    // Invalidate the marker before repair; only publish it again on success.
    await cache.delete(marker);
    for (const path of shell) {
      if (!await cache.match(assetUrl(path))) await addVerified(cache, [path]);
    }
    let reused = 0, downloaded = 0;
    for (let offset = 0; offset < files.length; offset += 8) {
      const missing = [];
      for (const path of files.slice(offset, offset + 8)) {
        const url = assetUrl(path);
        if (await cache.match(url)) { reused++; continue; }
        if (previous?.hashes?.[path] === digests[path]) {
          const retained = await previous.cache.match(url);
          if (retained && await matchesDigest(retained, path)) {
            await cache.put(url, retained);
            reused++;
            continue;
          }
        }
        missing.push(path);
      }
      if (missing.length) {
        await addVerified(cache, missing);
        downloaded += missing.length;
      }
      for (const port of preparationPorts) {
        port.postMessage({ progress: true, downloaded, reused, total: files.length });
      }
    }
    // Never mark a partial download as complete. A retry uses cached progress.
    await cache.put(marker, new Response(JSON.stringify({ digests, verified: true }), {
      headers: { 'Content-Type': 'application/json' }
    }));
    return { reused, downloaded, total: files.length };
  })().finally(() => { preparing = null; });
  return preparing;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const previous = await previousPack();
    await installShell(cache, previous);
    if (previous?.complete) await downloadPack(previous);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
  })());
});

// Inventory only the current revision. Do not fetch, repair, hash large
// dictionaries, or treat a surviving completion marker as proof of presence.
async function cacheStatus() {
  let present = 0, markerValid = false;
  if ((await caches.keys()).includes(cacheName)) {
    const cache = await caches.open(cacheName);
    const entries = new Set((await cache.keys()).map(request=>request.url));
    for (const url of urls) if (entries.has(url)) present++;
    try {
      const saved = await (await cache.match(marker))?.json();
      markerValid = saved?.verified === true &&
        Object.keys(saved.digests ?? {}).length === Object.keys(digests).length &&
        Object.entries(digests).every(([path,hash])=>saved.digests?.[path] === hash);
    } catch { /* Old or damaged marker: no completion claim. */ }
  }
  return {ok:true,revision,total:urls.size,present,marker:markerValid,preparing:Boolean(preparing)};
}

self.addEventListener('message', event => {
  if (event.data === 'cache-status') {
    event.waitUntil(cacheStatus().then(
      result=>event.ports[0]?.postMessage(result),
      ()=>event.ports[0]?.postMessage({ok:false,revision})
    ));
    return;
  }
  if (event.data === 'revision') {
    event.ports[0]?.postMessage({ revision });
    return;
  }
  if (event.data === 'activation-policy') {
    event.ports[0]?.postMessage({ policy: 'exclusive-window-v1' });
    return;
  }
  if (event.data === 'activate') {
    event.waitUntil((async () => {
      // The requester has finished saving. Every other editing window,
      // including a legacy shell that cannot coordinate, retains its version.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const requester = windows.find(client => client.id === event.source?.id);
      const shellPaths = new Set(['./', './index.html', './recuperar.html']
        .map(path => new URL(path, self.registration.scope).pathname));
      const inScope = client => client.url.startsWith(self.registration.scope);
      const topLevel = client => {
        if (client.frameType === 'nested') return false;
        if (client.frameType === 'top-level' || client.frameType === 'auxiliary') return true;
        const path = new URL(client.url).pathname;
        return shellPaths.has(path) || /\/modulos\/.*\.html$/u.test(path);
      };
      if (!requester || !inScope(requester) || !shellPaths.has(new URL(requester.url).pathname) ||
          windows.some(client => client !== requester && inScope(client) && topLevel(client))) {
        event.ports[0]?.postMessage({ ok: false, message: 'Actualización pendiente. Cierra las otras ventanas de Scrinium y vuelve a pulsar Actualizar.' });
        return;
      }
      await self.skipWaiting();
      event.ports[0]?.postMessage({ ok: true });
    })().catch(error => event.ports[0]?.postMessage({ ok: false, message: error.message })));
    return;
  }
  if (event.data === 'prepare-offline') {
    const port = event.ports[0];
    if (port) preparationPorts.add(port);
    event.waitUntil(downloadPack().then(
      result => port?.postMessage({ ok: true, ...result }),
      error => port?.postMessage({ ok: false, message: error.message })
    ).finally(() => preparationPorts.delete(port)));
  }
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.hash = '';
  if (event.request.method !== 'GET') return;
  // OAuth and other root navigations with parameters retain their original path.
  if (url.search && (url.pathname === new URL('./', self.registration.scope).pathname ||
      url.pathname === new URL('./index.html', self.registration.scope).pathname)) return;
  url.search = '';
  if (!urls.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(url.href);
    if (saved) return saved;
    const path = paths.get(url.href);
    // Both readers ship the same Collatinus data. Only reuse verified bytes
    // when the release manifest confirms the two files are identical.
    const shared = path.match(/\/vendor\/collatinus\/(datos|incluidos)\.js$/u);
    if (shared) {
      const source = './modulos/examinator/js/' + shared[1] + '.js';
      if (digests[source] === digests[path]) {
        const duplicate = await cache.match(assetUrl(source));
        if (duplicate) return duplicate;
      }
    }
    const root = path === './' || path === './index.html';
    if (root) {
      // Both URLs are built from the same signed document. A browser can
      // evict just one cache entry while the other can still open offline.
      const alternate = await cache.match(assetUrl(path === './' ? './index.html' : './'));
      if (await matchesDigest(alternate, path).catch(() => false)) return alternate;
    }
    // La V1 viaja con su SHA-256 en la URL y el cargador verifica sus bytes.
    // Evita duplicar un recurso grande en memoria en el trabajador de Safari.
    if (/\/ratified-release-[0-9a-f]{64}\.json$/u.test(url.pathname)) return fetch(event.request);
    // Never mix an old application with a newer deployment's uncached files.
    // Online loading is still available as long as the bytes match this worker.
    try {
      const response = await verifiedFetch(path);
      // Retain already verified runtime resources as well, even when the user
      // has not requested a complete offline pack. Quota errors must not block
      // the online response.
      try { await cache.put(url.href, response.clone()); }
      catch { /* The complete offline marker is still managed by downloadPack. */ }
      return response;
    } catch (error) {
      // If the root HTML itself was evicted, provide a recovery entry that the
      // old worker does not need to know about. Never substitute HTML for JS.
      if (event.request.mode === 'navigate' && root) {
        return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scrinium</title><h1>Scrinium</h1><p>No se ha podido abrir esta versión.</p><p><a href="./recuperar.html">Recuperar el arranque sin borrar datos</a></p></html>', {
          status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
      throw error;
    }
  })());
});
