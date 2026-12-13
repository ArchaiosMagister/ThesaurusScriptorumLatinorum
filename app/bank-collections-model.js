// Collections reference bank identifiers, never copy or edit the sources.
// Documentary aliases are supplied by the existing bank grouping, not inferred
// from textual similarity, title, author or orthographic normalization.
export const maxCollectionMembers = 4096;
export const isBankCollectionKey = key => typeof key === 'string' &&
  /^atl-v1:docente:collection:[^\s]{1,400}$/u.test(key);
const validId = id => typeof id === 'string' && id.length>0 && id.length<=400 &&
  Boolean(id.trim()) && !/[\p{Cc}]/u.test(id);
export function normalizeCollectionTitle(value) {
  if(typeof value!=='string')throw Error('Indica un nombre para la colección.');
  const title=value.trim().replace(/\s+/gu,' ');
  if(!title || title.length>100 || /[\p{Cc}]/u.test(title))throw Error('Indica un nombre de entre 1 y 100 caracteres.');
  return title;
}
export const collectionTitleKey = title => normalizeCollectionTitle(title).normalize('NFC').toLocaleLowerCase('es');
export function validateBankCollection(row) {
  if(!row || typeof row!=='object' || Array.isArray(row) || Object.keys(row).length!==3 ||
    !['title','members','recordedAt'].every(key=>Object.hasOwn(row,key)) ||
    normalizeCollectionTitle(row.title)!==row.title ||
    typeof row.recordedAt!=='string' || row.recordedAt.length>30 || !Number.isFinite(Date.parse(row.recordedAt)) ||
    !Array.isArray(row.members) || row.members.length>maxCollectionMembers ||
    !row.members.every(validId) || new Set(row.members).size!==row.members.length)
    throw Error('Colección de textos inválida.');
  return row;
}
export function collectionTextIds(text, aliases=[]) {
  return [...new Set([text?.id,...aliases.map(row=>row?.id)].filter(validId))];
}
export function hasCollectionText(members, text, aliases=[]) {
  if(!members || !text)return false;
  const ids = members instanceof Set ? members : new Set(members);
  return ids.has(text.id) || aliases.some(row=>ids.has(row.id));
}
export function changeCollectionMembership(row,text,aliases,include,recordedAt) {
  validateBankCollection(row);
  if(!validId(text?.id))throw Error('La ficha no tiene un identificador válido.');
  const ids=collectionTextIds(text,aliases);
  let members=row.members;
  if(include) {
    if(!hasCollectionText(members,text,aliases))members=[...members,text.id].sort();
  } else members=members.filter(id=>!ids.includes(id));
  if(members.length===row.members.length)return row;
  return validateBankCollection({...row,members,recordedAt});
}
export function collectionAvailability(row,availableIds) {
  validateBankCollection(row);
  return row.members.reduce((count,id)=>count+Number(!availableIds.has(id)),0);
}
// A damaged collection cannot prevent browsing unrelated bank entries. Keep
// its exact bytes for the normal teacher-record recovery mechanism.
export function readBankCollections(storage=globalThis.localStorage) {
  const rows=[],invalid=[];
  for(const key of Object.keys(storage).filter(isBankCollectionKey).sort()) {
    try {
      const raw=storage.getItem(key);
      if(raw!==null)rows.push([key,validateBankCollection(JSON.parse(raw))]);
    } catch {invalid.push(key);}
  }
  rows.sort((a,b)=>a[1].title.localeCompare(b[1].title,'es',{sensitivity:'base'}) || a[0].localeCompare(b[0]));
  return {rows,invalid};
}
