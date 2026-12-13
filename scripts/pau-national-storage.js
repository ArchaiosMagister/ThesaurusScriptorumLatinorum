export { isPauModel } from '../app/pau-corpus-policy.js';
import { isPauModel } from '../app/pau-corpus-policy.js';

// Historical seed reconciliation retains its previous key. It includes
// models and passages without an explicit option; it is NOT evidence for
// discarding newly imported official witnesses.
export function nationalExamTextIdentity(text) {
  const exam = text.selectividad;
  if (!exam?.community || !exam.year) return '';
  const latin = text.latin.toLowerCase().replace(/[æœ]/gu, char => char === 'æ' ? 'ae' : 'oe')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}]+/gu, ' ').trim();
  return JSON.stringify([exam.community, exam.year, exam.session ?? '', exam.model ?? 'Examen oficial',
    (exam.option ?? '').toUpperCase(), exam.series ?? '', latin]);
}

// Documentary identity, not a fuzzy Latin comparison. A new PDF must not
// silently discard a distinct reading of the same official passage.
export function nationalDocumentaryKey(text) {
  const exam = text?.selectividad;
  if (!exam?.community || exam.community === 'Comunidad Valenciana' ||
      !Number.isInteger(exam.year) || isPauModel(text) ||
      !['Ordinaria','Extraordinaria'].includes(exam.session) ||
      typeof exam.option !== 'string' || !exam.option.trim()) return '';
  const latin = pauLatinKey(text.latin);
  if (!latin) return '';
  return JSON.stringify(['national',exam.community,exam.year,exam.session,exam.model??'Examen oficial',
    exam.option.trim().toUpperCase(),exam.series??'',latin]);
}

/** Stable only for the same PDF bytes and the same source candidate. */
export async function nationalPassageId(digest, source) {
  if (!digest || !source) return 'doc.'+crypto.randomUUID();
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([digest,source])));
  return 'pau.national.'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function appendNationalPassages(corpus, existing, records, {upsertText,validateCorpus,now}) {
  const ids=new Set([...corpus.texts,...existing.texts].map(text=>text.id));
  // Incomplete historical metadata is not evidence of identity. Keep those
  // records distinct unless their original PDF/source identifier matches.
  const identity = nationalDocumentaryKey;
  const known = new Set([...corpus.texts,...existing.texts].map(identity).filter(Boolean));
  let next=corpus, duplicates=0, saved=0;
  const documents=new Map();
  for (const {doc,digest,source,community,year,session,model,option,series,notes} of records) {
    if (model === 'Modelo orientativo') throw Error('Los modelos orientativos no se incorporan al banco de Selectividad.');
    if (community==='Comunidad Valenciana') throw Error('Utiliza el importador PAU CV para esta comunidad.');
    const id=await nationalPassageId(digest,source||JSON.stringify([option,doc.latin]));
    const selectividad={...(community&&{community}),...(year&&{year}),...(session&&{session}),
      ...(model&&{model}),...(option&&{option}),...(series&&{series})};
    const key=identity({latin:doc.latin,selectividad});
    if (ids.has(id) || (key && known.has(key))) { duplicates++; continue; }
    next=upsertText(next,{title:doc.title,latin:doc.latin,author:doc.author??'',
      work:doc.work??'',reference:doc.reference??'',notes,selectividad,courseIds:['2bach'],origin:{kind:'own'}},id,now);
    documents.set(id,{...doc,author:doc.author||null,work:doc.work||null,reference:doc.reference||null,nationalPau:true});
    ids.add(id);
    if(key)known.add(key);
    saved++;
  }
  if (saved) next=validateCorpus({...next,texts:next.texts.map(text=>documents.has(text.id)
    ? {...text,teacherDocx:documents.get(text.id)}
    : text)});
  return {corpus:next,saved,duplicates};
}

