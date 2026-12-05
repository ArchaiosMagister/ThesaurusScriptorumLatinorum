import { r30VisibleCount } from './ratified-data.js';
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
