import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import vm from 'node:vm';

const [bankFile, assetsDir, output] = process.argv.slice(2);
if (!output) throw Error('Uso: node scripts/ratified-collatinus.mjs BANCO DIRECTORIO_MOTOR PREFIJO_SALIDA');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bankBytes = await readFile(bankFile);
const bank = JSON.parse(bankBytes);
const assets = new Map(await Promise.all(['datos', 'incluidos', 'shim', 'motor', 'worker'].map(async name => {
  const file = name + '.js';
  return [file, await readFile(assetsDir + '/' + file)];
})));
const context = vm.createContext({ setTimeout, console, TextDecoder, TextEncoder, URL });
context.self = context;
const load = name => vm.runInContext(assets.get(name).toString('utf8'), context, { filename: name });
let receive, reply;
context.importScripts = (...names) => names.forEach(load);
context.addEventListener = (type, listener) => { if (type === 'message') receive = listener; };
context.postMessage = value => { reply = value; };
load('worker.js');

const stream = createWriteStream(output + '.jsonl', { flags: 'wx' });
const forms = new Map();
const occurrences = { total: 0, analyzed: 0, ambiguous: 0 };
let index = 0;
for (const { id, latin } of bank.bank.payload.corpus.texts) {
  reply = undefined;
  await receive({ data: { id: ++index, method: 'analyze', args: { text: latin } } });
  if (reply?.id !== index || reply.error || !Array.isArray(reply.result)) throw Error(id + ': ' + reply?.error);
  const tokens = [];
  for (const token of reply.result) {
    if (!/\p{L}/u.test(token.w)) continue;
    if (latin.slice(token.s, token.e) !== token.w) throw Error(id + ': ancla Collatinus ' + JSON.stringify(token));
    const query = token.w.normalize('NFC').toLowerCase().replaceAll('æ', 'ae').replaceAll('œ', 'oe');
    const readings = new Set((token.cands ?? []).flatMap(candidate => (candidate.morphos?.length ? candidate.morphos : [''])
      .map(morphology => JSON.stringify([candidate.lid, candidate.pos, morphology]))));
    const analyzed = readings.size > 0;
    const ambiguous = readings.size > 1;
    occurrences.total++;
    occurrences.analyzed += Number(analyzed);
    occurrences.ambiguous += Number(ambiguous);
    const form = forms.get(query) ?? { count: 0, analyzed: 0, ambiguous: 0 };
    form.count++;
    form.analyzed += Number(analyzed);
    form.ambiguous += Number(ambiguous);
    forms.set(query, form);
    tokens.push({ exact: token.w, startUtf16: token.s, endUtf16: token.e, query, analyzed, ambiguous,
      candidates: token.cands ?? [], selected: token.sel ?? null });
  }
  if (!stream.write(JSON.stringify({ id, latinSha256: hash(latin), tokens }) + '\n')) await once(stream, 'drain');
}
stream.end();
await finished(stream);
const summary = {
  node: process.version,
  method: 'Léxico y candidatos de Collatinus integrado. Las lecturas necesitan contraste contextual.',
  bankSha256: hash(bankBytes), texts: index, occurrences,
  forms: { total: forms.size, analyzed: [...forms.values()].filter(form => form.analyzed).length,
    ambiguous: [...forms.values()].filter(form => form.ambiguous).length },
  assets: Object.fromEntries([...assets].map(([name, bytes]) => [name, hash(bytes)])),
  formCounts: Object.fromEntries([...forms].sort(([a], [b]) => a.localeCompare(b, 'la')))
};
await writeFile(output + '.json', JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
console.log({ ...summary, formCounts: undefined });
