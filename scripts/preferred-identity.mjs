import { requiredPatch as patch } from './required-patch.mjs';

// The spelling key is for legacy/manual rows only. A Collatinus identity is
// the numeric id of a lexeme in the pinned engine, NOT its normalized lemma.
export function preferredLemmaKey(value) {
  return String(value ?? '').split(/[,\s(]/u)[0].normalize('NFD')
    .replace(/[\u0300-\u036f]/gu,'').toLowerCase().replaceAll('æ','ae').replaceAll('œ','oe')
    .replaceAll('j','i').replaceAll('v','u').replace(/\d+$/u,'').trim();
}
export function preferenceRowKey(lemma,lid) {
  return Number.isSafeInteger(lid) && lid > 0 ? 'collatinus:' + lid : 'legacy:' + preferredLemmaKey(lemma);
}
export function resolvePreference(rows,names,lid,uniqueKey,formsOnly=false) {
  const keys = new Set(names.filter(Boolean).map(preferredLemmaKey));
  const identified = Number.isSafeInteger(lid) && lid > 0;
  if (identified) {
    const exact = rows.find(row=>row.collatinusLid===lid && keys.has(preferredLemmaKey(row.lemma ?? row.lema ?? row.head)));
    if (exact) return exact;
    // Do not infer the identity of an older correction from a contextually
    // selected token. Uniqueness must be certified by the complete lexicon.
    if (!uniqueKey || !keys.has(uniqueKey)) return undefined;
  }
  return rows.find(row=>row.collatinusLid===undefined &&
    (formsOnly ? (row.formas ?? []).map(preferredLemmaKey).some(k=>keys.has(k)) :
      identified ? preferredLemmaKey(row.lemma ?? row.lema ?? row.head)===uniqueKey :
      keys.has(preferredLemmaKey(row.lemma ?? row.lema ?? row.head))));
}
export function forgetPreference(rows,names,lid,uniqueKey) {
  const keys = new Set(names.filter(Boolean).map(preferredLemmaKey));
  return rows.filter(row=>{
    const k=preferredLemmaKey(row.lemma ?? row.lema ?? row.head);
    if (row.collatinusLid!==undefined)
      return !(row.collatinusLid===lid && keys.has(k));
    // Preserve unbound homonyms, even when resetting a known reading.
    return !(uniqueKey && keys.has(uniqueKey) && k===uniqueKey);
  });
}
// Prepare the deletion before the asynchronous document commit. Another
// tab may update the preferred gloss while that commit is in progress.
export function planPreferenceRemoval(read,write,names,lid,uniqueKey,before=read(),lock) {
  const retained=forgetPreference(before,names,lid,uniqueKey);
  const expected=new Set(before.filter(row=>!retained.includes(row)).map(row=>JSON.stringify(row)));
  const apply = ()=>{
    const latest=read(), remaining=forgetPreference(latest,names,lid,uniqueKey);
    if (latest.some(row=>!remaining.includes(row) && !expected.has(JSON.stringify(row))))
      throw Error('La corrección preferente cambió mientras se guardaba. Se conserva la versión más reciente.');
    if (remaining.length!==latest.length) write(remaining);
  };
  return lock ? () => lock(apply) : apply;
}
export function uniquePreferredKeys(lemmas,headOf) {
  const counts=new Map();
  for (const lemma of lemmas) {
    const key=preferredLemmaKey(headOf(lemma));
    if (key) counts.set(key,(counts.get(key)??0)+1);
  }
  return new Set([...counts].filter(([,n])=>n===1).map(([key])=>key));
}
function preferredDictionaryIndex(lemmas, headOf) {
  const identities = new Map();
  for (const [lid, lemma] of lemmas) {
    const key = preferredLemmaKey(headOf(lemma));
    const previous = identities.get(key);
    if (!key) continue;
    if (previous === undefined) identities.set(key, lid);
    else if (Array.isArray(previous)) previous.push(lid);
    else identities.set(key, [previous, lid]);
  }
  return identities;
}

function resolveLegacyCorrection(rows, previous, lid) {
  const keyOf = row => preferredLemmaKey(row.lemma ?? row.lema ?? row.head);
  const position = rows.findIndex(row => row.collatinusLid === undefined &&
    keyOf(row) === keyOf(previous) && JSON.stringify(row) === JSON.stringify(previous));
  if (position === -1) throw Error('La corrección cambió en otra ventana. Vuelve a abrir la revisión.');
  if (rows.some(row => row.collatinusLid === lid))
    throw Error('Ya hay una corrección para esta lectura. Se conservan las dos correcciones.');
  return rows.map((row, i) => i === position ? { ...row, collatinusLid: lid } : row);
}

function mountLegacyVocabularyReview(parent, { read, identify, commit, afterSave, storageKey }) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Revisar correcciones homónimas';
  const content = document.createElement('div');
  details.append(summary, content);
  parent.append(details);

  async function render() {
    content.textContent = 'Buscando lemas homónimos…';
    try {
      const rows = read();
      const legacy = rows.filter(row => row.collatinusLid === undefined);
      const keys = legacy.map(row => preferredLemmaKey(row.lemma ?? row.lema ?? row.head));
      const matches = new Map(keys.length ? await identify(keys) : []);
      if (!details.isConnected || !details.open) return;
      content.replaceChildren();
      for (const [i, row] of legacy.entries()) {
        const readings = matches.get(keys[i]);
        if (!readings) continue;
        const line = document.createElement('p');
        const label = document.createElement('label');
        label.textContent = [row.headword ?? row.head, row.meaning ?? row.trad, row.note].filter(Boolean).join(' · ');
        const select = document.createElement('select');
        select.append(new Option('Sin asignar', ''));
        for (const reading of readings) select.append(new Option(
          [reading.head, reading.trad, reading.note, 'Collatinus ' + reading.lid].filter(Boolean).join(' · '), reading.lid));
        label.append(' ', select);
        const apply = document.createElement('button');
        apply.type = 'button';
        apply.textContent = 'Asignar lectura';
        apply.disabled = true;
        const status = document.createElement('span');
        status.setAttribute('role', 'status');
        select.addEventListener('change', () => { apply.disabled = !select.value; });
        apply.addEventListener('click', async () => {
          const lid = Number(select.value);
          if (!readings.some(reading => reading.lid === lid)) return;
          select.disabled = apply.disabled = true;
          try {
            if (!navigator.locks?.request) throw Error('El navegador no puede coordinar el guardado entre ventanas.');
            await navigator.locks.request(storageKey, () => {
              if (!line.isConnected || !details.open) throw Error('La revisión se cerró.');
              commit(resolveLegacyCorrection(read(), row, lid));
            });
            afterSave?.();
            select.remove();
            apply.remove();
            status.textContent = ' Lectura asignada.';
          } catch (error) {
            select.disabled = apply.disabled = false;
            status.textContent = ' ' + error.message;
          }
        });
        line.append(label, ' ', apply, status);
        content.append(line);
      }
      if (!content.firstChild) content.textContent = 'Sin correcciones homónimas pendientes.';
    } catch (error) { content.textContent = error.message; }
  }
  details.addEventListener('toggle', () => { if (details.open) void render(); });
}

