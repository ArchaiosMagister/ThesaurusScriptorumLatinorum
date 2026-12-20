/** Explicit lexical decisions, anchored to an exact text revision. No workspace writes. */
import {formatVocabularyEntry as latinFormatVocabularyEntry} from './vocabulary-format.mjs';
import {vocabularyPlan,fold as latinFold,tokenize as latinTokenize,selectionAt,isWordGap} from './recognizer.mjs';
const overlap=(a,b)=>a.members.some(t=>b.members.some(u=>u.start===t.start&&u.end===t.end));
const membersKey=members=>members.map(t=>`${t.start}-${t.end}`).join(',');
const allHits=r=>[...r.automatic,...r.suggestions,...(r.unresolvedNames??[])];
const copy=structuredClone;
export function createSelectionSession(engine,latin,{protectedRanges=[],morphology,automaticPolicy='experimental',languageAdapter}={}){
  const {tokenize=latinTokenize,fold=latinFold,formatVocabularyEntry=latinFormatVocabularyEntry,language='la'}=languageAdapter??{};
  const registeredPrefix=kind=>(language==='grc'?'grc:':'')+kind+':';
  const languageFields=(kind,id)=>language==='grc'?{language:'grc',...(id.startsWith(registeredPrefix(kind))?{identity:JSON.stringify(['lexicon-phraseology/1','grc',id])}:{})}:{};
  if(typeof latin!=='string')throw Error('Texto no válido.');
  const tokens=tokenize(latin),byStart=new Map(tokens.map(t=>[t.start,t]));
  let accepted=[],excluded=new Set(),separatedRanges=[];
  const current=()=>engine.detect(latin,{protectedRanges,morphology,automaticPolicy,excludedOccurrences:[...excluded],separatedRanges});
  const full=()=>engine.detect(latin,{protectedRanges,morphology,automaticPolicy});
  function canonicalMembers(members,{atLeast=2,manual=false}={}){
    if(!Array.isArray(members)||members.length<atLeast)throw Error('Seleccione al menos dos términos.');
    let last;
    return members.map(m=>{
      const t=byStart.get(m?.start);
      if(!t||t.end!==m.end||t.word!==m.exact||language==='grc'&&t.key===null||last&&t.index<=last.index||protectedRanges.some(p=>t.start<p.end&&p.start<t.end))throw Error('Anclaje de agrupación inválido o protegido.');
      // Explicit discontinuities may skip words, never punctuation or sentence boundaries.
      if(manual&&last&&protectedRanges.some(p=>last.end<p.end&&p.start<t.start))throw Error('La selección manual no puede cruzar rangos protegidos.');
      if(manual&&last)for(let k=last.index;k<t.index;k++)if(!isWordGap(latin.slice(tokens[k].end,tokens[k+1].start)))throw Error('La selección manual no puede cruzar puntuación ni límites de párrafo.');
      last=t;return {index:t.index,start:t.start,end:t.end,exact:t.word};
    });
  }
  function manualFields(manual){
    if(typeof manual?.headword!=='string'||!manual.headword.trim()||typeof manual?.meaning!=='string'||!manual.meaning.trim())throw Error('Complete enunciado y traducción castellana.');
    return {headword:manual.headword.trim(),meaning:manual.meaning.trim()};
  }
  function manualHit({kind,members,headword,meaning}){
    if(!['phrase','name'].includes(kind))throw Error('Tipo de agrupación manual no válido.');
    const ms=canonicalMembers(members,{manual:true}),fields=manualFields({headword,meaning});
    const start=ms[0].start,end=ms.at(-1).end;
    return {kind,...languageFields(kind,'manual-'+kind),id:'manual-'+kind+':'+fold(fields.headword),occurrenceId:'manual-'+kind+'@'+membersKey(ms),lemma:fields.headword,...fields,start,end,exact:latin.slice(start,end),members:ms,status:'confirmed',mode:'manual',review:'manual',reason:'agrupación expresa del profesor',custom:true};
  }
  function ensureNoOverlap(hit,except){if(accepted.some(a=>a.occurrenceId!==except&&overlap(a,hit)))throw Error('Separe primero la agrupación confirmada que se solapa.');}
  function clearSeparated(hit){
    separatedRanges=separatedRanges.filter(r=>!hit.members.some(m=>m.start<r.end&&r.start<m.end));
    // Remove exclusions on reselected members so future detections do not carry a stale refusal.
    for(const id of [...excluded]){const parts=id.split('@').at(-1)?.split(',')??[];if(hit.members.some(m=>parts.includes(`${m.start}-${m.end}`)))excluded.delete(id);}
  }
  function plan(options={}){
    const result=current(),base=vocabularyPlan(result,options);
    const groups=[...accepted,...base.groups.filter(g=>!accepted.some(h=>overlap(h,g)))].sort((a,b)=>a.start-b.start);
    const grouped=new Set(groups.flatMap(g=>g.members.map(t=>t.index)));
    const selected=result.tokens.filter(t=>options.mode==='all'||(options.selectedOffsets??[]).some(x=>t.start<=x&&x<t.end));
    return copy({...base,groups,enclitics:groups.flatMap(h=>h.enclitics??[]),individuals:selected.filter(t=>!grouped.has(t.index)),suggestions:base.suggestions.filter(h=>!accepted.some(a=>overlap(a,h))),unresolvedNames:base.unresolvedNames.filter(h=>!accepted.some(a=>overlap(a,h)))});
  }
  function accept(occurrenceId,manual){
    const hit=allHits(current()).find(h=>h.occurrenceId===occurrenceId);
    if(!hit)throw Error('La ocurrencia ya no está disponible.');
    ensureNoOverlap(hit);
    let next;
    if(hit.status==='unresolved'){
      const fields=manualFields(manual);
      next={...hit,...fields,id:'manual-name:'+fold(fields.headword),lemma:fields.headword,status:'confirmed',mode:'manual',review:'manual'};
    }else next={...hit,...(manual?.headword!==undefined?{headword:manual.headword}:{}),...(manual?.meaning!==undefined?{meaning:manual.meaning}:{}),status:'confirmed',mode:'manual'};
    formatVocabularyEntry(next);accepted.push(next);return copy(next);
  }
  function groupManual(args){
    const hit=manualHit(args);ensureNoOverlap(hit);formatVocabularyEntry(hit);
    clearSeparated(hit);accepted.push(hit);return copy(hit);
  }
  function edit(occurrenceId,patch={}){
    const i=accepted.findIndex(h=>h.occurrenceId===occurrenceId);
    if(i<0)throw Error('Confirme primero la agrupación.');
    const old=accepted[i],fields=manualFields({headword:patch.headword??old.headword,meaning:patch.meaning??old.meaning});
    const next={...old,...fields};
    if(old.custom||old.id.startsWith('manual-')){next.id='manual-'+old.kind+':'+fold(fields.headword);next.lemma=fields.headword;}
    formatVocabularyEntry(next);accepted[i]=next;return copy(next);
  }
  function separate(occurrenceId){
    const hit=accepted.find(h=>h.occurrenceId===occurrenceId)??allHits(current()).find(h=>h.occurrenceId===occurrenceId);
    if(!hit)throw Error('La ocurrencia ya no está disponible.');
    ensureNoOverlap(hit,occurrenceId);
    // Persist token ranges, not just visible IDs: hidden shorter aliases must not resurrect.
    for(const h of allHits(full()))if(overlap(h,hit))excluded.add(h.occurrenceId);
    for(const m of hit.members)if(!separatedRanges.some(r=>r.start===m.start&&r.end===m.end))separatedRanges.push({start:m.start,end:m.end});
    excluded.add(occurrenceId);accepted=accepted.filter(h=>h.occurrenceId!==occurrenceId);
  }
  /** Menu state is based on the tapped occurrence, including confirmed decisions.
   * Opening the menu never reads a dictionary or calls a morphology service. */
  function contextAt(offset){
    const result=selectionAt(current(),offset);
    if(!result.token)return {...result,confirmed:null};
    const confirmed=accepted.find(a=>a.members.some(m=>m.index===result.token.index))??null;
    const free=h=>h&&!accepted.some(a=>overlap(a,h));
    return copy({...result,confirmed,automatic:free(result.automatic)?result.automatic:null,suggestions:result.suggestions.filter(free),unresolvedNames:result.unresolvedNames.filter(free)});
  }
  /** Explicit menu command. The UI chooses word vs group; never choose an ambiguous
   * group merely because its member was tapped. Returns worker-compatible arguments. */
  function gaffiotRequestAt({requested=false,offset,occurrenceId,candidatesByStart={}}={}){
    if(language!=='la')throw Error('Gaffiot is Latin-only; use the language-specific dictionary adapter.');
    if(requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');
    const context=contextAt(offset);
    if(!context.token)throw Error('Seleccione un término latino.');
    const token=context.token;
    let hit;
    if(occurrenceId!==undefined){
      hit=[context.confirmed,context.automatic,...context.suggestions,...context.unresolvedNames].find(h=>h?.occurrenceId===occurrenceId);
      if(!hit)throw Error('La agrupación no está disponible en esta aparición.');
    }
    const members=hit?.members??[{index:token.index,start:token.start,end:token.end,exact:token.word}];
    // Canonical registered lemmas only; never derive a lemma by stripping endings
    // from a manually formatted headword. The dictionary still searches the surface.
    const groupLemma=hit&&!hit.custom&&typeof hit.id==='string'&&!hit.id.startsWith('manual-')&&typeof hit.lemma==='string'&&/^\p{L}[\p{L}\p{M}]*(?:\s+\p{L}[\p{L}\p{M}]*)+$/u.test(hit.lemma.trim())?hit.lemma:undefined;
    return copy({requested:true,latin,members,candidatesByStart,...(groupLemma?{groupLemma}:{})});
  }
  function snapshot(){return copy({version:2,latin,accepted,excluded:[...excluded],separatedRanges});}
  function restore(state){
    if(![1,2].includes(state?.version)||state.latin!==latin||!Array.isArray(state.accepted)||!Array.isArray(state.excluded)||state.excluded.some(x=>typeof x!=='string'))throw Error('Estado léxico incompatible con esta revisión del texto.');
    const ranges=state.version===2?state.separatedRanges:[];
    if(!Array.isArray(ranges)||ranges.some(r=>!byStart.has(r?.start)||byStart.get(r.start).end!==r.end))throw Error('Anclaje de separación inválido.');
    const result=full(),validated=[];
    for(const h of state.accepted){
      const ms=canonicalMembers(h.members);
      let next;
      if(state.version===2&&h.custom===true)next=manualHit({...h,members:ms});
      else{
        const original=allHits(result).find(x=>x.occurrenceId===h.occurrenceId);
        if(!original&&state.version===2){
          // Confirmed teacher decisions survive repertory changes, but only on the exact text.
          const fields=manualFields(h),start=ms[0].start,end=ms.at(-1).end;
          const validIdentity=['phrase','name'].includes(h.kind)&&typeof h.id==='string'&&(
            h.id.startsWith(registeredPrefix(h.kind))&&h.occurrenceId===h.id+'@'+membersKey(ms)||
            h.kind==='name'&&h.id==='manual-name:'+fold(fields.headword)&&h.occurrenceId==='unresolved-name@'+membersKey(ms));
          if(!validIdentity||h.exact!==latin.slice(start,end)||typeof h.lemma!=='string'||!h.lemma.trim())throw Error('Anclaje de agrupación inválido.');
          canonicalMembers(ms,{manual:true});
          const enclitics=h.enclitics??[];
          if(!Array.isArray(enclitics)||language==='grc'&&enclitics.length||enclitics.length>1||enclitics.some(e=>!ms.some(m=>e.start>m.start&&e.end===m.end&&latin.slice(e.start,e.end)===e.exact&&['-que','-ve','-ne'].includes(e.lemma)&&e.lemma===(fold(e.exact)==='ue'?'-ve':'-'+fold(e.exact)))))throw Error('Enclítica restaurada no válida.');
          next={id:h.id,...languageFields(h.kind,h.id),occurrenceId:h.occurrenceId,kind:h.kind,lemma:h.lemma,...fields,start,end,exact:h.exact,members:ms,status:'confirmed',mode:'manual',review:'manual',reason:'decisión confirmada conservada; repertorio cambiado',detached:true,...(enclitics.length?{enclitics:copy(enclitics)}:{})};
        }else{
          if(!original||h.kind!==original.kind||membersKey(ms)!==membersKey(original.members)||h.exact!==original.exact)throw Error('Anclaje de agrupación inválido.');
          next={...original,headword:h.headword,meaning:h.meaning,status:'confirmed',mode:'manual'};
          if(original.status==='unresolved'){const fields=manualFields(h);next={...next,...fields,id:'manual-name:'+fold(fields.headword),lemma:fields.headword,review:'manual'};}
        }
      }
      if(next.occurrenceId!==h.occurrenceId||next.exact!==h.exact||validated.some(a=>overlap(a,next))||state.excluded.includes(next.occurrenceId)||ranges.some(r=>next.members.some(m=>m.start===r.start&&m.end===r.end)))throw Error('Anclaje de agrupación inválido.');
      formatVocabularyEntry(next);validated.push(next);
    }
    accepted=validated;excluded=new Set(state.excluded);separatedRanges=copy(ranges);return snapshot();
  }
  return {detect:current,plan,accept,groupManual,edit,separate,contextAt,gaffiotRequestAt,snapshot,restore};
}
