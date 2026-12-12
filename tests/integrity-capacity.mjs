// Run each build in a fresh process with node --expose-gc to compare peak RSS.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

const build = pathToFileURL(resolve(process.argv[2] ?? 'dist') + '/');
const { syncFingerprint } = await import(new URL('backup-store.js', build));
const { fingerprintEditorParts } = await import(new URL('dropbox-plan.js', build));
const { filterHistoryRows, historyRows } = await import(new URL('usage-history-model.js', build));
const source = JSON.parse(await readFile(new URL('../data/pau/bank.json', import.meta.url))).exchange.bank.payload.corpus.texts;
assert(source.length >= 1194);
const texts = Array.from({ length: 4000 }, (_, i) => ({ ...source[i % source.length], id: 'text-' + i }));
const editions = Array.from({ length: 400 }, (_, i) => ['edition-' + i, { revision: 3, edition: {
  title: 'Cuaderno ' + i,
  placements: Array.from({ length: 18 }, (_, j) => {
    const text = texts[(i * 18 + j) % texts.length];
    return { id: 'placement-' + i + '-' + j, text: { ...text },
      vocabulary: Array.from({ length: 12 }, (_, k) => ({ headword: 'Caesar ' + k, meaning: 'César', note: 'Edición docente de prueba' })) };
  })
} }]);
const histories = Array.from({ length: 15000 }, (_, i) => {
  const title = 'Registro ' + i, text = texts[i % texts.length];
  const id = 'exam-' + i;
  return ['atl-v1:docente:exam:' + id, { title, documentId: id, date: '2026-11-20',
    level: 'latin-ii', year: '2026-2027', type: 'partial', status: 'held',
    passages: [{ latin: text.latin, sourceId: text.id }] }];
});
const editor = { bank: { corpus: [['current', { revision: 3, corpus: { texts } }]], editions, history: [] } };
const data = { editor, usages: [], teacher: histories };
const bytes = Buffer.byteLength(JSON.stringify(data));
global.gc?.();
const rssBefore = process.memoryUsage.rss();
const times = [];
for (let run = 0; run < 3; run++) {
  const start = performance.now();
  const hash = await syncFingerprint(data);
  const end = performance.now();
  times.push({ hash, ms: Math.round(end - start) });
}
assert(times.every(row => times[0].hash === row.hash));
const partsStarted = performance.now();
const parts = await fingerprintEditorParts(editor, syncFingerprint);
const partsMs = Math.round(performance.now() - partsStarted);
const historyStarted = performance.now();
const matches = filterHistoryRows(historyRows(histories, []), {query:'caesar'});
const historyMs = Math.round(performance.now() - historyStarted);
console.log(JSON.stringify({ node: process.version, bank: texts.length, notebooks: editions.length,
  history: histories.length, bytes, times, parts: parts.length, partsMs, matches: matches.length,
  historyMs, rssBefore, peakRssKiB: process.resourceUsage().maxRSS }));
