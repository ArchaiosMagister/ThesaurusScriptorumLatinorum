import { readFile, link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { sha256, stagedBankSha256, validateRatifiedPackage } from './ratified-data.js';

const [command, source, destination, originalPath] = process.argv.slice(2);
if (!source || !destination || !originalPath || !['dry-run', 'stage', 'rollback'].includes(command)) {
  throw Error('Uso: node scripts/ratified-stage.mjs dry-run|stage|rollback ENTREGA_EXTRAÍDA DIRECTORIO_DE_PRUEBA BANCO_ORIGINAL');
}
const output = resolve(destination);
const snapshotPath = join(output, 'banco-original.json');
const stagedPath = join(output, 'entrega-ratificada-pruebas.json');
const rootName = 'MANIFIESTO-SHA256.json';
const rootDigest = 'c48b450139cc2a2d8060d3ac4ac9168fffd32d0c7b869ce7608ff4f49bebc58e';
const rootBytes = await readFile(join(source, rootName));
if (await sha256(rootBytes) !== rootDigest) throw Error('El manifiesto no corresponde a la V1 revisada.');
const manifest = JSON.parse(rootBytes);
async function verified(name) {
  const entry = manifest.files[name];
  const bytes = await readFile(join(source, name));
  if (!entry || entry.bytes !== bytes.length || entry.sha256 !== await sha256(bytes)) throw Error('Archivo incompatible: ' + name);
  return JSON.parse(bytes);
}
const original = await readFile(originalPath);
if (await sha256(original) !== '0f30e4c75c06aaa3985bb46da9d3981cacdd2324c0fe50a94f46b157ab4cdd33') {
  throw Error('El banco histórico de entrada no corresponde a la copia verificada.');
}
const paths = {
  exchange: 'banco-ampliado-candidato.json', catalogue: 'catalogo-vigente.json',
  evidence: 'evidencias-ampliadas.json', matrix: 'matriz-ampliada.json',
  guide: 'guia-ampliada-candidata.json', conflicts: 'conflictos-planificador.json',
  delta: 'delta-auditado.json', classification: 'clasificacion-forma-revisada.json',
  coverage: 'cobertura-ampliada-condicional.json'
};
const { guide, conflicts, delta, classification, coverage, ...payload } = Object.fromEntries(await Promise.all(
  Object.entries(paths).map(async ([key, name]) => [key, await verified(name)])));
const { exchange } = payload;
const checked = new Map(classification.texts.map(row => [row.id, row]));
const additions = new Map(delta.map(row => [row.id, row]));
const texts = exchange.bank.payload.corpus.texts;
if (checked.size !== 401 || additions.size !== 51 || coverage.allowPoetryDefault !== false ||
    delta.some(item => !Object.hasOwn(exchange.bank.payload.latinHashes, item.id)) ||
    texts.some(text => {
      const row = checked.get(text.id);
      return row?.literaryForm !== text.literaryForm ||
        row?.latinSha256 !== exchange.bank.payload.latinHashes[text.id] ||
        (additions.has(text.id) && JSON.stringify(additions.get(text.id)?.text) !== JSON.stringify(text));
    })) throw Error('La clasificación o el delta discrepan de la V1.');
const pairs = [...conflicts.basePairs, ...conflicts.additionalPairs].map(pair => ({
  ids: pair.ids, blockSameWorkbook: pair.blockSameWorkbook,
  warnOwnMatch: pair.warnOwnMatch ?? pair.warnDuplicateDocument
}));
const bundle = { format: 'thesaurus-ratified-test-v1', productionCertified: false, manifestSha256: rootDigest,
  ...payload, duplicates: { pairs }, tips: guide.tips };
const data = await validateRatifiedPackage(bundle);
const bytes = Buffer.from(JSON.stringify(bundle));
if (await sha256(bytes) !== stagedBankSha256) throw Error('La entrega preparada no coincide con la compilación de pruebas.');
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
    states: data.totals, evidence: data.records.size, positions: data.texts.size * data.program.length },
  addedRatifiedIds: [...data.texts.keys()].filter(id => !originalCorpus.texts.some(text => text.id === id)),
  v1DeltaIds: [...additions.keys()],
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
