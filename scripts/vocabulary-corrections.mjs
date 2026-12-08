import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {requiredPatch as patch} from './required-patch.mjs';

export function notebookPreferences(source){
  return patch(source,/glossesSeparated: r\.glossesSeparated === true\s*\}/,"glossesSeparated: r.glossesSeparated === true, ...(r.automaticHead === true ? { automaticHead: true } : {}) }","Preferencias de Cuadernos: enunciado automático");
}

export function notebookOperations(source){
  return patch(source,/\{\s*\.\.\.w,\s*\[field\]: value,\s*origin: 'manual',\s*locked: true,\s*reviewState: 'manual'\s*\}/,
    "{ ...w, [field]: value, ...(field === 'headword' && w.collatinusSource ? { collatinusHeadEdited: true } : {}), origin: 'manual', locked: true, reviewState: 'manual' }",
    "Cuadernos: distinguir edición del enunciado");
}

export function notebookValidation(source){
  source=patch(source,"'collatinusPreferred', 'explicitSelection'","'collatinusPreferred', 'collatinusHeadEdited', 'explicitSelection'","Cuadernos: campo de enunciado manual");
  return patch(source,"...(Object.hasOwn(d, 'explicitSelection')", "...(Object.hasOwn(d, 'collatinusHeadEdited') ? { collatinusHeadEdited: flag(d.collatinusHeadEdited, path + '.collatinusHeadEdited') } : {}),\n        ...(Object.hasOwn(d, 'explicitSelection')","Cuadernos: validar enunciado manual");
}

export function notebookProvider(source){
  source=patch(source,"async function collatinusVocabulary(latin, quantity, selectedLid, readings) {","async function collatinusVocabulary(latin, quantity, selectedLid, readings, ignorePreferred = false) {","Cuadernos: consulta original de Collatinus");
  source=patch(source,"preferred = parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY));","if (!ignorePreferred) preferred = parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY));","Cuadernos: ignorar preferentes al restablecer");
  source=patch(source,"preferred: Boolean(saved)","preferred: Boolean(saved && !saved.automaticHead)","Cuadernos: protección solo de enunciado manual");
  return patch(source,"headword: saved?.headword ?? x.head","headword: saved?.automaticHead ? x.head : saved?.headword ?? x.head","Cuadernos: mantener enunciado original del motor");
}

