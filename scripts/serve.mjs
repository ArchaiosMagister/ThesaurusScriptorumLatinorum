import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { isIP } from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = '/ThesaurusScriptorumLatinorum/';
const ratifiedTest = process.env.THESAURUS_RATIFIED_TEST === '1';
const candidate = process.env.THESAURUS_CANDIDATE === '1';
const bind = process.env.THESAURUS_PREVIEW_BIND || '127.0.0.1';
const lan = bind !== '127.0.0.1';
const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/u;
if (lan && (!candidate || isIP(bind) !== 4 || !privateAddress.test(bind) || !process.env.THESAURUS_PREVIEW_PASSWORD ||
    !process.env.THESAURUS_PREVIEW_CERT || !process.env.THESAURUS_PREVIEW_KEY)) {
  throw Error('La previsualización en red requiere IP privada, candidata, TLS y contraseña.');
}
const expected = lan ? createHash('sha256').update('Basic ' + Buffer.from('docente:' +
  process.env.THESAURUS_PREVIEW_PASSWORD).toString('base64')).digest() : null;
const root = fileURLToPath(new URL(candidate ? '../dist-candidate' : ratifiedTest ? '../dist-ratified' : '../dist', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

async function handle(request, response) {
  if (expected && !timingSafeEqual(expected, createHash('sha256').update(request.headers.authorization ?? '').digest())) {
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Thesaurus"','Cache-Control': 'no-store' });
    response.end('Previsualización docente privada');
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    // Simula los dos sitios de Pages solo en las pruebas locales.
    const engine = !lan && process.env.LEXICON_ENGINE_DIR;
    if (engine && /^\/LexiconClassicum\/engine-v1(?:\.json|\/[a-f0-9]{64}\/[\w/-]+\.m?js)$/u.test(pathname)) {
      const file = resolve(engine, pathname.slice('/LexiconClassicum/'.length));
      if (!file.startsWith(resolve(engine) + sep)) throw new Error('Ruta desconocida');
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': mime[extname(file)] });
      return response.end(body);
    }
    if (!pathname.startsWith(base)) throw new Error('Ruta desconocida');
    const relative = pathname.slice(base.length) + (pathname.endsWith('/') ? 'index.html' : '');
    const filename = resolve(root, relative);
    if (!filename.startsWith(root + sep)) throw new Error('Ruta desconocida');
    const body = await readFile(filename);
    response.writeHead(200, { 'Content-Type': mime[extname(filename)] || 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
}
const server = lan ? createHttpsServer({
  cert: await readFile(process.env.THESAURUS_PREVIEW_CERT),
  key: await readFile(process.env.THESAURUS_PREVIEW_KEY)
}, handle) : createServer(handle);
server.listen(lan ? 8443 : candidate ? 8125 : ratifiedTest ? 8124 : 8123, bind);
