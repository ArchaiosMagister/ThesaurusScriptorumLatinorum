/** Offline adapter for the Collatinus contracts inspected at main 010dbee.
 * No DOM handlers, Collatinus worker, network, persistence or writes. The host
 * owns the existing reading card and supplies the full existing analysis. */
import {tokenize} from './recognizer.mjs';
import {createLexicalDocument} from './integration.mjs';
import {formatMeaning} from './vocabulary-format.mjs';
const copy=structuredClone;
// Only editorial equivalences that can occur when the preview is rendered.
// Preserve case, punctuation, paragraph boundaries and every word in order.
const editorialKey=s=>s.normalize('NFC').replaceAll('æ','ae').replaceAll('Æ','Ae')
  .replaceAll('œ','oe').replaceAll('Œ','Oe').replace(/\r\n/gu,'\n')
  .replace(/[^\S\r\n\u2028\u2029]+/gu,' ');
function sameText(a,b){return typeof a==='string'&&typeof b==='string'&&editorialKey(a)===editorialKey(b);}
export const editorialProtectedRanges=latin=>[...latin.matchAll(/\[[^\]]*\]/gu)].map(m=>({start:m.index,end:m.index+m[0].length}));
const anchor=t=>({start:t.start,end:t.end,exact:t.word});
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const stale=()=>Object.assign(Error('La ficha de lectura ya no corresponde al texto activo.'),{name:'StaleLexicalRequestError',code:'STALE_LEXICAL_REQUEST'});
/** Align the entire paragraph, never look for a word by its spelling alone.
 * Offset units are UTF-16 (DOM and Collatinus); the abbreviation's trailing
 * dot is part of the lexical token but not of the current reader's hit. */
function alignment(latin,rendered){
  if(!sameText(latin,rendered))throw Error('Texto mostrado y original no equivalentes; no reasignar anclajes.');
  const original=tokenize(latin),other=tokenize(rendered);
  if(original.length!==other.length||original.some((t,i)=>editorialKey(t.word)!==editorialKey(other[i].word)))throw Error('Tokenización no equivalente.');
  return original.map((source,i)=>({source,other:other[i]}));
}
function exactHit(t,start,end,word){
  return t.start===start&&(t.end===end&&t.word===word||t.abbreviation&&t.end===end+1&&t.word===word+'.');
}
export function mapPreviewHit(latin,{previewLatin=latin,start,end,word}={},previewSource=latin){
  if(typeof previewLatin!=='string'||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||typeof word!=='string'||previewLatin.slice(start,end)!==word)throw Error('Pulsación de la vista previa no válida.');
  if(previewSource!==latin && previewSource!==latin.replace(/\s*\n\s*/gu,' '))
    throw Error('Transformación de vista previa no reconocida.');
  const pairs=alignment(previewSource,previewLatin);
  const index=pairs.findIndex(({other})=>exactHit(other,start,end,word));
  if(previewSource!==latin){
    const original=tokenize(latin);
    if(original.length!==pairs.length||original.some((token,i)=>token.word!==pairs[i].source.word))
      throw Error('La vista previa cambió la tokenización.');
    if(index>=0)return anchor(original[index]);
  }
  const pair=pairs[index];
  if(!pair)throw Error('La pulsación no corresponde a un término completo.');
  return anchor(pair.source);
}
/** Collatinus has .w/.s/.e/.sel/.cands; cands retain .lid, .lemma, .im,
 * .pos, .morphos and .trad. Do not equate selected statistical readings with
 * teacher-confirmed readings. The host can mark manualReading on exact tokens.
 * Missing, partial, duplicated or changed ranges are not silently aligned. */
