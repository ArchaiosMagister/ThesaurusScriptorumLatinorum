import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { r30SealFormat, r30EditorialFormat, r30VisibleCount, sha256 } from './ratified-data.js';
import { prepareLocalSeed } from './ratified-bank.js';
import { prepareCommonOptions } from './r30-common-options.js';
import { pauCvIdentity } from './pau-cv-seed.js';
import { groupPauDuplicates } from './pau-national-storage.js';

const publicKeys = new Set(['id', 'title', 'latin', 'source', 'selectividad', 'tagIds', 'origin',
  'createdAt', 'updatedAt', 'courseIds', 'literaryForm', 'facsimileBold', 'editorialUnderlines', 'pauCv', 'teacherDocx']);
const docKeys = new Set(['title', 'author', 'work', 'reference', 'latin', 'underlines', 'vocabulary',
  'lexical', 'preverbBases', 'pauCv', 'nationalPau', 'warnings']);
const examKeys = new Set(['year', 'community', 'session', 'model', 'option', 'series', 'sourceUrl']);
const sealKeys = new Set(['format', 'scope', 'packageSha256', 'manifestSha256', 'matrixSha256',
  'r10MatrixSha256', 'independentReviewSha256', 'editorialApprovalSha256', 'counts', 'visible']);
const sourceKeys = new Set(['author', 'work', 'reference']);
const everyKey = (row, keys) => row && Object.keys(row).every(key => keys.has(key));
const privateFields = new Set(['notes', 'hecho', 'textRevisions', 'teacherRecords', 'progress', 'pauArchiveSource',
  'privateCorpus', 'privateNotes', 'drafts', 'editions', 'usage', 'recoveryHistory', 'workspace']);

function assertPublicFields(value) {
  if (Array.isArray(value)) {
    value.forEach(assertPublicFields);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) {
    if (privateFields.has(key) || (key === 'notebooks' && (!Array.isArray(nested) || nested.length)))
      throw Error('Campo privado en la entrega R30: ' + key);
    assertPublicFields(nested);
  }
}

export async function assertPublicR30(bundle, data) {
  assertPublicFields(bundle);
  for (const text of data.texts.values()) {
    if (!everyKey(text, publicKeys) || !everyKey(text.source, sourceKeys) || !everyKey(text.selectividad, examKeys) ||
        (text.teacherDocx && (!everyKey(text.teacherDocx, docKeys) || text.teacherDocx.warnings?.length)))
      throw Error('Metadatos fuera de la proyección pública: ' + text.id);
  }
  const seed = prepareLocalSeed(data, bundle.exchange);
  const project = await prepareCommonOptions(seed.texts, bundle.commonOptions);
  const visible = project(seed.texts, groupPauDuplicates(seed.texts, pauCvIdentity));
  if (visible.active.length !== (data.teachingBank ? data.texts.size - bundle.commonOptions.length : r30VisibleCount) || visible.hiddenIds.size !== bundle.commonOptions.length ||
      bundle.commonOptions.some(({ canonicalId, aliasId }) =>
        !visible.hiddenIds.has(aliasId) || !visible.membersById.get(canonicalId)?.some(row => row.id === aliasId)))
    throw Error('La proyección R30 no conserva el censo y los alias históricos.');
  return visible.active.length;
}

export function r30ReleaseConfig(seal, legacyMigration) {
  if (!everyKey(seal, sealKeys) || !everyKey(legacyMigration, new Set(['releaseSha256', 'seedIds'])))
    throw Error('El sello R30 contiene campos fuera del contrato público.');
  assertPublicFields(seal);
  return 'export const releaseSha256 = ' + JSON.stringify(seal.packageSha256) + ';\n' +
    'export const productionSeal = ' + JSON.stringify(seal) + ';\n' +
    'export const legacyReleaseSha256 = ' + JSON.stringify(legacyMigration.releaseSha256) + ';\n' +
    'export const legacySeedIds = ' + JSON.stringify(legacyMigration.seedIds) + ';\n';
}

// Verify the exact extracted Pages directory supplied by the release acceptance.
async function verifyPages(root, reviewSha256) {
  const ui = join(root, 'modulos', 'cuaderno-integrado', 'ui');
  const envelope = JSON.parse(await readFile(join(ui, 'ratified-release-seal.json'), 'utf8'));
  const { seal, legacyMigration } = envelope;
  if (!/^[a-f0-9]{64}$/u.test(reviewSha256) || (seal?.editorialApprovalSha256 ?? seal?.independentReviewSha256) !== reviewSha256)
    throw Error('La huella del dictamen independiente de Pages difiere de la del sello.');
  if (![r30SealFormat, r30EditorialFormat].includes(seal.format) || await readFile(join(ui, 'ratified-release-config.js'), 'utf8') !== r30ReleaseConfig(seal, legacyMigration))
    throw Error('Pages requiere la configuración exacta de la entrega pública R30.');
  const bank = 'ratified-release-' + seal.packageSha256 + '.json';
  if (!/^[a-f0-9]{64}$/u.test(seal.packageSha256) ||
      (await readdir(ui)).filter(name => /^ratified-release-.*\.json$/u.test(name)).sort().join(',') !== [bank, 'ratified-release-seal.json'].sort().join(','))
    throw Error('Se esperaba un solo banco público R30.');
  const { verifyProductionBank } = await import('./verify-production-bank.mjs');
  const result = await verifyProductionBank(await readFile(join(ui, bank)), seal);
  // The root worker's content inventory covers the bytes on which offline boot depends.
  const worker = await readFile(join(root, 'sw.js'), 'utf8');
  const digests = JSON.parse(/^const digests = (.+);$/mu.exec(worker)?.[1] ?? '{}');
  for (const name of [bank, 'ratified-release-config.js', 'ratified-release-seal.json']) {
    const asset = './modulos/cuaderno-integrado/ui/' + name;
    if (digests[asset] !== await sha256(await readFile(join(root, asset))))
      throw Error('La caché de Pages omite un recurso R30 o su huella es incompatible: ' + name);
  }
  async function checkFiles(directory, prefix = './') {
    for (const file of await readdir(directory, { withFileTypes: true })) {
      const path = prefix + file.name;
      if (file.isDirectory()) await checkFiles(join(directory, file.name), path + '/');
      else if (!file.isFile() ||
          (!Object.hasOwn(digests, path) && !/(?:^|\/)(?:sw|service-worker)\.js$/u.test(path)) ||
          /(?:^|\/)(?:local-audit-|corpus-de-pruebas|private-|copia-integral)/iu.test(path))
        throw Error('Archivo fuera del inventario público de Pages: ' + path);
    }
  }
  await checkFiles(root);
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2] || !process.argv[3])
    throw Error('Indica el directorio exacto de Pages y la huella del dictamen independiente.');
  verifyPages(process.argv[2], process.argv[3]).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
