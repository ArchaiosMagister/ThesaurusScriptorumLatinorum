function required(source, old, next) {
  if (source.split(old).length !== 2) throw Error('Revisar el punto de integración del itinerario: ' + old);
  return source.replace(old, () => next);
}

export function integratePeriodValidation(source) {
  source = required(source, "['cover']);", "['cover', 'excludedCourse', 'notebookCourse', 'academicYear', 'academicEvaluation', 'academicStatus', 'allowPoetry', 'curriculumProgram']);");
  const editionDateCheck = /if\s*\(\s*e\.updatedAt\s*<\s*e\.createdAt\s*\)/u;
  if (!editionDateCheck.test(source))
    throw Error('Revisar la validación de curso excluido del cuaderno.');
  source = source.replace(editionDateCheck, match =>
    "if(d.excludedCourse!==undefined)e.excludedCourse=choice(d.excludedCourse,'edition.excludedCourse',['1bach','2bach']);\n  " + match);
  source = required(source, "['grammaticalSpans', 'grammarReview', 'vocabularySelectionMode', 'vocabularyQuantityMode']);",
    "['grammaticalSpans', 'grammarReview', 'vocabularySelectionMode', 'vocabularyQuantityMode', 'period', 'pauCv', 'literaryForm', 'curriculumBlock']);");
  source = source.replace(editionDateCheck, match =>
    "if(d.notebookCourse!==undefined)e.notebookCourse=str(d.notebookCourse,'edition.notebookCourse',100,true);\n  if(d.academicYear!==undefined)e.academicYear=str(d.academicYear,'edition.academicYear',20,true);\n  if(d.academicEvaluation!==undefined)e.academicEvaluation=choice(d.academicEvaluation,'edition.academicEvaluation',['1','2','3']);\n  if(d.academicStatus!==undefined)e.academicStatus=choice(d.academicStatus,'edition.academicStatus',['draft','delivered','archived']);\n  if(d.allowPoetry!==undefined)e.allowPoetry=flag(d.allowPoetry,'edition.allowPoetry');\n  if(d.curriculumProgram!==undefined)e.curriculumProgram=str(d.curriculumProgram,'edition.curriculumProgram',262144);\n  " + match);
  return required(source, "text: sourceText,\n        questions: array(d.questions", `text: sourceText,
        ...(d.period === undefined ? {} : { period: choice(d.period, path + '.period', ['trimestre-1', 'trimestre-2', 'trimestre-3', 'repaso', 'refuerzo-1', 'refuerzo-2', 'refuerzo-3']) }),
        ...(d.literaryForm === undefined ? {} : { literaryForm: choice(d.literaryForm, path + '.literaryForm', ['prose', 'poetry', 'unknown']) }),
        ...(d.curriculumBlock === undefined ? {} : { curriculumBlock: integer(d.curriculumBlock, path + '.curriculumBlock', 1, 40) }),
        ...(d.pauCv === undefined ? {} : { pauCv: str(d.pauCv, path + '.pauCv', 120) }),
        questions: array(d.questions`);
}