export function adaptCollatinus({latin,analysisLatin=latin,tokens=[],groupIndexContract='unknown'}={}){
  if(!Array.isArray(tokens)||!['unknown','token-index'].includes(groupIndexContract))throw Error('Análisis Collatinus no válido.');
  const pairs=alignment(latin,analysisLatin),byStart=new Map(pairs.map(p=>[p.other.start,p]));
  const records=[],unmapped=[],duplicates=new Set(),mapped=new Map();
  for(const [rawIndex,raw] of tokens.entries()){
    const pair=byStart.get(raw?.s);
    if(!pair||!Number.isSafeInteger(raw.e)||!exactHit(pair.other,raw.s,raw.e,raw.w)||analysisLatin.slice(raw.s,raw.e)!==raw.w){unmapped.push(copy(raw));continue;}
    const start=pair.source.start;
    if(mapped.has(start)){duplicates.add(start);unmapped.push(copy(raw));continue;}
    mapped.set(start,{raw,pair,rawIndex});
  }
  for(const [start,{raw,pair,rawIndex}] of mapped){
    if(duplicates.has(start)){unmapped.push(copy(raw));continue;}
    const t=pair.source;
    // Preserve all valid candidate objects and all their morphologies; reject
    // malformed candidate lists rather than present an apparently complete analysis.
    if(raw.cands!=null&&(!Array.isArray(raw.cands)||raw.cands.some(c=>!c||typeof c.lemma!=='string'||!c.lemma.trim()||!Number.isSafeInteger(c.lid)||!Array.isArray(c.morphos)||c.morphos.some(m=>typeof m!=='string')))){unmapped.push(copy(raw));continue;}
    const candidates=copy(raw.cands??[]);
    const selected=raw.sel&&candidates.find(c=>c.lid===raw.sel.lid&&c.morphos.includes(raw.sel.morpho));
    if(raw.sel&&!selected){unmapped.push(copy(raw));continue;}
    const sel=selected?copy(raw.sel):null;
    const manualReading=Boolean(sel&&raw.manualReading===true);
    const {w,s,e,cands:ignored,sel:ignoredSel,manualReading:ignoredManual,...extra}=copy(raw);
    const normalized={...extra,w:t.word,s:t.start,e:t.end,cands:candidates,sel,manualReading};
    records.push({anchor:anchor(t),token:normalized,raw:copy(raw),rawIndex,abbreviation:t.abbreviation});
  }
  records.sort((a,b)=>a.anchor.start-b.anchor.start);
  const candidatesByStart=Object.fromEntries(records.filter(r=>!r.abbreviation).map(({anchor,token})=>[anchor.start,token.cands.map(c=>({...c,selected:c.lid===token.sel?.lid,selectedMorphology:c.lid===token.sel?.lid?token.sel.morpho:null,manualReading:token.manualReading&&c.lid===token.sel?.lid}))]));
  const anchoredStarts=new Set(records.map(r=>r.anchor.start));
  const missing=pairs.filter(p=>!anchoredStarts.has(p.source.start)).map(p=>anchor(p.source));
  return {latin,analysisLatin,groupIndexContract,records,morphology:records.map(r=>copy(r.token)),candidatesByStart,unmapped,missing};
}
/** Namespaced keys for the NEW lexical table. Legacy keys remain in their
 * existing namespace and retain their historical normalisation. Never pass a
 * group into the current first-word vocabularyKey/lemma/lid lookup. */
export function lexicalPreferenceKey(row){
  if(!['phrase','name'].includes(row?.kind)||typeof row.entryId!=='string'||!row.entryId.trim())throw Error('Identidad pluriverbal no válida.');
  return JSON.stringify(['scrinium-lexical',row.kind,row.entryId]);
}
/** Calculate presentation coverage only, not a destructive update. Keep a lid
 * if ANY independent occurrence remains, or if mapping/group/enclitic status
 * is uncertain. Only confirmed groups mask legacy automatic components. */
