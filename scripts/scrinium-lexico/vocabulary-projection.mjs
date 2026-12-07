import { createLexicalDocument } from './integration.mjs';
import { makeRecognizer } from './recognizer.mjs';
import { editorialProtectedRanges, examLegacyProtected, notebookLegacyProtected, formatIntegratedGloss, projectIntegratedVocabulary } from './scrinium-bridge.mjs';

export const notebookLexicalId = 'cuaderno:pasaje';
export const examLexicalId = 'examen:texto';
export const literatureLexicalId = 'examen:literatura';

// Version 2 snapshots can restore confirmed entries when the repertory changes.
const confirmedOnly = makeRecognizer([], []);
const lexicalRevisions = 'scriniumLexical';
const maxRevisions = 32;
const maxSnapshotLength = 500_000;

export function readLexicalRevision(owner, latin) {
  return owner?.[lexicalRevisions]?.find(snapshot => snapshot.state.latin === latin);
}

export function updateLexicalRevisions(owner, snapshot, previous) {
  const current = readLexicalRevision(owner, snapshot.state.latin);
  if (current !== previous && JSON.stringify(current) !== JSON.stringify(previous))
    throw new Error('Las decisiones léxicas han cambiado. Vuelve a abrir la ficha.');
  const revisions = (owner[lexicalRevisions] ?? []).filter(entry => entry !== current);
  if (revisions.length >= maxRevisions || JSON.stringify(snapshot).length > maxSnapshotLength)
    throw new Error('Se ha alcanzado el límite de conservación de decisiones léxicas.');
  return [...revisions, snapshot];
}

function project(snapshot, { documentId, latin, rows, tokens = [], lidOf, isProtected, mode }) {
  return projectIntegratedVocabulary({
    engine: confirmedOnly, saved: snapshot, documentId, latin, rows, tokens, lidOf, isProtected, mode,
    groupIndexContract: tokens.every((token, index) => token.i === index) ? 'token-index' : 'unknown',
  });
}

export function validateLexicalRevisions(revisions, documentId) {
  if (revisions === undefined) return;
  if (!Array.isArray(revisions) || revisions.length > maxRevisions) throw new Error('Historial léxico inválido.');
  const texts = new Set();
  for (const snapshot of revisions) {
    const latin = snapshot?.state?.latin;
    if (typeof latin !== 'string' || latin.length > 200_000 || texts.has(latin) ||
        snapshot.documentId !== documentId || JSON.stringify(snapshot).length > maxSnapshotLength)
      throw new Error('Revisión léxica inválida.');
    const doc = createLexicalDocument({
      engine: confirmedOnly, documentId, latin, protectedRanges: editorialProtectedRanges(latin),
    });
    try { doc.restore(snapshot); } finally { doc.dispose(); }
    texts.add(latin);
  }
}

const notebookAnalyses = new Map();
const notebookAnalysesByPlacement = new WeakMap();
const notebookAnalysisKey = placement => JSON.stringify([placement.text.latin, placement.grammarReview]);

export function hasNotebookLexicalAnalysis(placement) {
  return Boolean(notebookAnalysesByPlacement.get(placement)?.tokens || notebookAnalyses.get(notebookAnalysisKey(placement))?.tokens);
}

export function prepareNotebookLexicalAnalysis(placement, analyze) {
  const latin = placement.text.latin;
  if (!readLexicalRevision(placement, latin)) return Promise.resolve(false);
  const key = notebookAnalysisKey(placement);
  const direct = notebookAnalysesByPlacement.get(placement);
  if (direct) return direct.ready;
  const cached = notebookAnalyses.get(key);
  if (cached) {
    notebookAnalysesByPlacement.set(placement, cached);
    return cached.ready;
  }
  const entry = {};
  entry.ready = Promise.resolve().then(() => analyze(placement)).then(tokens => {
    entry.tokens = tokens;
    return true;
  }).catch(() => {
    if (notebookAnalyses.get(key) === entry) notebookAnalyses.delete(key);
    notebookAnalysesByPlacement.delete(placement);
    return false;
  });
  notebookAnalyses.set(key, entry);
  notebookAnalysesByPlacement.set(placement, entry);
  if (notebookAnalyses.size > 24) notebookAnalyses.delete(notebookAnalyses.keys().next().value);
  return entry.ready;
}

// The DOCX validator reconstructs every placement before rendering.
export function inheritPreparedNotebookAnalysis(source, validated) {
  const previous = new Map(source.placements.map(placement => [placement.id, placement]));
  for (const placement of validated.placements) {
    const original = previous.get(placement.id);
    if (!original || notebookAnalysisKey(original) !== notebookAnalysisKey(placement)) continue;
    const analysis = notebookAnalysesByPlacement.get(original);
    if (analysis?.tokens) notebookAnalysesByPlacement.set(placement, analysis);
  }
}

export function notebookVocabularyRows(placement) {
  const snapshot = readLexicalRevision(placement, placement.text.latin);
  if (!snapshot) return placement.vocabulary;
  try {
    const { plan, legacy } = project(snapshot, {
      documentId: notebookLexicalId, latin: placement.text.latin, rows: placement.vocabulary,
      tokens: (notebookAnalysesByPlacement.get(placement) ?? notebookAnalyses.get(notebookAnalysisKey(placement)))?.tokens ?? [],
      lidOf: row => row.collatinusLid,
      isProtected: row => notebookLegacyProtected(row) || row.collatinusPreferred ||
        row.collatinusProper || row.explicitSelection !== false,
      mode: placement.vocabularySelectionMode === 'todo' ? 'all' : 'choose',
    });
    return [...legacy.filter(entry => !entry.hiddenByGroup).map(entry => entry.row), ...plan.groups.map(group => ({
      headword: group.headword, meaning: group.meaning, lexicalKind: group.kind, included: true,
    }))];
  } catch {
    return placement.vocabulary;
  }
}

export function examVocabularyRows(exam, rows) {
  const latin = exam.texto;
  const snapshot = readLexicalRevision(exam, latin);
  if (!snapshot) return rows;
  try {
    const { plan, legacy } = project(snapshot, {
      documentId: examLexicalId, latin, rows,
      tokens: exam.textAnalyzed === latin ? exam.tokens : [],
      lidOf: row => row.lid,
      isProtected: row => examLegacyProtected(row) || (row.on && row.explicitSelection !== false),
      mode: exam.vocMode === 'todo' ? 'all' : 'choose',
    });
    return [...legacy.filter(entry => !entry.hiddenByGroup).map(entry => entry.row),
      ...plan.groups.map(group => ({ head: group.headword, trad: group.meaning, lexicalKind: group.kind }))];
  } catch {
    return rows;
  }
}

export function lexicalGloss(row, legacyFormatter) {
  return row.lexicalKind
    ? formatIntegratedGloss({
      meaning: row.meaning ?? row.trad, kind: row.lexicalKind,
      glossesSeparated: row.glossesSeparated ?? row.glosasSeparadas,
    })
    : legacyFormatter();
}
