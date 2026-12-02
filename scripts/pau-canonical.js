// Restore distributed documentary records while keeping editorial material.
const canonical = value => Array.isArray(value) ? '['+value.map(canonical).join(',')+']'
  : value && typeof value === 'object' ? '{'+Object.keys(value).sort()
    .map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}'
  : JSON.stringify(value);
function documentary(text) {
  const copy = structuredClone(text);
  if (copy.selectividad) delete copy.selectividad.hecho;
  return copy;
}
function revisionId(text) {
  let hash=0xcbf29ce484222325n;
  for(const char of canonical(text)) hash=BigInt.asUintN(64,(hash^BigInt(char.codePointAt(0)))*0x100000001b3n);
  return 'rev.pau.'+hash.toString(16);
}
// Compare the actual pre-migration snapshot with the final candidate.
// A preparation step can modify or remove a record before reconciliation.
export function requiresPauRecovery(before, after) {
  const finalTexts = new Map(after.texts.map(text => [text.id, text]));
  return before.texts.some(text => {
    if (!text.selectividad && !text.id.startsWith('pau.cv.') &&
        !text.id.startsWith('pau.national.seed.') && !text.id.startsWith('pau.national.ampliacion.')) return false;
    const final = finalTexts.get(text.id);
    return !final || canonical(text) !== canonical(final);
  });
}

export function reconcilePauCorpus(corpus, fresh, validate) {
  const texts = new Map(corpus.texts.map(text=>[text.id,text]));
  const tags = new Map(corpus.tags.map(tag=>[tag.id,tag]));
  const revisions = new Map((corpus.textRevisions??[]).map(row=>[row.id,row]));
  let notebooks=corpus.notebooks, changed=false, repaired=0, added=0;
  for(const tag of fresh.tags) {
    const current=tags.get(tag.id);
    if(!current) {tags.set(tag.id,tag);changed=true;}
    else if(canonical(current)!==canonical(tag)) throw Error('Definición de etiqueta PAU incompatible: '+tag.id);
  }
  for(const source of fresh.texts) {
    const previous=texts.get(source.id);
    if(!previous) {texts.set(source.id,source);changed=true;added++;continue;}
    if(canonical(documentary(previous))===canonical(documentary(source))) continue;
    // The entire pre-repair database is protected by the caller before saving.
    // In addition, historical notebooks receive an exact local snapshot.
    const affected=notebooks.filter(book=>book.textIds.includes(previous.id) &&
      !(book.retainedTexts??[]).some(row=>row.textId===previous.id));
    const id=revisionId(previous);
    if(revisions.has(id)&&canonical(revisions.get(id).text)!==canonical(previous))
      throw Error('Colisión en la revisión histórica PAU.');
    revisions.set(id,{id,text:previous});
    if(affected.length) {
      const ids=new Set(affected.map(book=>book.id));
      notebooks=notebooks.map(book=>ids.has(book.id)?{...book,retainedTexts:[
        ...(book.retainedTexts??[]),{textId:previous.id,revisionId:id}]}:book);
    }
    const restored=structuredClone(source);
    // Keep an old mark readable until the independent progress migration has
    // consumed it. It is not part of documentary equality.
    if(previous.selectividad?.hecho===true) restored.selectividad.hecho=true;
    texts.set(source.id,restored);changed=true;repaired++;
  }
  if(!changed) return {corpus,repaired,added};
  const result={...corpus,texts:[...texts.values()],tags:[...tags.values()],notebooks};
  if(revisions.size || corpus.textRevisions) result.textRevisions=[...revisions.values()];
  return {corpus:validate(result),repaired,added};
}
export function emptyPauCorpus() {
  return {schemaVersion:1,texts:[],tags:[],notebooks:[]};
}
