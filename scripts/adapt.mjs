import {installReview, reviewExam, bankReader} from './teaching-tools.mjs';
import { integrateExamLexicalHistoryEditor, integrateExamLexicalProposals, integrateNotebookLexicalControls, integrateNotebookLexicalEngine } from './lexical-history-integration.mjs';
import { optionEditor, optionRender, optionStart } from './exam-options.mjs';
import { integrateExamAutosave, integrateExamStartSafety } from './exam-autosave.mjs';
import { integrateExamUndo } from './exam-undo-integration.mjs';
import { integrateNotebookHistoryRepository, integrateNotebookHistoryControls } from './notebook-history-integration.mjs';
import { integrateExamFormatProfiles } from './exam-format-profile-integration.mjs';
import { integrateExamFileAndPdf, integrateExamWord } from './exam-exports.mjs';
import { validateExamStructure } from '../app/exam-file-validation.js';
import { integrateTeacherBank, integrateTeacherNotebooks } from './teacher-integration.mjs';
import { isPauModel } from '../app/pau-corpus-policy.js';
import { editorialEditor, editorialRender, editorialMotor, editorialVocabulary, prepareNationalExamExercises } from './exam-editorial-improvements.mjs';
import { integrateQuarterlyEntry } from './quarterly-entry.mjs';
import { integrateRatifiedJournal } from './ratified-integration.mjs';
import { integrateContextNotebookPreview, integrateContextNotebookWord } from './notebook-context-render.mjs';
import { integrateNotebookContextCard, integrateExamContextCard } from './context-reading-card.mjs';
import { integrateBankContextAcademic, integrateBankSpanValidation, integrateBankSpanWrites, integrateNotebookExerciseValidation,
    integrateNotebookAcademicMenu, integrateNotebookExerciseControls, integrateNotebookQuestionAnchors } from './notebook-academic-integration.mjs';
import { integrateContextExam, integrateExamContextValidation, integrateExamContextRender } from './exam-context-integration.mjs';
import { integrateContextGrammar, integrateContextNotebook, integrateContextCorpus, integrateContextWrites, integrateContextFactory, integrateContextBank } from './latin-context-integration.mjs';
import { requiredPatch, requiredPatches, requiredReplaceAll } from './required-patch.mjs';
import { integratePeriodValidation, integrateCurriculumComposer, integrateCurriculumExport, protectQuarterlyComposer } from './curriculum-integration.mjs';
import { simplifyNotebookOrganization, simplifyNotebookHeader, stableNotebookOverview } from './notebook-organizer.mjs';
import { modernizeBank, placePublicQuarterlyEntry, integrateGrammarStatistics } from './bank-interface.mjs';
import { sharedExamEditorStyle, alignNotebookEditorMarkup } from './exam-editor-style.mjs';
import { integrateExamMorphology } from './exam-morphology-integration.mjs';
import { integrateLatinReadingCard, integrateReadingCardPreview } from './reading-card-integration.mjs';
import { integrateNotebookEditorWorkspace, alignNotebookWorkspaceHeader } from './notebook-editor-workspace.mjs';
import { organizeNotebookEditor, completeNotebookVocabulary } from './notebook-editor.mjs';
import { varyPreverbControls, varyPreverbSelection } from './preverb-regeneration.mjs';
import { groupLibraryAuthors, integrateNotebookLibrary, libraryStyles } from './library-integration.mjs';
import { integrateScreenNotices, integrateDialogEscape, integrateDialogFocus } from './screen-notice.mjs';
import { integrateSafeTextOperations } from './editor-operation-safety.mjs';
import { integrateMorphologyControls, integrateMorphologyEdition, integrateManualNotebookUnderline } from './notebook-morphology.mjs';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { nationalSeedSignature, nationalSeedText } from './pau-national-seed.js';
import { integrateNotebook } from './notebook-integration.mjs';
import { integrateNotebookWorkflow, integrateEditionSourceRefresh } from './notebooks-phase.mjs';
import { integrateOriginValidation, integrateOriginWrites } from './bank-origin.mjs';

const namespace = 'atl-v1:';

const cuadernoNames = [
  'cuaderno-textos-latinos', 'cuaderno-textos-latinos-workspace',
  'cuaderno-textos-latinos-biblioteca-examinator2', 'cuaderno-original-examinator2-obras',
  'cuaderno-collatinus-examinator-v1', 'cuaderno-collatinus-examinator-v1.fs:',
  'cuaderno-collatinus-analysis-v2', 'cuaderno-examinator-ultimo-v1',
  'cuaderno-banco-review-v1:', 'cuaderno-collatinus-revision-v1:', 'cuaderno-ui-theme-v1',
  'cuaderno-examinator.vocabulario.v1'
];

