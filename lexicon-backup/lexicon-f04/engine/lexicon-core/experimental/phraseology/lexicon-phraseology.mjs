// Isolated Latin pilot. Do not include in production packaging before qualification.
import {fold,tokenize,makeRecognizer} from './recognizer.mjs';
import {createSelectionSession} from './selection.mjs';
import {projectVocabularyGroups} from './integration.mjs';
import {reviewedLatinEngine} from './latin-context-review.mjs';

export const PHRASEOLOGY_SCHEMA='lexicon-phraseology/1';
const ORIGIN=Object.freeze({
  repository:'ArchaiosMagister/ThesaurusScriptorumLatinorum',
  revision:'68babcafd6c059ad890a699433407be003f96cea'
});
const copy=structuredClone;
const latinWord=/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u;
const queryKey=q=>fold(q).trim().replace(/\s+/gu,' ');
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const crosses=(t,r)=>t.start<r.end&&r.start<t.end;
function checkedRanges(text,ranges){
  if(!Array.isArray(ranges)||ranges.some(r=>!r||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.end<=r.start||r.end>text.length))
    throw TypeError('Invalid protected ranges');
  return copy(ranges);
}
function catalogEntries(data){return Array.isArray(data)?data:data?.entries;}
function record(entry){
  const kind=entry.id.split(':')[0];
  return {...copy(entry),kind,language:'la',identity:JSON.stringify([PHRASEOLOGY_SCHEMA,'la',entry.id]),
    headword:entry.headword??entry.components.map(c=>c.headword).join(' '),
    provenance:{...ORIGIN,source:copy(entry.source??null),sourceAttestationMissing:entry.source===undefined},
    requiresConfirmation:true};
}

// Preserve all original candidates and readings in the occurrence evidence.
// The inherited recognizer receives a narrow compatibility projection only.
// No selected/ambiguous flag supplied by an automatic engine is a teacher decision.
function projection(token,analysis){
  if(analysis?.status!=='ok'||!Array.isArray(analysis.candidates))return null;
  const cands=analysis.candidates.map((c,i)=>{
    const usable=c?.source==='Collatinus'&&c.lemmaStatus==='engine-attested'&&
      (typeof c.sourceId==='string'||typeof c.sourceId==='number')&&String(c.sourceId).trim()!==''&&
      nonempty(c.lemma)&&latinWord.test(c.lemma.normalize('NFC'))&&Array.isArray(c.readings)&&c.readings.length>0;
    return {lid:i,lemma:usable?c.lemma:null};
  });
  return {s:token.start,e:token.end,w:token.word,cands};
}
export async function collectPhraseologyEvidence(core,tokens,protectedRanges,{language='la',wordPattern=latinWord}={}){
  const active=tokens.filter(t=>!t.abbreviation&&!protectedRanges.some(r=>crosses(t,r))&&
    t.word.length<=120&&wordPattern.test(t.word.normalize('NFC')));
  const queries=[...new Set(active.map(t=>t.word.normalize('NFC')))];
  const found=new Map();
  if(core&&typeof core.analyzeMany!=='function')throw TypeError('Expected the Lexicon Core analyzeMany API');
  if(core)for(let start=0;start<queries.length;start+=500){
    const batch=queries.slice(start,start+500);
    try{
      const results=await core.analyzeMany(batch,{language,notation:'unicode',resolveDictionary:false});
      if(!Array.isArray(results)||results.length!==batch.length)throw Error('Invalid batch alignment');
      batch.forEach((q,i)=>{
        const a=results[i];
        if(!a||a.language!==language||a.input!==q||!['ok','not-found','unavailable'].includes(a.status)||
          !Array.isArray(a.candidates)||a.candidates.some(c=>!c||typeof c!=='object')){
          found.set(q,{status:'invalid-response',analysis:null});return;
        }
        found.set(q,{status:a.status,analysis:copy(a)});
      });
    }catch(error){for(const q of batch)found.set(q,{status:'unavailable',analysis:null,error:String(error?.message??error)});}
  }
  const eligible=new Set(active.map(t=>t.index));
  const evidence=tokens.map(t=>{
    const a=eligible.has(t.index)?found.get(t.word.normalize('NFC')):null;
    const status=a?.status??(protectedRanges.some(r=>crosses(t,r))?'protected':eligible.has(t.index)?'not-requested':'unsupported');
    return {start:t.start,end:t.end,exact:t.word,status,analysis:copy(a?.analysis??null),...(a?.error?{error:a.error}:{})};
  });
  return {evidence,morphology:language==='la'?tokens.map((t,i)=>projection(t,evidence[i].analysis)).filter(Boolean):[]};
}