export function planCollatinusCoverage(analysis,plan){
  if(!Array.isArray(plan?.groups)||!Array.isArray(analysis?.records)||!Array.isArray(analysis?.unmapped))throw Error('Plan de vocabulario no válido.');
  const covered=new Map();
  for(const row of plan.groups){
    lexicalPreferenceKey(row);
    for(const occurrence of row.occurrences??[]){
      if(occurrence.status!=='confirmed')continue;
      for(const m of occurrence.members??[]){
        if(analysis.latin.slice(m.start,m.end)!==m.exact)throw Error('Plan de otra revisión del texto.');
        if((occurrence.enclitics??[]).some(e=>overlap(e,m)))continue;
        if(covered.has(m.start))throw Error('Agrupaciones confirmadas solapadas.');
        covered.set(m.start,m);
      }
    }
  }
  // Preserve every annotated compound and its referenced token positions.
  // If group metadata does not use valid positions, suppression is unsafe.
  const compoundIndices=new Set();let unknownCompound=false;
  const rawCount=analysis.records.length+analysis.unmapped.length;
  for(const r of analysis.records){
    if(r.token.group==null)continue;
    if(!Array.isArray(r.token.group)){unknownCompound=true;continue;}
    if(!r.token.group.length)continue;
    if(analysis.groupIndexContract!=='token-index')unknownCompound=true;
    compoundIndices.add(r.rawIndex);
    for(const i of r.token.group){
      if(!Number.isSafeInteger(i)||i<0||i>=rawCount)unknownCompound=true;
      else compoundIndices.add(i);
    }
  }
  const lids=new Map();
  const add=(lid,item)=>{if(!Number.isSafeInteger(lid))return;const list=lids.get(lid)??[];list.push(item);lids.set(lid,list);};
  for(const r of analysis.records){
    const {token,anchor}=r;const member=covered.get(anchor.start);
    const exact=member&&member.end===anchor.end&&member.exact===anchor.exact;
    const compound=compoundIndices.has(r.rawIndex);
    const masked=Boolean(exact&&!compound);
    add(token.sel?.lid,{anchor:copy(anchor),covered:masked,reason:compound?'collatinus-compound':exact?'confirmed-group':'independent'});
    // An alternative at an independent occurrence may be a teacher's old
    // reading: never hide an existing row on the strength of the new selection.
    if(!masked)for(const c of token.cands)if(c.lid!==token.sel?.lid)add(c.lid,{anchor:copy(anchor),covered:false,reason:'independent-alternative'});
  }
  for(const raw of analysis.unmapped)add(raw?.sel?.lid,{anchor:null,covered:false,reason:'unmapped'});
  // No complete analysis => no suppression. Abbreviations and bracketed
  // editorial material are handled by the host; we never guess an absent lid.
  const complete=analysis.missing.length===0&&analysis.unmapped.length===0&&!unknownCompound;
  const entries=[...lids].map(([lid,occurrences])=>({lid,occurrences,coveredOnly:complete&&occurrences.every(o=>o.covered)}));
  return {entries,coveredOnlyLids:entries.filter(e=>e.coveredOnly).map(e=>e.lid),complete};
}
/** Filter for rendering only. Protected legacy entries and unknown identities
 * remain visible; preserve all source rows and flags (especially manual edits).
 * Host supplies explicit lid mapping in the notebook; no first-word guess. */
export function projectLegacyVisibility(rows,coverage,{lidOf,isProtected}={}){
  if(!Array.isArray(rows)||typeof lidOf!=='function'||typeof isProtected!=='function')throw Error('Se requieren los adaptadores de identidad y protección del vocabulario existente.');
  const hidden=new Set(coverage.coveredOnlyLids);
  return rows.map(row=>({row,hiddenByGroup:!isProtected(row)&&hidden.has(lidOf(row))}));
}
export const examLegacyProtected=v=>Boolean(v.manual||v.customWord||v.eHead||v.eTrad||v.eNote||v.preferred||v.locked||v.explicitSelection);
export const notebookLegacyProtected=v=>Boolean(v.origin!=='generated'||v.locked||!v.collatinusSource||v.reviewState!=='needs-review'||v.provenance||v.explicitSelection||v.preferred);
/** Explicit new unit kind only; old rows delegate unchanged to the original
 * renderer. A split gloss is a presentation preference, not a Latin word count. */
export function formatIntegratedGloss({meaning,kind,glossesSeparated=false},legacyFormatter){
  if(kind===undefined){if(typeof legacyFormatter!=='function')throw Error('Falta el formateador anterior.');return legacyFormatter(meaning,glossesSeparated);}
  if(meaning==null||typeof meaning==='string'&&!meaning.trim())return null;
  if(glossesSeparated&&typeof meaning==='string'&&meaning.includes('|')){
    const pieces=meaning.split('|').map(s=>s.trim()).filter(Boolean);
    return pieces.length?pieces.map(s=>formatMeaning(s,kind)).join(' '):null;
  }
  return formatMeaning(meaning,kind);
}
/** Bind to the existing card lifecycle; no new event listeners. Open only
 * after the host has the current analysis, or with [] if it failed. A second
 * opening (including re-render) closes the previous consultation. */
