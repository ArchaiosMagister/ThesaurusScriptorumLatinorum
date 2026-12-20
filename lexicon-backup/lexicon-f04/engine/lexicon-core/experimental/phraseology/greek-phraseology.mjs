// Conservative Greek pilot. Greek-specific orthography and pattern matching;
// shared selection, projection, formatting and batch morphology evidence.
import {isWordGap} from './recognizer.mjs';
import {createSelectionSession} from './selection.mjs';
import {projectVocabularyGroups} from './integration.mjs';
import {formatVocabularyEntry} from './vocabulary-format.mjs';
import {collectPhraseologyEvidence,PHRASEOLOGY_SCHEMA} from './lexicon-phraseology.mjs';
const copy=structuredClone;
const word=/^(?=\p{L})\p{Script=Greek}(?:(?=\p{L})\p{Script=Greek}|\p{M})*$/u;
const tokenWord=/^(?=\p{L})\p{Script=Greek}(?:(?=\p{L})\p{Script=Greek}|\p{M})*(?:['’ʼ᾽᾿])?$/u;
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const crosses=(t,r)=>t.start<r.end&&r.start<t.end;
export function foldGreek(s){return String(s??'').normalize('NFD').toLowerCase().replace(/\u0300/gu,'\u0301').replaceAll('ς','σ').replace(/['’ʼ᾽᾿]/gu,'’').normalize('NFC');}
export function tokenizeGreek(text){
  if(typeof text!=='string')throw TypeError('Greek text required');
  // Do not match a Greek substring inside a mixed-script token. Apostrophes
  // are preserved as part of elided words, never expanded or stripped.
  return [...text.matchAll(/[\p{L}\p{M}]+(?:['’ʼ᾽᾿])?/gu)].map((m,index)=>{
    const word=m[0];return {index,word,key:tokenWord.test(word)?foldGreek(word):null,start:m.index,end:m.index+word.length,abbreviation:false};
  });
}
function rangesFor(text,ranges=[]){
  if(!Array.isArray(ranges)||ranges.some(r=>!r||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.end<=r.start||r.end>text.length))throw TypeError('Invalid protected ranges');
  return copy(ranges);
}
function formatGreek(entry){
  if(!nonempty(entry?.headword))throw Error('Greek citation required');
  return formatVocabularyEntry({...entry,headwordRuns:[{text:entry.headword.trim(),italic:false}]});
}
const adapter={language:'grc',fold:foldGreek,tokenize:tokenizeGreek,formatVocabularyEntry:formatGreek};
const queryKey=s=>foldGreek(s.trim().replace(/\s+/gu,' '));
function keysFor(part){
  if(!nonempty(part))throw Error('Empty Greek pattern');
  const keys=part.trim().split(/\s+/u);
  if(keys.some(w=>!tokenWord.test(w)))throw Error('Invalid Greek pattern token');
  return keys.map(foldGreek);
}
function canonicalCandidate(analysis){
  if(analysis?.status!=='ok'||analysis.language!=='grc'||analysis.candidates?.length!==1)return null;
  const c=analysis.candidates[0];
  return c?.source==='Eulexis'&&c.lemmaStatus==='engine-attested'&&typeof c.sourceId==='string'&&c.sourceId.length>0&&nonempty(c.lemma)&&word.test(c.lemma.normalize('NFC'))&&Array.isArray(c.readings)&&c.readings.length?foldGreek(c.lemma):null;
}
export function createGreekPhraseology(data){
  if(data?.schema!=='lexicon-greek-phraseology/1'||data.language!=='grc'||!Array.isArray(data.entries)||!Array.isArray(data.sources))throw Error('Invalid Greek phraseology catalogue');
  const sourceIds=new Set(data.sources.map(s=>s.id)),catalogue=new Map(),index=new Map(),morphIndex=new Map(),lemmas=new Map();
  if(sourceIds.size!==data.sources.length)throw Error('Duplicate Greek source');
  function add(map,key,value){const a=map.get(key)??[];a.push(value);map.set(key,a);}
  for(const raw of data.entries){
    const e=copy(raw);
    if(!['phrase','name'].includes(e.kind)||typeof e.id!=='string'||!e.id.startsWith('grc:'+e.kind+':')||catalogue.has(e.id)||e.language!=='grc'||e.mode!=='suggest'||!nonempty(e.lemma)||!nonempty(e.meaning)||!Array.isArray(e.patterns)||!e.patterns.length)throw Error('Invalid Greek entry');
    e.identity=JSON.stringify([PHRASEOLOGY_SCHEMA,'grc',e.id]);e.headword=e.lemma;e.requiresConfirmation=true;
    catalogue.set(e.id,e);add(lemmas,queryKey(e.lemma),e);
    for(const pattern of e.patterns){
      if(!Array.isArray(pattern.parts)||![1,2].includes(pattern.parts.length)||!Array.isArray(pattern.evidence)||!pattern.evidence.length||pattern.evidence.some(x=>!sourceIds.has(x.source)||!nonempty(x.ref)))throw Error('Greek pattern lacks source evidence');
      const parts=pattern.parts.map(keysFor),n=parts.flat().length;
      if(n<2||n>12||parts.length===2&&(!Number.isInteger(pattern.maxGap)||pattern.maxGap<1||pattern.maxGap>12))throw Error('Invalid Greek pattern length');
      const requiredGap=pattern.requiredGap===undefined?null:pattern.requiredGap;
      if(requiredGap!==null&&(!Array.isArray(requiredGap)||parts.length!==2||requiredGap.length>pattern.maxGap||requiredGap.some(w=>typeof w!=='string'||!tokenWord.test(w))))throw Error('Invalid explicit Greek gap');
      add(index,parts[0][0],{e,parts,maxGap:pattern.maxGap??0,requiredGap:requiredGap?.map(foldGreek)??null});
    }
    if(e.morphRule){
      const rule=e.morphRule;
      if(!Array.isArray(rule.fixed)||!rule.fixed.length||rule.fixed.some(w=>!tokenWord.test(w))||!word.test(rule.lemma)||rule.position!=='after')throw Error('Invalid Greek morphology rule');
      const fixed=rule.fixed.map(foldGreek);add(morphIndex,fixed[0],{e,fixed,lemma:foldGreek(rule.lemma)});
    }
  }
  function detect(text,options={}){
    const tokens=tokenizeGreek(text),ranges=rangesFor(text,options.protectedRanges??[]),excluded=new Set(options.excludedOccurrences??[]),separated=options.separatedRanges??[],hits=new Map();
    const evidence=options.morphology??[];
    const morphByStart=new Map(evidence.map(x=>[x.start,x]));
    const adjacent=(a,b)=>tokens[a]&&tokens[b]&&b===a+1&&isWordGap(text.slice(tokens[a].end,tokens[b].start));
    function contiguous(start,keys){if(start+keys.length>tokens.length)return null;const indices=[];for(let j=0;j<keys.length;j++){const i=start+j;if(tokens[i].key!==keys[j]||j&&!adjacent(i-1,i))return null;indices.push(i);}return indices;}
    function addHit(e,indices,reason){
      const ms=indices.map(i=>tokens[i]),start=ms[0].start,end=ms.at(-1).end;
      // A protected intervening token blocks an automatic suggestion too.
      if(ranges.some(r=>start<r.end&&r.start<end)||ms.some(t=>separated.some(r=>crosses(t,r))))return;
      const occurrenceId=e.id+'@'+ms.map(t=>t.start+'-'+t.end).join(',');
      if(excluded.has(occurrenceId)||hits.has(occurrenceId))return;
      hits.set(occurrenceId,{id:e.id,identity:e.identity,occurrenceId,kind:e.kind,language:'grc',lemma:e.lemma,headword:e.headword,meaning:e.meaning,review:e.review,mode:'suggest',reason,start,end,exact:text.slice(start,end),members:ms.map(t=>({index:t.index,start:t.start,end:t.end,exact:t.word})),status:'proposed'});
    }
    const enabled=e=>e.kind==='name'?options.names!==false:options.phrases!==false;
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i];if(token.key===null)continue;
      for(const {e,parts,maxGap,requiredGap} of index.get(token.key)??[]){
        if(!enabled(e))continue;
        const first=contiguous(i,parts[0]);if(!first)continue;
        if(parts.length===1){addHit(e,first,'patrón griego documentado; comprobar contexto');continue;}
        const end=first.at(-1);
        for(let j=end+1;j<=end+1+maxGap&&j<tokens.length;j++){
          if(!adjacent(j-1,j)||tokens[j].key===null)break;
          if(requiredGap!==null&&(j-end-1!==requiredGap.length||!requiredGap.every((k,n)=>tokens[end+1+n]?.key===k)))continue;
          const second=contiguous(j,parts[1]);if(second)addHit(e,[...first,...second],requiredGap===null?'correlación discontinua; confirmar ambos miembros':'variante documentada con partícula intercalada; confirmar miembros');
        }
      }
      for(const {e,fixed,lemma} of morphIndex.get(token.key)??[]){
        if(!enabled(e))continue;const first=contiguous(i,fixed);if(!first)continue;
        const j=first.at(-1)+1,t=tokens[j];if(!t||!adjacent(j-1,j)||!word.test(t.word))continue;
        const ev=morphByStart.get(t.start);
        if(ev?.end!==t.end||ev.exact!==t.word||ev.analysis?.input!==t.word.normalize('NFC'))continue;
        if(canonicalCandidate(ev.analysis)===lemma)addHit(e,[...first,j],'variante verbal respaldada por Eulexis; comprobar colocación');
      }
    }
    const suggestions=[...hits.values()].sort((a,b)=>a.start-b.start||b.members.length-a.members.length||a.id.localeCompare(b.id));
    return {tokens,automatic:[],suggestions,unresolvedNames:[]};
  }
  const engine={detect};
  function lookup(query){
    if(!nonempty(query)||query.length>240)throw TypeError('Invalid Greek query');
    const q=query.trim(),matches=new Map();
    function add(e,via,h){const m=matches.get(e.id)??{entry:copy(e),via:[],occurrences:[]};if(!m.via.includes(via))m.via.push(via);if(h)m.occurrences.push(copy(h));matches.set(e.id,m);}
    if(catalogue.has(q))add(catalogue.get(q),'identity');
    else{for(const e of lemmas.get(queryKey(q))??[])add(e,'lemma');const r=detect(q);for(const h of r.suggestions)if(h.start===0&&h.end===q.length&&h.members.length===r.tokens.length)add(catalogue.get(h.id),'full-surface',h);}
    return {schema:PHRASEOLOGY_SCHEMA,language:'grc',query:q,matches:[...matches.values()],ambiguous:matches.size>1,requiresConfirmation:true};
  }
  async function openDocument({documentId,revision,text,core,protectedRanges=[]}={}){
    if(!nonempty(documentId)||!nonempty(revision)||typeof text!=='string')throw TypeError('Exact document identity and revision required');
    const ranges=rangesFor(text,protectedRanges),{evidence}=await collectPhraseologyEvidence(core,tokenizeGreek(text),ranges,{language:'grc',wordPattern:word});
    const session=createSelectionSession(engine,text,{automaticPolicy:'suggest-only',protectedRanges:ranges,morphology:evidence,languageAdapter:adapter});
    let closed=false;
    const alive=()=>{if(closed)throw Error('Closed phraseology document');};
    const call=fn=>(...args)=>{alive();return copy(fn(...args));};
    return Object.freeze({schema:PHRASEOLOGY_SCHEMA,language:'grc',documentId,revision,evidence(){alive();return copy(evidence);},
      detect:call(session.detect),contextAt:call(session.contextAt),plan:call(session.plan),
      vocabularyPlan:call(options=>projectVocabularyGroups(session.plan(options),formatGreek)),
      accept:call(session.accept),groupManual:call(session.groupManual),edit:call(session.edit),separate:call(session.separate),
      snapshot(){alive();return {schema:PHRASEOLOGY_SCHEMA,language:'grc',documentId,revision,state:session.snapshot()};},
      restore(saved){alive();if(saved?.schema!==PHRASEOLOGY_SCHEMA||saved.language!=='grc'||saved.documentId!==documentId||saved.revision!==revision)throw Error('Phraseology snapshot belongs to another document revision');return session.restore(copy(saved.state));},
      close(){closed=true;}
    });
  }
  return Object.freeze({schema:PHRASEOLOGY_SCHEMA,language:'grc',stats:{entries:catalogue.size,phrases:[...catalogue.values()].filter(e=>e.kind==='phrase').length,names:[...catalogue.values()].filter(e=>e.kind==='name').length},lookup,
    entry:id=>catalogue.has(id)?copy(catalogue.get(id)):null,
    detect:(text,options={})=>copy(detect(text,{phrases:options.phrases,names:options.names,protectedRanges:options.protectedRanges})),openDocument});
}