export function createLatinPhraseology({phraseData,nameData}={}){
  const phrases=copy(phraseData),names=copy(nameData);
  const engine=reviewedLatinEngine(makeRecognizer(phrases,names));
  const catalogue=new Map([...catalogEntries(phrases),...catalogEntries(names)].map(e=>[e.id,record(e)]));
  const byLemma=new Map();
  for(const entry of catalogue.values()){
    const key=queryKey(entry.lemma),bucket=byLemma.get(key)??[];
    bucket.push(entry.id);byLemma.set(key,bucket);
  }
  function lookup(query){
    if(!nonempty(query)||query.length>240)throw TypeError('Invalid phraseology query');
    const q=query.trim(),matches=new Map();
    function add(id,via,occurrence){
      const entry=catalogue.get(id);
      if(!entry)return;
      const item=matches.get(id)??{entry:copy(entry),via:[],occurrences:[]};
      if(!item.via.includes(via))item.via.push(via);
      if(occurrence)item.occurrences.push(copy(occurrence));
      matches.set(id,item);
    }
    if(catalogue.has(q))add(q,'identity');
    else{
      for(const id of byLemma.get(queryKey(q))??[])add(id,'lemma');
      const r=engine.detect(q,{automaticPolicy:'suggest-only'});
      for(const h of r.suggestions)
        if(h.start===0&&h.end===q.length&&h.members.length===r.tokens.length&&!h.enclitics?.length)
          add(h.id,'full-surface',h);
    }
    return {schema:PHRASEOLOGY_SCHEMA,language:'la',query:q,matches:[...matches.values()],
      ambiguous:matches.size>1,requiresConfirmation:true};
  }
  async function openDocument({documentId,revision,text,core,protectedRanges=[]}={}){
    if(!nonempty(documentId)||!nonempty(revision)||typeof text!=='string')throw TypeError('Exact document identity and revision required');
    const ranges=checkedRanges(text,protectedRanges);
    const {evidence,morphology}=await collectPhraseologyEvidence(core,tokenize(text),ranges);
    const session=createSelectionSession(engine,text,{automaticPolicy:'suggest-only',protectedRanges:ranges,morphology});
    let closed=false;
    const alive=()=>{if(closed)throw Error('Closed phraseology document');};
    const call=fn=>(...args)=>{alive();return copy(fn(...args));};
    return Object.freeze({schema:PHRASEOLOGY_SCHEMA,language:'la',documentId,revision,
      evidence(){alive();return copy(evidence);},
      detect:call(session.detect),contextAt:call(session.contextAt),plan:call(session.plan),
      vocabularyPlan:call(options=>projectVocabularyGroups(session.plan(options))),
      accept:call(session.accept),groupManual:call(session.groupManual),edit:call(session.edit),separate:call(session.separate),
      snapshot(){alive();return {schema:PHRASEOLOGY_SCHEMA,language:'la',documentId,revision,state:session.snapshot()};},
      restore(saved){alive();if(saved?.schema!==PHRASEOLOGY_SCHEMA||saved.language!=='la'||saved.documentId!==documentId||saved.revision!==revision)
        throw Error('Phraseology snapshot belongs to another document revision');return session.restore(copy(saved.state));},
      close(){closed=true;}
    });
  }
  return Object.freeze({schema:PHRASEOLOGY_SCHEMA,language:'la',stats:copy(engine.stats),lookup,openDocument,
    entry(id){return catalogue.has(id)?copy(catalogue.get(id)):null;},
    detect(text,options={}){if(typeof text!=='string')throw TypeError('Latin text required');return copy(engine.detect(text,{
      phrases:options.phrases,names:options.names,protectedRanges:checkedRanges(text,options.protectedRanges??[]),automaticPolicy:'suggest-only'
    }));}
  });
}