export function adaptStorage(source, module) {
  if (module === 'cuaderno') {
    const exact = cuadernoNames.map(name => name.replace(/[.]/g, '\\.')).join('|');
    return source
      .replace(new RegExp("(['\`\"])(" + exact + ")(?=\\1)", 'g'), '$1' + namespace + '$2')
      .replace(/(['"])(cuaderno-textos-|cuaderno-examinator:)(?=[\da-f]+\1|\1)/g, '$1' + namespace + '$2');
  }
  return source
    .replace(/(['"])(examinator)(?=\1|\.)/g, '$1' + namespace + '$2')
    .replace(/(['"])(examinator2-)(?=v\d|\1)/g, '$1' + namespace + '$2');
}

export function embeddedHtml(html) {
  if (!/<\/head>/i.test(html)) throw new Error('La página de origen carece de cabecera HTML.');
  return html
    .replace(/<link\b[^>]*\brel=["']manifest["'][^>]*>\s*/gi, '')
    .replace(/<meta\b[^>]*\bname=["']apple-mobile-web-app-(?:capable|title|status-bar-style)["'][^>]*>\s*/gi, '')
    .replace(/<\/head>/i, '<link rel="stylesheet" href="./integracion.css">\n</head>');
}

async function scripts(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return scripts(path);
    return entry.name.endsWith('.js') ? [path] : [];
  }));
  return nested.flat();
}

// Explicit pipeline: the ordering is part of the integration contract.
function projectPauBankView(source) {
  // Restrict only the visible bank; historical lookups, backups and the
  // duplicate audit continue to use the complete logical corpus (the audit
  // filters its documentary pairs against the same visible groups).
  const start = source.indexOf('function renderBank() {');
  const end = source.indexOf('\nlet bankView;', start);
  if (start < 0 || end < 0) throw Error('Revisar el límite de la vista del banco PAU.');
  let view = source.slice(start, end);
  view = requiredPatch(view, 'function renderBank() {', 'function renderBank() {\n    const bankTexts = pauGroups.active;', 'Proyección PAU');
  view = requiredReplaceAll(view, 'corpus.texts', 'bankTexts', 'Catálogo PAU visible');
  // Navigation closures outlive a render: after save/reload use the current
  // objects, not the snapshot captured when the original card was created.
  view = requiredPatch(view, 'const filtered = bankTexts.filter(t => {',
    'const filtered = pauGroups.active.filter(t => {', 'Navegación PAU y etiquetas actualizadas');
  return source.slice(0,start)+view+source.slice(end);
}
function composeNotebookSource(source) {
  return [integrateNotebook, integrateNotebookWorkflow, integrateNotebookLibrary,
    completeNotebookVocabulary, modernizeBank, simplifyNotebookHeader, stableNotebookOverview, alignNotebookWorkspaceHeader, projectPauBankView]
    .reduce((code, transform) => transform(code), source);
}

function composeEditionSource(source) {
  return [integrateEditionSourceRefresh, integrateMorphologyEdition, organizeNotebookEditor,
    alignNotebookEditorMarkup, simplifyNotebookOrganization]
    .reduce((code, transform) => transform(code), source);
}

export async function adaptModule(directory, module, pages, academicRevision, ratifiedTest = false, ratifiedRelease = false, teaching = false) {
  const checks = module === 'cuaderno'
    ? [
      ['storage/workspace-repository.js', 'cuaderno-textos-latinos-workspace'],
      ['storage/indexeddb-corpus-repository.js', 'cuaderno-textos-latinos'],
      ['storage/downloaded-works.js', 'cuaderno-textos-latinos-biblioteca-examinator2'],
      ['examinator-cuadernos/service-worker.js', 'cuaderno-examinator:']
    ]
    : [['js/shim.js', 'examinator.fs:'], ['sw.js', 'examinator2-']];
  for (const [path, expected] of checks) {
    const original = await readFile(join(directory, path), 'utf8');
    if (!adaptStorage(original, module).includes(namespace + expected)) {
      throw new Error('Revisar aislamiento de almacenamiento en ' + path);
    }
  }
  for (const file of await scripts(directory)) {
    const original = await readFile(file, 'utf8');
    const adapted = adaptStorage(original, module);
    if (adapted !== original) await writeFile(file, adapted);
  }
  const commonUI = await readFile(new URL('../app/ui-tokens.css', import.meta.url), 'utf8') + '\n' +
    await readFile(new URL('./common-ui.css', import.meta.url), 'utf8') + '\n' +
    await readFile(new URL('./latin-context.css', import.meta.url), 'utf8');
  const pauProjectionRevision = createHash('sha256');
  for (const file of ['pau-national-storage.js', 'r30-common-options.js', 'pau-pronouns.js', 'pau-metadata.js', 'ratified-bank.js', 'bank-context.js', 'bank-catalog.mjs', 'bank-curriculum.js'])
    pauProjectionRevision.update(await readFile(new URL('./' + file, import.meta.url)));
  pauProjectionRevision.update(await readFile(new URL('../app/pau-corpus-policy.js', import.meta.url)));
  pauProjectionRevision.update(await readFile(new URL('./pau-canonical.js', import.meta.url)));
  const pauProjection = pauProjectionRevision.digest('hex');
  let notebookRevision;
  let examRevision;
  const examAssets = [
    './atl-exam-bank.js', './atl-exam-morphology.js', './js/atl-exam-context.js', './js/atl-exam-context-academic.js',
    '../shared/text-usage.js', '../shared/teacher-forms.js', '../shared/latin-context-edit.js', '../shared/latin-context-menu.js', '../shared/latin-context-academic.js',
    '../cuaderno-integrado/ui/pau-national-storage.js',
    ...['atl-bank-catalog', 'atl-bank-review', 'atl-bank-context', 'atl-bank-curriculum', 'atl-bank-pau-editor', 'atl-bank-difficulty', 'atl-bank-vocabulary', 'atl-notebook-context-academic', 'atl-teacher-bank'].map(path => '../cuaderno-integrado/ui/' + path + '.js'),
    ...['storage/indexeddb-corpus-repository', 'core/errors', 'core/model', 'core/validation',
      'core/edition-validation', 'core/morph-categories', 'core/edition-model', 'core/library',
      'storage/workspace-repository', 'storage/workspace-backup', 'core/grammar-tags', 'core/editor-operations',
      'core/text-duplicates']
      .map(path => '../cuaderno-integrado/' + path + '.js')
  ];
  const notebookPage = 'examinator-cuadernos';
  const notebookStyles = module === 'cuaderno'
    ? await readFile(new URL('./notebook-integration.css', import.meta.url), 'utf8') + '\n' +
      sharedExamEditorStyle(await readFile(join(directory, '..', 'examinator', 'styles.css'), 'utf8'))
    : '';
  const usage = await readFile(new URL('./text-usage.js', import.meta.url), 'utf8');
  const personalAcademic = await readFile(new URL('./personal-academic.js', import.meta.url), 'utf8');
  if (module === 'cuaderno') {
    const workspaceBackup = join(directory, 'storage', 'workspace-backup.js');
    await writeFile(workspaceBackup, requiredPatch(await readFile(workspaceBackup, 'utf8'),
      'for (const id of text.tagIds)\n            include(id);',
      'for (const id of [...text.tagIds, ...(text.grammaticalSpans ?? []).flatMap(span => span.tagIds)])\n            include(id);',
      'Dependencias de etiquetas de fragmentos en copias de cuadernos'));
    await cp(new URL('./quarterly-snapshot.js', import.meta.url), join(directory, 'core', 'quarterly-snapshot.js'));
    const workspaceHistoryFile = join(directory, 'storage', 'workspace-repository.js');
    await writeFile(workspaceHistoryFile, integrateNotebookHistoryRepository(await readFile(workspaceHistoryFile,'utf8')));
    if (ratifiedRelease) {
      const workspaceFile = join(directory, 'storage', 'workspace-repository.js');
      await writeFile(workspaceFile, integrateRatifiedJournal(await readFile(workspaceFile, 'utf8')));
      const repository = requiredPatches(await readFile(workspaceFile, 'utf8'), [
        ['const after = validateEdition(imported?.edition ?? update(before ? structuredClone(before) : null));',
          'const after = validateEdition(imported?.edition ?? update(before ? structuredClone(before) : null));\n                    assertQuarterlyStructure(before, after);'],
        ['const restored = validateEdition(direction === \'restore\' ? target.edition : direction === \'undo\' ? last.before : last.after);', 'const restored = validateEdition(direction === \'restore\' ? target.edition : direction === \'undo\' ? last.before : last.after);\n                    assertQuarterlyStructure(old.edition, restored);']
      ], 'Estructura del cuaderno trimestral');
      await writeFile(workspaceFile, "import { assertQuarterlyStructure } from '../core/quarterly-snapshot.js';\n" + repository);
    }
    // Apply only to the integrated copy, without modifying the pinned upstream.
    for (const [file, version] of [
      ['indexeddb-corpus-repository.js', 'DATABASE_VERSION'],
      ['workspace-repository.js', 'WORKSPACE_DATABASE_VERSION']
    ]) {
      const path = join(directory, 'storage', file);
      let source = await readFile(path, 'utf8');
      source = requiredPatch(source, version + ' = 1;', version + ' = PAU_DATABASE_VERSION;', file);
      source = requiredPatch(source, 'request.onupgradeneeded = () => {',
        'request.onupgradeneeded = () => { upgradePauStore(request.result, request.transaction);', file);
      source = requiredReplaceAll(source, 'db.transaction(', 'pauTransaction(db, ', file);
      source = requiredReplaceAll(source, 'tx.objectStore(', 'pauObjectStore(tx, ', file);
      await writeFile(path, "import { PAU_DATABASE_VERSION, upgradePauStore, pauTransaction, pauObjectStore } from '../../../pau-storage.js';\n" + source);
    }
    const validation = join(directory, 'core', 'validation.js');
    let corpusValidation = integrateBankSpanValidation(integrateContextCorpus(integrateOriginValidation(await readFile(validation, 'utf8'))));
    corpusValidation = requiredPatches(corpusValidation, [
      ["const data = record(value, path, ['author', 'work', 'reference']);", "const data = record(value, path, ['author', 'work', 'reference'], ['url']);"],
      ['        reference: nullableText(data.reference,', `        ...(data.url === undefined ? {} : {
            url: typeof data.url === 'string' && data.url.startsWith('https://') ? nonBlank(data.url, path + '.url', 1500) :
                invalid(path + '.url', 'URL de referencia inválida')
        }),
        reference: nullableText(data.reference,`],
      ["    if (entry.model !== undefined && !['Examen oficial','Modelo orientativo'].includes(entry.model)) invalid(path+'.model','tipo de examen inválido');",
        "    if (entry.model !== undefined) nonBlank(entry.model, path + '.model', 120);"],
      ["'editorialUnderlines', 'grammaticalSpans']);", "'editorialUnderlines', 'grammaticalSpans', 'literaryForm', 'facsimileBold', 'bankProvenance']);"],
      ['        ...(data.editorialUnderlines === undefined', `        ...(data.literaryForm === undefined ? {} : {
            literaryForm: ['prose', 'poetry', 'unknown'].includes(data.literaryForm) ? data.literaryForm
                : invalid(path + '.literaryForm', 'forma literaria inválida')
        }),
        ...(data.bankProvenance === undefined ? {} : {
            bankProvenance: ['personal', 'selectividad', 'supplement', 'library'].includes(data.bankProvenance) ?
                data.bankProvenance : invalid(path + '.bankProvenance', 'procedencia del banco inválida')
        }),
        ...(data.facsimileBold === undefined ? {} : {
            facsimileBold: normalizeUnderlines(data.facsimileBold, nonBlank(data.latin, path + '.latin', 200_000)) ??
                invalid(path + '.facsimileBold', 'anclajes tipográficos inválidos')
        }),
        ...(data.editorialUnderlines === undefined`]
    ], 'Metadatos de la V1');
    await writeFile(validation, corpusValidation);
    const editionValidation = join(directory, 'core', 'edition-validation.js');
    const editionValidator = integrateNotebookExerciseValidation(integratePeriodValidation(requiredPatch(
      await readFile(editionValidation, 'utf8'), "['morph-underline', 'editorial-roman']",
      "['morph-underline', 'editorial-roman', 'facsimile-bold']", 'Anclajes tipográficos de Cuadernos')));
    await writeFile(editionValidation,
      "import { notebookLexicalId, validateLexicalRevisions } from '../../shared/scrinium-lexico/vocabulary-projection.mjs';\n" +
      requiredPatch(editionValidator, '    const sourceText = text(d.text, `${path}.text`);',
        '    validateLexicalRevisions(d.scriniumLexical, notebookLexicalId);\n    const sourceText = text(d.text, `${path}.text`);', 'Validación de Scrinium léxico'));
    const operations = join(directory, 'core', 'editor-operations.js');
    await writeFile(operations, integrateBankSpanWrites(integrateContextWrites(integrateOriginWrites(requiredPatch(await readFile(operations, 'utf8'), '        tagIds: previous?.tagIds ?? [],',
      `        tagIds: previous?.tagIds ?? [],
        ...(previous?.bankProvenance ? { bankProvenance: previous.bankProvenance } : {}),
        ...(previous?.latin === draft.latin.trim() && previous.literaryForm ? { literaryForm: previous.literaryForm } : {}),
        ...(previous?.latin === draft.latin.trim() && previous.facsimileBold ? { facsimileBold: previous.facsimileBold } : {}),`, 'Marcas de la V1')))));
    const editionOperations = join(directory, 'core', 'edition-operations.js');
    const editionSource = await readFile(editionOperations, 'utf8');
    await writeFile(editionOperations, requiredPatch(integrateNotebookQuestionAnchors(integrateContextGrammar(editionSource)),
      'function reanchorGrammarSpan(', 'export function reanchorGrammarSpan(', 'Anclaje gramatical de Cuadernos'));
    await cp(new URL('./notebook-marked-latin.js', import.meta.url), join(directory, 'core', 'atl-marked-latin.js'));
    const factory = join(directory, 'core', 'edition-factory.js');
    for (const name of ['pau-bibliography.js', 'bibliographic-authority.js', 'authority-catalogue.js'])
      await cp(new URL('./' + name, import.meta.url), join(directory, 'core', name));
    await writeFile(factory, requiredPatches(
      "import { selectividadLabel } from '../ui/atl-bank-curriculum.js';\nimport { bibliographyOfText } from './pau-bibliography.js';\n" + integrateContextFactory(await readFile(factory, 'utf8')),
      [
        ['author: text.source.author,\n        work: text.source.work, reference: text.source.reference,', '...bibliographyOfText(text),'],
        ['    return placement;', "    const pauSource = selectividadLabel(text);\n    return pauSource ? { ...placement, pauSource } : placement;"]
      ], 'Bibliografía y procedencia de Cuadernos'));
    for (const file of ['bank-editorial-context.js', 'notebook-context.js', 'notebook-context-academic.js', 'notebook-words.js']) {
      await cp(new URL('./' + file, import.meta.url), join(directory, 'ui', 'atl-' + file));
    }
    const morphSelection = join(directory, 'core', 'morph-selection-collatinus.js');
    const originalMorphSelection = await readFile(morphSelection, 'utf8');
    const updatedMorphSelection = requiredPatches(originalMorphSelection, [
      ['replaceWordId = null, verifiedChoices = [])', 'replaceWordId = null, verifiedChoices = [], allowDifferentCategory = false)'],
      ['const options = replace ? candidates.filter(c => c.key !== key(replace.surface)) : candidates;', `
    const occupiedForms = new Set(others.map(word => key(word.surface)));
    const type = replace && category(replace);
    const options = replace ? candidates.filter(c => c.key !== key(replace.surface) && !occupiedForms.has(c.key) &&
        (allowDifferentCategory || !type || c.category === type)) : candidates;`.trimStart()],
      ['words: [...existing, ...newWords]', 'words: removed ? question.words.flatMap(word => word.id === replaceWordId ? newWords : [word]) : [...existing, ...newWords]']
    ], 'Sustitución morfológica de Cuadernos');
    await writeFile(morphSelection, updatedMorphSelection);
    const academicEngine = join(directory, 'core', 'academic-engine.js');
    await writeFile(academicEngine, integrateNotebookLexicalEngine(await readFile(academicEngine, 'utf8')) + `
const lexicalCollator = new Intl.Collator('es', { sensitivity: 'base' });
export function lexicalValuesForDocument(option) {
    const values = option.slots.filter(slot => !slot.sourceAnchor?.reviewRequired).map(slot => displayedAcademicSlotValue(option.kind, slot));
    return option.kind === 'preverb' ? values : values.sort(lexicalCollator.compare);
}
`);
    const documents = join(directory, 'export', 'notebook-documents.js');
    await writeFile(documents, requiredPatches(integrateContextNotebookWord(integrateCurriculumExport(await readFile(documents, 'utf8'))), [
      ['import { displayedAcademicSlotValue }', 'import { lexicalValuesForDocument }'],
      ['option.slots.forEach((slot, index) => {', 'lexicalValuesForDocument(option).forEach((value, index) => {'],
      ['displayedAcademicSlotValue(option.kind, slot)', 'value']
    ], 'Exportación léxica de Cuadernos'));
    const file = join(directory, 'ui', 'examinator-notebook-app.js');
    const catalogue = await readFile(new URL('./bank-catalog.mjs', import.meta.url), 'utf8');
    const bankReview = await readFile(new URL('./bank-review.js', import.meta.url), 'utf8');
    const bankVocabulary = await readFile(new URL('./bank-vocabulary.js', import.meta.url), 'utf8');
    await writeFile(join(directory, 'ui', 'atl-bank-catalog.js'), catalogue);
    await cp(new URL('./teacher-bank.js', import.meta.url), join(directory, 'ui', 'atl-teacher-bank.js'));
    await cp(new URL('./bank-difficulty.js', import.meta.url), join(directory, 'ui', 'atl-bank-difficulty.js'));
    for (const name of ['bank-difficulty.js', 'quarterly-readings.js'])
      await cp(new URL('./' + name, import.meta.url), join(directory, 'ui', name));
    await writeFile(join(directory, 'ui', 'atl-bank-curriculum.js'), requiredPatch(
      await readFile(new URL('./bank-curriculum.js', import.meta.url), 'utf8'), '../app/pau-corpus-policy.js',
      '../../../pau-corpus-policy.js', 'Política PAU en filtros y catálogo'));
    await cp(new URL('./bank-pau-editor.js', import.meta.url), join(directory, 'ui', 'atl-bank-pau-editor.js'));
    const copyQuarterlyUi = async name => writeFile(join(directory, 'ui', name),
      (await readFile(new URL('./' + name, import.meta.url), 'utf8'))
        .replace("from './bibliographic-authority.js'", "from '../core/bibliographic-authority.js'"));
    await copyQuarterlyUi('quarterly-readings.js');
    if (!ratifiedRelease) await cp(new URL('./bank-planner.js', import.meta.url), join(directory, 'ui', 'atl-bank-planner.js'));
    if (ratifiedTest || ratifiedRelease) {
      const ui = join(directory, 'ui');
      for (const name of ['ratified-data.js', 'ratified-plan.js', 'ratified-plan-worker.js', 'ratified-bank.js', 'pau-pronouns.js', 'pau-metadata.js', 'r29-documentary.js', 'quarterly-program.js', 'quarterly-selection.js'])
        await cp(new URL('./' + name, import.meta.url), join(ui, name));
      if (!ratifiedRelease) await cp(new URL('./ratified-planner-ui.js', import.meta.url), join(ui, 'ratified-planner-ui.js'));
      if (ratifiedRelease) for (const name of ['ratified-install.js', 'quarterly-wizard.js', 'quarterly-edition.js', 'quarterly-portability.js', 'r30-common-options.js'])
        await cp(new URL('./' + name, import.meta.url), join(ui, name));
      for (const name of ['build/highs.mjs', 'build/highs.wasm', 'LICENSE'])
        await cp(new URL('../node_modules/highs/' + name, import.meta.url), join(ui, name === 'LICENSE' ? 'highs-LICENSE' : name.split('/').at(-1)));
    }
    await writeFile(join(directory, 'ui', 'atl-bank-review.js'), bankReview);
    await cp(new URL('./bank-context.js', import.meta.url), join(directory, 'ui', 'atl-bank-context.js'));
    const grammarTags = join(directory, 'core', 'grammar-tags.js');
    const grammarSource = await readFile(grammarTags, 'utf8');
    const catalogueStart = 'export const GRAMMAR_CATALOGUE = [';
    if (!grammarSource.includes(catalogueStart)) throw new Error('Revisar el catálogo gramatical integrado.');
    const groupingAnchor = 'function matchesGrammarTag(tagId, filterId, tags) {';
    if (!grammarSource.includes(groupingAnchor)) throw Error('Revisar el buscador gramatical integrado.');
    await writeFile(grammarTags, "import { contextualTags } from '../ui/atl-bank-context.js';\n" +
      "import { matchesGrammarGrouping } from '../ui/atl-bank-curriculum.js';\n" +
      grammarSource.replace(catalogueStart, catalogueStart + '\n    ...contextualTags,')
      .replace(groupingAnchor, groupingAnchor + '\n    if (matchesGrammarGrouping(tagId, filterId)) return true;')
      .replace('Cercanía (hic)', 'Demostrativo hic')
      .replace('Media distancia (iste)', 'Demostrativo iste')
      .replace('Lejanía (ille)', 'Demostrativo ille'));

    await writeFile(join(directory, 'ui', 'atl-bank-vocabulary.js'), bankVocabulary);
    await cp(new URL('./pau-cv-parser.js', import.meta.url), join(directory, 'ui', 'atl-pau-cv-parser.js'));
    await cp(new URL('./pau-cv-import.js', import.meta.url), join(directory, 'ui', 'atl-pau-cv-import.js'));
    for (const file of ['pdf','parser','cyl','profiles','historic','import','storage'])
      await cp(new URL('./pau-national-' + file + '.js', import.meta.url), join(directory, 'ui', 'pau-national-' + file + '.js'));
    const nationalStorage = new URL('./pau-national-storage.js', import.meta.url);
    await writeFile(join(directory, 'ui', 'pau-national-storage.js'),
      requiredReplaceAll(await readFile(nationalStorage, 'utf8'), '../app/pau-corpus-policy.js', '../../../pau-corpus-policy.js', 'Política PAU compartida'));
    await cp(new URL('./teacher-txt.js', import.meta.url), join(directory, 'ui', 'teacher-txt.js'));
    await writeFile(join(directory, 'ui', 'pau-canonical.js'), requiredPatch(
      await readFile(new URL('./pau-canonical.js', import.meta.url), 'utf8'), '../app/pau-corpus-policy.js',
      '../../../pau-corpus-policy.js', 'Política PAU en recuperación canónica'));
    const pauSeedData = await readFile(new URL('./pau-cv-seed-data.json', import.meta.url), 'utf8');
    const pauSeedScript = await readFile(new URL('./pau-cv-seed.js', import.meta.url), 'utf8');
    await writeFile(join(directory, 'ui', 'atl-pau-cv-seed.json'), pauSeedData);
    await writeFile(join(directory, 'ui', 'atl-pau-cv-seed.js'), pauSeedScript);
    const searchBankSource=await readFile(new URL('./global-search-bank.js',import.meta.url),'utf8');
    const searchBank=ratifiedRelease ?
      "import { loadRatifiedReleaseForSha, immutablePublicBank } from './ratified-install.js';\n"+
      "import { projectActiveBankTexts } from './ratified-bank.js';\n"+
      "import { prepareCommonOptions } from './r30-common-options.js';\n"+
      requiredPatch(searchBankSource,
        "async function projectInstalledBank(combined, workspace) {\n  return {texts:combined.texts, warnings:[]};\n}",
        `async function projectInstalledBank(combined, workspace) {
  const journal=await workspace.readRatifiedSeed();
  if(!journal?.active)return {texts:combined.texts,warnings:immutablePublicBank?
    ['El banco PAU de esta versión aún no está preparado en el dispositivo. Abre Banco de textos y vuelve a buscar.']:[]};
  try {
    const release=await loadRatifiedReleaseForSha(journal.releaseSha256);
    return {texts:await projectActiveBankTexts(combined.texts,release),
      commonOptions:release.commonOptions?await prepareCommonOptions(release.seed.texts,release.commonOptions):undefined,
      warnings:[]};
  } catch(error) {
    // Do not display a partial bank as though the current signed projection
    // had been verified. Other sections can still be searched.
    throw Error('No se pudo verificar la proyección del banco activo: '+error.message);
  }
}`, 'Búsqueda del banco ratificado') : searchBankSource;
    await writeFile(join(directory,'ui','atl-global-search-bank.js'),searchBank);

    // Keep documentary models in the source audit, not the distributed catalogue.
    const nationalSeed = JSON.stringify(JSON.parse(await readFile(new URL('./pau-national-seed-data.json', import.meta.url), 'utf8'))
      .filter(exam => exam.model === 'Examen oficial' &&
        exam.passages.every(passage => !isPauModel(nationalSeedText(exam, passage)))));
    const signatures = Object.fromEntries(JSON.parse(nationalSeed).flatMap(exam => exam.passages.map(passage => {
      const text = nationalSeedText(exam, passage);
      return [text.id, nationalSeedSignature(text)];
    })));
    await cp(new URL('./pau-national-seed.js', import.meta.url), join(directory, 'ui', 'pau-national-seed.js'));
    await writeFile(join(directory, 'ui', 'atl-pau-national-seed.json'), nationalSeed);
    await writeFile(join(directory, 'ui', 'atl-pau-national-signatures.js'),
      'export default ' + JSON.stringify(signatures) + ';\n');
    const applyFile = join(directory, 'core', 'docx-import-apply.js');
    let apply = await readFile(applyFile, 'utf8');
    const anchor = 'questions, vocabulary: vocab';
    if (!apply.includes(anchor)) throw Error('Revisar importación PAU CV.');
    apply = requiredPatch(apply, anchor, 'questions, vocabulary: vocab, ...(doc.pauCv ? { pauCv: doc.pauCv } : {})', 'Metadatos PAU CV');
    // Las bases de la PAU se mantienen como enunciado manual, sin IDs generados de otras bases.
    apply = requiredPatch(apply, "...(doc.preverbBases ? {", "...(doc.preverbBases ? {\n                    ...(doc.pauCv || doc.textTemplate ? { slots: [], preverbBaseIds: undefined, preverbBasesProtected: undefined } : {}),", 'Bases preverbiales PAU CV');
    apply = requiredPatches(apply, [
      [': base.text.markup;', ": doc.nationalPau ? base.text.markup.filter(mark => mark.kind !== 'morph-underline') : base.text.markup;"],
      ['return { ...q, words: doc.underlines.length ?', "return { ...q, ...(doc.nationalPau ? {enabled:Boolean(doc.underlines.length)} : {}), words: doc.underlines.length ?"],
      ['})) : q.words };', '})) : doc.nationalPau ? [] : q.words };'],
    ], 'Preguntas originales de Selectividad');
    apply = requiredPatch(apply, "if (o.kind === 'preverb') {", `if (doc.nationalPau && o.kind==='preverb') {
        return {...o,enabled:Boolean(doc.preverbBases?.length),slots:[],
          ...(doc.preverbBases?.length ? { statement:{value:'Modificación preverbial: '+doc.preverbBases.join(', '),
            origin:'manual',locked:true,lastEditAt:null} } : {})};
      }
      if (o.kind === 'preverb') {`, 'Bases originales de Selectividad');
    apply = requiredPatch(apply, 'originals.slice(0, 4).map', '(doc.nationalPau ? originals : originals.slice(0,4)).map', 'Léxico original de Selectividad');
    apply = requiredPatch(apply, 'for (const generated of o.slots) {', 'if (doc.nationalPau) return {...o,enabled:Boolean(actual.length),slots:actual};\n                if (doc.textTemplate && actual.length) return {...o,enabled:true,slots:actual};\n                for (const generated of o.slots) {', 'Opciones de Selectividad');
    apply = requiredPatch(apply, 'questions, vocabulary: vocab,', `questions:doc.nationalPau ? questions.map(q=>q.kind==='choice'
        ? {...q,enabled:q.options.some(option=>option.enabled),requiredCount:Math.max(1,Math.min(q.requiredCount,q.options.filter(option=>option.enabled).length))}
        : q.kind==='syntax' ? {...q,enabled:false} : q) : questions,
      vocabulary:doc.nationalPau && !vocab.length ? base.vocabulary : vocab,`, 'Vocabulario de Selectividad');
    await writeFile(applyFile, apply);
    let integrated = requiredPatches(requiredReplaceAll(
      integrateBankContextAcademic(integrateContextBank(composeNotebookSource(await readFile(file, 'utf8')))), './pwa-controls.js', './atl-pwa.js'), [
      ['./edition-app.js', './atl-edition.js'],
      [/findCorpusSource:\s*async\s+\(?id\)?\s*=>\s*\(await loadCombinedCorpus\(\)\)\.texts\.find\(\(?text\)?\s*=>\s*text\.id\s*===\s*id\),/u,
        "findCorpusSource: async id => (await loadCombinedCorpus()).texts.find(text => text.id === id),\n    findCorpusSources: async () => (await loadCombinedCorpus()).texts,"],
      ["function reviewWordImport(documents, failures, editionId) {", "function reviewWordImport(documents, failures, editionId, format = 'Word') {"],
      ["M.modal('Revisar importación Word', panel", "M.modal('Revisar importación ' + format, panel"],
      ["M.modal('Resultado de la importación Word', report", "M.modal('Resultado de la importación ' + format, report"],
      ["' textos Word guardados en el banco.'", "' textos guardados en el banco.'"],
      ["picker.accept = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';",
        "picker.accept = '.docx,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';"],
      ["data: await readTeacherDocx(file)", "data: await (/\\.txt$/iu.test(file.name) ? readTeacherTxt(file) : readTeacherDocx(file))"],
      ["reviewWordImport(documents, failures, editionId);", "const txtCount = files.filter(file => /\\.txt$/iu.test(file.name)).length;\n        reviewWordImport(documents, failures, editionId, txtCount===0 ? 'Word' : txtCount===files.length ? 'TXT' : 'Word y TXT');"],
      ["button('Gestionar cuadernos', openNotebooks", "button('Todos los cuadernos', openNotebooks"]
    ], 'Entradas de Cuadernos');
    if (ratifiedRelease) {
      integrated = "import { bankProvenance, bindLocalRatifiedTexts, assertQuarterlySourceCurrent, projectAuditedTags, projectR29OfficialWitness, projectActiveBankTexts, isExactAuditedWitness, auditedReadingSpans } from './ratified-bank.js';\n" +
        "import { loadRatifiedRelease, installRatifiedSeed, deactivateRatifiedSeed, stagePrivateAudit, supportsPrivateAudit, stageHistoricalAudit, supportsHistoricalAudit, immutablePublicBank } from './ratified-install.js';\n" +
        "import { prepareCommonOptions } from './r30-common-options.js';\n" +
        "import { assertPortableQuarterlyEditions, preserveQuarterlyAuditReferences } from './quarterly-portability.js';\n" + integrated;
      integrated = requiredPatches(integrated, [
        ['const { edition, fingerprint, dependencies } = backup;',
          'const { edition, fingerprint, dependencies } = backup;\n        await assertPortableQuarterlyEditions([edition]);\n        const preserveAudit = await preserveQuarterlyAuditReferences(edition);'],
        ['local => importNotebookDependencies(imported, dependencies, local, historical)',
          `local => {
            const result = importNotebookDependencies(imported, dependencies, local, historical);
            return { ...result, edition: preserveAudit(result.edition) };
          }`],
        ['const preview = await prepareWorkspaceRestore(workspace, json);',
          `const { snapshot } = await readWorkspaceBackup(json);
    await assertPortableQuarterlyEditions([...snapshot.editions.map(row => row.edition), ...snapshot.history.flatMap(event => [event.before, event.after])]);
    const preview = await prepareWorkspaceRestore(workspace, json);`],
        ['prepareWorkspaceRestore, readNotebookBackup, restoreWorkspaceBackup',
          'prepareWorkspaceRestore, readNotebookBackup, readWorkspaceBackup, restoreWorkspaceBackup']
      ], 'Verificación de copias trimestrales');
      integrated = requiredPatch(integrated, 'async function loadCombinedCorpus() {', `let ratifiedRelease;
let ratifiedJournal;
let projectCommonOptions;
function groupRatifiedPau(texts) {
    return groupPauPassages(texts, pauCvIdentity, ratifiedJournal?.active ? projectCommonOptions : undefined);
}
window.atlReadExamBank = async () => {
    if (!immutablePublicBank || !ratifiedJournal?.active) return null;
    const latest = await loadCombinedCorpus();
    const data = ratifiedRelease.data;
    return { ...latest, groups: groupRatifiedPau(latest.texts), verifiedGrammarSpans: item => auditedReadingSpans(data, item) };
};
async function activateRatified(reactivate = false, staged) {
    let nextRelease;
    try { nextRelease = staged ?? await loadRatifiedRelease(); }
    catch (error) { throw Error('Carga y validación del banco: ' + error.message, { cause: error }); }
    const project = nextRelease.commonOptions ? await prepareCommonOptions(nextRelease.seed.texts, nextRelease.commonOptions) : undefined;
    let historical;
    try { ({ corpus: historical } = await repo.load()); }
    catch (error) { throw Error('Lectura del banco local: ' + error.message, { cause: error }); }
    try { ratifiedJournal = await installRatifiedSeed(workspace, historical, nextRelease.seed, reactivate, { release: nextRelease, protect: async reason => (await import('../../../backup-store.js')).protectLocal(reason) }); }
    catch (error) { throw Error('Incorporación al almacenamiento local: ' + error.message, { cause: error }); }
    ratifiedRelease = nextRelease.commonOptions ? { ...nextRelease, data: { ...nextRelease.data,
        unavailable: new Set(nextRelease.commonOptions.map(pair => pair.aliasId)) } } : nextRelease;
    projectCommonOptions = project;
}
async function loadCombinedCorpus() {`, 'Carga local de la V1');
      // The older workspace-only format does not carry the V1 migration journal or saved programs.
      // Keep single-notebook imports, but route complete copies through the verified root backup.
      integrated = requiredPatch(integrated, '    const { snapshot } = await readWorkspaceBackup(json);',
        `    if (await workspace.readRatifiedSeed()) throw Error('Esta copia editorial no contiene el diario de migración V1. Usa Copias de seguridad de Thesaurus para importar una copia integral, o importa un cuaderno individual.');
    const { snapshot } = await readWorkspaceBackup(json);`, 'Protección de recuperación V1');
      const oldWorkspaceExport = "downloadBackup(await createWorkspaceBackup(workspace, new Date(), (await repo.load()).corpus), 'copia-editorial');";
      if (integrated.split(oldWorkspaceExport).length !== 3) throw Error('Revisar las dos entradas de copia integral V1.');
      integrated = integrated.replaceAll(oldWorkspaceExport, "window.parent.document.getElementById('app-backup').click();");
      integrated = requiredPatch(integrated, '    return combineNotebookCorpora(editorial.corpus, historical.corpus);', `    const combined = combineNotebookCorpora(editorial.corpus, historical.corpus);
    if (!ratifiedJournal?.active) return combined;
    return { ...combined, texts: await projectActiveBankTexts(combined.texts,ratifiedRelease) };`, 'Metadatos aditivos de la V1');
      integrated = requiredPatch(integrated, 'groupPauPassages(corpus.texts, pauCvIdentity)',
        'groupRatifiedPau(corpus.texts)', 'Proyección del banco activo');
      integrated = requiredReplaceAll(integrated, 'groupPauPassages(latest.texts, pauCvIdentity)',
        'groupRatifiedPau(latest.texts)', 'Proyección en selección y progreso PAU');
      integrated = requiredPatch(integrated, 'groupPauPassages(combined.texts, pauCvIdentity)',
        'groupRatifiedPau(combined.texts)', 'Equivalencias PAU al usar directamente en Cuadernos');
      integrated = requiredPatch(integrated, "    const difficultySelect = el('select');", `    const literaryFormSelect = el('select');
    literaryFormSelect.setAttribute('aria-label', 'Forma literaria');
    literaryFormSelect.append(new Option('Todas las formas', ''), new Option('Prosa', 'prose'),
        new Option('Poesía', 'poetry'), new Option('Pendiente de clasificación', 'unknown'));
    literaryFormSelect.value = bankState.literaryForm ?? '';
    literaryFormSelect.addEventListener('change', () => { bankState.literaryForm = literaryFormSelect.value; populate(); });
    const difficultySelect = el('select');`, 'Filtro de forma literaria');
      integrated = requiredPatch(integrated, "        difficultySelect.value = '';", `        difficultySelect.value = '';
        literaryFormSelect.value = '';
        bankState.literaryForm = '';`, 'Restablecer la forma literaria');
      integrated = requiredPatch(integrated, "        activeSelect(difficultySelect, 'Dificultad');",
        "        activeSelect(difficultySelect, 'Dificultad');\n        activeSelect(literaryFormSelect, 'Forma literaria');", 'Etiqueta de forma literaria');
      integrated = requiredPatch(integrated, "    characteristics.append(bankField('Curso',", `    characteristics.append(bankField('Forma literaria', literaryFormSelect, ''));
    characteristics.append(bankField('Curso',`, 'Filtro de forma literaria');
      integrated = requiredPatch(integrated, "            if (difficultySelect.value && String(difficultyFor(t).level) !== difficultySelect.value) return false;",
        `            if (literaryFormSelect.value && (t.literaryForm ?? 'unknown') !== literaryFormSelect.value) return false;
            if (difficultySelect.value && String(difficultyFor(t).level) !== difficultySelect.value) return false;`, 'Filtro de forma literaria');
      integrated = requiredPatch(integrated,
        "const bankSections = { general: 'Banco general', exams: 'Selectividad', admin: 'Importación y administración' };",
        "const bankSections = { general: 'Banco general', exams: 'Selectividad', supplements: 'Suplementos didácticos', admin: 'Importación y administración' };", 'Apartado de suplementos');
      integrated = requiredPatch(integrated, "    admin: { ...defaultBankState, visible: new Map() }",
        "    supplements: { ...defaultBankState, visible: new Map() },\n    admin: { ...defaultBankState, visible: new Map() }", 'Estado de suplementos');
      integrated = requiredPatch(integrated, '    const scopedTexts = dedicated ? examTexts : bankTexts;',
        `    const supplementSection = section === 'supplements';
    const scopedTexts = dedicated ? examTexts : supplementSection ?
        bankTexts.filter(text => bankProvenance(text) === 'supplement') : bankTexts;`, 'Alcance por procedencia');
      integrated = requiredPatch(integrated, '    const examTexts = bankTexts.filter(text => selectividadMetadata(text) && !isPauModel(text));',
        "    const examTexts = bankTexts.filter(text => bankProvenance(text) === 'selectividad' && !isPauModel(text));", 'Censo PAU');
      integrated = requiredPatch(integrated, '        const filtered = pauGroups.active.filter(t => {\n            const author',
        "        const filtered = pauGroups.active.filter(t => {\n            if (supplementSection && bankProvenance(t) !== 'supplement') return false;\n            const author", 'Filtro por procedencia');
      integrated = requiredPatch(integrated,
        `            appendBankSection('Textos elegidos', matching.filter(text => !selectividadMetadata(text)));
            appendBankSection('Selectividad', matching.filter(text => selectividadMetadata(text)));`,
        `            appendBankSection('Textos personales', matching.filter(text => bankProvenance(text) === 'personal'));
            appendBankSection('Biblioteca', matching.filter(text => bankProvenance(text) === 'library'));
            appendBankSection('Suplementos didácticos', matching.filter(text => bankProvenance(text) === 'supplement'));
            appendBankSection('Selectividad', matching.filter(text => bankProvenance(text) === 'selectividad'));`, 'Categorías del banco');
      integrated = requiredPatch(integrated, '    const filters = createBankFilters(scopedTexts, catalogue, bankState, populate, { membersFor });',
        `    const filters = createBankFilters(scopedTexts, catalogue, bankState, populate, { membersFor });
    filters.origin.replaceChildren(new Option('Todas', ''), new Option('Textos personales', 'personal'),
        new Option('Selectividad', 'selectividad'), new Option('Suplementos didácticos', 'supplement'),
        new Option('Biblioteca', 'library'));
    filters.origin.value = bankState.origin === 'own' ? 'personal' : bankState.origin;`, 'Opciones de procedencia');
      integrated = requiredPatch(integrated, "if (origin && (t.origin?.kind ?? 'unknown') !== origin) return false;",
        'if (origin && bankProvenance(t) !== origin) return false;', 'Filtro de procedencia ratificada');
      const seedStart = integrated.indexOf('    try {\n        if (await installPauCvSeed');
      const seedEnd = integrated.indexOf('    wireButtons();', seedStart);
      if (seedStart < 0 || seedEnd < 0) throw Error('No se localiza la semilla anterior.');
      integrated = integrated.slice(0, seedStart) + `    try {
        document.body.dataset.scriniumBank = 'loading';
        await activateRatified();
        await reload();
        document.body.dataset.scriniumBank = 'ready';
        if (ratifiedJournal.conflicts?.length) M.toast(ratifiedJournal.conflicts.length + ' fichas locales con latín distinto se han conservado sin cambios.', 7000);
    } catch (error) {
        document.body.dataset.scriniumBank = 'failed';
        M.toast('No se pudo incorporar el banco ratificado: ' + error.message, 7000);
    }
` + integrated.slice(seedEnd);
      integrated = requiredPatch(integrated, 'const verifiedGrammarSpans = undefined;',
        'const verifiedGrammarSpans = item => auditedReadingSpans(ratifiedJournal?.active ? ratifiedRelease?.data : undefined, item);',
        'Evidencias del buscador');
      const isAudited = 'isExactAuditedWitness(ratifiedJournal?.active ? ratifiedRelease?.data : undefined, text)';
      integrated = integrated.replaceAll('!isPristineNationalSeed(text, nationalSeedSignatures)',
        '!' + isAudited + ' && !isPristineNationalSeed(text, nationalSeedSignatures)');
      integrated = requiredPatch(integrated, '    const setAnalysis = (text, result) => {',
        '    const setAnalysis = (text, result) => {\n        if (' + isAudited + ') return;', 'Excluir propuestas históricas de fichas auditadas');
    }
    if (ratifiedRelease) {
      // The generic planner's PAU form and community selector remain in use;
      // its hidden launcher and callbacks do not belong in this release.
      const plannerStart = integrated.indexOf('    function openPlanner() {');
      const plannerEnd = integrated.indexOf('    if (!administration) bankActions.append(plannerButton);', plannerStart);
      if (plannerStart < 0 || plannerEnd < 0) throw Error('No se localiza el creador anterior.');
      integrated = integrated.slice(0, plannerStart) + integrated.slice(plannerEnd);
      integrated = requiredPatch(integrated, "import { showBankPlanner } from './atl-bank-planner.js';\n", '', 'Retirada del creador anterior');
    }
    if (ratifiedTest || ratifiedRelease) {
      integrated = (ratifiedRelease ? "import { showQuarterlyWizard as showRatifiedPlanner } from './quarterly-wizard.js';\n" :
        "import { showRatifiedPlanner } from './ratified-planner-ui.js';\n") + requiredPatch(integrated,
        '    if (!administration) bankActions.append(plannerButton);', `    ${ratifiedRelease ? '' : 'if (!administration) bankActions.append(plannerButton);'}
    if (!administration ${ratifiedRelease ? '&& ratifiedJournal?.active' : "&& location.hostname === '127.0.0.1' && location.port === '8124'"}) {
        const ratifiedButton = button(${JSON.stringify(ratifiedRelease ? 'Programación ratificada' : 'Programación ratificada · Pruebas')}, () => showRatifiedPlanner({
            ${ratifiedRelease ? `initialData: bindLocalRatifiedTexts(ratifiedRelease.data, corpus.texts),
            savedNotebooks: notebooks.map(item => item.edition).filter(edition => edition?.curriculumProgram),` : ''}
            modal: (...args) => M.modal(...args),
            returnFocus: () => ratifiedButton.focus({ preventScroll: true }),
            create: async (title, plan, allowPoetry, curriculumProgram) => writeSource(async () => {
                ${ratifiedRelease ? `const journal = await workspace.readRatifiedSeed();
                if (!journal?.active || journal.releaseSha256 !== ratifiedJournal.releaseSha256) throw Error('El banco ratificado ya no está activo.');
                const latest = await loadCombinedCorpus();
                assertQuarterlySourceCurrent(ratifiedRelease.data, latest.texts, plan);` : ''}
                const id = await composer.createNotebookNamed(title, plan, allowPoetry, curriculumProgram);
                if (!id) throw Error('No se pudo crear el cuaderno.');
                currentId = id;
                try {
                    rememberNotebook();
                    await reload();
                    render();
                } catch (error) {
                    M.toast('El cuaderno se ha guardado. No se pudo refrescar la vista; vuelve a Cuadernos.', 7000);
                    console.warn('Actualización posterior al guardado:', error);
                }
                return id;
            })
        }), 'hbtn');
        bankActions.append(ratifiedButton);
    }
    ${ratifiedRelease && !teaching ? `{
        const active = ratifiedJournal?.active;
        if (supportsHistoricalAudit) {
            const archive = el('input');
            archive.type = 'file';
            archive.accept = '.json,application/json';
            archive.hidden = true;
            const archiveButton = button('Importar auditoría histórica', () => archive.click(), 'hbtn');
            archive.addEventListener('change', async () => {
                if (!archive.files?.length) return;
                archiveButton.disabled = true;
                try {
                    await stageHistoricalAudit(archive.files[0]);
                    M.toast('Auditoría histórica disponible localmente. Ya puedes recuperar los cuadernos o reintentar la actualización.');
                } catch (error) { M.toast(error.message, 11000); }
                finally { archive.value = ''; archiveButton.disabled = false; }
            });
            maintenance.append(archiveButton, archive);
        }
        if (supportsPrivateAudit) {
            const file = el('input');
            file.type = 'file';
            file.accept = '.json,application/json';
            file.hidden = true;
            const importPrivate = button('Importar auditoría privada R29', () => file.click(), 'hbtn');
            file.addEventListener('change', async () => {
                if (!file.files?.length) return;
                importPrivate.disabled = true;
                try {
                    const chosen = file.files[0];
                    await writeSource(async () => {
                        const staged = await stagePrivateAudit(chosen);
                        if (!immutablePublicBank) await activateRatified(true, staged);
                        await reload();
                        render();
                    });
                    M.toast(immutablePublicBank ? 'Auditoría privada R29 recuperada en este dispositivo.' : 'Banco privado R29 incorporado localmente.');
                } catch (error) { M.toast(error.message + ' Tus datos se conservan.', 11000); }
                finally { file.value = ''; importPrivate.disabled = false; }
            });
            maintenance.append(importPrivate, file);
        }
        if (!immutablePublicBank) maintenance.append(button(active ? 'Revertir incorporación del banco ratificado' : 'Incorporar banco ratificado', () => {
            if (active && !window.confirm('Se retirarán las fichas de la V1 que sigan intactas y sin uso en cuadernos. ¿Continuar?')) return;
            void writeSource(async () => {
                if (active) {
                    const { corpus: historical } = await repo.load();
                    ratifiedJournal = await deactivateRatifiedSeed(workspace, historical);
                } else await activateRatified(true);
                await reload();
                render();
                M.toast(active ? 'Incorporación revertida.' : 'Banco ratificado incorporado.');
            }).catch(error => M.toast(error.message, 7000));
        }, 'hbtn'));
    }` : ''}`, 'Programación ratificada');
    }
    if (ratifiedRelease) {
      await copyQuarterlyUi('quarterly-wizard.js');
      integrated = integrateQuarterlyEntry(integrated);
    }
    else integrated = placePublicQuarterlyEntry(integrated);
    integrated = integrateTeacherBank(integrateTeacherNotebooks(integrated), ratifiedRelease);
    if (teaching) {
      await cp(new URL('./grammar-statistics.js', import.meta.url), join(directory, 'ui', 'grammar-statistics.js'));
    }
    integrated = integrateGrammarStatistics(integrated, teaching);
    integrated = "import { authorityOfText, bibliographySearch, bibliographyLabel } from '../core/bibliographic-authority.js';\n" + integrated
      .replace(/const authorChoices = .*?\n    const sortSelect/su, `const authorChoices = [...new Set(scopedTexts.map(t => authorityOfText(t).author.label))].sort(bankCollator.compare);
    authorSelect.append(new Option('Todos los autores', 'all'));
    for (const author of authorChoices) authorSelect.append(new Option(author, author));
    const sortSelect`)
      .replace("const author = t.source.author?.trim() ?? '';", "const author = authorityOfText(t).author.label;")
      .replace("if (chosenAuthor === '__missing_author__' && author)", "if (chosenAuthor === '__missing_author__' && authorityOfText(t).author.kind !== 'uncredited')")
      .replace("const authorA = a.source.author?.trim() ?? '', authorB = b.source.author?.trim() ?? '';", "const authorA = authorityOfText(a).author.label, authorB = authorityOfText(b).author.label;")
      .replace("const workA = a.source.work?.trim() ?? '', workB = b.source.work?.trim() ?? '';", "const workA = authorityOfText(a).work ?? '', workB = authorityOfText(b).work ?? '';")
      .replace("t.source.work?.trim() !== work", "authorityOfText(t).work !== work")
      .replaceAll("item.source.author ?? '', item.source.work ?? '', item.source.reference ?? ''", "bibliographySearch(item)")
      .replaceAll("[text.source.author, text.source.work, text.source.reference].filter(Boolean)", "[bibliographyLabel(text)].filter(Boolean)")
      .replaceAll("[t.source.author, t.source.work, t.source.reference].filter(Boolean).join(' · ')", "bibliographyLabel(t)");
    await writeFile(join(directory, 'ui', 'atl-repertorios.js'), requiredPatch(integrateSafeTextOperations(integrated),
      'if (current.teacherDocx && (!changedLatin || contextual.edited)) {',
      'if (current.teacherDocx && (!changedLatin || contextual.edited || current.teacherDocx.nationalPau)) {',
      'Edición de una ficha nacional'));

    const edition = "import { displayBibliography, exportBibliography } from '../core/bibliographic-authority.js';\n" + requiredPatches(composeEditionSource(await readFile(join(directory, 'ui', 'edition-app.js'), 'utf8')), [
      ["    if (p.text.author)\n        source.append(document.createTextNode(p.text.author));", "    const biblio = exportBibliography(p.text);\n    if (biblio.author)\n        source.append(document.createTextNode(biblio.author));"],
      ["    head.append(source);", "    if (p.pauSource) source.append(document.createTextNode(' · ' + p.pauSource));\n    head.append(source);"],
      ["    if (p.text.work) {\n        source.append(document.createTextNode(p.text.author ? ', ' : ''));\n        source.append(node('em', '', p.text.work));", "    if (biblio.work) {\n        source.append(document.createTextNode(biblio.author ? ', ' : ''));\n        source.append(node('em', '', biblio.work));"],
      [/author:\s*text\.source\.author,\s*work:\s*text\.source\.work,\s*reference:\s*text\.source\.reference(?=\s*\})/u, '...bibliographyOfText(text)'],
      ["throw Error('No existe el cuaderno.');\n                return validateEdition({ ...old, updatedAt: at, placements: [...old.placements, place] });", "throw Error('No existe el cuaderno.');\n                return validateEdition({ ...old, updatedAt: at, placements: [...old.placements, doc.nationalPau ? prospective : place] });"],
      ['if (autoApply)\n                await academics.generateInitial(place.id);\n            if (!draft)', 'if (!doc.nationalPau && autoApply)\n                await academics.generateInitial(place.id);\n            if (!draft)'],
      ["? applyParsedTeacherDocx(p, doc, () => freshId('item')) : p)", "? (doc.nationalPau ? p : applyParsedTeacherDocx(p, doc, () => freshId('item'))) : p)"],
    ], 'Importación nacional en Cuadernos');
    const readingCardFile = join(directory, 'ui', 'latin-reading-card.js');
    const readingCard = integrateNotebookContextCard(integrateLatinReadingCard(await readFile(readingCardFile, 'utf8')));
    await writeFile(readingCardFile, readingCard);
    const editionWithCards = integrateReadingCardPreview(integrateCurriculumComposer(
      "import { reservationMatcher } from '../../shared/text-usage.js';\n" +
      requiredPatch(edition, "            if (!text)\n                throw new Error('El texto ya no existe en la biblioteca.');",
        "            if (!text)\n                throw new Error('El texto ya no existe en la biblioteca.');\n" +
        "            if (reservationMatcher()(text)) throw Error('Este texto está reservado para examen.');", 'Reserva en la incorporación al cuaderno')));
    const finalComposer = requiredPatches(integrateNotebookEditorWorkspace(
      integrateContextNotebookPreview(integrateNotebookAcademicMenu(integrateContextNotebook(editionWithCards)))), [
      ['utiliza «Banco propio» encima del editor.', 'elige «Añadir textos» y después «Texto del banco».'],
      ['import { displayedAcademicSlotValue }', 'import { displayedAcademicSlotValue, lexicalValuesForDocument }'],
      ['option.slots.forEach((slot, index) => {', 'lexicalValuesForDocument(option).forEach((value, index) => {'],
      ['displayedAcademicSlotValue(option.kind, slot)', 'value']
    ], 'Presentación léxica de Cuadernos');
    const historyComposer = integrateNotebookHistoryControls(ratifiedRelease ? protectQuarterlyComposer(finalComposer) : finalComposer);
    await writeFile(join(directory, 'ui', 'atl-edition.js'), historyComposer);
    for (const file of ['academic-bank.js','academic-teacher-adapter.js']) {
      const path=join(directory,'core',file);
      const old=await readFile(path,'utf8');
      if(!old.includes('|20)$'))throw Error('Validación de normas no localizada en '+file);
      await writeFile(path,old.replaceAll('|20)$','|2[01])$').replaceAll('N20','N21'));
    }
    const teacher = join(directory, 'core', 'academic-teacher-bank.js');
    const teacherSource = "import { withPersonalLists } from '../../shared/personal-academic.js';\n" +
      (await readFile(teacher, 'utf8')).replace('return importTeacherAcademicSources(academicTeacherSnapshotV1);',
        'return withPersonalLists(importTeacherAcademicSources(academicTeacherSnapshotV1), academicTeacherSnapshotV1);');
    await writeFile(teacher, teacherSource);
    const preverbs = join(directory, 'core', 'preverb-selection.js');
    await writeFile(preverbs, varyPreverbSelection(await readFile(preverbs, 'utf8')));
    const controls = join(directory, 'ui', 'academic-controls.js');
    const academicControls = varyPreverbControls(integrateMorphologyControls("import { personalPreverbSnapshot } from '../../shared/personal-academic.js';\n" +
      (await readFile(controls, 'utf8'))
        .replace('const bases = teacherPreverbBases(academicTeacherSnapshotV1);',
          'const personalBases = () => teacherPreverbBases(personalPreverbSnapshot(academicTeacherSnapshotV1));')
        .replaceAll('choosePreverbBases(academicTeacherSnapshotV1,', 'choosePreverbBases(personalPreverbSnapshot(academicTeacherSnapshotV1),')
        .replaceAll('of bases)', 'of personalBases())').replaceAll('bases.find(', 'personalBases().find(')));
    let pauControls = integrateNotebookExerciseControls(integrateManualNotebookUnderline(academicControls));
    // Solo las preguntas originales importadas se excluyen de la auditoría de repeticiones.
    const repetitionStart = pauControls.indexOf('function inspectRepetitions(');
    const repetitionEnd = pauControls.indexOf('function repetitionNotice(', repetitionStart);
    if (repetitionStart < 0 || repetitionEnd < 0) throw Error('Revisar repeticiones PAU CV.');
    const repetition = requiredPatches(pauControls.slice(repetitionStart, repetitionEnd), [
      ["if (option.kind === 'preverb') {", "if (option.kind === 'preverb') {\n                if (placement.pauCv && option.statement.locked && option.statement.origin === 'manual') continue;"],
      ['for (const slot of option.slots) {', "for (const slot of option.slots) {\n                if (placement.pauCv && slot.locked && slot.origin === 'manual') continue;"]
    ], 'Filtros de repeticiones PAU CV');
    pauControls = pauControls.slice(0, repetitionStart) + repetition + pauControls.slice(repetitionEnd);
    const sourceUi = "        const picked = preverbBasesFor(o, p);";
    const sourceStart = pauControls.indexOf('function setSourcesUi(');
    const sourceEnd = pauControls.indexOf('function phoneticControls(', sourceStart);
    if (sourceStart < 0 || sourceEnd < 0) throw Error('Revisar editor de bases PAU CV.');
    const sourceSegment = pauControls.slice(sourceStart, sourceEnd);
    if (!sourceSegment.includes(sourceUi)) throw Error('Revisar bases originales PAU CV.');
    pauControls = pauControls.slice(0, sourceStart) + sourceSegment.replace(sourceUi,
        "        if (p.pauCv && o.statement.locked && o.statement.origin === 'manual') {\n            section.append(el('p', 'hint', 'Bases originales del examen PAU CV. Edita el enunciado para modificarlas.'));\n            return;\n        }\n" + sourceUi) + pauControls.slice(sourceEnd);
    const filteredControls=requiredPatches(integrateNotebookLexicalControls(pauControls),[
      [/const allRules = Array.from\(\{ length: 20 \}/, 'const allRules = Array.from({ length: 21 }'],
      ['Normas fonéticas permitidas (N01–N20)','Normas fonéticas permitidas (N01–N21)'],
      ['function phoneticControls(section, q) {','function phoneticControls(section, q) {\n        notebookLevelControls(section);'],
      [/el\((['"])span\1, (['"])\2, code\)/, "el('span', '', code+' · '+(globalThis.ATLTeacherBank.exam.phoneticsMetadata.normas.find(n=>n.id===code)?.nombre||''))"]
    ],'Niveles de Cuadernos');
    await writeFile(controls, "import { notebookLevelControls } from '../../shared/personal-academic.js';\n"+filteredControls);
    const libraryFile = join(directory, notebookPage, 'js', 'library.js');
    const library = groupLibraryAuthors((await readFile(libraryFile, 'utf8'))
      .replace("    M.toast('Fragmento copiado al examen. Escribe el título del texto.');", ''));
    await writeFile(libraryFile, library);
    const utilitiesFile = join(directory, notebookPage, 'js', 'util.js');
    const utilities = integrateDialogFocus(integrateDialogEscape(integrateScreenNotices(await readFile(utilitiesFile, 'utf8'))))
      .replace("  const m = M.el('div', { class: 'modal' });",
        "  bg.dataset.atlBankOverlay = document.body.dataset.atlBank || 'false';\n  const m = M.el('div', { class: 'modal' });");
    await writeFile(utilitiesFile, utilities);
    const pwaFile = join(directory, 'ui', 'pwa-controls.js');
    const pwa = requiredPatches(await readFile(pwaFile, 'utf8'), [
      [/        const worker = new URL\([^\n]+\);\n/, ''],
      [/registration = await navigator\.serviceWorker\.register\(worker\.href, \{[\s\S]*?\n\s*\}\);/,
        'registration = await navigator.serviceWorker.getRegistration();\n            if (!registration) return;']
    ], 'Registro PWA único de Scrinium');
    await writeFile(join(directory, 'ui', 'atl-pwa.js'), pwa);
    await writeFile(pwaFile, pwa);
    const classic = join(directory, 'ui', 'library-app.js');
    await writeFile(classic, requiredPatch(await readFile(classic, 'utf8'),
      "navigator.serviceWorker.register('./service-worker.js')", 'navigator.serviceWorker.ready',
      'Biblioteca de Cuadernos bajo el registro PWA único'));
    notebookRevision = createHash('sha256').update(integrated).update(notebookStyles).update(commonUI)
      .update(await readFile(new URL('./authority-catalogue.js', import.meta.url))).update(await readFile(new URL('./bibliographic-authority.js', import.meta.url))).update(await readFile(new URL('./pau-bibliography.js', import.meta.url))).update(await readFile(new URL('./bank-pau-editor.js', import.meta.url))).update(ratifiedRelease ? '' : await readFile(new URL('./bank-planner.js', import.meta.url))).update(await readFile(new URL('./bank-curriculum.js', import.meta.url)))
      .update(library).update(utilities).update(pwa).update(catalogue).update(bankReview).update(bankVocabulary).update(String(bankReader)).update(historyComposer).update(await readFile(workspaceHistoryFile))
      .update(await readFile(new URL('./notebook-words.js', import.meta.url)))
      .update(await readFile(new URL('./notebook-context-academic.js', import.meta.url)))
      .update(academicRevision).update(usage).update(personalAcademic).update(academicControls).update(teacherSource)
      .update(await readFile(new URL('./teacher-bank.js', import.meta.url))).update(await readFile(new URL('../app/bank-collections-model.js', import.meta.url))).update(await readFile(new URL('../app/passage-comparison.js', import.meta.url)))
      .update(readingCard).update(pauSeedData).update(pauSeedScript).update(pauProjection).update(searchBank)
      .digest('hex').slice(0, 12);
  } else {
    // Conservar el generador PDF en caché, pero no ejecutarlo hasta su uso en iOS.
    const utilitiesFile = join(directory, 'js', 'util.js');
    const utilities = integrateDialogFocus(integrateDialogEscape(integrateScreenNotices(await readFile(utilitiesFile, 'utf8'))));
    await writeFile(utilitiesFile, utilities);
    const shimPath = join(directory, 'js', 'shim.js');
    const integratedShim = integrateExamFileAndPdf(await readFile(shimPath, 'utf8'));
    await writeFile(shimPath, integratedShim);
    await writeFile(join(directory, 'js', 'atl-pdf-loader.js'),
      await readFile(new URL('./lazy-pdf-loader.js', import.meta.url), 'utf8'));
    // JSZip solo se necesita en el momento de exportar un DOCX, no al abrir
    // el editor. Conservamos la biblioteca original en el paquete sin conexión.
    const examReadingCard = join(directory, 'js', 'latin-reading-card.js');
    await writeFile(examReadingCard, integrateExamContextCard(await readFile(examReadingCard, 'utf8')));
    const renderFileWord = join(directory, 'js', 'render.js');
    await writeFile(renderFileWord, integrateExamWord(await readFile(renderFileWord, 'utf8')));
    await writeFile(join(directory, 'js', 'atl-word-loader.js'),
      await readFile(new URL('./lazy-word-loader.js', import.meta.url), 'utf8'));
    for (const file of ['exam-context.js', 'exam-context-academic.js'])
      await cp(new URL('./' + file, import.meta.url), join(directory, 'js', 'atl-' + file));
    const bankScript = await readFile(new URL('./exam-bank.js', import.meta.url), 'utf8');
    await writeFile(join(directory, 'atl-exam-bank.js'), ratifiedRelease ?
      "import { loadRatifiedRelease, installRatifiedSeed, immutablePublicBank } from '../cuaderno-integrado/ui/ratified-install.js';\n" +
      "import { prepareCommonOptions } from '../cuaderno-integrado/ui/r30-common-options.js';\n" +
      "import { projectActiveBankTexts, auditedReadingSpans } from '../cuaderno-integrado/ui/ratified-bank.js';\n" +
      bankScript.replace('  for (const install of', `  if (immutablePublicBank) {
    const shared = await window.parent.atlReadExamBank?.();
    if (shared) return shared;
    const [release, {corpus:historical}] = await Promise.all([loadRatifiedRelease(), repo.load()]);
    const project = await prepareCommonOptions(release.seed.texts, release.commonOptions);
    await installRatifiedSeed(workspace, historical, release.seed, true, { release, protect: options.protect });
    const combined = await loadCombinedCorpus();
    const texts = await projectActiveBankTexts(combined.texts, release);
    return { ...combined, texts, groups: groupPauPassages(texts, pauCvIdentity, project), verifiedGrammarSpans: item => auditedReadingSpans(release.data, item) };
  }
  for (const install of`) : bankScript);
    const mainFile = join(directory, 'js', 'exam.js');
    const original = await readFile(mainFile, 'utf8');
    const copy = '    M.renderEditor();\n    M.analyzeNow(true);\n    changed();';
    if (!original.includes(copy)) throw new Error('Revisar el selector de textos de Examinator.');
    const exam = requiredPatches(original, [
      [/<span class="seg srcSeg">[^\n]+\n +<button class="tbtn libBtn"[^\n]+/u,
        `<div class="atl-text-sources" role="group" aria-label="Origen del texto">
            <button type="button" class="tbtn" data-act="atlBank">Texto del banco</button>
            <button type="button" class="tbtn" data-act="lib">Biblioteca de autores</button>
            <button type="button" class="tbtn" data-act="atlPaste">Pegar texto</button>
          </div>
          <button type="button" class="tbtn exam-passage-actions">Acciones del pasaje</button>
          <button type="button" class="tbtn hidden" data-act="atlBankRefresh">Actualizar desde el banco</button>`],
      [/    \$\$\('\.srcSeg button', ed\)[^\n]+\n    \$\('\.libBtn', ed\)[^\n]+\n    \$\('\.srcHint', ed\)[^\n]+/u,
        `    const bank = Boolean(S.atlBankSource?.id);
    $('[data-act=atlBankRefresh]', ed).classList.toggle('hidden', !bank);
    $('.srcHint', ed).textContent = !S.texto ? '' : bank ? '· Banco de textos' : S.urn ? '· Biblioteca de autores' : '';`],
      [/    if \(b\.closest\('\.srcSeg'\)\)[^\n]+/u,
        `    if (b.dataset.act === 'atlPaste') {
      const field = $('#editor textarea[data-k="texto"]');
      field.focus();
      field.select();
      field.scrollIntoView({block:'center'});
      return;
    }`],
      ['  function renderSource() {', '  M.atlRenderSource = renderSource;\n  function renderSource() {'],
      ['Pega o escribe aquí el texto, o elige un fragmento de la biblioteca. Solo el texto latino: el vocabulario se saca de este campo.',
        'Pega o escribe aquí el texto latino. Puedes recortarlo e indicar las omisiones con […].']
    ], 'Origen del texto en Examinator')
      .replace(copy, `    if (d.bank) {
      S.titulo = d.bank.title;
      S.atlBankSource = { id: d.bank.id, updatedAt: d.bank.updatedAt };
      if (d.bank.pauPassage) S.subr = [];
      delete S.atlPauMorph;
      delete S.atlNationalPau;
      S.vocabItems=(S.vocabItems??[]).filter(item=>!item.atlOfficialVocabulary);
      if (d.bank.national) {
        const doc=d.bank.national;
        (${prepareNationalExamExercises.toString()})(S, doc, P);
        if (doc.vocabulary.length) {
          S.vocMode='elegir';
          S.vocabItems.push(...doc.vocabulary.map(entry=>({
            manual:true,atlOfficialVocabulary:true,head:entry.headword,trad:entry.meaning??'',note:'',on:true
          })));
        }
      } else if (d.bank.textTemplate) {
        const doc=d.bank.textTemplate;
        S.atlPauLexical=true;
        S.subr=[];
        if (doc.underlines.length) S.atlPauMorph={text:d.text,underlines:doc.underlines,national:true};
        S.prev=doc.preverbBases
          ? doc.preverbBases.map((txt,k)=>({txt,n:k===0?3:2,rows:[],lplain:''}))
          : [{txt:'',n:3,rows:[],lplain:''},{txt:'',n:2,rows:[],lplain:''}];
        if (doc.lexical.phonetics.length) S.evol=doc.lexical.phonetics.map(w=>({w,g:''})); else P.evol(S);
        if (doc.lexical.prefix.length) S.pref=[...doc.lexical.prefix]; else P.pref(S);
        if (doc.lexical.latinism.length) S.latin=[...doc.lexical.latinism]; else P.latin(S);
      } else if (S.atlPauLexical && !d.bank.pau) {
        delete S.atlPauLexical;
        S.prev = [{ txt: '', n: 3, rows: [], lplain: '' }, { txt: '', n: 2, rows: [], lplain: '' }];
        P.evol(S); P.pref(S); P.latin(S);
      }
      if (d.bank.pau) {
        const doc = d.bank.pau;
        S.subr = [];
        S.atlPauMorph = { text: d.text, underlines: doc.underlines };
        if (doc.preverbBases) {
          S.atlPauLexical = true;
          S.prev = doc.preverbBases.map((txt, index) => ({ txt, n: index === 0 ? 3 : 2, rows: [], lplain: '' }));
          S.evol = doc.lexical.phonetics.map(w => ({ w, g: '' }));
          S.pref = [...doc.lexical.prefix];
          S.latin = [...doc.lexical.latinism];
        } else {
          delete S.atlPauLexical;
          S.prev = [{ txt: '', n: 3, rows: [], lplain: '' }, { txt: '', n: 2, rows: [], lplain: '' }];
          P.evol(S); P.pref(S); P.latin(S);
        }
      }
    } else {
      delete S.atlPauMorph;
      delete S.atlBankSource;
      S.vocabItems=(S.vocabItems??[]).filter(item=>!item.atlOfficialVocabulary);
      delete S.atlNationalPau;
      if (S.atlPauLexical) {
        delete S.atlPauLexical;
        S.prev = [{ txt: '', n: 3, rows: [], lplain: '' }, { txt: '', n: 2, rows: [], lplain: '' }];
        P.evol(S); P.pref(S); P.latin(S);
      }
    }
` + copy)
      .replace('  async function onClick(e) {', `  M.refreshFromBank = function (d) {
    const S = M.S;
    const textChanged = d.text !== S.texto;
    Object.assign(S, { texto: d.text, refAutor: d.author, refObra: d.obra, refCita: d.cita,
      atlBankSource: { id: d.bank.id, updatedAt: d.bank.updatedAt } });
    M.renderEditor();
    if (textChanged) void M.analyzeNow();
    changed();
  };

  async function onClick(e) {`);
    const morphology = await readFile(new URL('./exam-morphology.js', import.meta.url), 'utf8');
    await writeFile(join(directory, 'atl-exam-morphology.js'), morphology);
    const editor = integrateExamMorphology(exam)
      .replace('if (!M.S) return true;', 'if (M.atlPauseAutosave || !M.S) return true;')
      .replace('      restoreQuestionChoices(S, oldTokens, oldSubr, oldPrev, matched);', `      restoreQuestionChoices(S, oldTokens, oldSubr, oldPrev, matched);
      if (S.atlPauMorph) {
        const imported = S.atlPauMorph;
        delete S.atlPauMorph;
        if (imported.text === text) {
          const result = morphology.importPauMarks(S, imported.underlines);
          if (result.marks.length) S.subr = result.marks;
          if (result.marks.length !== (imported.national ? imported.underlines.length : 4) || result.missing.length) {
            M.toast('Revisa los subrayados originales; se han conservado ' + result.marks.length +
              ' de ' + (imported.national ? imported.underlines.length : 4) + '.' + (result.missing.length ? ' No trasladados: ' + result.missing.join(', ') : ''), 6500);
          }
        }
      }`)
      .replace(/^      \$\{\(v\.manual \|\| v\.glosasSeparadas\) .*\n/m, '')
      .replace(/      if \(e\.target\.classList\.contains\('vsplit'\)\) \{[\s\S]*?(?=      if \(!e\.target\.classList\.contains\('von'\))/, '')
      .replace('[0, 1].map((k) => `<div class="qrow">', '(S.atlNationalPau ? S.prev.map((_,k)=>k) : [0, 1]).map((k) => `<div class="qrow">')
      .replace(/\[0, 1, 2, 3\]\.map\(\(k\) => `<div class="qrow"><input type="text" class="it" data-q="(evol|pref|latin)"/gu,
        (match,kind)=>match.replace('[0, 1, 2, 3]', '(S.atlNationalPau ? S.'+kind+'.map((_,k)=>k) : Array.from({length:Math.max(4,S.'+kind+'?.length ?? 0)},(_,k)=>k))'))
      .replace('  function restoreQuestionChoices(S, previousTokens, previousSubr, previousPrev, indices) {', `  function restoreQuestionChoices(S, previousTokens, previousSubr, previousPrev, indices) {
    if (S.atlNationalPau) {
      S.subr=previousSubr.flatMap(mark=>{
        const tokens=mark.toks.map(index=>indices.get(index));
        return tokens.every(Number.isInteger)?[{...mark,toks:tokens}]:[];
      });
      return;
    }`)
      .replace("on: S.vocMode === 'todo' || !!e.proper", "on: S.vocMode === 'todo' || (!!e.proper && !S.vocabItems.some(item=>item.atlOfficialVocabulary))")
      .replace('S.prev[k].n = n; S.prev[1 - k].n = n === 3 ? 2 : 3;', 'S.prev[k].n = n; if (!S.atlNationalPau) S.prev[1 - k].n = n === 3 ? 2 : 3;')
      .replace("P.prevDisplay(S, S.prev[k] || {})", "(S.atlPauLexical ? (S.prev[k]?.txt || '') : P.prevDisplay(S, S.prev[k] || {}))")
      .replace("P.evolDisplay((S.evol[k] || {}).w || '')", "(S.atlPauLexical && !S.evol[k]?.g ? (S.evol[k]?.w || '') : P.evolDisplay((S.evol[k] || {}).w || ''))")
      .replace("const S = M.S, box = $('#editor .q4'); if (!box) return;",
        "const S = M.S, box = $('#editor .q4'); if (!box) return;\n    const editor = $('#editor'), scrollTop = editor.scrollTop;")
      .replace("    $$('select[data-q=prevn]', box).forEach", match => "    editor.scrollTop = scrollTop;\n" + match);
    let integratedEditor = integrateExamUndo(integrateExamAutosave(optionEditor(editorialEditor(integrateContextExam(
      requiredPatch(editor, "    const saved = M.store.set('current', M.S);",
        "    if (M.atlReusePending?.()) return false;\n    const saved = M.store.set('current', M.S);",
        'Guardado automático pendiente de revisar'))))));
    integratedEditor=integrateExamLexicalHistoryEditor(integratedEditor);
    const levelEditor=requiredPatches(integratedEditor,[
      ['const chosen = new Set(F.normasSeleccionadas(S));',`const chosen = new Set(F.normasSeleccionadas(S));
    const levels = F.levels(S);
    const levelHtml = '<fieldset><legend>Familiaridad del resultado castellano</legend>' +
      [['F','Fácil'],['M','Media'],['D','Difícil'],['P','Personales sin clasificar']].map(([code,label]) =>
        '<label class="normOption"><input type="checkbox" data-level="'+code+'" '+(levels.has(code)?'checked':'')+'> '+label+'</label>').join('')+'</fieldset>';`],
      ["const html = '<p class=\"small muted\">Se eligen cuatro palabras", "const html = levelHtml + '<p class=\"small muted\">Se eligen cuatro palabras"],
      ['{ evolNormas: [...chosen],','{ evolVersion:21, evolLevels:[...levels], evolNormas: [...chosen],'],
      ['S.evolNormas = [...chosen];','S.evolVersion=21; S.evolLevels=[...levels]; S.evolNormas = [...chosen];'],
      ["if (input.classList.contains('onlyPatrimonial'))", "if(input.dataset.level){if(input.checked)levels.add(input.dataset.level);else levels.delete(input.dataset.level);return;}\n      if (input.classList.contains('onlyPatrimonial'))"],
      ['Seleccionar normas</button>','Normas y dificultad</button>']
    ],'Niveles de Examinator').replaceAll('cuatro fenómenos distintos','cuatro étimos distintos')
      .replaceAll('Se eligen cuatro palabras de cuatro fenómenos diferentes','Se eligen cuatro étimos distintos')
      .replaceAll('Amplía la selección de normas.', 'Amplía las normas o los niveles.');
    await writeFile(join(directory, 'js', 'atl-exam-editor.js'), levelEditor);
    const renderFile = join(directory, 'js', 'render.js');
    const rendering = integrateExamContextRender((await readFile(renderFile, 'utf8')).replace(
      ' }))\n      .sort((a, b) => coll.compare(a.txt, b.txt));', ' }));'));
    await writeFile(renderFile, rendering
      .replace("    const refHtml = [S.refAutor ? esc(S.refAutor) : '', S.refObra ? `<i>${esc(S.refObra)}</i>` : '', S.refCita ? esc(S.refCita) : ''];",
        "    const bib = window.M.atlExportBibliography?.({ author: S.refAutor, work: S.refObra, reference: S.refCita }) ?? { author: S.refAutor, work: S.refObra, reference: S.refCita };\n    const refHtml = [bib.author ? esc(bib.author) : '', bib.work ? `<i>${esc(bib.work)}</i>` : '', bib.reference ? esc(bib.reference) : ''];")
      .replace("    if (S.refAutor) refRuns.push({ t: S.refAutor });", "    const bib = window.M.atlExportBibliography?.({ author: S.refAutor, work: S.refObra, reference: S.refCita }) ?? { author: S.refAutor, work: S.refObra, reference: S.refCita };\n    if (bib.author) refRuns.push({ t: bib.author });")
      .replace('if (S.refObra) { if (refRuns.length)', 'if (bib.work) { if (refRuns.length)')
      .replace("refRuns.push({ t: S.refObra", "refRuns.push({ t: bib.work")
      .replace("    if (p.length >= 2)", `    if (S.atlNationalPau) {
      p.forEach((base,i)=>{ if (i) qa.push({t:', '}); qa.push({t:base.txt,i:true}); });
      qa.push({t:'.'});
    } else if (p.length >= 2)`)
      .replace("    ];\n  };\n  E.questions", `    ].filter((_,i)=>!S.atlNationalPau || [p.length,S.evol?.length,S.pref?.length,S.latin?.length][i]);
  };
  E.questions`)
      .replace('E.questionList = (S) => E.questions.map', `E.questionList = (S) => S.atlNationalPau ? [
    'Traducción del texto.',
    ...(S.subr?.length ? ['Análisis morfológico de las palabras subrayadas.'] : []),
    ...(E.q4(S).length ? ['Léxico.'] : [])
  ] : E.questions.map`)
      .replaceAll("k === 3 && E.hasLiterature(S)", "(S.atlNationalPau ? k === E.questionList(S).length - 1 && q4.length : k === 3) && E.hasLiterature(S)")
      .replace("k === 3 ? \`<ol", "(S.atlNationalPau ? k === E.questionList(S).length - 1 && q4.length : k === 3) ? \`<ol")
      .replace('const last = k === 3;', 'const last = k === (S.atlNationalPau ? E.q4(S).length - 1 : 3);')
      .replace("{ t: '5.', b: true }", "{ t: S.atlNationalPau ? (E.questionList(S).length + 1) + '.' : '5.', b: true }"));
    const optionRendering = optionRender(editorialRender(await readFile(renderFile, 'utf8')));
    await writeFile(renderFile, optionRendering);
    const examIndex = join(directory, 'index.html');
    await writeFile(examIndex, requiredPatch(await readFile(examIndex, 'utf8'),
      '  <span class="sep"></span>', '  <button class="hbtn" id="btnAcademicHistory" type="button">Registrar uso…</button>\n  <span class="sep"></span>',
      'Registro académico de Examinator'));
    const nativeStart = await readFile(join(directory, 'js', 'start.js'), 'utf8');
    const mobileFile = join(directory, 'js', 'mobile.js');
    await writeFile(mobileFile, requiredPatches(await readFile(mobileFile, 'utf8'), [
      ["    const libShortcut = document.getElementById('btnMobileLibrary');", ''],
      [' || !libShortcut', ''],
      [/    libShortcut\.addEventListener\('click',[\s\S]*?\n    \}\);/u, '']
    ], 'Acceso único a la biblioteca de Examinator'));
    const start = requiredPatches(nativeStart, [
      ["    $('#btnLib').onclick = () => M.openLibrary();", ''],
      ['      const loaded = restoreExam(saved);',
      '      const loaded = restoreExam(saved);\n      if (M.atlReviewImportedExam && !await M.atlReviewImportedExam(loaded, previous)) return;'],
      ["    const data = JSON.stringify(Object.assign({ examinator: 1 }, M.S));", `    const current = M.S;
    if (M.atlRecordExam && typeof current.atlArchiveId !== 'string') current.atlArchiveId = crypto.randomUUID();
    const data = JSON.stringify(Object.assign({ examinator: 1 }, current));`],
      ["    if (p) M.toast('Guardado: '", `    if (M.atlRecordExam && (p || window.api.web)) {
      try { await M.atlRecordExam(current.atlArchiveId, current.titulo || baseName(current), JSON.parse(data)); }
      catch (error) { M.toast('Archivo descargado. No se pudo registrar en el historial local.', 6500); }
      M.persistNow();
    }
    if (p) M.toast('Guardado: '`],
      ['  function showLatinSpacingWarning(value) {',
        '  M.atlRestoreExam = saved => M.loadExam(restoreExam(saved));\n  function showLatinSpacingWarning(value) {'],
      ["      M.toast('Examen abierto.');", `      if (M.atlImportArchivedExam) {
        if (typeof loaded.atlArchiveId !== 'string') loaded.atlArchiveId = crypto.randomUUID();
        try {
          const result = await M.atlImportArchivedExam(loaded.atlArchiveId, loaded.titulo || baseName(loaded), loaded);
          M.persist();
          if (result === 'preserved') { M.toast('Examen abierto. Se conserva la versión anterior del historial.', 6500); return; }
        } catch (error) { M.toast('Examen abierto. No se pudo registrar en el historial local.', 6500); return; }
      }
      M.toast('Examen abierto.');`]
    ], 'Importación y archivo de exámenes');
    let guardedStart = start;
    for (const action of ['saveExam', 'exportDocx', 'exportPdf']) {
      const declaration = '  async function ' + action + '() {';
      guardedStart = requiredPatch(guardedStart, declaration,
        declaration + '\n    if (M.atlRequireReviewed?.() === false) return;', 'Revisión previa a ' + action);
    }
    for (const entry of ['const p = await window.api.saveFile({ defaultName: baseName(exam)', 'const p = await window.api.makePdf(']) {
      guardedStart = requiredPatch(guardedStart, entry,
        'if (M.atlRequireReviewed?.() === false) return;\n      ' + entry, 'Revisión después de preparar la exportación');
    }
    // The exported functions exist before the first exam is restored. Keep
    // controls inert until the real initialization, including academic lists,
    // completes; expose the same readiness contract to browser tests.
    guardedStart = requiredPatch(guardedStart,
      "  }\n  window.addEventListener('DOMContentLoaded', init);",
      `    document.documentElement.dataset.atlExamReady = 'true';
    for (const control of document.querySelectorAll('[data-atl-startup-control]')) control.disabled = false;
    document.querySelector('header')?.removeAttribute('aria-busy');
  }
  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.dataset.atlExamReady = 'loading';
    if (!window.atlUseBankText || !window.M?.atlStartAutosave) {
      document.documentElement.dataset.atlExamReady = 'failed';
      return;
    }
    void init().catch(error => {
      document.documentElement.dataset.atlExamReady = 'failed';
      document.querySelector('header')?.removeAttribute('aria-busy');
      console.error('Examinator: error de inicio', error);
      M.toast('No se pudo iniciar Examinator. Vuelve a abrir Scrinium o pulsa Actualizar.', 10000);
    });
  });`, 'Disponibilidad real de Examinator');
    guardedStart = requiredPatch(guardedStart, "    const saved = M.store.get('current', null);",
      "    await M.atlStartAutosave();\n    const saved = M.store.get('current', null);", 'Captura de revisión del examen al abrir la sesión');
    guardedStart = requiredPatch(guardedStart, '  function validateExam(saved) {',
      `  const validateStructure = ${validateExamStructure.toString()};
  function validateExam(saved) {
    validateStructure(saved);`, 'Validación estructural compartida de documentos');
    const reviewedStart = integrateExamFormatProfiles(integrateExamStartSafety(optionStart(integrateExamContextValidation(guardedStart))));
    const integratedStart = reviewedStart.replaceAll('warnIncompleteVocab(exam);', 'M.checkBeforeExport();') +
      `
;(${installReview})(window.M, ${reviewExam});`;
    await writeFile(join(directory, 'js', 'atl-exam-start.js'), integratedStart);
    const lists = requiredReplaceAll(await readFile(join(directory, 'js', 'lists.js'), 'utf8'),
      "if (cur === 'preverbios' && M.S.texto) M.analyzeNow(true);", '', 'Evitar regeneración al editar repertorios');
    await writeFile(join(directory, 'js', 'atl-exam-lists.js'), lists);
    const library = requiredPatches((await readFile(join(directory, 'js', 'library.js'), 'utf8')), [
      ["    if (target === 'literatura') {\n      M.S.literatura = { texto: r.text, traduccion: '', autor: cur.author, obra: cur.latin, cita: r.cita, urn: cur.urn };", `    const passage = { urn: cur.urn, text: r.text, author: cur.originalAuthor ?? cur.author, obra: cur.originalLatin ?? cur.latin, cita: r.cita };
    const isLiterature = target === 'literatura';
    const apply = () => {
    if (isLiterature) {
      M.S.literatura = { texto: passage.text, traduccion: '', autor: passage.author, obra: passage.obra, cita: passage.cita, urn: passage.urn };`],
      ['    M.setTextFromLibrary({ urn: cur.urn, text: r.text, author: cur.author, obra: cur.latin, cita: r.cita });',
        '    M.setTextFromLibrary(passage);'],
      ["    M.toast('Fragmento copiado al examen. Escribe el título del texto.');", `    M.toast('Fragmento copiado al examen. Escribe el título del texto.');
    };
    if (M.atlReviewLibraryUse) void M.atlReviewLibraryUse(passage, apply).catch(error => M.toast(error.message, 6500));
    else apply();`]
    ], 'Revisión de uso de biblioteca');
    await writeFile(join(directory, 'js', 'atl-exam-library.js'), groupLibraryAuthors(library, true));
    const filterFile = join(directory, 'js', 'lexico-filtros.js');
    const filters = requiredPatches((await readFile(filterFile, 'utf8')), [
      ['  F.key = key;', '  F.key = key;\n  const excluded = new Set((globalThis.ATLTeacherBank?.excludedPhonetics || []).map(key));'],
      ['    const total = F.normas.length;\n    const restricted = selected.size !== total;\n', ''],
      [/    \/\/ Sin filtros activos,[\s\S]*?    if \(!selected.size\)/,
        '    if (!selected.size)'],
      ['      if (id && !selected.has(id)) return null;\n      if (!id && (restricted || onlyPatrimonial)) return null; // sin homologación',
        '      if (!id || !selected.has(id)) return null;'],
      ['        const hits = byEtimo.get(key(word));\n        if (!hits || !hits.length) return !restricted && !onlyPatrimonial; // altas personales sin filtro',
        `        const spelling = key(word);
        if (excluded.has(spelling)) return false;
        const hits = byEtimo.get(spelling);
        if (!hits?.length) return !onlyPatrimonial && !knownEtima.has(spelling);`],
      ['  const byEtimo = new Map();', `  const knownEtima = new Set((source.fonetica?.items || []).map(item => key(item.latin)));
  const byEtimo = new Map();`],
      ['  const latinNum =', `  F.evolCandidates = (S) => {
    const byWord = new Map();
    for (const group of F.evolPool(S)) {
      for (const word of group.palabras) {
        const id = key(word);
        if (!byWord.has(id)) byWord.set(id, { w: word, labels: new Set() });
        byWord.get(id).labels.add(group.nombre);
      }
    }
    return [...byWord.values()].map(row => ({ w: row.w, labels: [...row.labels] }));
  };
  const latinNum =`]
    ], 'Filtros y selección de léxico');
    const levelFilters=requiredPatches(filters,[
      ['F.normasSeleccionadas = (S) => {',`F.levels = S => new Set(Array.isArray(S.evolLevels) ? S.evolLevels.filter(x=>['F','M','D','P'].includes(x)) : ['F','M']);
  F.normasSeleccionadas = (S) => {
    if(!S.evolVersion && Array.isArray(S.evolNormas) && S.evolNormas.includes('N20'))
      S={...S,evolNormas:[...S.evolNormas,'N21']};`],
      ['const selected = F.normasSeleccionadas(S);','const selected = F.normasSeleccionadas(S), levels = F.levels(S); if(!levels.size)return [];'],
      ['return !onlyPatrimonial && !knownEtima.has(spelling);', "return levels.has('P') && !onlyPatrimonial && !knownEtima.has(spelling);"],
      ['return hits.some((item) => item.normas.every','return hits.some((item) => levels.has(item.dificultad) && item.normas.every']
    ],'Filtro léxico de Examinator');
    await writeFile(join(directory, 'js', 'atl-exam-filters.js'), levelFilters);
    const proposalFile = join(directory, 'js', 'propose.js');
    const originalProposals = await readFile(proposalFile, 'utf8');
    const proposals = requiredPatch(requiredPatch(originalProposals, '  P.preverbs = function (S) {',
      '  P.prevClashes = clash;\n  P.preverbs = function (S) {', 'Compatibilidad de bases preverbiales'),/  \/\* ---------- evolución fonética:[\s\S]*?(?=  \/\/ El banco fonético)/, `  /* ---------- evolución fonética ---------- */
  function phoneticEntry(candidate, otherEntries) {
    const usedLabels = new Set(otherEntries.map(entry => entry.g));
    const g = candidate.labels.find(label => !usedLabels.has(label)) ?? candidate.labels[0];
    return { g, w: candidate.w };
  }

  P.evol = function (S) {
    S.evol = [];
    for (const candidate of M.shuffle(M.LexicalFilters.evolCandidates(S)).slice(0, 4)) {
      S.evol.push(phoneticEntry(candidate, S.evol));
    }
    return S.evol.length === 4;
  };

  P.evolOne = function (S, k) {
    const others = (S.evol || []).filter((entry, index) => index !== k && entry);
    const key = M.LexicalFilters.key;
    const blocked = new Set([...others.map(entry => key(entry.w)), key(S.evol[k]?.w)]);
    const replacement = M.pick(M.LexicalFilters.evolCandidates(S).filter(entry => !blocked.has(key(entry.w))));
    if (!replacement) return false;
    S.evol[k] = phoneticEntry(replacement, others);
    return true;
  };

`, 'Selección fonética de candidatos');
    let distinctProposals = requiredPatch(proposals,
      "!(other && other.lplain && clash(c, other))",
      "!(other && ((other.lplain && clash(c, other)) || M.fold(c.txt) === M.fold(other.txt || '')))",
      'No repetir la base preverbial importada');
    distinctProposals=integrateExamLexicalProposals(distinctProposals);
    await writeFile(join(directory, 'js', 'atl-exam-propose.js'), distinctProposals);
    const motorPath = join(directory, 'js', 'motor.js');
    const vocabularyPath = join(directory, 'js', 'vocabulario.js');
    await writeFile(motorPath, editorialMotor(await readFile(motorPath, 'utf8')));
    await writeFile(vocabularyPath, editorialVocabulary(await readFile(vocabularyPath, 'utf8')));
    examRevision = createHash('sha256').update(integratedShim).update(integratedEditor).update(morphology).update(bankScript).update(integratedStart).update(usage).update(lists).update(library)
      .update(filters).update(distinctProposals).update(optionRendering).update(utilities)
      .update(await readFile(new URL('./exam-options.mjs', import.meta.url), 'utf8'))
      .update(await readFile(new URL('../app/exam-variants.js', import.meta.url))).update(await readFile(new URL('../app/exam-versions-model.js', import.meta.url))).update(await readFile(new URL('../app/passage-comparison.js', import.meta.url)))
      .update(await readFile(new URL('./exam-editorial-improvements.mjs', import.meta.url), 'utf8'))
      .update(JSON.stringify(examAssets)).update(academicRevision).update(commonUI).update(pauProjection)
      .digest('hex').slice(0, 12);
  }
  for (const page of pages) {
    const path = join(directory, page, 'index.html');
    const stylesheet = page === notebookPage || module === 'examinator' ? 'atl-style.css' : 'integracion.css';
    let html = embeddedHtml(await readFile(path, 'utf8')).replace('./integracion.css', './' + stylesheet);
    if (module === 'examinator') {
      html = requiredPatches(html, [
        ['<script src="js/incluidos.js"></script>', ''],
        [/<button [^>]+id="btnLib"[^>]*>Biblioteca<\/button>/u, ''],
        [/<button [^>]+id="btnMobileLibrary"[^>]*>Biblioteca<\/button>/u, ''],
        ['js/exam.js', 'js/atl-exam-editor.js'],
        ['js/start.js', 'js/atl-exam-start.js'],
        ['<script src="js/pwa.js"></script>', ''],
        ['<script src="lib/html2pdf.bundle.min.js"></script>', '<script src="js/atl-pdf-loader.js"></script>'],
        ['<script src="lib/jszip.min.js"></script>', '<script src="js/atl-word-loader.js"></script>'],
        ['js/lists.js', 'js/atl-exam-lists.js'],
        ['js/library.js', 'js/atl-exam-library.js'],
        ['js/lexico-filtros.js', 'js/atl-exam-filters.js'],
        ['js/propose.js', 'js/atl-exam-propose.js'],
        ['<script src="js/bancos-datos.js"></script>', '<script src="../academic/teacher-bank.js"></script>\n<script src="js/bancos-datos.js"></script>'],
        ['</body>', '<script type="module" src="./atl-exam-bank.js"></script>\n</body>']
      ], 'HTML de Examinator');
      html = requiredPatch(html, '<header>', '<header aria-busy="true">', 'Cabecera de Examinator durante el inicio');
      html = html.replace(/(id="btnLists"[^>]*>)Listas</, '$1Listas académicas<')
        .replace(/(id="btnSettings"[^>]*>)Ajustes</, '$1Formato del examen<');
      for (const id of ['btnMobileMenu', 'btnNew', 'btnOpen', 'btnSave',
        'btnLists', 'btnSettings', 'btnAcademicHistory', 'btnDocx', 'btnPdf', 'previewLatinSpacing']) {
        const marker = 'id="' + id + '"';
        html = requiredPatch(html, marker, marker + ' disabled data-atl-startup-control', 'Control inicial de Examinator: ' + id);
      }
    }
    if (page === notebookPage) {
      html = requiredPatch(html, '../ui/examinator-notebook-app.js', '../ui/atl-repertorios.js', 'HTML de Cuadernos');
      await writeFile(join(directory, page, 'atl-index.html'), html);
      await writeFile(join(directory, page, 'atl-cuadernos.html'), html);
      await writeFile(join(directory, page, 'atl-repertorios.html'), html);
    }
    await writeFile(path, html);
    const installControls = '#btnInstall, #btnUpdate, [data-pwa-install], [data-pwa-check] { display: none !important; }\n';
    let morphologyStyles = '';
    if (module === 'examinator') {
      const bridge = await readFile(join(directory, '..', 'cuaderno-integrado', notebookPage, 'bridge.css'), 'utf8');
      const start = bridge.indexOf('/* Tipos de palabra,');
      const end = bridge.indexOf('/* Tarjeta de lectura de Collatinus:', start);
      if (start < 0 || end < 0) throw Error('Revisar los estilos de morfología de Cuadernos.');
      morphologyStyles = bridge.slice(start, end).replaceAll('data-cuaderno-theme', 'data-theme');
    }
    const examStyles = module === 'examinator' ? `
[data-atl-startup-control]:disabled { opacity: .6; cursor: wait; }
.atl-format-profiles summary { cursor: pointer; font-weight: 650; }
.atl-format-profiles[open] { display: grid; gap: .45rem; }
.atl-format-profiles > label { display: grid; gap: .2rem; min-width: 0; }
.atl-format-profiles :is(select,input) { width: 100%; min-width: 0; }
.atl-format-profile-actions { display: flex; flex-wrap: wrap; gap: .35rem; }
.atl-format-profile-actions button { min-width: 0; white-space: normal; }
.atl-format-profiles p { margin: 0; overflow-wrap: anywhere; }
.atl-exam-variant { display: grid; gap: .6rem; min-width: 0; }
.atl-exam-variant select { min-width: 0; max-width: 100%; width: 100%; }
.atl-exam-variant p { margin: 0; overflow-wrap: anywhere; }
/* The embedded editor already has the global section bar above it. */
@media screen {
  :root { --top-band-height: 0px; }
  body::before { content: ''; overflow: hidden; }
  #headerActions .hbtn { border-radius: var(--atl-control-radius); }
}
@media (max-width:1370px) { #headerActions .brand, #headerActions .sep {display:none} }
@media (min-width:1025px) and (max-width:1280px) { body>header:has(#exam-review) {gap:5px;padding-inline:6px} #headerActions .hbtn {padding-inline:7px} }
.atl-exam-undo { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem; min-width:0; margin-bottom:.5rem; }
.atl-exam-undo :is(select,button) { min-height:32px; box-sizing:border-box; }
.atl-exam-undo select { min-width:0; max-width:100%; flex:1 1 12rem; }
.atl-exam-undo button { flex:0 0 auto; min-width:0; }
.atl-undo-state { flex:1 0 100%; }
@media (pointer:coarse) { .atl-exam-undo :is(select,button) { min-height:44px; } }
.atl-text-sources { display:grid; grid-template-columns:1fr 1.3fr 1fr; gap:.4rem; width:100%; min-width:0; }
.atl-text-sources > .tbtn { min-width:0; white-space:normal; line-height:1.2; min-height:44px; padding:.45rem .3rem; text-wrap:balance; }
@media (max-width:380px) { .atl-text-sources { grid-template-columns:1fr; } }
.atl-exam-bank-list { display: grid; gap: .5rem; }
.atl-exam-bank-text { display: grid; gap: .25rem; text-align: start; white-space: normal; }
.atl-exam-bank-text i { font-family: var(--text-font); }
.atl-exam-bank-picker { display: grid; gap: .55rem; min-width: 0; }
.atl-exam-bank-grammar > summary { cursor: pointer; font-weight: 600; }
.atl-exam-bank-grammar .atl-grammar-filters { display: grid; gap: .4rem; margin-top: .5rem; }
.atl-exam-bank-grammar .atl-tag-groups { max-height: 16rem; overflow: auto; overscroll-behavior: contain; }
.atl-exam-bank-grammar .atl-tag-option, .atl-exam-bank-picker > .atl-tag-option { display: flex; gap: .45rem; align-items: center; overflow-wrap: anywhere; }
.atl-exam-bank-grammar [hidden] { display: none !important; }
.atl-exam-bank-grammar .atl-filter-family { border: 1px solid var(--rule, #999); border-radius: 7px; margin-block: .25rem; }
.atl-exam-bank-grammar .atl-filter-family-heading { cursor: pointer; padding: .5rem; }
.atl-exam-bank-grammar .atl-filter-family-heading .atl-family-count { float: right; }
.atl-exam-bank-grammar .atl-filter-family-options { padding: .25rem .55rem; }
.atl-exam-bank-grammar .atl-filter-family-options .atl-tag-option { display: grid; grid-template-columns: auto minmax(0,1fr) auto; padding-block: .25rem; }
.atl-exam-bank-picker input[type=checkbox] { width: auto; flex: none; }
.atl-exam-bank-grammar .atl-family-count, .atl-exam-bank-grammar .atl-tag-text-count { margin-inline-start: .4rem; opacity: .8; font-size: .85em; }
.atl-exam-bank-grammar .atl-grammar-actions { display: flex; flex-wrap: wrap; gap: .25rem; align-items: center; }
.atl-exam-bank-grammar .atl-filter-family-options, .atl-exam-bank-grammar .atl-tag-subgroup { padding-inline-start: .5rem; }
.atl-exam-bank-grammar .atl-infinitive-facet { display: flex; gap: .5rem; align-items: center; }
.atl-exam-bank-result { display: grid; gap: .25rem; min-width: 0; }
.atl-exam-bank-actions { display: flex; flex-wrap: wrap; gap: .25rem; }
.atl-exam-bank-use:empty { display: none; }
.atl-exam-bank-picker .atl-exam-bank-text { width: 100%; }
#editor .subr .sw { white-space: normal; }
#editor .subr .atl-morph-actions { display: flex; flex-wrap: wrap; gap: 5px; max-width: 100%; }
.morph-reading, .morph-replacement { min-width: 0; max-width: 100%; }

` : '';
    const diagnostics = module === 'cuaderno' && page === '' ? '#diagnostics { display: none; }\n' : '';
    const badgeAlignment = module === 'examinator' || page === notebookPage ? `
#editor .edition-morph-category {
  justify-content: center;
  text-align: center;
}
#editor .edition-academic-morph-row > .edition-morph-category:first-child {
  box-sizing: border-box;
  flex: 0 0 7rem;
  min-height: 1.5rem;
}
` : '';
    const comparisonStyles = (page === notebookPage || module === 'examinator') ? `
.atl-passage-comparison { display: grid; gap: .55rem; min-width: 0; }
.atl-passage-comparison > label { display: grid; gap: .25rem; min-width: 0; }
.atl-passage-comparison :is(select,input) { min-width: 0; width: 100%; max-width: 100%; }
.atl-comparison-columns { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .85rem; }
.atl-comparison-columns > article { min-width: 0; border: 1px solid var(--rule,#888); border-radius: .5rem; padding: .65rem; }
.atl-comparison-columns h3 { font-size: 1rem; overflow-wrap: anywhere; margin: 0 0 .4rem; }
.atl-comparison-latin { font-family: var(--text-font,var(--atl-display-font,serif)); font-style: italic; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
.atl-comparison-latin mark { color: inherit; text-decoration: underline solid #b7791f 2px; text-underline-offset: .15em; background-color: rgb(230 160 30 / 16%); }
.atl-passage-comparison p { margin: 0; overflow-wrap: anywhere; }
.atl-comparison-meta { font-size: .82rem; opacity: .8; }
@media (max-width: 620px) { .atl-comparison-columns { grid-template-columns: minmax(0,1fr); } }
` : '';
    const collectionStyles = page === notebookPage ? `
.atl-bank-collection-filter, .atl-collections-manager { display: grid; gap: .5rem; min-width: 0; }
.atl-bank-collection-filter label, .atl-collections-manager label { display: grid; gap: .2rem; min-width: 0; }
.atl-bank-collection-filter select, .atl-collections-manager :is(select,input) { width: 100%; min-width: 0; max-width: 100%; }
.atl-collections-actions { display: flex; flex-wrap: wrap; gap: .35rem; }
.atl-collections-actions button { min-width: 0; max-width: 100%; white-space: normal; }
.atl-collections-manager p, .atl-bank-collection-filter p { margin: 0; overflow-wrap: anywhere; }
.atl-collections-manager p:last-child { font-size: .82rem; opacity: .8; }
` : '';
    await writeFile(join(directory, page, stylesheet),
      installControls + diagnostics + comparisonStyles + collectionStyles + examStyles + morphologyStyles + libraryStyles + (page === notebookPage || module === 'examinator' ? commonUI : '') + (page === notebookPage ? notebookStyles : '') + badgeAlignment);
    const workerPath = join(directory, page, module === 'examinator' ? 'sw.js' : 'service-worker.js');
    const updates = await readFile(workerPath, 'utf8');
    const worker = page === notebookPage
      ? updates.replaceAll('../../examinator2-original/', '../examinator2-original/')
        .replace(/^(const CACHE_NAME = .+)"([^"]+)";$/m, '$1"$2-' + notebookRevision + '";')
      : module === 'examinator'
        ? updates.replace(/^(const VERSION = .+?)';$/m, "$1-" + examRevision + "';")
        : updates;
    const marker = module === 'examinator' ? 'const PRECACHE = [' : 'const FILES = [';
    const additions = ['./' + stylesheet, ...(module === 'examinator'
      ? [...examAssets, './js/atl-exam-editor.js', './js/atl-exam-start.js', './js/atl-exam-lists.js',
        './js/atl-exam-library.js', './js/atl-exam-filters.js', './js/atl-exam-propose.js',
         './js/atl-pdf-loader.js', './js/atl-word-loader.js'] : [])];
    additions.push(page === notebookPage ? '../../academic/teacher-bank.js' : '../academic/teacher-bank.js');
    if (module === 'cuaderno') additions.push(page === notebookPage
      ? '../../shared/personal-academic.js' : '../shared/personal-academic.js');
    if (page === notebookPage) {
      additions.push('./atl-index.html', './atl-cuadernos.html', './atl-repertorios.html', '../ui/atl-repertorios.js', '../ui/atl-edition.js',
        '../ui/atl-pwa.js', '../ui/atl-bank-catalog.js', '../ui/atl-bank-review.js', '../ui/atl-bank-difficulty.js', '../ui/atl-bank-curriculum.js', '../ui/atl-bank-pau-editor.js', ...(!ratifiedRelease ? ['../ui/atl-bank-planner.js'] : []),
        '../ui/atl-bank-editorial-context.js', '../ui/atl-notebook-context.js', '../ui/atl-notebook-context-academic.js', '../ui/atl-notebook-words.js', '../../shared/latin-context-edit.js', '../../shared/latin-context-menu.js', '../../shared/latin-context-academic.js',
        '../core/atl-marked-latin.js', '../core/pau-bibliography.js', '../core/authority-catalogue.js', '../core/bibliographic-authority.js', '../ui/atl-bank-vocabulary.js', '../ui/atl-pau-cv-seed.js', '../ui/atl-pau-cv-seed.json', '../ui/pau-national-seed.js', '../ui/atl-pau-national-seed.json',
        '../ui/atl-pau-national-signatures.js', '../ui/pau-national-storage.js', '../ui/pau-canonical.js', '../../shared/text-usage.js');
    }
    await writeFile(workerPath, requiredPatch(worker, marker, marker + additions.map(path => JSON.stringify(path)).join(',') + ',', workerPath));
  }
}
