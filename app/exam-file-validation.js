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
            !indexList(mark.toks, tokenCount)) fail(field + '.subrayados');
        if (mark.anchor !== undefined) {
          if (mark.cat !== 'editorial' || mark.toks.length) fail(field + '.subrayados editoriales');
          anchors([mark.anchor], text, field + '.subrayados editoriales');
        }
      }
    }
  }
  function passage(row, field, allowB) {
    if (!object(row) || !string(row.texto) || !optionalStrings(row,
        ['textAnalyzed','titulo','tipo','asig','refAutor','refObra','refCita','source','urn','documento','qty','vocMode','fuente','atlArchiveId']))
      fail(field + '.texto o metadatos');
    if (row.atlBankSource !== undefined && (!object(row.atlBankSource) ||
        !string(row.atlBankSource.id) || !optionalStrings(row.atlBankSource,['updatedAt']))) fail(field + '.procedencia');
    for (const name of ['tokens','vocabItems','subr','prev','evol','pref','latin']) {
      if (row[name] !== undefined && !Array.isArray(row[name])) fail(field + '.' + name);
    }
    const tokens = row.tokens;
    const pending = row.atlContextPending === row.texto;
    const bound = Math.max(row.texto.length, row.textAnalyzed?.length ?? 0);
    if (tokens?.some((t,i) => !object(t) || !string(t.w) ||
        t.i !== i || !number(t.s) || !number(t.e) || t.e <= t.s || t.e > bound ||
        !optionalStrings(t,['lig','lemma','lplain','cat']) ||
        !Array.isArray(t.cands) || t.cands.some(c => !object(c) || !number(c.lid) ||
          !string(c.lemma) || !strings(c.morphos) || !optionalStrings(c,['im','pos','trad']) ||
          (c.cats !== undefined && !strings(c.cats))) ||
        (t.sel != null && (!object(t.sel) || !number(t.sel.lid) || !string(t.sel.morpho))) ||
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