// A documentary match is stricter than a lexical duplicate. No punctuation,
// ligatures or spelling are discarded. Unknown dates/options remain separate.
export function pauDocumentaryKey(text, cvIdentity) {
  const exam=text?.selectividad;
  if (!exam?.community || !Number.isInteger(exam.year) || isPauModel(text) ||
      typeof text.latin!=='string' || !text.latin.trim()) return '';
  const latin=pauLatinKey(text.latin);
  if (exam.community==='Comunidad Valenciana') {
    const key=cvIdentity(text);
    if (!key || !new RegExp('^'+exam.year+' (?:junio|julio|septiembre)(?: reserva)? [ab]$','u').test(key)) return '';
    return JSON.stringify(['cv',key,exam.series??'',latin]);
  }
  return nationalDocumentaryKey(text);
}

// Logical archive: retain every original object and ID. The representative
// is deterministic across devices and prefers the distributed official source.
export function groupPauDuplicates(texts, cvIdentity) {
  const buckets=new Map(), membersById=new Map(), hiddenIds=new Set();
  const bundled=t=>t.id.startsWith('pau.cv.')||t.id.startsWith('pau.national.seed.')||t.id.startsWith('pau.national.ampliacion.');
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  for(const text of texts){
    const key=pauDocumentaryKey(text,cvIdentity);
    if(!key)continue;
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(text);
  }
  for(const items of buckets.values()){
    if(items.length<2)continue;
    items.sort((a,b)=>Number(bundled(b))-Number(bundled(a))||compare(a.createdAt??'',b.createdAt??'')||compare(a.id,b.id));
    for(const text of items)membersById.set(text.id,items);
    for(const text of items.slice(1))hiddenIds.add(text.id);
  }
  return {active:texts.filter(text=>!isPauModel(text)&&!hiddenIds.has(text.id)),membersById,hiddenIds};
}

export function pauLatinKey(latin) {
  return typeof latin === 'string' ? latin.normalize('NFC').replace(/\s+/gu, ' ').trim() : '';
}

export function isPauPassage(text) {
  return !isPauModel(text) && Boolean(text.selectividad || text.pauCv || text.teacherDocx?.pauCv ||
    text.teacherDocx?.nationalPau || text.bankProvenance === 'selectividad');
}

const genericTitle = /^(?:(?:texto|traducci[oó]n|pasaje|fragmento)(?:\s+(?:[a-d]|\d+|de\s+(?:traducci[oó]n|lat[ií]n)))?\.?$|.+\s·\s(?:19|20)\d\d\s·\s)/iu;
const reviewedTitles = new Map([
  ['pau.national.ampliacion.15b9944d7939015ba2a6-p01-l019', 'César marcha contra Roma y Pompeyo huye'],
  ['r30.candidate.la-rioja-2016-ordinaria.b', 'Numa Pompilio, soberano benefactor del pueblo romano'],
  ['pau.national.r30.murcia-2010-extraordinaria.b', 'Píramo encuentra el velo ensangrentado de Tisbe'],
  ['pau.national.r30.murcia-2011-ordinaria.a', 'Varias ciudades itálicas se pasan a Aníbal'],
  ['pau.national.r30.murcia-2011-ordinaria.b', 'La cabaña de Filemón y Baucis se convierte en templo'],
  ['pau.national.r30.murcia-2013-ordinaria.b', 'Aracne y Minerva comienzan a tejer'],
  ['pau.national.r30.murcia-2014-extraordinaria.a', 'Los Fabios emprenden la guerra contra Veyes'],
  ['pau.national.r30.murcia-2016-ordinaria.b', 'Lélex empieza el relato de Filemón y Baucis'],
  ['R30-doc-35-p03-A', 'César envía a Bruto y a Fabio'],
  ['R30-doc-35-p03-B', 'Catilina corrompe a la juventud'],
  ['R30-doc-35-p05-B', 'Las hormigas llevan grano a Midas'],
]);

const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const valencian = text => text.selectividad?.community
  ? text.selectividad.community === 'Comunidad Valenciana' : Boolean(text.pauCv || text.teacherDocx?.pauCv);
