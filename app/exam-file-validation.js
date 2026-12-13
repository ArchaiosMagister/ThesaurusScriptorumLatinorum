// Shared portable shape validation: no dependencies on an initialized editor.
// Omitted legacy fields and reduced Dropbox usage snapshots remain supported.
// Never trust token indices or HTML attribute values from an imported file.
export function validateExamStructure(exam) {
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const number = value => Number.isSafeInteger(value) && value >= 0;
  const string = value => typeof value === 'string';
  const optionalStrings = (row, fields) => fields.every(key => row[key] === undefined || string(row[key]));
  const strings = values => Array.isArray(values) && values.every(string);
  const fail = field => { throw Error('Estructura de examen inválida: ' + field + '.'); };
  const indexList = (values, size) => Array.isArray(values) &&
    values.every(i => number(i) && (size === undefined || i < size));
  // Match the motor's visual projection: only ae/oe -> æ/œ, with the
  // original first-letter case. Combining marks may disappear only on the
  // two letters being ligated, never on unrelated characters.
  function validLigatures(word, rendered) {
    if (!rendered || rendered === word) return true;
    const clusters = value => value.normalize('NFD').match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];
    const source = clusters(word);
    const base = part => (part ?? '').replace(/\p{M}/gu, '');
    const pairs = { æ:'a', Æ:'A', œ:'o', Œ:'O' };
    let i = 0;
    for (const part of clusters(rendered)) {
      if (part === source[i]) { i++; continue; }
      if (!Object.hasOwn(pairs, part) || base(source[i]) !== pairs[part] ||
          base(source[i + 1]).toLowerCase() !== 'e') return false;
      i += 2;
    }
    return i === source.length;
  }
  function anchors(values, text, field) {
    if (!Array.isArray(values) || values.length > 3000 || values.some(mark => !object(mark) ||
        !number(mark.startUtf16) || !number(mark.endUtf16) || mark.endUtf16 <= mark.startUtf16 ||
        mark.endUtf16 > text.length || mark.exact !== text.slice(mark.startUtf16, mark.endUtf16))) fail(field);
  }
  function editorial(row, text, field, tokenCount) {
    if (row.atlSpelling !== undefined) anchors(row.atlSpelling, text, field + '.grafías');
    if (row.atlSyntax != null) anchors([row.atlSyntax], text, field + '.sintaxis');
    if (row.subr !== undefined) {
      if (!Array.isArray(row.subr)) fail(field + '.subrayados');
      for (const mark of row.subr) {
        if (!object(mark) || typeof mark.cat !== 'string' || !/^[a-zA-Z0-9_-]+$/u.test(mark.cat) ||
            !indexList(mark.toks, tokenCount) || new Set(mark.toks).size !== mark.toks.length) fail(field + '.subrayados');
        if (mark.anchor !== undefined) {
          if (mark.cat !== 'editorial' || mark.toks.length) fail(field + '.subrayados editoriales');
          anchors([mark.anchor], text, field + '.subrayados editoriales');
        }
      }
    }
  }
  function passage(row, field, allowB) {
    if (!object(row) || !string(row.texto) || !optionalStrings(row,
        ['textAnalyzed','titulo','tipo','asig','refAutor','refObra','refCita','source','urn','documento','qty','vocMode','fuente','atlArchiveId','atlArchiveRevision']))
      fail(field + '.texto o metadatos');
    if (row.atlArchiveRevision !== undefined &&
        (!allowB || !row.atlArchiveId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(row.atlArchiveRevision))) fail(field + '.revisión del archivo');
    if (row.atlBankSource !== undefined && (!object(row.atlBankSource) ||
        !string(row.atlBankSource.id) || !optionalStrings(row.atlBankSource,['updatedAt']))) fail(field + '.procedencia');
    for (const name of ['tokens','vocabItems','subr','prev','evol','pref','latin']) {
      if (row[name] !== undefined && !Array.isArray(row[name])) fail(field + '.' + name);
    }
    const tokens = row.tokens;
    const pending = row.atlContextPending === row.texto;
    // Pending contextual edits have already projected the surviving tokens
    // onto the new text. A normal unsaved edit may still have the previous
    // complete analysis; validate against that exact text, not the longer one.
    const tokenText = pending ? row.texto : (row.textAnalyzed ?? row.texto);
    if (tokens?.some((t,i) => !object(t) || !string(t.w) ||
        t.i !== i || !number(t.s) || !number(t.e) || t.e <= t.s || t.e > tokenText.length ||
        (i > 0 && t.s < tokens[i - 1].e) || tokenText.slice(t.s, t.e) !== t.w ||
        !optionalStrings(t,['lig','lemma','lplain','cat']) || !validLigatures(t.w,t.lig) ||
        !Array.isArray(t.cands) || t.cands.some(c => !object(c) || !number(c.lid) ||
          !string(c.lemma) || !strings(c.morphos) || !optionalStrings(c,['im','pos','trad']) ||
          (c.cats !== undefined && !strings(c.cats))) ||
        (t.sel != null && (!object(t.sel) || !number(t.sel.lid) || !string(t.sel.morpho) ||
          !t.cands.some(candidate => candidate.lid === t.sel.lid))) ||
        (t.group != null && !indexList(t.group,pending ? undefined : tokens.length)) ||
        (t.rows !== undefined && !indexList(t.rows)))) fail(field + '.análisis morfológico');
    if (row.vocabItems?.some(v => !object(v) || !optionalStrings(v,['head','trad','note']) ||
        (v.lid != null && !number(v.lid)))) fail(field + '.vocabulario');
    if (row.prev?.some(v => !object(v) || !optionalStrings(v,['txt','lplain']) ||
        (v.rows !== undefined && !Array.isArray(v.rows)) ||
        (v.i != null && !number(v.i)))) fail(field + '.modificación preverbial');
    if (row.evol?.some(v => !object(v) || !optionalStrings(v,['w','g']))) fail(field + '.evolución fonética');
    for (const name of ['pref','latin']) if (row[name] !== undefined && !strings(row[name])) fail(field + '.' + name);
    for (const name of ['tamano','espacioPreguntas','hueco','interlineado','interlineadoPuntos','espacioVocabularioPuntos'])
      if (row[name] != null && (typeof row[name] !== 'number' || !Number.isFinite(row[name]))) fail(field + '.' + name);
    editorial(row,row.texto,field,tokens?.length);
    if (row.textoB !== undefined) {
      if (!allowB) fail(field + '.opciones anidadas');
      passage(row.textoB,field + ' B',false);
    }
    if (row.literatura !== undefined) {
      if (!allowB || !object(row.literatura) ||
          !optionalStrings(row.literatura,['texto','traduccion','autor','obra','cita','urn'])) fail(field + '.literatura');
      editorial(row.literatura,row.literatura.texto ?? '',field + '.literatura');
    }
  }
  passage(exam,'texto A',true);
  return exam;
}

