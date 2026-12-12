import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {requiredPatch as patch} from './required-patch.mjs';
import { identityMotor, identityExamPreferences, identityNotebookPreferences, identityNotebookProvider, identityNotebookEditor, identityNotebookGrouping } from './preferred-identity.mjs';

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

export async function restoreNotebookVocabulary({placementId,entryId,getEdition,getPlacement,analyze,validate,now,key,capturePreferences=()=>undefined,prepareForget,invalidate,commit}) {
  // A reset is independent of other entries and of the presentation switch.
  // Never apply an asynchronous result to a different reading, text or edition.
  const read = () => {
    const edition = getEdition(), placement = getPlacement();
    if (!edition || placement?.id !== placementId) return null;
    const entry = placement.vocabulary.find(row => row.id === entryId);
    if (!entry) return null;
    return {edition,placement,entry,signature:JSON.stringify([
      edition.id,placement.id,placement.text.latin,placement.vocabularyQuantityMode,
      placement.grammarReview,entry])};
  };
  const before = read();
  if (!before) return false;
  const preferenceBaseline = capturePreferences();
  const candidates = await analyze(before.placement,true);
  const after = read();
  if (!after || after.signature !== before.signature) return false;
  const {edition,entry} = after;
  const matches = candidates.filter(row => entry.collatinusLid !== undefined
    ? row.lid === entry.collatinusLid : key(row.lemma) === key(entry.lemma));
  if (matches.length > 1) throw Error('Hay varias lecturas del lema. Elige la correcta antes de restablecer.');
  const candidate = matches[0];
  if (!candidate) throw Error('Collatinus no encuentra este lema.');
  if (entry.collatinusLid === undefined && candidate.preferredLemmaUnique === false)
    throw Error('El lema tiene homónimos. La entrada antigua se conserva hasta que se identifique su lectura.');
  // Collatinus can return empty strings; the edition schema requires null
  // for absent glosses and notes. Use the same normalisation as generation.
  const restored = {
    ...entry,lemma:candidate.lemma.trim(),headword:candidate.headword.trim(),
    meaning:candidate.meaning?.trim() || null,note:candidate.note?.trim() || null,
    glossesSeparated:candidate.glossesSeparated === true,
    collatinusSource:true,origin:'generated',locked:false,
    collatinusPreferred:false,collatinusHeadEdited:false,
    ...(candidate.lid === undefined ? {} : {collatinusLid:candidate.lid}),
    collatinusProper:Boolean(candidate.proper),provenance:null,reviewState:'needs-review'
  };
  // Validate both the document and the preference removal plan before
  // changing either. The preference is removed only after a durable save.
  const next = validate({
    ...edition,updatedAt:now(),placements:edition.placements.map(p => p.id !== placementId ? p : {
      ...p,vocabulary:p.vocabulary.map(row => row.id !== entryId ? row : restored)
    })
  });
  const forget = prepareForget(entry,candidate,preferenceBaseline);
  invalidate();
  if (await commit(next,edition) !== true)
    throw Error('No se pudo guardar el cuaderno. La corrección preferente se conserva.');
  try { await forget(); }
  catch (error) { throw Error('Entrada restablecida en el cuaderno; la corrección preferente se conserva. ' + error.message); }
  return true;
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
  source=patch(source,/const reset = action\('↺', async \(\) => \{[\s\S]*?(?=\n\s*reset\.title = 'Restablecer la entrada de Collatinus';)/,()=>`const reset = action('↺', async () => {
                            reset.disabled = true;
                            try {
                                const restored = await (${restoreNotebookVocabulary.toString()})({
                                    placementId:p.id,entryId:v.id,
                                    getEdition:()=>draft,getPlacement:selection,
                                    analyze:analyzeNotebookVocabulary,validate:validateEdition,now,
                                    key:vocabularyKey,
                                    prepareForget:lemma=>{
                                        const previous = parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY));
                                        const remaining = previous.filter(entry => vocabularyKey(entry.lemma) !== vocabularyKey(lemma));
                                        if (remaining.length !== previous.length)
                                            localStorage.setItem(PREFERRED_VOCABULARY_KEY, JSON.stringify(remaining));
                                    },
                                    invalidate:()=>{ ++vocabularyRequest; },
                                    commit:async(next,expected)=>{
                                        let applied=false;
                                        apply((previous,at)=>{
                                            if(previous!==expected)throw Error('El cuaderno ha cambiado.');
                                            applied=true;
                                            return {...next,updatedAt:at};
                                        });
                                        return applied && await flush();
                                    }
                                });
                                if (restored) paint();
                                else if (selection()?.id === p.id)
                                    setMessage('La entrada ha cambiado. Vuelve a pulsar Restablecer.', true);
                            } catch(error) {
                                setMessage('No se pudo restablecer: ' + (error.message || String(error)), true);
                            } finally {
                                reset.disabled = false;
                            }
                        }, 'xbtn edition-vocab-reset');`,"Cuadernos: restablecer una entrada validada antes de olvidar su corrección");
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
  source=patch(source,"    const entries = await M.call('vocabEntries', args);\n    const tokens = contextTokens || M.S.tokens || [];",
    "    const tokens = contextTokens || M.editPassage?.()?.tokens || M.S.tokens || [];\n    const entries = await M.call('vocabEntries', args);","Examinator: capturar el pasaje antes de esperar al motor");
  source=patch(source,"const preferred = V.find([t && t.lplain, t && t.lemma, e.head]);","const preferred = ignorePreferred ? null : V.find([t && t.lplain, t && t.lemma, e.head]);","Examinator: reinicio sin preferentes");
  return patch(source,"head: preferred.head, trad: preferred.trad, note: preferred.note, glosasSeparadas: preferred.glosasSeparadas === true, preferred: true","head: preferred.automaticHead ? e.head : preferred.head, trad: preferred.trad, note: preferred.note, glosasSeparadas: preferred.glosasSeparadas === true, preferred: true, atlAutomaticHead: preferred.automaticHead === true","Examinator: glosa preferente, enunciado automático");
}

export async function restoreExamVocabulary({passage,item,belongs,analyze,capturePreferences,prepareForget,save,changed}) {
  const {tokens,texto,qty}=passage;
  const original=JSON.stringify(item);
  const selection=JSON.stringify(tokens.map(t=>t.sel));
  const baseline=capturePreferences();
  const current=()=>belongs(passage)&&passage.tokens===tokens&&passage.texto===texto&&passage.qty===qty&&
    passage.vocabItems.includes(item)&&JSON.stringify(item)===original&&JSON.stringify(tokens.map(t=>t.sel))===selection;
  if (!current()) return false;
  const candidate=await analyze(item.lid,qty,tokens);
  if (!current()) return false;
  if (!candidate||candidate.lid!==item.lid||typeof candidate.head!=='string'||!candidate.head.trim())
    throw Error('Collatinus no encuentra este lema.');
  const forget=prepareForget(item,tokens,candidate,baseline);
  const index=passage.vocabItems.indexOf(item);
  const restored={...item,head:candidate.head,trad:candidate.trad,note:candidate.note,
    glosasSeparadas:candidate.glosasSeparadas===true,preferred:false,atlAutomaticHead:false,
    eHead:false,eTrad:false,eNote:false};
  passage.vocabItems[index]=restored;
  try {
    if(await save()!==true)throw Error('No se pudo guardar el examen. La corrección preferente se conserva.');
  } catch(error) {
    if(passage.vocabItems[index]===restored)passage.vocabItems[index]=item;
    throw error;
  }
  try {await forget();}
  catch(error){throw Error('Entrada restablecida en el examen; la corrección preferente se conserva. '+error.message);}
  finally{changed(passage);}
  return true;
}

export function examCorrections(source){
  source=patch(source,'  const vocabularyRows = new WeakMap();',()=>restoreExamVocabulary.toString()+'\n  const vocabularyRows = new WeakMap();','Restablecimiento protegido de Examinator');
  source=patch(source,"preferred: !!e.preferred, glosasSeparadas: e.glosasSeparadas === true","preferred: !!e.preferred, atlAutomaticHead: e.atlAutomaticHead === true, glosasSeparadas: e.glosasSeparadas === true","Examinator: conservar origen del enunciado");
  source=patch(source,"v.preferred = !!e.preferred;","v.preferred = !!e.preferred;\n      if (!v.eHead) v.atlAutomaticHead = e.atlAutomaticHead === true;","Examinator: actualizar origen del enunciado");
  source=patch(source,"M.Vocabulary.saveCorrection(v);","const automaticHead = globalThis.ScriniumVerbHeads.examAutomatic(v);\n        await M.Vocabulary.saveCorrection({...v, atlAutomaticHead: automaticHead}, S.tokens);\n        v.atlAutomaticHead = automaticHead;","Examinator: guardar corrección sin inmovilizar formato");
  source=patch(source,"if (e.target.classList.contains('vh')) { v.head = e.target.value; v.eHead = true; }","if (e.target.classList.contains('vh')) {\n        if (e.target.value === globalThis.ScriniumVerbHeads.examHead(S, v)) return;\n        v.head = e.target.value; v.eHead = true; v.atlAutomaticHead = false;\n      }","Examinator: detectar una modificación efectiva de enunciado");
  source=patch(source,"const [e2] = await M.vocabEntries({ lids: [v.lid], mode: S.qty });\n      if (e2) Object.assign(v, { head: e2.head, trad: e2.trad, note: e2.note, eHead: false, eTrad: false, eNote: false });\n      renderVocab(); changed();","try {\n        const restored=await restoreExamVocabulary({\n          passage:S,item:v,belongs:belongsToExam,\n          analyze:async(lid,qty,tokens)=>(await M.vocabEntries({lids:[lid],mode:qty},tokens,true))[0],\n          capturePreferences:M.Vocabulary.rows,\n          prepareForget:M.Vocabulary.prepareForgetCorrection,\n          save:()=>M.persistNow(),\n          changed:passage=>{if(M.editPassage()===passage)renderVocab(); changed();}\n        });\n        if(!restored&&belongsToExam(S))M.toast('La entrada ha cambiado. Vuelve a pulsar Restablecer.');\n      }catch(error){M.toast('No se pudo completar el restablecimiento: '+error.message,7000);}","Examinator: guardar antes de olvidar la corrección");
  source=patch(source,'title="Restablecer la entrada en este examen"','title="Restablecer Collatinus y olvidar la corrección guardada de este lema"',"Examinator: alcance del reinicio");
  return source;
}

export async function integrateVocabularyCorrections(notebook,exam){
  async function edit(root,path,transform){const file=join(root,path);await writeFile(file,transform(await readFile(file,'utf8')));}
  await edit(notebook,'core/vocabulary-preferences.js',source=>identityNotebookPreferences(notebookPreferences(source)));
  await edit(notebook,'core/edition-operations.js',notebookOperations);
  await edit(notebook,'core/edition-validation.js',notebookValidation);
  await edit(notebook,'ui/atl-repertorios.js',source=>identityNotebookProvider(notebookProvider(source)));
  await edit(notebook,'ui/atl-edition.js',source=>identityNotebookGrouping(identityNotebookEditor(notebookCorrections(source))));
  await edit(exam,'js/vocabulario.js',source=>identityExamPreferences(examPreferences(source)));
  await edit(exam,'js/motor.js',identityMotor);
  await edit(notebook,'examinator-cuadernos/collatinus/motor.js',identityMotor);
  await edit(exam,'js/atl-exam-editor.js',examCorrections);
}
