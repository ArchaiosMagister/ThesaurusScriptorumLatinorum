// Presentation only: an audited identity and an exact old automatic head are
// required. The source vocabulary, teacher glosses and selection never change.
export const MODES = ['modelo','todas','largas','ninguna'];

// Compact only identical strings within each identity. All 12 original
// variants (including their exact quantity marks) are retained.
export function packVerbRow([id, ...groups]) {
  const unique = [];
  const indices = groups.flat().map(value => {
    let index = unique.indexOf(value);
    if (index < 0) { index = unique.length; unique.push(value); }
    return index.toString(16);
  }).join('');
  return [id, indices, unique];
}
export function unpackVerbRow([id, indices, unique]) {
  const values = [...indices].map(index => unique[parseInt(index, 16)]);
  if (values.length !== 12 || values.some(value => typeof value !== 'string'))
    throw Error('Registro verbal compacto incompatible: ' + id);
  return [id, values.slice(0, 4), values.slice(4, 8), values.slice(8)];
}

export function createVerbHeads(rowsOrLoad) {
  // Bank browsing, quarterly planning and grammar analysis never need to
  // construct two large maps of dictionary strings. Defer that work until a
  // vocabulary head is actually projected; index old headwords only if needed.
  let source = rowsOrLoad, byId, byOld;
  function identityIndex() {
    if (!byId) {
      const rows = typeof source === 'function' ? source() : source;
      const map = new Map(rows.map(row => [row[0], row]));
      if (map.size !== rows.length) throw Error('Identidades verbales duplicadas');
      byId = map;
      source = undefined;
    }
    return byId;
  }
  function legacyIndex() {
    if (!byOld) {
      const map = new Map();
      for (const row of identityIndex().values()) for (const head of new Set([...row[1], ...row[2]])) {
        if (!map.has(head)) map.set(head, row);
        else if (map.get(head) !== row) map.set(head, null);
      }
      byOld = map;
    }
    return byOld;
  }
  // Keep the eager validation contract for explicit arrays used by callers
  // and tests; production supplies a lazy decoder instead.
  if (Array.isArray(source)) identityIndex();
  function select(id, raw, allowOldIdless = false) {
    const row = Number.isSafeInteger(id) ? identityIndex().get(id) : allowOldIdless ? legacyIndex().get(raw) : null;
    // Older backups may contain an ID referring to a different engine; do not
    // silently remap it by spelling, or replace a manually corrected head.
    return row && (row[1].includes(raw) || row[2].includes(raw)) ? row : null;
  }
  function project(row, raw, mode, qty) {
    if (!row) return raw;
    const i = Math.max(0, MODES.indexOf(qty));
    if (mode !== 'dictionary') return row[1][i] || raw;
    const text = row[3][i] || raw;
    const plain = text.normalize('NFD').replace(/\p{M}/gu, '');
    if (/^([a-z]+)o, \1avi, \1atum \(1ª\)$/iu.test(plain) ||
        /^([a-z]+)io, \1ivi, \1itum \(4ª\)$/iu.test(plain))
      return text.split(',')[0] + text.slice(-5);
    return text;
  }
  function notebookAutomatic(v) {
    return Boolean(v && v.collatinusSource && !v.collatinusPreferred && !v.lexicalKind &&
      !v.collatinusHeadEdited && select(v.collatinusLid, v.headword, true));
  }
  function examAutomatic(v) {
    return Boolean(v && !v.manual && !v.eHead && (!v.preferred || v.atlAutomaticHead === true) &&
      !v.atlForm && !v.customWord && !v.lexicalKind && !v.atlOfficialVocabulary && select(v.lid, v.head));
  }
  function notebookHead(placement, v) {
    if (!notebookAutomatic(v)) return v?.headword;
    // A changed head is protected by the exact-head guard even if the
    // translation alone has marked the entire entry as manually reviewed.
    return project(select(v.collatinusLid, v.headword, true), v.headword,
      placement.vocabularyHeadwordMode, placement.vocabularyQuantityMode);
  }
  function examHead(S, v) {
    if (!examAutomatic(v)) return v?.head;
    return project(select(v.lid, v.head), v.head, S.vocabularyHeadwordMode, S.qty);
  }
  function notebookRows(placement, entries) {
    return entries.map(v => {
      const headword = notebookHead(placement, v);
      return headword === v.headword ? v : {...v, headword};
    });
  }
  function examRows(S, entries) {
    return entries.map(v => {
      const head = examHead(S, v);
      return head === v.head ? v : {...v, head};
    });
  }
  return Object.freeze({notebookHead,examHead,notebookAutomatic,examAutomatic,notebookRows,examRows,headRuns,paintSwitch,makeSwitch});
}

// Quantity marks and all Latin words are italic. Conjugation, punctuation and
// uncertainty/absence marks are roman. Non-verbal and grouped entries are unchanged.
export function headRuns(value, lexicalKind) {
  const text = String(value ?? '');
  const match = !lexicalKind && /^(.*?)\s+\((1ª|2ª|3ª|4ª|mx\.|irr\.)\)$/u.exec(text);
  if (!match) return [{text,italic:true}];
  const runs = match[1].split(/(, | ?[–?])/u).filter(Boolean).map(t => ({
    text:t,italic:!/^(?:, | ?[–?])$/u.test(t)
  }));
  runs.push({text:' ('+match[2]+')',italic:false});
  return runs;
}

export function paintSwitch(button, mode) {
  if (!button) return;
  const on = mode === 'dictionary';
  button.setAttribute('role','switch');
  button.setAttribute('aria-checked',String(on));
  button.setAttribute('aria-label','Enunciado tipo diccionario');
  button.title = 'Formato verbal: Completo / Diccionario. ? = parte no resuelta; – = parte no consignada o ausencia documentada.';
  if (!button.firstElementChild) {
    for (const [label,cls] of [['Completo','atl-verb-full'],['','atl-verb-track'],['Diccionario','atl-verb-short']]) {
      const el = button.ownerDocument.createElement('span');
      el.className=cls;
      el.textContent=label;
      el.setAttribute('aria-hidden','true');
      button.append(el);
    }
  }
}

export function makeSwitch(doc, mode, click) {
  const button = doc.createElement('button');
  button.type='button';
  button.className='tbtn atl-verb-switch';
  paintSwitch(button,mode);
  button.addEventListener('click',click);
  return button;
}
