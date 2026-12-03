export { isPauModel } from '../app/pau-corpus-policy.js';
import { isPauModel } from '../app/pau-corpus-policy.js';

export function nationalExamTextIdentity(text) {
  const exam = text.selectividad;
  if (!exam?.community || !exam.year) return '';
  const latin = text.latin.toLowerCase().replace(/[æœ]/gu, char => char === 'æ' ? 'ae' : 'oe')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}]+/gu, ' ').trim();
  return JSON.stringify([exam.community, exam.year, exam.session ?? '', exam.model ?? 'Examen oficial',
    (exam.option ?? '').toUpperCase(), exam.series ?? '', latin]);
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
  const identity = text => text.selectividad?.session && text.selectividad?.option
    ? nationalExamTextIdentity(text) : '';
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
  const latin=text.latin.normalize('NFC').replace(/\s+/gu,' ').trim();
  if (exam.community==='Comunidad Valenciana') {
    const key=cvIdentity(text);
    if (!key || !new RegExp('^'+exam.year+' (?:junio|julio|septiembre)(?: reserva)? [ab]$','u').test(key)) return '';
    return JSON.stringify(['cv',key,exam.series??'',latin]);
  }
  if (!['Ordinaria','Extraordinaria'].includes(exam.session) || !exam.option?.trim()) return '';
  return JSON.stringify(['national',exam.community,exam.year,exam.session,exam.model??'Examen oficial',
    exam.option.trim().toUpperCase(),exam.series??'',latin]);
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
