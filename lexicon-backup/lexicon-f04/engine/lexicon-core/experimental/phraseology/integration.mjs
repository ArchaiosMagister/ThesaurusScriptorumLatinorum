/** Renderer-neutral bridge for a single immutable text revision. No repository,
 * UI framework, workspace writes, service calls on open, or dictionary downloads. */
import {createSelectionSession} from './selection.mjs';
import {formatVocabularyEntry} from './vocabulary-format.mjs';
import {tokenize} from './recognizer.mjs';
const copy=structuredClone;
let controllerSerial=0;
function stale(message){const error=Error(message);error.name='StaleLexicalRequestError';error.code='STALE_LEXICAL_REQUEST';return error;}

/** Separate identity (preference), rendered variant (row), and occurrence (selection).
 * Keep the old single-word vocabulary pipeline untouched. Do not deduplicate across
 * editorial spellings or different teacher-supplied translations. */
export function projectVocabularyGroups(plan,formatter=formatVocabularyEntry){
  const rows=new Map();
  for(const hit of plan.groups){
    if(!['phrase','name'].includes(hit.kind)||typeof hit.id!=='string'||typeof hit.occurrenceId!=='string')throw Error('Agrupación léxica inválida.');
    const formatted=formatter(hit);
    const variantKey=JSON.stringify([hit.id,hit.headword,hit.meaning]);
    const row=rows.get(variantKey)??{entryId:hit.id,variantKey,kind:hit.kind,...(hit.language?{language:hit.language}:{}),...(hit.identity?{identity:hit.identity}:{}),headword:hit.headword,meaning:hit.meaning,...formatted,occurrences:[]};
    row.occurrences.push({occurrenceId:hit.occurrenceId,start:hit.start,end:hit.end,exact:hit.exact,members:copy(hit.members),status:hit.status??'proposed',enclitics:copy(hit.enclitics??[])});
    rows.set(variantKey,row);
  }
  return {groups:[...rows.values()],individuals:copy(plan.individuals),enclitics:copy(plan.enclitics??[]),suggestions:copy(plan.suggestions??[]),unresolvedNames:copy(plan.unresolvedNames??[])};
}

/** One controller per document revision, disposed when the user changes texts.
 * Menus and consultations carry local tokens; late answers cannot replace results
 * in a newer menu, nor be committed to a changed selection. No automatic writing. */
export function createLexicalDocument({engine,documentId,latin,automaticPolicy='suggest-only',protectedRanges=[],morphology,dictionary,resolve}={}){
  if(typeof documentId!=='string'||!documentId.trim())throw Error('Identidad del documento no válida.');
  const session=createSelectionSession(engine,latin,{automaticPolicy,protectedRanges:copy(protectedRanges),morphology:copy(morphology)});
  const instance=++controllerSerial;
  let menu=null,serial=0,requestSerial=0,disposed=false;
  function alive(){if(disposed)throw stale('El documento léxico ya está cerrado.');}
  function invalidate(){menu=null;requestSerial++;}
  function openContext(offset){
    alive();invalidate();const context=session.contextAt(offset);
    if(context.token)menu={id:`${instance}:${++serial}`,offset};
    return {documentId,menuId:menu?.id??null,...context};
  }
  function checkMenu(menuId){alive();if(!menu||menu.id!==menuId)throw stale('El menú léxico ya no corresponde a la selección actual.');}
  async function consult({requested=false,menuId,occurrenceId,candidatesByStart={}}={}){
    if(requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');
    checkMenu(menuId);
    if(typeof dictionary?.consultAt!=='function')throw Error('El Gaffiot no está disponible.');
    const args=session.gaffiotRequestAt({requested:true,offset:menu.offset,occurrenceId,candidatesByStart});
    if(!args.candidatesByStart||typeof args.candidatesByStart!=='object'||Array.isArray(args.candidatesByStart))throw Error('Candidatos morfológicos inválidos.');
    const starts=new Set(args.members.map(m=>String(m.start)));
    // The host may have candidates for the whole text, but only selected, exact
    // member anchors may travel to the worker.
    args.candidatesByStart=Object.fromEntries(Object.entries(args.candidatesByStart).filter(([start])=>starts.has(start)));
    const requestId=++requestSerial;
    function stillCurrent(){checkMenu(menuId);if(requestSerial!==requestId)throw stale('La consulta ha sido sustituida por otra más reciente.');}
    const unavailable=[];
    // Collatinus remains an injected adapter and is called only here, for the
    // exact selected members. The worker receives data, not a function.
    if(resolve)for(const member of args.members){
      if(tokenize(member.exact)[0]?.abbreviation||Object.hasOwn(args.candidatesByStart,member.start))continue;
      let readings;
      try{readings=await resolve({documentId,latin,member:copy(member)});}catch{unavailable.push(member.start);readings=[];}
      stillCurrent();
      if(!Array.isArray(readings))throw Error('El adaptador morfológico no devolvió candidatos.');
      args.candidatesByStart[member.start]=copy(readings);
    }
    stillCurrent();
    let result;
    try{result=await dictionary.consultAt(args);}catch(error){stillCurrent();throw error;}
    stillCurrent();
    // Return a read-only-result envelope for the UI, never a vocabulary gloss.
    return {documentId,menuId,requestId,occurrenceId:occurrenceId??null,members:copy(args.members),morphologyUnavailableAt:unavailable,result};
  }
  function change(fn){return (...args)=>{alive();const result=fn(...args);invalidate();return result;};}
  return {
    openContext,closeContext(){alive();invalidate();},consult,
    detect(){alive();return session.detect();},
    plan(options){alive();return projectVocabularyGroups(session.plan(options));},
    accept:change(session.accept),groupManual:change(session.groupManual),edit:change(session.edit),separate:change(session.separate),
    snapshot(){alive();return {version:1,documentId,state:session.snapshot()};},
    restore:change(saved=>{if(saved?.version!==1||saved.documentId!==documentId)throw Error('Copia de otro documento.');return session.restore(saved.state);}),
    dispose(){disposed=true;invalidate();}
  };
}