// The full local archive uses its own revision, independent of Dropbox's
// reduced usage reference. Legacy unversioned snapshots may only be adopted
// if their contents are identical; an edited legacy file can be saved anew.
export function assertExamArchiveRevision(existing,id,snapshot,expectedRevision) {
  const conflict = message => { const error = Error(message); error.name='ExamArchiveConflict'; throw error; };
  if (snapshot.atlArchiveId!==id || typeof snapshot.atlArchiveRevision!=='string' || snapshot.atlArchiveRevision===expectedRevision)
    throw Error('Identidad o revisión nueva de archivo inválida.');
  validateExamStructure(snapshot);
  if (!existing) {
    if(expectedRevision!==null)conflict('El archivo de origen ya no está en este historial.');
    return;
  }
  if(existing.syncSuppressed||existing.usageOnly)conflict('La referencia está retirada o no contiene el documento completo.');
  const stored=existing.snapshot;
  if (stored?.atlArchiveRevision!==undefined) {
    if(stored.atlArchiveRevision!==expectedRevision)conflict('Otra ventana o una importación guardó una revisión distinta.');
    return;
  }
  if(expectedRevision!==null)conflict('La revisión guardada ya no coincide.');
  const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
    ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
  const content=value=>{
    const {examinator,v,atlArchiveId,atlArchiveRevision,...rest}=value;
    return JSON.stringify(canonical(rest));
  };
  if(content(stored)!==content(snapshot))conflict('El archivo antiguo no acredita ser la última versión; guárdalo como copia independiente.');
}