export function integrateCurriculumComposer(source) {
  source = required(source, 'async function createNotebookNamed(title) {', 'async function createNotebookNamed(title, plan = [], allowPoetry, curriculumProgram) {');
  source = required(source, "        menu = selection() ? 'questions' : 'notebook';",
    "        menu = selection() && !draft.placements.some(item => item.period) ? 'questions' : 'notebook';");
  source = required(source, "        panel.append(textField('Título del texto', p.text.title, mutate('title')), latin);",
    `        if (p.literaryForm) {
            const formLabels = { prose: 'Prosa', poetry: 'Poesía', unknown: 'Pendiente de clasificación' };
            panel.append(node('p', 'hint', 'Forma literaria · ' + formLabels[p.literaryForm]));
        }
        panel.append(textField('Título del texto', p.text.title, mutate('title')), latin);`);
  const start = source.indexOf('    async function createNotebookNamed(title, plan = [], allowPoetry, curriculumProgram) {');
  const end = source.indexOf('    async function addSourceToNotebook(', start);
  if (start < 0 || end < 0) throw Error('No se localiza la creación de cuadernos.');
  let creation = required(source.slice(start, end),
    'const fresh = createEdition({ id, legacyNotebookId: null, title: title.trim(), timestamp: at, placements: [] });',
    `const placements = plan.map(({ text, placementTags, period, curriculumBlock, displayTitle }) => {
                const place = placementFromCorpus({ ...text, tagIds: placementTags }, freshId('place'), at, () => freshId('item'));
                const doc = text.teacherDocx;
                const content = doc ? applyParsedTeacherDocx(place, { ...doc, title: text.title, latin: text.latin,
                    author: text.source.author, work: text.source.work, reference: text.source.reference }, () => freshId('item')) : place;
                return { ...content, period, curriculumBlock, literaryForm: text.literaryForm, ...(displayTitle && { text: { ...content.text, title: displayTitle } }) };
            });
            const edition = createEdition({ id, legacyNotebookId: null, title: title.trim(), timestamp: at, placements });
            const fresh = validateEdition({ ...edition, academicStatus: 'draft',
                ...(allowPoetry !== undefined && { allowPoetry: allowPoetry === true, ...(curriculumProgram && { curriculumProgram }) }) });`);
  // A successful transaction must never be reported as failed because opening
  // the editor subsequently throws: retrying would create a second notebook.
  creation = required(creation, "const at = now(), id = freshId('ed');",
    "const at = now(), id = freshId('ed');\n        let committed = false;");
  creation = required(creation, 'editions = [...editions, saved];', 'committed = true;\n            editions = [...editions, saved];');
  creation = required(creation, "setMessage('No se ha creado el cuaderno: '",
    "if (committed) {\n                setMessage('El cuaderno se ha guardado; no se pudo abrir. Búscalo en Cuadernos.', true);\n                return id;\n            }\n            setMessage('No se ha creado el cuaderno: '");
  return source.slice(0, start) + creation + source.slice(end);
}

export function integrateCurriculumExport(source) {
  source = required(source, 'function placementContent(p, index, f, hasCover = false) {',
    'function placementContent(p, index, f, hasCover = false, periodLabel = "") {');
  source = required(source, 'pageBreak: index > 0 || hasCover',
    'pageBreak: !periodLabel && (index > 0 || hasCover)');
  source = required(source, '    return heading + source + latin(p, f)', `    const section = periodLabel ? paragraph(periodLabel,
        paraProps({ align: 'center', after: 8, keepNext: true, pageBreak: index > 0 || hasCover }),
        { bold: true, sizePt: f.fontSizePt }) : '';
    return section + heading + source + latin(p, f)`);
  return "import { quarterlyNotice } from '../core/quarterly-snapshot.js';\nimport { notebookPeriodLabel } from '../ui/atl-bank-curriculum.js';\n" + required(source,
    "edition.placements.map((p, i) => placementContent(p, i, f, Boolean(edition.cover))).join('');",
    `edition.placements.map((p, i) => {
            const label = p.period !== edition.placements[i - 1]?.period
                ? notebookPeriodLabel(edition, p.period) : '';
            const notice = i === 0 && quarterlyNotice(edition);
            const content = placementContent(p, i, f, Boolean(edition.cover) && !notice, label);
            if (!notice) return content;
            const note = paragraph(notice, paraProps({ after: 12, keepNext: true, pageBreak: Boolean(edition.cover) }), { bold: true, sizePt: f.fontSizePt });
            return note + content;
        }).join('');`);
}