export function createReadingCardBridge({engine,documentId,latin,dictionary,protectedRanges=[],current=()=>true,saved}={}){
  let doc,analysis,menu,disposed=false,snapshot=saved?copy(saved):null;
  function alive(){if(disposed||!current())throw stale();}
  function close(){if(doc){snapshot=doc.snapshot();doc.dispose();doc=null;}menu=null;analysis=null;}
  function open(hit,{analysisLatin=latin,tokens=[],groupIndexContract='unknown',previewSource=latin}={}){
    alive();close();
    const mapped=mapPreviewHit(latin,hit,previewSource);
    analysis=adaptCollatinus({latin,analysisLatin,tokens,groupIndexContract});
    const next=createLexicalDocument({engine,documentId,latin,dictionary,protectedRanges:[...editorialProtectedRanges(latin),...protectedRanges],morphology:analysis.morphology});
    try{if(snapshot)next.restore(snapshot);menu=next.openContext(mapped.start);doc=next;}catch(e){next.dispose();analysis=null;throw e;}
    return {...menu,anchor:mapped,analysisIncomplete:analysis.missing.length>0||analysis.unmapped.length>0};
  }
  function check(menuId){alive();if(!menu||menu.menuId!==menuId||!doc)throw stale();}
  function allowed(occurrenceId){return [menu.confirmed,menu.automatic,...menu.suggestions,...menu.unresolvedNames].some(h=>h?.occurrenceId===occurrenceId);}
  function change(menuId,occurrenceId,fn){check(menuId);if(!allowed(occurrenceId))throw Error('Agrupación ajena a la ficha actual.');const result=fn();snapshot=doc.snapshot();menu=null;return result;}
  return {open,close,dispose(){close();disposed=true;},
    async consult({requested=false,menuId,occurrenceId}={}){
      if(requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');check(menuId);
      const a=analysis;let result;
      try{result=await doc.consult({requested:true,menuId,occurrenceId,candidatesByStart:a.candidatesByStart});}
      catch(error){check(menuId);throw error;}
      check(menuId);
      const missing=new Set(a.missing.map(t=>t.start));
      return {...result,morphologyUnavailableAt:result.members.filter(m=>missing.has(m.start)).map(m=>m.start)};
    },
    accept({menuId,occurrenceId,manual}){return change(menuId,occurrenceId,()=>doc.accept(occurrenceId,manual));},
    groupManual({menuId,patch:{start,end,meaning}}){
      check(menuId);
      const members=tokenize(latin).filter(t=>t.start>=start&&t.end<=end);
      if(members.length<2||members[0].start!==start||members.at(-1).end!==end)
        throw Error('Seleccione una expresión completa.');
      const result=doc.groupManual({kind:'phrase',members:members.map(anchor),
        headword:latin.slice(start,end),meaning});
      snapshot=doc.snapshot();menu=null;return result;
    },
    separate({menuId,occurrenceId}){return change(menuId,occurrenceId,()=>doc.separate(occurrenceId));},
    edit({menuId,occurrenceId,patch}){return change(menuId,occurrenceId,()=>doc.edit(occurrenceId,patch));},
    plan(options={}){alive();if(!doc)throw stale();return doc.plan(options);},
    coverage(){alive();if(!doc)throw stale();return planCollatinusCoverage(analysis,doc.plan({mode:'all'}));},
    snapshot(){alive();return copy(doc?.snapshot()??snapshot);}
  };
}

/** Recompute the overlay after a legacy vocabulary refresh, including when no
 * reading card is open. The saved snapshot is revision-specific. Do not mix
 * the groups into the array regenerated by lid; the host renders the two
 * projections together. The original arrays and snapshot remain unchanged. */
export function projectIntegratedVocabulary({engine,documentId,latin,analysisLatin=latin,tokens=[],groupIndexContract='unknown',saved,rows=[],lidOf,isProtected,protectedRanges=[],mode='choose',selectedOffsets=[]}={}){
  const analysis=adaptCollatinus({latin,analysisLatin,tokens,groupIndexContract});
  const doc=createLexicalDocument({engine,documentId,latin,morphology:analysis.morphology,protectedRanges:[...editorialProtectedRanges(latin),...protectedRanges]});
  try{
    if(saved)doc.restore(saved);
    const plan=doc.plan({mode,selectedOffsets});
    const coverage=planCollatinusCoverage(analysis,doc.plan({mode:'all'}));
    const legacy=projectLegacyVisibility(rows,coverage,{lidOf,isProtected});
    return {plan,coverage,legacy,snapshot:doc.snapshot()};
  }finally{doc.dispose();}
}
