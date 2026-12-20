// The preview and Word/PDF consumers receive identical, already confirmed runs.
// No new consultation, format migration, lexical selection or persistence.
import {captureScope,textHash,formatProfile,HOSTS,T29_POLICY_SHA256} from './host-adapter.mjs';
import {renderEntry} from '../engine/citation.mjs';
import {pinnedCandidateIdentity} from '../engine/lexicon-core/experimental/corrections/migration-identities.mjs';
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const anchor=(s,x)=>x&&Number.isInteger(x.start)&&Number.isInteger(x.end)&&x.start>=0&&x.end>x.start&&x.end<=s.text.length&&s.text.slice(x.start,x.end)===x.exact&&!s.protectedRanges.some(r=>overlap(r,x));
export async function projectConfirmedGlossary({host,scope,rows,requestedSpans=[],allowPending=false,confirmed=false}={}){
 const s=captureScope(scope);require(Object.hasOwn(HOSTS,host)&&Array.isArray(rows)&&Array.isArray(requestedSpans)&&typeof allowPending==='boolean','Contrato de proyección inválido');
 const digest=await textHash(s.text),seen=new Set(),covered=[],rendered=[];
 for(const row of rows){
  require(row?.schema==='lexicon-document-gloss/1'&&row.policySHA256===T29_POLICY_SHA256&&row.host===host&&row.documentId===s.documentId&&row.fieldId===s.fieldId&&row.revision===s.revision&&row.textHash===digest&&same(row.formatProfile,formatProfile(s))&&row.language===s.language&&row.locale===s.locale&&row.decision==='teacher-confirmed-document'&&row.certified===false,'Glosa de otra revisión, editor o idioma');
  require(['word','phrase','name'].includes(row.kind)&&row.span&&s.text.slice(row.span.start,row.span.end)===row.span.exact,'Anclaje de glosa inválido');
  const spans=row.kind==='word'?[row.span]:row.members;
  require(Array.isArray(spans)&&spans.length>=(row.kind==='word'?1:2)&&spans.every((x,i)=>anchor(s,x)&&(!i||spans[i-1].end<=x.start))&&spans[0].start===row.span.start&&spans.at(-1).end===row.span.end,'Miembros de glosa inválidos');
  if(row.kind==='word')require(pinnedCandidateIdentity(row.candidateKey)?.language===s.language,'Identidad morfológica no válida');
  else require(row.source?.kind==='phrase-confirmed'&&typeof row.source.occurrenceId==='string'&&!s.protectedRanges.some(r=>overlap(r,row.span)),'Agrupación inválida o protegida');
  for(const x of spans){const id=`${x.start}:${x.end}`;require(!seen.has(id)&&!covered.some(a=>overlap(a,x)),'Glosas solapadas o duplicadas');seen.add(id);covered.push(x);}
  const result=renderEntry({language:s.language,kind:row.kind,entry:row.entry,meaning:row.meaning});
  require(row.text===result.text&&same(row.runs,result.runs),'La representación guardada de la glosa no coincide');
  rendered.push({start:row.span.start,end:row.span.end,kind:row.kind,text:result.text,runs:result.runs,source:structuredClone(row.source)});
 }
 const pending=[],requested=new Set();for(const x of requestedSpans){require(anchor(s,x),'Término de exportación inválido');const id=`${x.start}:${x.end}`;require(!requested.has(id),'Término de exportación repetido');requested.add(id);if(!seen.has(id))pending.push(structuredClone(x));}
 // Do not turn old, manual host rows into lexical records automatically. They
 // continue through the existing host renderer as separate, untouched data.
 const ready=pending.length===0||allowPending&&confirmed===true;
 return {schema:'lexicon-glossary-projection/1',status:ready?'ready':'pending-review',rows:rendered.sort((a,b)=>a.start-b.start),pending,ready,omissionExplicit:pending.length>0&&ready,certified:false};
}
