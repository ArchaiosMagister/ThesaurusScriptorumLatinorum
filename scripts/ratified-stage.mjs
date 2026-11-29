import { readFile, link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { sha256, validateRatifiedPackage } from './ratified-data.js';

const [command, source, destination] = process.argv.slice(2);
if (!destination || !['dry-run', 'stage', 'rollback'].includes(command)) {
  throw Error('Uso: node scripts/ratified-stage.mjs dry-run|stage|rollback ENTREGA_EXTRAÍDA DIRECTORIO_DE_PRUEBA');
}
const output = resolve(destination);
const snapshotPath = join(output, 'banco-original.json');
const stagedPath = join(output, 'entrega-ratificada-pruebas.json');
const rootName = 'Thesaurus-manifiesto-entrega-Codex.json';
const rootDigest = '85110709ee2c3354f6dfa11b34e7d4b7193353d00aecbb61da521744f0eb26c3';
const rootBytes = await readFile(join(source, rootName));
if (await sha256(rootBytes) !== rootDigest) throw Error('El manifiesto no corresponde a la entrega verificada.');
const manifest = JSON.parse(rootBytes);
const entries = new Map(manifest.files.map(entry => [entry.name, entry]));
async function verified(name) {
  const entry = entries.get(name);
  const bytes = await readFile(join(source, name));
  if (!entry || entry.bytes !== bytes.length || entry.sha256 !== await sha256(bytes)) throw Error('Archivo incompatible: ' + name);
  return bytes;
}
const original = await verified('Thesaurus-bank-2026-11-28.json');
const close = await verified(manifest.previousManifest);
const internal = new Map(JSON.parse(close).files.map(entry => [entry.name, entry.sha256]));
const base = 'entrega-revision-verbal-2/';
const paths = {
  exchange: base + '21-banco-ratificado.json', catalogue: base + '18-catalogo-ratificado.json',
  evidence: base + '15-evidencias-ratificadas.json', migration: base + '21-migracion-ratificada.json',
  matrix: base + '19-matriz-ratificada.json', duplicates: 'entrega-integrada/19-duplicados-resueltos.json',
  guide: 'entrega-D25-D26/20-guia-D25-D26.json'
};
const files = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key, name]) => {
  const bytes = await verified(name);
  if (internal.get(name) !== await sha256(bytes)) throw Error('El manifiesto interno discrepa: ' + name);
  return [key, JSON.parse(bytes)];
})));
const { guide, ...payload } = files;
const bundle = { format: 'thesaurus-ratified-test-v1', productionCertified: false, manifestSha256: rootDigest,
  ...payload, tips: guide.tips };
const data = await validateRatifiedPackage(bundle);
bundle.activeMigrationByText = Object.fromEntries(data.migrated);
const bytes = Buffer.from(JSON.stringify(bundle));
const originalCorpus = JSON.parse(original).payload.corpus;
const modifiedLatin = originalCorpus.texts.flatMap(text => {
  const candidate = data.texts.get(text.id);
  return candidate && candidate.latin !== text.latin ? [text.id] : [];
});
const metadataFields = originalCorpus.texts.map(text => {
  const candidate = data.texts.get(text.id);
  return { id: text.id, fields: Object.keys(text).filter(key => !['latin', 'tagIds'].includes(key) &&
    JSON.stringify(text[key]) !== JSON.stringify(candidate?.[key])) };
}).filter(item => item.fields.length);
const report = {
  productionCertified: false, originalSha256: await sha256(original), stagedSha256: await sha256(bytes),
  before: { texts: originalCorpus.texts.length }, after: { texts: data.texts.size, concepts: data.concepts.size,
    states: data.totals, evidence: data.records.size, historicalAssignments: files.migration.assignments.length,
    activeMigrations: [...data.migrated.values()].reduce((n, ids) => n + ids.length, 0), positions: data.texts.size * data.program.length },
  addedRatifiedIds: [...data.texts.keys()].filter(id => !originalCorpus.texts.some(text => text.id === id)),
  changedLatinIds: modifiedLatin, changedMetadataFields: metadataFields
};

async function checkFile(file, expected) {
  const bytes = await readFile(file).catch(error => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!bytes) return false;
  if (await sha256(bytes) !== expected) throw Error('La copia local difiere: ' + file);
  return true;
}

async function createOnce(path, content, digest) {
  if (await checkFile(path, digest)) return;
  const scratch = await mkdtemp(join(dirname(path), '.ratified-'));
  try {
    const candidate = join(scratch, basename(path));
    await writeFile(candidate, content);
    try { await link(candidate, path); }
    catch (error) {
      if (error.code !== 'EEXIST' || !await checkFile(path, digest)) throw error;
    }
  } finally {
    await rm(scratch, { recursive: true });
  }
}

if (command === 'stage') {
  await mkdir(output, { recursive: true });
  await createOnce(snapshotPath, original, report.originalSha256);
  await createOnce(stagedPath, bytes, report.stagedSha256);
} else if (command === 'rollback') {
  if (!await checkFile(snapshotPath, report.originalSha256)) throw Error('Falta la copia de seguridad verificada.');
  if (await checkFile(stagedPath, report.stagedSha256)) await rm(stagedPath);
}
console.log(JSON.stringify({ command, ...report }, null, 2));
