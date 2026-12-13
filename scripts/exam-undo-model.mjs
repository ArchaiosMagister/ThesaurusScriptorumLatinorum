// Session-only history of stable draft states. A is the root passage,
// including common questions; B, document layout and literature are disjoint.
export function createExamUndoHistory({maxSteps=24,maxChars=2*1024*1024}={}) {
  const scopes=['a','b','document','literature'];
  const documentKeys=new Set(['tipo','asig','trimestre','documento','fuente','tamano',
    'interlineado','interlineadoPuntos','espacioVocabularioPuntos','espacioPreguntas','hueco']);
  const excluded=new Set(['v','examinator','atlArchiveId','atlArchiveRevision','textoB','literatura',...documentKeys]);
  const scopeKeys=(exam,scope)=>Object.keys(exam).filter(key=>scope==='a'?!excluded.has(key):documentKeys.has(key)).sort();
  const stable=passage=>!passage || (typeof passage.texto==='string'&&
    passage.texto===(passage.textAnalyzed??'')&&passage.atlContextPending!==passage.texto);
  const scopeStable=(exam,scope)=>scope==='a'?stable(exam):scope==='b'?stable(exam.textoB):true;
  const snapshot=(exam,scope)=>JSON.stringify(scope==='b'?exam.textoB??null:
    scope==='literature'?exam.literatura??null:Object.fromEntries(scopeKeys(exam,scope).map(key=>[key,exam[key]])));
  let states=new Map();
  function resetScope(exam,scope) {
    const raw=scopeStable(exam,scope)?snapshot(exam,scope):undefined;
    states.set(scope,{baseline:raw!==undefined&&raw.length<=maxChars?raw:undefined,
      past:[],future:[],pending:!scopeStable(exam,scope),oversize:raw!==undefined&&raw.length>maxChars});
  }
  function reset(exam) { states=new Map();for(const scope of scopes)resetScope(exam,scope); }
  function observe(exam,{group=null,defer=[]}={}) {
    if(!states.size){reset(exam);return;}
    for(const scope of scopes){
      const state=states.get(scope);
      if(defer.includes(scope)||!scopeStable(exam,scope)){state.pending=true;continue;}
      const raw=snapshot(exam,scope);
      // A removed B with analysis still pending cannot be reconstructed
      // from its previous stable snapshot. Start a fresh boundary instead.
      if((scope==='b'&&raw==='null'&&state.pending)||raw.length>maxChars){
        resetScope(exam,scope);continue;
      }
      state.pending=false;
      if(state.baseline===undefined){
        state.baseline=raw;state.oversize=false;continue;
      }
      if(state.baseline===raw)continue;
      const previous=state.past.at(-1);
      const merge=group&&previous?.group&&group.id===previous.group.id&&
        group.at>=previous.group.at&&group.at-previous.group.at<=800&&state.future.length===0;
      const entry={before:merge?previous.before:state.baseline,after:raw,group};
      if(merge)state.past.pop();
      if(entry.before!==entry.after)state.past.push(entry);
      state.baseline=raw;state.future=[];
      let chars=state.past.reduce((sum,step)=>sum+step.before.length+step.after.length,0);
      while(state.past.length>maxSteps||chars>maxChars){
        const removed=state.past.shift();chars-=removed.before.length+removed.after.length;
      }
    }
  }
  function counts(scope) {
    const state=states.get(scope);
    return {undo:state?.past.length??0,redo:state?.future.length??0,pending:state?.pending??false,oversize:state?.oversize??false};
  }
  function prepare(exam,scope,direction) {
    if(!scopes.includes(scope)||!['undo','redo'].includes(direction))throw Error('Ámbito de edición inválido.');
    const state=states.get(scope);
    if(!state||state.pending||!scopeStable(exam,scope))return null;
    const stack=direction==='undo'?state.past:state.future,entry=stack.at(-1);
    if(!entry)return null;
    const expected=direction==='undo'?entry.after:entry.before;
    const target=direction==='undo'?entry.before:entry.after;
    if(state.baseline!==expected||snapshot(exam,scope)!==expected)throw Error('El ámbito de edición ha cambiado.');
    const next={...exam},value=JSON.parse(target);
    if(scope==='b'||scope==='literature'){
      const key=scope==='b'?'textoB':'literatura';
      if(value===null)delete next[key];else next[key]=value;
    }else{
      for(const key of scopeKeys(next,scope))delete next[key];
      Object.assign(next,value);
    }
    // A proposal cannot be carried across an unrelated concurrent edit.
    return {scope,direction,entry,state,expected,target,next,document:JSON.stringify(exam)};
  }
  function commit(exam,proposal) {
    const {scope,direction,entry,state,expected,target}=proposal;
    const from=direction==='undo'?state.past:state.future,to=direction==='undo'?state.future:state.past;
    if(states.get(scope)!==state||state.pending||state.baseline!==expected||from.at(-1)!==entry||
      snapshot(exam,scope)!==expected||JSON.stringify(exam)!==proposal.document)
      throw Error('El borrador cambió durante la operación.');
    from.pop();to.push({...entry,group:null});state.baseline=target;
    return proposal.next;
  }
  return {reset,resetScope,observe,counts,prepare,commit,scopeStable};
}
