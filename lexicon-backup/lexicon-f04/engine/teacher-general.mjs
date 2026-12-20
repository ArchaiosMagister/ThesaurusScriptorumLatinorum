// General teacher vocabulary: no curricular units or automatic identity binding.
const oneWord={la:/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u,grc:/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u};
export const teacherKey=(value,l)=>{const s=String(value??'').normalize('NFD').toLowerCase();return (l==='la'?s.replace(/[\u0304\u0306]/gu,'').replace(/æ/gu,'ae').replace(/œ/gu,'oe').replace(/v/gu,'u').replace(/j/gu,'i'):s.replace(/\u0300/gu,'\u0301').replace(/ς/gu,'σ')).normalize('NFC');};
export function teacherHeads(entry,language){
 // The first complete member is the lemma, not the first word of a phrase.
 const h=String(entry).split(/[,()]|\s+\+/u)[0].trim().replace(/\s+[–—−-]$/u,'');
 const alternatives=h.split(/\s+o\s+|\//u).map(s=>s.trim());
 return alternatives.every(s=>oneWord[language]?.test(s))?alternatives:[];
}
const meaningKey=s=>s?.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('es');
export const teacherMeaning=(r,locale,va)=>locale==='es'?r.meaning:r.meaning_va??va.translations[meaningKey(r.meaning)]??null;
// Listas antiguas sin las dos comillas exteriores. Solo se acepta la
// equivalencia completa que ya figura en el repertorio bilingüe local.
export function legacyValencianList(text,va){
 if(typeof text!=='string'||!va?.translations)return null;
 const fields=text.normalize('NFC').trim().split(/’\s*,\s*‘/u);
 if(fields.length<2||fields.some(t=>!t.trim()||/[,‘’]/u.test(t)))return null;
 const k=meaningKey(fields.map(t=>t.trim()).join(', '));
 if(!Object.hasOwn(va.translations,k))return null;
 const value=va.translations[k];
 return typeof value==='string'&&value.trim()&&value.split(',').length===fields.length?value:null;
}
function parts(entry,language){const value=String(entry??'').replace(/\([^()]*\)/gu,'').trim();return value.split(/,\s*/u).map(s=>teacherKey(s.trim().replace(/^[–—−-]\s*/u,'–'),language));}
export function formatCompatible(teacherEntry,citation,language){
 if(!citation?.entry||citation.referenceOnly||citation.status!=='proposal'||citation.entry.includes(' / '))return false;
 const a=parts(teacherEntry,language),b=parts(citation.entry,language);
 if(a.length<2||a.length!==b.length||a[0]!==b[0])return false;
 // A suffix can be compared only within the same member of the enunciado.
 // This is compatibility, not evidence that the lexical sense is identical.
 return a.every((x,i)=>x===b[i]||(x.startsWith('–')&&!b[i].startsWith('–')&&b[i].endsWith(x.slice(1)))||(b[i].startsWith('–')&&!x.startsWith('–')&&x.endsWith(b[i].slice(1))));
}
export function teacherBank(data,valencian,headMap=null){
 if(data.schema!=='lexicon-teacher-general-f01/1')throw Error('Unsupported teacher bank');
 if(headMap&&(headMap.schema!=='lexicon-f02-teacher-head-map/1'||headMap.binding!==false))throw Error('Invalid non-binding teacher audit');
 const index={la:new Map(),grc:new Map()},multi={la:new Map(),grc:new Map()};
 for(const [language,rows] of Object.entries(data.languages))for(const [i,row] of rows.entries()){
  if('unit'in row)throw Error('General vocabulary cannot carry curricular unit');
  const heads=teacherHeads(row.entry,language),audit=headMap?.languages?.[language]?.[i]??null;if(audit&&(audit.entry!==row.entry||!Array.isArray(audit.nativeIds)))throw Error('Teacher audit row mismatch');const r={...row,id:language+'/'+i,heads,audit};
  if(!heads.length){const h=row.entry.split(/[,()]/u)[0].trim();const k=teacherKey(h,language),a=multi[language].get(k)??[];a.push(r);multi[language].set(k,a);continue;}
  for(const h of heads){const k=teacherKey(h,language),a=index[language].get(k)??[];a.push(r);index[language].set(k,a);}
 }
 const present=(r,locale,language,candidates=[])=>({id:r.id,entry:r.entry,meaning:teacherMeaning(r,locale,valencian),source:'Repertorio docente general T29',originalSpanish:r.meaning,locale,identityRelation:'spelling-only-unbound',nativeHeadAudit:r.audit?{status:r.audit.status,nativeIds:r.audit.nativeIds}:null,candidateRelations:candidates.filter(c=>c.lemmaStatus==='engine-attested'&&r.heads.some(h=>teacherKey(h,language)===teacherKey(c.lemma,language))).map(c=>({key:c.key,sourceId:c.sourceId,relation:formatCompatible(r.entry,c.citation,language)?'school-form-compatible':'head-only',reviewOnly:!!c.citation?.referenceOnly,uniqueNativeHead:r.audit?.status==='uniqueHead'&&r.audit.nativeIds[0]===c.sourceId,selected:null,certified:false})),requiresConfirmation:true,selected:null,certified:false});
 const search=(language,heads,locale,candidates=[])=>{const rows=new Map();for(const h of heads.filter(Boolean))for(const r of index[language].get(teacherKey(h,language))??[])rows.set(r.id,r);return [...rows.values()].map(r=>present(r,locale,language,candidates));};
 search.phrase=(language,query,locale)=>(multi[language].get(teacherKey(query.trim(),language))??[]).map(r=>present(r,locale,language));
 return search;
}