export function notebookCorrections(source){
  source=patch(source,"async function analyzeNotebookVocabulary(placement) {","async function analyzeNotebookVocabulary(placement, ignorePreferred = false) {","Cuadernos: análisis sin preferentes");
  source=patch(source,"undefined, tokens || undefined);","undefined, tokens || undefined, ignorePreferred);","Cuadernos: pasar opción de reinicio");
  source=patch(source,/lemma: current\.lemma,\s*headword: current\.headword,\s*meaning: current\.meaning,/,
    "lemma: current.lemma, headword: current.headword, meaning: current.meaning,\n                            automaticHead: globalThis.ScriniumVerbHeads.notebookAutomatic(current),","Cuadernos: guardar glosa sin fijar enunciado");
  // Saved status compares the actual fields. A generated head can change with quantity mode.
  source=patch(source,"saved.headword === v.headword","(saved.automaticHead ? globalThis.ScriniumVerbHeads.notebookAutomatic(v) : saved.headword === v.headword)","Cuadernos: estado de guardado");
  source=patch(source,/if \(key === 'headword' && !input\.value\.trim\(\)\)\s*return;/,
    "if (key === 'headword') {\n                            const owner = draft?.placements.find(x => x.id === p.id);\n                            const current = owner?.vocabulary.find(x => x.id === v.id);\n                            if (!input.value.trim() || !current || input.value.trim() === globalThis.ScriniumVerbHeads.notebookHead(owner, current)) return;\n                        }","Cuadernos: no fijar una proyección no editada");
  source=patch(source,/input\.value = draft\?\.placements\.find\(x => x\.id === p\.id\)\?\.vocabulary\s*\.find\(x => x\.id === v\.id\)\?\.headword \?\? v\.headword;/,
    "const owner = draft?.placements.find(x => x.id === p.id) ?? p;\n                                const current = owner.vocabulary.find(x => x.id === v.id) ?? v;\n                                input.value = globalThis.ScriniumVerbHeads.notebookHead(owner, current);","Cuadernos: recuperar enunciado visible al salir de campo vacío");
  source=patch(source,"const candidates = await analyzeNotebookVocabulary(latest);\n                            if (!isCurrent()) return;",
    "const original = latest.vocabulary.find(x => x.id === v.id);\n                            if (!original) return;\n                            const candidates = await analyzeNotebookVocabulary(latest, true);\n                            if (!isCurrent() || JSON.stringify(selection()?.vocabulary.find(x => x.id === v.id)) !== JSON.stringify(original)) return;","Cuadernos: reinicio aislado y protegido");
  source=patch(source,/const candidate = candidates\.find\(x => vocabularyKey\(x\.lemma\) === vocabularyKey\(v\.lemma\)\);/,
    "const candidate = candidates.find(x => original.collatinusLid !== undefined ? x.lid === original.collatinusLid : vocabularyKey(x.lemma) === vocabularyKey(original.lemma));","Cuadernos: identidad de lema al restablecer");
  // Inject deletion immediately after the candidate existence check; no unrelated preference is removed.
  source=patch(source,/if \(!candidate\) \{\s*setMessage\('Collatinus no encuentra este lema\.', true\);\s*return;\s*\}/,
    match=>match+"\n                            const previous = parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY));\n                            const remaining = previous.filter(entry => vocabularyKey(entry.lemma) !== vocabularyKey(original.lemma));\n                            if (remaining.length !== previous.length) localStorage.setItem(PREFERRED_VOCABULARY_KEY, JSON.stringify(remaining));","Cuadernos: olvidar solo corrección de la entrada restablecida");
  source=patch(source,/collatinusSource: true, origin: 'generated', locked: false,\s*reviewState: 'needs-review',/,
    "collatinusSource: true, origin: 'generated', locked: false,\n                                        collatinusPreferred: false, collatinusHeadEdited: false,\n                                        ...(candidate.lid === undefined ? {} : { collatinusLid: candidate.lid }),\n                                        collatinusProper: Boolean(candidate.proper), provenance: null,\n                                        reviewState: 'needs-review',","Cuadernos: limpiar marcas de edición");
  source=patch(source,"reset.title = 'Restablecer la entrada de Collatinus';","reset.title = 'Restablecer Collatinus y olvidar la corrección guardada de este lema';","Cuadernos: alcance del reinicio");
  return source;
}

export function examPreferences(source){
  source=patch(source,"...(r.glosasSeparadas === true ? { glosasSeparadas: true } : {})","...(r.glosasSeparadas === true ? { glosasSeparadas: true } : {}),\n        ...(r.automaticHead === true ? { automaticHead: true } : {})","Examinator: persistir enunciado automático");
  source=patch(source,"V.saveCorrection = function (item) {","V.saveCorrection = function (item, tokens = M.S.tokens || []) {","Examinator: guardar en opción A o B");
  source=patch(source,"(M.S.tokens || []).find((t) => t.sel && t.sel.lid === item.lid)","tokens.find((t) => t.sel && t.sel.lid === item.lid)","Examinator: identidad del pasaje");
  source=patch(source,"...(item.glosasSeparadas === true ? { glosasSeparadas: true } : {})","...(item.glosasSeparadas === true ? { glosasSeparadas: true } : {}),\n      ...(item.atlAutomaticHead === true ? { automaticHead: true } : {})","Examinator: guardar únicamente corrección real del enunciado");
  source=patch(source,"  V.find = function (names, formsOnly) {","  V.forgetCorrection = function (item, tokens) {\n    const token = tokens.find(t => t.sel?.lid === item.lid);\n    const base = token?.lplain || token?.lemma;\n    if (!base) return;\n    const rows = V.rows(), k = lemma(base);\n    const remaining = rows.filter(r => lemma(r.lema || r.head) !== k);\n    if (remaining.length !== rows.length) localStorage.setItem('atl-v1:examinator.vocabulario', JSON.stringify(V.parse(JSON.stringify(remaining))));\n  };\n  V.find = function (names, formsOnly) {","Examinator: borrar únicamente preferente de lema restablecido");
  source=patch(source,"M.vocabEntries = async function (args, contextTokens) {","M.vocabEntries = async function (args, contextTokens, ignorePreferred = false) {","Examinator: consulta original");
  source=patch(source,"const preferred = V.find([t && t.lplain, t && t.lemma, e.head]);","const preferred = ignorePreferred ? null : V.find([t && t.lplain, t && t.lemma, e.head]);","Examinator: reinicio sin preferentes");
  return patch(source,"head: preferred.head, trad: preferred.trad, note: preferred.note, glosasSeparadas: preferred.glosasSeparadas === true, preferred: true","head: preferred.automaticHead ? e.head : preferred.head, trad: preferred.trad, note: preferred.note, glosasSeparadas: preferred.glosasSeparadas === true, preferred: true, atlAutomaticHead: preferred.automaticHead === true","Examinator: glosa preferente, enunciado automático");
}