// A planned R16 edition is a verified sequence. Ordinary editorial changes
// (questions, bibliography, vocabulary, styling, title) remain available.
// Structural changes must be made in the wizard against the frozen corpus.
// This is applied after the other composer transformations, so both a clean
// build and the local incremental rebuild use precisely the same checks.
export function protectQuarterlyComposer(source) {
  source = "import { quarterlySnapshot, assertQuarterlyStructure, quarterlyLockedMessage } from '../core/quarterly-snapshot.js';\n" +
    "import { assertPortableQuarterlyEditions } from './quarterly-portability.js';\n" + source;
  source = required(source, '                draft = current ? structuredClone(current.edition) : null;', `                draft = null;
                if (current) await assertPortableQuarterlyEditions([current.edition]);
                draft = current ? structuredClone(current.edition) : null;`);
  source = required(source, '            active = id;\n            current = snapshot;',
    '            await assertPortableQuarterlyEditions([snapshot.edition]);\n            active = id;\n            current = snapshot;');
  source = required(source, '    function changeEdition(id) {', `    function canEnrichOnSelection() {
        const program = quarterlySnapshot(draft);
        // Opening or browsing a historical edition must not write new analysis into it.
        return !program || program.sequenceVersion >= 29;
    }
    function changeEdition(id) {`);
  const enrich = `            if (autoApply && activePlacement) await academics.classifyMarkedMorphology(activePlacement.id);
            await completeVocabularyForSelection();`;
  if (source.split(enrich).length !== 3) throw Error('Revisar el análisis al abrir y navegar por un cuaderno.');
  source = source.replaceAll(enrich, `            if (canEnrichOnSelection()) {
                if (autoApply && activePlacement) await academics.classifyMarkedMorphology(activePlacement.id);
                await completeVocabularyForSelection();
            }`);
  source = required(source, `        if (autoApply) await academics.classifyMarkedMorphology(placementId);
        await completeVocabularyForSelection();`, `        if (canEnrichOnSelection()) {
            if (autoApply) await academics.classifyMarkedMorphology(placementId);
            await completeVocabularyForSelection();
        }`);
  source = required(source, "            const saved = await workspace.commitEdition(id, 0, { command: 'ui.create-direct-notebook', targetId: id, timestamp: at }, () => fresh);",
    "            if (curriculumProgram) await assertPortableQuarterlyEditions([fresh]);\n            const saved = await workspace.commitEdition(id, 0, { command: 'ui.create-direct-notebook', targetId: id, timestamp: at }, () => fresh);");
  source = required(source, '            draft = operation(draft, now());', '            const next = operation(draft, now());\n            assertQuarterlyStructure(draft, next);\n            draft = next;');
  source = required(source, '            validateEdition(prepared);', '            assertQuarterlyStructure(baseline.edition, prepared);\n            validateEdition(prepared);');
  source = required(source, '    async function addSourceToNotebook(textId, titleOverride) {', '    async function addSourceToNotebook(textId, titleOverride) {\n        if (quarterlySnapshot(draft)) { setMessage(quarterlyLockedMessage,true); return false; }');
  source = required(source, '    async function importTeacherDocument(doc, sourceId = null, sourceTagIds = [], sourceSpans = []) {', '    async function importTeacherDocument(doc, sourceId = null, sourceTagIds = [], sourceSpans = []) {\n        if (quarterlySnapshot(draft)) { setMessage(quarterlyLockedMessage,true); return false; }');
  source = required(source, '    async function refreshPlacementSource(placementId) {', '    async function refreshPlacementSource(placementId) {\n        if (quarterlySnapshot(draft)) { setMessage(quarterlyLockedMessage,true); return; }');
  source = required(source, "        const latin = textField('Texto latino', p.text.latin, mutate('latin'), true);", "        const latin = textField('Texto latino', p.text.latin, mutate('latin'), true);\n        if (quarterlySnapshot(draft)) latin.querySelector('textarea').readOnly = true;");
  source = required(source, "        principal.append(node('h3', '', 'Organizar cuaderno'));", `        principal.append(node('h3', '', 'Organizar cuaderno'));
        const planned = quarterlySnapshot(e);
        if (planned) {
            principal.append(node('p','hint',quarterlyLockedMessage));
            const notice = quarterlyNotice(e);
            if (notice) principal.append(node('p', 'hint', notice));
        }`);
  source = required(source, '            controls.append(order, remove);', '            if (!planned) controls.append(order, remove);');
  return source;
}
