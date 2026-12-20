// Read-only Scrinium preference inventory and explicit lexical review.
// Never read documents, notebooks, exams, backups or unrelated storage.
import {candidateKey} from '../../portable-identity.mjs';
import {fold} from '../../core.mjs';
import {pinnedCandidateIdentity} from './migration-identities.mjs';
import {validLexicalParent} from './teacher-schema.mjs';
export const SCRINIUM_NOTEBOOK_KEY='atl-v1:cuaderno-examinator.vocabulario.v1';
export const SCRINIUM_EXAM_KEY='atl-v1:examinator.vocabulario';
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f<>]/u.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const copy=v=>structuredClone(v),encoder=new TextEncoder();
const legacyFold=s=>fold(s.split(/[,\s(]/u)[0]).replace(/\d+$/u,'');
const latinWord=/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u;
const order=(a,b)=>a<b?-1:a>b?1:0;
async function hash(value,cryptoImpl){return [...new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',encoder.encode(JSON.stringify(value))))].map(v=>v.toString(16).padStart(2,'0')).join('');}
function normalized(source,raw){
 if(!object(raw))return null;
 const notebook=source==='notebook';
 const lemma=notebook?raw.lemma:raw.lema;
 const head=notebook?raw.headword:raw.head;
 const translation=notebook?raw.meaning:raw.trad;
 if(!text(lemma,250)||!text(head,500)||!text(translation,1000))return null;
 if(raw.automaticHead!==undefined&&typeof raw.automaticHead!=='boolean')return null;
 if(raw.note!==undefined&&(typeof raw.note!=='string'||raw.note.length>2000))return null;
 if(!notebook&&raw.formas!==undefined&&(!Array.isArray(raw.formas)||raw.formas.length>500||raw.formas.some(f=>!text(f,250))))return null;
 const storedLemma=lemma.trim(),key=legacyFold(storedLemma);
 if(!key)return null;
 return {lemma:storedLemma,head:head.trim(),translation:translation.trim(),legacyFold:key,
  automaticHead:raw.automaticHead??null,notesRetainedLocally:typeof raw.note==='string'&&raw.note.trim().length>0,
  formsRetainedLocally:!notebook&&Array.isArray(raw.formas)?raw.formas.length:0,
  allowedFields:['translation',...(raw.automaticHead===true?[]:['citation'])]};
}
export async function inspectScriniumPreferences({notebook=null,examinator=null,core=null,latinPhraseology=null,cryptoImpl=globalThis.crypto}={}){
 assert(core===null||typeof core.analyzeMany==='function','Local Lexicon analyzeMany API required');
 assert(latinPhraseology===null||typeof latinPhraseology.lookup==='function','Local phraseology lookup required');
 const rows=[],issues=[];
 for(const [source,raw] of [['notebook',notebook],['examinator',examinator]]){
  if(raw===null||raw==='')continue;
  let parsed;try{parsed=JSON.parse(raw);}catch{}
  if(!Array.isArray(parsed)||parsed.length>20000){issues.push({source,reason:'invalid-or-unknown-preference-format-retained'});continue;}
  const groups=new Map();
  for(let i=0;i<parsed.length;i++){
   const value=parsed[i],data=normalized(source,value);
   const key=data?JSON.stringify(['preference',data.lemma]):'row:'+i;
   const r={source,key,rowHash:await hash([source,key,value],cryptoImpl),value:copy(value),data,choices:[],
    reason:data?'explicit-identity-and-general-scope-review':'malformed-preference-retained'};
   rows.push(r);
   if(data){const a=groups.get(data.legacyFold)??[];a.push(r);groups.set(data.legacyFold,a);}
  }
  for(const a of groups.values())if(a.length>1)for(const r of a){r.reason='duplicate-legacy-spelling-retained';r.data=null;}
 }
 const pending=rows.filter(r=>r.data);
 const queries=[...new Set(pending.map(r=>r.data.lemma.replace(/\d+$/u,'').normalize('NFC')).filter(q=>q.length<=120&&latinWord.test(q)))];
 const analyses=new Map();
 if(core)for(let start=0;start<queries.length;start+=100){
  const batch=queries.slice(start,start+100);
  try{
   const result=await core.analyzeMany(batch,{language:'la',notation:'unicode',resolveDictionary:false});
   if(!Array.isArray(result)||result.length!==batch.length)throw Error('Invalid local analysis alignment');
   batch.forEach((q,i)=>{
    const a=result[i];
    if(a?.schema==='lexicon-core/1'&&a.language==='la'&&a.input===q&&a.status==='ok'&&Array.isArray(a.candidates))analyses.set(q,a.candidates);
   });
  }catch{/* unresolved review, no fallback to online or guessed identity */}
 }
 for(const r of pending){
  const q=r.data.lemma.replace(/\d+$/u,'').normalize('NFC'),choices=new Map();
  for(const c of analyses.get(q)??[]){
   if(c?.source!=='Collatinus'||c.lemmaStatus!=='engine-attested'||!text(c.lemma,500)||fold(c.lemma)!==fold(q)||!Array.isArray(c.readings)||!c.readings.length)continue;
   try{
    const target=pinnedCandidateIdentity(candidateKey(c));if(!target)continue;
    choices.set(target.targetId,{...target,headword:c.rawLemma??c.lemma,homograph:c.homograph??null,sourceGloss:c.gloss?.resolved?.language==='es'?c.gloss.short??null:null,
     evidence:'local-engine-candidate',requiresConfirmation:true});
   }catch{}
  }
  if(latinPhraseology)try{
   const found=latinPhraseology.lookup(r.data.lemma);
   for(const hit of found?.matches??[]){
    const e=hit.entry,target={language:'la',kind:e?.kind,targetId:e?.identity};
    if(!['phrase','name'].includes(target.kind)||!validLexicalParent(target)||!text(e.headword,500))continue;
    choices.set(target.targetId,{...target,headword:e.headword,sourceGloss:e.meaning??null,review:e.review??null,evidence:'local-phraseology-candidate',requiresConfirmation:true});
   }
  }catch{/* retain unresolved */}
  r.choices=[...choices.values()].sort((a,b)=>order(a.targetId,b.targetId));
  if(!r.choices.length)r.reason='no-verified-local-target-retained';
 }
 return {rows,issues};
}
export function selectScriniumMappings(review,selections=[]){
 assert(Array.isArray(selections)&&selections.length<=20000,'Invalid Scrinium review selections');
 const selected=new Map(),byKey=new Map(review.rows.map(r=>[JSON.stringify([r.source,r.key,r.rowHash]),r]));
 for(const s of selections){
  assert(object(s)&&Object.keys(s).length===5&&['source','key','rowHash','targetId','fields'].every(k=>Object.hasOwn(s,k)),'Exact Scrinium review selection required');
  const k=JSON.stringify([s.source,s.key,s.rowHash]),r=byKey.get(k);
  assert(r?.data&&!selected.has(k),'Legacy preference changed, duplicated or invalid');
  const target=r.choices.find(t=>t.targetId===s.targetId);
  assert(target,'Choose an original local candidate explicitly');
  assert(Array.isArray(s.fields)&&s.fields.length>0&&new Set(s.fields).size===s.fields.length&&s.fields.every(f=>r.data.allowedFields.includes(f)),'Only explicitly eligible correction fields may migrate');
  selected.set(k,{target,fields:[...s.fields].sort(order)});
 }
 return review.rows.map(r=>{
  const k=JSON.stringify([r.source,r.key,r.rowHash]),s=selected.get(k);
  return {...copy(r),selected:s?copy(s):null};
 });
}