const reviewHelpers = () => [resolveLegacyCorrection, mountLegacyVocabularyReview].map(f => f.toString()).join('\n');

const helpers=()=>[preferredLemmaKey,preferenceRowKey,resolvePreference,forgetPreference,planPreferenceRemoval].map(f=>f.toString()).join('\n');

// Both bundled engines have their own pinned UID catalogue. Do not copy
// numerical IDs between Cuadernos and Examinator.
export function identityMotor(source) {
  const declaration='function vocabEntries({ lids, mode }) {';
  source=patch(source,declaration,preferredLemmaKey.toString()+'\n'+preferredDictionaryIndex.toString()+
    '\nlet atlPreferredDictionary;\n'+declaration,'Censo de homónimos');
  source=patch(source, 'function vocabEntries({ lids, mode }) {\n  L();',
    'function vocabEntries({ lids, mode }) {\n  L();\n  atlPreferredDictionary ??= preferredDictionaryIndex(byUid, X.headOf);',
    'Unicidad de la forma normalizada en el diccionario');
  source=patch(source,'out.push({ lid, head: vocabLigatures(head, full, X.headOf(lem)),',
    'out.push({ lid, preferredLemmaKey: preferredLemmaKey(X.headOf(lem)), preferredLemmaUnique: atlPreferredDictionary.get(preferredLemmaKey(X.headOf(lem))) === lid, head: vocabLigatures(head, full, X.headOf(lem)),',
    'Identidad de las entradas de vocabulario');
  return patch(source,'  analyze, tokenInfo, vocabEntries, lookup,',`  vocabularyIdentities({lemmas}) {
    L();
    atlPreferredDictionary ??= preferredDictionaryIndex(byUid, X.headOf);
    const matches = [];
    for (const key of new Set(lemmas)) {
      const lids = atlPreferredDictionary.get(key);
      if (Array.isArray(lids)) matches.push([key, vocabEntries({lids, mode:'modelo'})]);
    }
    return matches;
  },
  analyze, tokenInfo, vocabEntries, lookup,`, 'Revisión explícita de homónimos');

}
export function identityExamPreferences(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Identidad del vocabulario de Examinator');};
  fix('  const V = M.Vocabulary = {};',helpers()+'\n'+reviewHelpers()+'\n  const V = M.Vocabulary = {};');
  fix('  V.saveCorrection = function (item, tokens = M.S.tokens || []) {', `  V.saveCorrection = async function (item, tokens = M.S.tokens || []) {
    const storageKey = 'atl-v1:examinator.vocabulario';
    const initial = localStorage.getItem(storageKey);
    return navigator.locks.request(storageKey, () => {
    if (localStorage.getItem(storageKey) !== initial)
      throw Error('El vocabulario cambió en otra ventana. Revisa la corrección antes de guardarla.');
`);
  fix('    return validated[i >= 0 ? i : validated.length - 1];', '    return validated[i >= 0 ? i : validated.length - 1];\n    });');
  fix('      const k = lemma(r.lema || head);',
    "      if (r.collatinusLid !== undefined && (!Number.isSafeInteger(r.collatinusLid) || r.collatinusLid <= 0)) throw Error('Identidad de Collatinus inválida.');\n      const k = preferenceRowKey(r.lema || head,r.collatinusLid);");
  fix('      if (!k || seen.has(k))', '      if (!lemma(r.lema || head) || seen.has(k))');
  fix('return { lema: r.lema || head.split(\',\')[0].trim(), head, trad, formas: forms,',
    "return { lema: r.lema || head.split(',')[0].trim(), head, trad, formas: forms,\n        ...(r.collatinusLid === undefined ? {} : {collatinusLid:r.collatinusLid}),");
  fix('    const k = lemma(base);\n    if (!k)', '    const k = preferenceRowKey(base,item.lid || undefined);\n    if (!lemma(base))');
  fix('const i = rows.findIndex((r) => lemma(r.lema || r.head) === k);','const i = rows.findIndex(r=>preferenceRowKey(r.lema || r.head,r.collatinusLid)===k);');
  fix('      head, trad,\n      formas:', '      head, trad,\n      ...(item.lid ? {collatinusLid:item.lid} : {}),\n      formas:');
  fix(/  V\.forgetCorrection = function \(item, tokens\) \{[\s\S]*?\n  \};\n  V\.find = function \(names, formsOnly\) \{[\s\S]*?\n  \};/,
    "  V.prepareForgetCorrection = function (item,tokens,original,baseline) {\n    const token=tokens.find(t=>t.sel?.lid===item.lid);\n    if (!token) throw Error('No se puede identificar el lema que se va a restablecer.');\n    return planPreferenceRemoval(V.rows,rows=>localStorage.setItem('atl-v1:examinator.vocabulario',JSON.stringify(V.parse(JSON.stringify(rows)))),\n      [token.lplain,token.lemma,original?.preferredLemmaKey],item.lid,\n      original?.preferredLemmaUnique===true ? original.preferredLemmaKey : undefined,baseline,work=>navigator.locks.request('atl-v1:examinator.vocabulario',work));\n  };\n  V.find = function(names,formsOnly,lid,uniqueKey) {\n    return resolvePreference(V.rows(),names,lid,uniqueKey,formsOnly);\n  };");
  fix('const preferred = ignorePreferred ? null : V.find([t && t.lplain, t && t.lemma, e.head]);',
    'const preferred = ignorePreferred ? null : V.find([t?.lplain,t?.lemma,e.preferredLemmaKey],false,e.lid,\n        e.preferredLemmaUnique===true ? e.preferredLemmaKey : undefined);');
  fix("V.rows = () => M.store.get('vocabulario', []);", "V.rows = () => { const raw=localStorage.getItem('atl-v1:examinator.vocabulario'); return raw===null ? [] : V.parse(JSON.stringify(JSON.parse(raw))); };");
  fix("    for (const e of entries) {\n      const t = tokens.find((t) => t.sel && t.sel.lid === e.lid);", `    const rows = ignorePreferred ? [] : V.rows();
    const byLid = new Map();
    for (const token of tokens) if (token.sel && !byLid.has(token.sel.lid)) byLid.set(token.sel.lid, token);
    for (const e of entries) {
      const t = byLid.get(e.lid);`);
  fix("ignorePreferred ? null : V.find([t?.lplain,t?.lemma,e.preferredLemmaKey],false,e.lid,",
    "ignorePreferred ? null : resolvePreference(rows,[t?.lplain,t?.lemma,e.preferredLemmaKey],e.lid,");
  fix('          await M.refreshVocab();','          await Promise.all([M.S,M.S.textoB].filter(Boolean).map(p=>M.refreshVocab(p)));');
  fix("    M.$('.vd', modal.body).value = JSON.stringify(V.rows(), null, 2);", `    const storageKey = 'atl-v1:examinator.vocabulario';
    const editor = M.$('.vd', modal.body);
    const error = M.$('.ve', modal.body);
    modal.body.dataset.vocabularyBaseline = localStorage.getItem(storageKey) ?? '';
    try { editor.value = JSON.stringify(V.rows(), null, 2); }
    catch (issue) {
      editor.value = modal.body.dataset.vocabularyBaseline;
      error.textContent = 'Vocabulario pendiente de recuperación: ' + issue.message;
    }
    const review = document.createElement('div');
    error.before(review);
    mountLegacyVocabularyReview(review, {
      read: V.rows, identify: lemmas => M.call('vocabularyIdentities', {lemmas}), storageKey,
      commit: rows => {
        if (editor.value !== JSON.stringify(V.rows(), null, 2))
          throw Error('Aplica primero la edición de la lista o vuelve a abrir el vocabulario.');
        localStorage.setItem(storageKey, JSON.stringify(V.parse(JSON.stringify(rows))));
      },
      afterSave: () => {
        editor.value = JSON.stringify(V.rows(), null, 2);
        modal.body.dataset.vocabularyBaseline = localStorage.getItem(storageKey) ?? '';
      }
    });`);
  fix("          localStorage.setItem('atl-v1:examinator.vocabulario', serialized);", `          const storageKey = 'atl-v1:examinator.vocabulario';
          await navigator.locks.request(storageKey, () => {
            if ((localStorage.getItem(storageKey) ?? '') !== body.dataset.vocabularyBaseline)
              throw Error('Otra ventana modificó el vocabulario preferente. Copia tu edición y vuelve a abrir la lista.');
            localStorage.setItem(storageKey, serialized);
            body.dataset.vocabularyBaseline = serialized;
          });`);
  // Keep the readable JSON editor for older, unresolved corrections.
  fix('Las palabras ausentes seguirán usando el diccionario actual.', 'Las correcciones identificadas por Collatinus distinguen homónimos. Las antiguas sin identificador se conservan; solo se aplican automáticamente a lemas inequívocos. Las palabras ausentes seguirán usando el diccionario actual.');
  return source;
}
// Match a document row to a reading, not to an arbitrary homograph. A
// generated/manual legacy row may be reused only when its lemma is unique
// in the pinned dictionary, or when both entries are genuinely unbound.
export function notebookCandidateKey(candidate,normalize) {
  return Number.isSafeInteger(candidate.lid) && candidate.lid > 0
    ? 'collatinus:' + candidate.lid : 'legacy:' + normalize(candidate.lemma);
}
export function notebookVocabularyIndex(entries,candidate,normalize) {
  const hasId = Number.isSafeInteger(candidate.lid) && candidate.lid > 0;
  if (hasId) {
    const exact = entries.findIndex(entry=>entry.collatinusLid===candidate.lid);
    if (exact>=0) return exact;
    if (candidate.preferredLemmaUnique!==true) return -1;
  }
  const keys = new Set([candidate.lemma,candidate.headword,...(!hasId?[candidate.selected]:[])]
    .filter(Boolean).map(normalize));
  const matches = [];
  for (let i=0;i<entries.length;i++) {
    const entry=entries[i];
    if (entry.collatinusLid!==undefined) continue;
    if ([entry.lemma,entry.headword].filter(Boolean).map(normalize).some(key=>keys.has(key)))
      matches.push(i);
  }
  return matches.length===1 ? matches[0] : -1;
}

