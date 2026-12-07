import { requiredPatches as patches } from './required-patch.mjs';

export function integrateContextNotebookPreview(source) {
  return patches(source, [
    ["import { formattedVocabularyMeaning }", `import { lexicalGloss, notebookVocabularyRows, notebookLexicalId, readLexicalRevision,
    updateLexicalRevisions, hasNotebookLexicalAnalysis, prepareNotebookLexicalAnalysis } from '../../shared/scrinium-lexico/vocabulary-projection.mjs';
import { formattedVocabularyMeaning }`],
    ['p.vocabulary.filter(v => v.included).sort', 'notebookVocabularyRows(p).filter(v => v.included).sort'],
    ['formattedVocabularyMeaning(v.meaning, v.glossesSeparated)', 'lexicalGloss(v, () => formattedVocabularyMeaning(v.meaning, v.glossesSeparated))'],
    ['        for (const p of placements)\n            target.append(paperFor(draft, p, draft.placements.indexOf(p), draft.placements.length));', `        for (const p of placements) {
            const paper = paperFor(draft, p, draft.placements.indexOf(p), draft.placements.length);
            target.append(paper);
            if (options.onAnalyzeMorphology && readLexicalRevision(p, p.text.latin) && !hasNotebookLexicalAnalysis(p)) {
                void prepareNotebookLexicalAnalysis(p, analyzeNotebookPlacement).then(ok => {
                    if (!ok || !paper.isConnected) return;
                    const revised = paperFor(draft, p, draft.placements.indexOf(p), draft.placements.length);
                    const vocabulary = revised.querySelector('.edition-vocabulary');
                    const previous = paper.querySelector('.edition-vocabulary');
                    if (vocabulary && previous) previous.replaceWith(vocabulary);
                });
            }
        }`],
    ['            const baseline = JSON.stringify(edition);', `            const baseline = JSON.stringify(edition);
            if (options.onAnalyzeMorphology)
                await Promise.all(edition.placements.map(p => prepareNotebookLexicalAnalysis(p, analyzeNotebookPlacement)));
            if (current?.edition.id !== requestedId || JSON.stringify(draft) !== baseline)
                throw new Error('El cuaderno ha cambiado durante la exportación. Vuelve a intentarlo.');`],
    ['    function paintPreview() {', `    function notebookLexicalContext(placementId) {
        const editionId = draft?.id;
        const getPlacement = () => draft?.id === editionId && draft.placements.find(p => p.id === placementId);
        const initial = getPlacement();
        if (!initial) return;
        const latin = initial.text.latin;
        const readings = JSON.stringify(initial.grammarReview);
        const isCurrent = () => {
            const placement = getPlacement();
            return placement?.text.latin === latin && JSON.stringify(placement.grammarReview) === readings;
        };
        return { documentId: notebookLexicalId, latin, current: isCurrent,
            saved: readLexicalRevision(initial, latin), hasOtherRevisions: initial.scriniumLexical?.length > 0,
            async save(snapshot, previous) {
                if (!isCurrent()) throw new Error('El texto del cuaderno ha cambiado.');
                const prior = getPlacement();
                const revised = updateLexicalRevisions(prior, snapshot, previous);
                const before = draft;
                apply((edition, at) => validateEdition({ ...edition, updatedAt: at,
                    placements: edition.placements.map(p => p.id === placementId ?
                        { ...p, scriniumLexical: revised } : p) }));
                if (draft === before) throw new Error('No se pudo preparar la decisión léxica.');
                if (!await flush()) {
                    if (isCurrent()) {
                        const latest = getPlacement();
                        const restored = { ...latest };
                        if (prior.scriniumLexical === undefined) delete restored.scriniumLexical;
                        else restored.scriniumLexical = prior.scriniumLexical;
                        draft = { ...draft, placements: draft.placements.map(p => p === latest ? restored : p) };
                        paintPreview();
                    }
                    throw new Error('No se pudo guardar la decisión léxica.');
                }
                if (isCurrent()) contextHistories.get(editionId + ':' + placementId)?.record(
                    notebookSnapshot(prior), notebookSnapshot(getPlacement()));
            }
        };
    }
    function paintPreview() {`],
    ["import { splitInlineItalics, splitLatinOmissions }", "import { markedLatinRuns } from '../core/atl-marked-latin.js';\nimport { splitInlineItalics }"],
    [/    const raw = p\.text\.latin, marks = \[\.\.\.p\.text\.markup\][\s\S]+?(?=    return paragraph;)/u, `    for (const run of markedLatinRuns(p.text.latin, p.text.markup)) {
        if (!run.roman && !run.underline && !run.review && !run.bold) {
            paragraph.append(document.createTextNode(run.text));
            continue;
        }
        const part = node(run.bold ? 'strong' : 'span', '', run.text);
        if (run.roman) part.classList.add('edition-roman');
        if (run.underline || run.review) part.classList.add('edition-underlined');
        if (run.review && !run.underline) {
            part.classList.add('edition-review');
            part.title = 'Revisión del anclaje necesaria';
        }
        paragraph.append(part);
    }
`]
  ], 'Subrayados superpuestos de Cuaderno en pantalla e impresión');
}

export function integrateContextNotebookWord(source) {
  return patches(source, [
    ['import { formattedVocabularyMeaning }', `import { inheritPreparedNotebookAnalysis, lexicalGloss, notebookVocabularyRows } from '../../shared/scrinium-lexico/vocabulary-projection.mjs';
import { formattedVocabularyMeaning }`],
    ['p.vocabulary.filter(v => v.included).sort', 'notebookVocabularyRows(p).filter(v => v.included).sort'],
    ['    const edition = validateEdition(raw);', '    const edition = validateEdition(raw);\n    inheritPreparedNotebookAnalysis(raw, edition);'],
    ['formattedVocabularyMeaning(entry.meaning, entry.glossesSeparated)', 'lexicalGloss(entry, () => formattedVocabularyMeaning(entry.meaning, entry.glossesSeparated))'],

    ["import { splitInlineItalics, splitLatinOmissions }", "import { markedLatinRuns } from '../core/atl-marked-latin.js';\nimport { splitInlineItalics }"],
    [/\/\*\* Corchetes y omisiones en redonda también en Word\. \*\/[\s\S]+?(?=    \/\/ El interlineado proporcional)/u, `function latin(p, f) {
    const body = markedLatinRuns(p.text.latin, p.text.markup).map(part => run(part.text,
        { italic: !part.roman, underline: part.underline, bold: part.bold })).join('');
`]
  ], 'Subrayados superpuestos de Cuaderno en Word');
}