export function examCorrections(source){
  source=patch(source,"preferred: !!e.preferred, glosasSeparadas: e.glosasSeparadas === true","preferred: !!e.preferred, atlAutomaticHead: e.atlAutomaticHead === true, glosasSeparadas: e.glosasSeparadas === true","Examinator: conservar origen del enunciado");
  source=patch(source,"v.preferred = !!e.preferred;","v.preferred = !!e.preferred;\n      if (!v.eHead) v.atlAutomaticHead = e.atlAutomaticHead === true;","Examinator: actualizar origen del enunciado");
  source=patch(source,"M.Vocabulary.saveCorrection(v);","const automaticHead = globalThis.ScriniumVerbHeads.examAutomatic(v);\n        M.Vocabulary.saveCorrection({...v, atlAutomaticHead: automaticHead}, S.tokens);\n        v.atlAutomaticHead = automaticHead;","Examinator: guardar corrección sin inmovilizar formato");
  source=patch(source,"if (e.target.classList.contains('vh')) { v.head = e.target.value; v.eHead = true; }","if (e.target.classList.contains('vh')) {\n        if (e.target.value === globalThis.ScriniumVerbHeads.examHead(S, v)) return;\n        v.head = e.target.value; v.eHead = true; v.atlAutomaticHead = false;\n      }","Examinator: detectar una modificación efectiva de enunciado");
  source=patch(source,"const [e2] = await M.vocabEntries({ lids: [v.lid], mode: S.qty });\n      if (e2) Object.assign(v, { head: e2.head, trad: e2.trad, note: e2.note, eHead: false, eTrad: false, eNote: false });\n      renderVocab(); changed();","const { tokens, texto, qty } = S, original = JSON.stringify(v);\n      try {\n        const [e2] = await M.vocabEntries({ lids: [v.lid], mode: qty }, tokens, true);\n        if (!belongsToExam(S) || S.tokens !== tokens || S.texto !== texto || S.qty !== qty ||\n            !S.vocabItems.includes(v) || JSON.stringify(v) !== original) return;\n        if (!e2) { M.toast('Collatinus no encuentra este lema.'); return; }\n        M.Vocabulary.forgetCorrection(v, tokens);\n        Object.assign(v, { head: e2.head, trad: e2.trad, note: e2.note, glosasSeparadas: e2.glosasSeparadas === true,\n          preferred: false, atlAutomaticHead: false, eHead: false, eTrad: false, eNote: false });\n        if (M.editPassage() === S) renderVocab();\n        changed();\n      } catch (error) { M.toast('No se pudo restablecer: ' + error.message, 6000); }","Examinator: restablecer original y borrar corrección guardada");
  source=patch(source,'title="Restablecer la entrada en este examen"','title="Restablecer Collatinus y olvidar la corrección guardada de este lema"',"Examinator: alcance del reinicio");
  return source;
}

export async function integrateVocabularyCorrections(notebook,exam){
  async function edit(root,path,transform){const file=join(root,path);await writeFile(file,transform(await readFile(file,'utf8')));}
  await edit(notebook,'core/vocabulary-preferences.js',notebookPreferences);
  await edit(notebook,'core/edition-operations.js',notebookOperations);
  await edit(notebook,'core/edition-validation.js',notebookValidation);
  await edit(notebook,'ui/atl-repertorios.js',notebookProvider);
  await edit(notebook,'ui/atl-edition.js',notebookCorrections);
  await edit(exam,'js/vocabulario.js',examPreferences);
  await edit(exam,'js/atl-exam-editor.js',examCorrections);
}