export function identityNotebookGrouping(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Agrupación de vocabulario por lectura de Collatinus');};
  source="import { notebookCandidateKey, notebookVocabularyIndex } from '../core/vocabulary-preferences.js';\n"+source;
  fix(/const seen = new Set\(p\.vocabulary\.flatMap\([\s\S]*?let order = p\.vocabulary\.reduce/,
    'const seen = new Set();\n        let order = p.vocabulary.reduce');
  fix(/const key = vocabularyIdentity\(lemma\), headKey = vocabularyIdentity\(headword\);[\s\S]*?next\.push\(\{/,
    `const key = notebookCandidateKey(entry,vocabularyIdentity);
            if (!headword || !vocabularyIdentity(lemma) || headword.length > 500 || seen.has(key) ||
                notebookVocabularyIndex(p.vocabulary,entry,vocabularyIdentity)>=0) continue;
            seen.add(key);
            next.push({`);
  fix(/const key = vocabularyIdentity\(lemma\);\s*if \(!key \|\| !headword \|\| seen\.has\(key\)\)[\s\S]*?const i = old\.findIndex\([\s\S]*?\n\s*if \(i >= 0\) \{/,
    `const key = notebookCandidateKey(candidate,vocabularyIdentity);
                    if (!vocabularyIdentity(lemma) || !headword || seen.has(key)) continue;
                    seen.add(key);
                    const i = notebookVocabularyIndex(old,candidate,vocabularyIdentity);
                    if (i >= 0) {`);
  fix('!v.collatinusSource || retained.has(v.id)',
    '!v.collatinusSource || retained.has(v.id) || (v.collatinusLid === undefined && v.explicitSelection && entries.some(candidate => candidate.preferredLemmaUnique !== true && vocabularyIdentity(candidate.lemma) === vocabularyIdentity(v.lemma)))');
  return source;
}
export function identityNotebookPreferences(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Identidad del vocabulario de Cuadernos');};
  source=helpers()+'\nexport '+notebookCandidateKey.toString()+'\nexport '+notebookVocabularyIndex.toString()+'\n'+source;
  fix(/const key = vocabularyKey\(lemma\);\s*if \(!key \|\| !headword \|\| !meaning \|\| seen\.has\(key\)/,
    "if (r.collatinusLid !== undefined && (!Number.isSafeInteger(r.collatinusLid) || r.collatinusLid <= 0)) throw Error('Identidad de Collatinus inválida.');\n        const key = preferenceRowKey(lemma,r.collatinusLid);\n        if (!vocabularyKey(lemma) || !headword || !meaning || seen.has(key)");
  fix('return { lemma, headword, meaning, note,', 'return { lemma, headword, meaning, note, ...(r.collatinusLid===undefined?{}:{collatinusLid:r.collatinusLid}),');
  fix('const key = vocabularyKey(validated[0].lemma);','const key = preferenceRowKey(validated[0].lemma,validated[0].collatinusLid);');
  fix('const rest = rows.filter(v => vocabularyKey(v.lemma) !== key);','const rest = rows.filter(v=>preferenceRowKey(v.lemma,v.collatinusLid)!==key);');
  fix(/export function preferredFor\(rows, lemma\) \{[\s\S]*?\n\}/,
    'export function preferredFor(rows,lemma,lid,uniqueKey) {\n    return resolvePreference(rows,[lemma,uniqueKey],lid,uniqueKey)??null;\n}');
  return source;
}
export function identityNotebookProvider(source) {
  source=patch(source, '    onAnalyzeVocabulary: collatinusVocabulary,',
    "    onAnalyzeVocabulary: collatinusVocabulary,\n    onReviewVocabulary: lemmas => callCollatinus('vocabularyIdentities', {lemmas}),",
    'Revisión de homónimos en Cuadernos');
  source=patch(source,'const saved = preferredFor(preferred, lemma);',
    'const saved = preferredFor(preferred,lemma,x.lid,x.preferredLemmaUnique===true?x.preferredLemmaKey:undefined);','Preferencia por lectura');
  return patch(source,'lemma, lid: x.lid, preferred:',
    'lemma, lid: x.lid, preferredLemmaKey:x.preferredLemmaKey, preferredLemmaUnique:x.preferredLemmaUnique, preferred:',
    'Unicidad para restablecimiento');
}
export function identityNotebookEditor(source) {
  const fix=(a,b)=>{source=patch(source,a,b,'Identidad en el editor de Cuadernos');};
  fix('export function createEditionPane(options = {}) {', preferredLemmaKey.toString()+'\n'+reviewHelpers()+'\nexport function createEditionPane(options = {}) {');
  fix("        if (items.length) {", `        if (options.onReviewVocabulary && preferred.some(row => row.collatinusLid === undefined))
            mountLegacyVocabularyReview(entriesSection, {
                read: () => parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY)),
                identify: options.onReviewVocabulary, storageKey: PREFERRED_VOCABULARY_KEY,
                commit: rows => localStorage.setItem(PREFERRED_VOCABULARY_KEY, JSON.stringify(parsePreferredVocabulary(JSON.stringify(rows))))
            });
        if (items.length) {`);
  fix("                        const old = parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY));",
    `                        const initial = localStorage.getItem(PREFERRED_VOCABULARY_KEY);
                        await navigator.locks.request(PREFERRED_VOCABULARY_KEY, () => {
                        if (localStorage.getItem(PREFERRED_VOCABULARY_KEY) !== initial)
                            throw Error('El vocabulario cambió en otra ventana. Revisa la corrección antes de guardarla.');
                        const old = parsePreferredVocabulary(initial);`);
  fix('                        preferredSaveState(\'saved\');',
    "                        });\n                        preferredSaveState('saved');");
  fix('const saved = preferredFor(preferred, v.lemma);','const saved = preferredFor(preferred,v.lemma,v.collatinusLid);');
  fix('lemma: current.lemma, headword: current.headword, meaning: current.meaning,',
    'lemma: current.lemma, headword: current.headword, meaning: current.meaning,\n                            ...(current.collatinusLid===undefined?{}:{collatinusLid:current.collatinusLid}),');
  fix(/prepareForget:lemma=>\{[\s\S]*?\n\s*\},\n\s*invalidate:/,()=>
    'capturePreferences:()=>parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY)),\n                                    prepareForget:(entry,candidate,baseline)=>{\n'+
    '                                        const preferredLemmaKey='+preferredLemmaKey.toString()+';\n'+
    '                                        const forgetPreference='+forgetPreference.toString()+';\n'+
    '                                        const planPreferenceRemoval='+planPreferenceRemoval.toString()+';\n'+
    '                                        return planPreferenceRemoval(()=>parsePreferredVocabulary(localStorage.getItem(PREFERRED_VOCABULARY_KEY)),\n'+
    '                                            rows=>localStorage.setItem(PREFERRED_VOCABULARY_KEY,JSON.stringify(rows)),\n'+
    '                                            [entry.lemma,candidate.preferredLemmaKey],entry.collatinusLid,candidate.preferredLemmaUnique===true?candidate.preferredLemmaKey:undefined,baseline,work=>navigator.locks.request(PREFERRED_VOCABULARY_KEY,work));\n'+
    '                                    },\n                                    invalidate:');
  return source;
}