const titleRank = text => !text.title?.trim() || genericTitle.test(text.title) ? 2 : text.title.trim().split(/\s+/u).length === 1 ? 1 : 0;
const byTitlePreference = (a, b) => Number(valencian(b)) - Number(valencian(a)) || titleRank(a) - titleRank(b) ||
  a.title.length - b.title.length || byId(a, b);

/** Project the national catalogue after resolving documentary copies and authenticated A/B options. */
export function projectPauPassages(texts, groups) {
  const buckets = new Map();
  for (const text of groups.active) {
    const key = isPauPassage(text) && pauLatinKey(text.latin);
    if (!key) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(text);
  }
  const originals = new Map(texts.map(text => [text.id, text]));
  const hiddenIds = new Set(groups.hiddenIds);
  const membersById = new Map(groups.membersById);
  const display = new Map();
  for (const items of buckets.values()) {
    const members = items.flatMap(text => membersById.get(text.id) ?? [originals.get(text.id)]);
    if (members.length < 2) continue;
    items.sort(byTitlePreference);
    const [representative, ...aliases] = items;
    // Keep the original record first when opening a card. Every selection
    // still uses the original object, including its own offsets and exercises.
    members.sort((a, b) => Number(b.id === representative.id) - Number(a.id === representative.id) || byId(a, b));
    for (const member of members) membersById.set(member.id, members);
    for (const alias of aliases) hiddenIds.add(alias.id);
    const curated = !valencian(representative) && members.map(text => reviewedTitles.get(text.id)).find(Boolean);
    const title = curated || (titleRank(representative) === 2
      ? representative.latin.trim().split(/\s+/u).slice(0, 7).join(' ') + '…' : representative.title);
    display.set(representative.id, { ...representative, title,
      tagIds: [...new Set(members.flatMap(text => text.tagIds ?? []))] });
  }
  return { hiddenIds, membersById, active: groups.active.filter(text => !hiddenIds.has(text.id))
    .map(text => display.get(text.id) ?? text) };
}

export function groupPauPassages(texts, cvIdentity, commonOptions) {
  const groups = groupPauDuplicates(texts, cvIdentity);
  return projectPauPassages(texts, commonOptions?.(texts, groups) ?? groups);
}

export function samePauPassage(text, latin, sourceId, aliases = []) {
  if ([text, ...aliases].some(item => item.id === sourceId)) return true;
  const key = isPauPassage(text) && pauLatinKey(text.latin);
  return Boolean(key && key === pauLatinKey(latin));
}

export function withPauPassageConflicts(pairs, texts) {
  const result = new Set(pairs);
  const byLatin = new Map();
  for (const text of texts) {
    const key = isPauPassage(text) && pauLatinKey(text.latin);
    if (!key) continue;
    const previous = byLatin.get(key) ?? [];
    for (const id of previous) result.add(JSON.stringify([id, text.id].sort()));
    previous.push(text.id);
    byLatin.set(key, previous);
  }
  return result;
}

/** Classify documentary pairs by membership in the visible PAU groups.
 * A hidden witness can still coincide with an unrelated PAU or a personal text.
 */
export const isDuplicateAuditPau = text => isPauPassage(text) || isPauModel(text);

export function classifyDuplicateAuditPairs(pairs, sources, groups) {
  return pairs.flatMap(pair => {
    const first = sources.get(pair.firstId), second = sources.get(pair.secondId);
    if (!first || !second) return [];
    const firstPau = isDuplicateAuditPau(first), secondPau = isDuplicateAuditPau(second);
    const origin = firstPau && secondPau ? 'pau' : firstPau || secondPau ? 'mixed' : 'own';
    const unified = origin === 'pau' &&
      Boolean(groups.membersById.get(first.id)?.some(member => member.id === second.id));
    return [{ ...pair, origin, unified }];
  });
}

export function filterDuplicateAuditPairs(pairs, { scope = 'all', showUnified = false } = {}) {
  return pairs.filter(pair => (showUnified || !pair.unified) &&
    (scope === 'all' || (scope === 'without-pau' ? pair.origin !== 'pau' : pair.origin === scope)));
}
