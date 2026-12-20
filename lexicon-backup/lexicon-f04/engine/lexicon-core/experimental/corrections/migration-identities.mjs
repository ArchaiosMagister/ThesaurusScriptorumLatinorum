// Pinned, source-specific identities. No spelling aliases, no automatic
// equation of a dictionary article and a morphological candidate.
import {candidateKey,dictionaryKey,glossKey} from '../../portable-identity.mjs';
import {gitHash} from '../../core.mjs';
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const text=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n;
const copy=v=>structuredClone(v);
const encoder=new TextEncoder();
const parse=(s,max=16000)=>{if(!text(s,max))return null;try{const a=JSON.parse(s);return Array.isArray(a)&&JSON.stringify(a)===s?a:null;}catch{return null;}};
const sourceLanguage=source=>source==='Collatinus'||source==='Gaffiot 2016'?'la':source==='Eulexis'||source==='Bailly 2020 4.8'?'grc':null;
export function pinnedCandidateIdentity(key){
 const a=parse(key);
 if(!a||a.length!==5||a[0]!=='lexicon-identity/1'||a[1]!=='candidate'||!['Collatinus','Eulexis'].includes(a[2])||typeof a[4]!=='string'||a[4].includes('|'))return null;
 try{const rebuilt=candidateKey({source:a[2],sourceId:a[4],lemmaStatus:'engine-attested'});return rebuilt===key?{language:sourceLanguage(a[2]),kind:'lemma',targetId:key,source:a[2],sourceId:a[4]}:null;}catch{return null;}
}
export function pinnedDictionaryIdentity(key){
 const a=parse(key);
 if(!a||a.length!==5||a[0]!=='lexicon-identity/1'||a[1]!=='entry'||!['Gaffiot 2016','Bailly 2020 4.8'].includes(a[2]))return null;
 try{return dictionaryKey({authority:a[2],ordinal:a[4]})===key?{language:sourceLanguage(a[2]),kind:'lemma',targetId:key,source:a[2],ordinal:a[4]}:null;}catch{return null;}
}
export function pinnedGlossIdentity(key){
 const a=parse(key);
 if(!a||a.length!==13||a[0]!=='lexicon-identity/1'||a[1]!=='gloss'||!['Gaffiot 2016','Bailly 2020 4.8'].includes(a[2]))return null;
 const [,,authority,,ordinal,index,senseId,kind,source,label,qualifier,path,span]=a;
 if((senseId!==null&&typeof senseId!=='string')||typeof kind!=='string'||typeof label!=='string'||typeof qualifier!=='string'||!Array.isArray(path)||!(span===null||Array.isArray(span)))return null;
 const record={language:sourceLanguage(authority),authority,ordinal,index,senseId,kind,source,label,qualifier,path,span};
 try{return glossKey(record)===key?{language:record.language,record}:null;}catch{return null;}
}
export async function makeSenseReference(key,{cryptoImpl=globalThis.crypto}={}){
 const parsed=pinnedGlossIdentity(key);assert(parsed,'Invalid pinned source sense');
 const digest=[...new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',encoder.encode(key)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const {language,authority,ordinal,index}=parsed.record;
 // Do not put French source text or its full gloss key in shared corrections.
 return JSON.stringify(['lexicon-sense-ref/1',language,authority,ordinal,index,digest]);
}
export function parseSenseReference(ref){
 const a=parse(ref,512);
 if(!a||a.length!==6||a[0]!=='lexicon-sense-ref/1'||!['Gaffiot 2016','Bailly 2020 4.8'].includes(a[2])||a[1]!==sourceLanguage(a[2])||!Number.isSafeInteger(a[4])||a[4]<0||!/^[a-f0-9]{64}$/u.test(a[5]))return null;
 try{dictionaryKey({authority:a[2],ordinal:a[3]});return {language:a[1],authority:a[2],ordinal:a[3],index:a[4],hash:a[5]};}catch{return null;}
}
export async function resolveSenseReference(ref,records,{cryptoImpl=globalThis.crypto}={}){
 const a=parseSenseReference(ref);assert(a&&Array.isArray(records)&&records.length<=10000,'Invalid sense-reference resolution');
 const found=[];
 for(const r of records){
  if(r.language!==a.language||r.authority!==a.authority||r.ordinal!==a.ordinal||r.index!==a.index)continue;
  if(await makeSenseReference(glossKey(r),{cryptoImpl})===ref)found.push(copy(r));
 }
 return {status:found.length===1?'verified':found.length?'ambiguous':'unresolved',record:found.length===1?found[0]:null};
}
export const GENERADOR_CATALOGUE_PIN=Object.freeze({
 repository:'ArchaiosMagister/GeneradorExamenes',revision:'c8ee78ed5314a50c0baca1116acd4c464507bdf1',
 path:'lexicon-core/collatinus-school-glosses.json',bytes:1134519,gitBlob:'24937a5b29b4ef3cb045c4c8df84fcd199e99aa6'
});
// Pure exact fingerprint index; not a claim that arbitrary input is trusted.
export function indexCollatinusFingerprints(data){
 assert(data?.schema==='collatinus-school-glosses/1'&&data.language==='es'&&Array.isArray(data.rows)&&data.rows.length<=100000,'Invalid Collatinus catalogue');
 const byFingerprint=new Map();
 for(const row of data.rows){
  assert(Array.isArray(row)&&row.length===5&&typeof row[0]==='string'&&typeof row[1]!=='object','Invalid Collatinus catalogue row');
  const fp=parse(row[0],2000);
  assert(fp?.length===3&&fp.every(x=>text(x,1000)),'Invalid Collatinus fingerprint');
  const key=candidateKey({source:'Collatinus',sourceId:row[1],lemmaStatus:'engine-attested'});
  if(byFingerprint.has(row[0]))byFingerprint.set(row[0],null);
  else byFingerprint.set(row[0],pinnedCandidateIdentity(key));
 }
 return {lookup:fingerprint=>copy(byFingerprint.get(fingerprint)??null),size:byFingerprint.size};
}
export async function openPinnedGeneradorCatalogue(bytes){
 const buffer=bytes instanceof ArrayBuffer?bytes:bytes instanceof Uint8Array?bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength):null;
 assert(buffer&&buffer.byteLength===GENERADOR_CATALOGUE_PIN.bytes&&await gitHash(buffer)===GENERADOR_CATALOGUE_PIN.gitBlob,'Generador catalogue pin mismatch');
 const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
 const index=indexCollatinusFingerprints(data);
 return Object.freeze({pin:GENERADOR_CATALOGUE_PIN,lookup:index.lookup,size:index.size,rows:()=>copy(data.rows)});
}
export function describeGeneradorLegacyId(id){
 const a=parse(id,2000);if(!a)return null;
 if(a[0]==='Collatinus'&&a.length===3&&typeof a[1]==='string'&&/^[1-9]\d*$/u.test(a[1])){
  const fp=parse(a[2],2000);if(fp?.length===3&&fp.every(x=>text(x,1000)))return {language:'la',kind:'legacy-collatinus',fingerprint:a[2],oldId:a[1]};
 }
 if(a[0]==='Eulexis'&&a.length===5&&typeof a[1]==='string'&&typeof a[2]==='string')return {language:'grc',kind:'legacy-eulexis',oldId:a[1]};
 if(a[0]==='citation'&&a.length===4&&['la','grc'].includes(a[1])&&typeof a[2]==='string'&&Array.isArray(a[3]))return {language:a[1],kind:'document-citation'};
 if(a[0]==='teacher'&&a.length===3&&typeof a[1]==='string'&&typeof a[2]==='string')return {language:a[1]==='greek1'?'grc':'la',kind:'document-teacher'};
 return null;
}
