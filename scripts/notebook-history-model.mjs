// Reconstruct the active branch of an edition's append-only operation journal.
// The repository validates each row's schema before calling this function.
// An undo/redo must be an exact inverse/reapplication of its top operation,
// never a replacement snapshot supplied by the UI.
export function replayNotebookHistory(items, expected) {
  const fail=()=>{throw Error('El historial no corresponde al estado actual. No se aplica la recuperación.');};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const undo=[],redo=[],ids=new Set();
  let previous=null;
  for(const event of items){
    if(ids.has(event.id)||event.editionId!==expected.edition.id||
       !Number.isSafeInteger(event.sequence)||event.revisionBefore!==event.sequence-1||
       event.revisionAfter!==event.sequence||event.after?.id!==event.editionId||
       (event.before!==null&&event.before?.id!==event.editionId))fail();
    ids.add(event.id);
    if(previous){
      if(event.sequence!==previous.sequence+1||!same(event.before,previous.after))fail();
    }else if(!((event.sequence===1&&event.before===null)||(event.sequence===2&&event.before!==null)))fail();
    if(event.command==='undo'||event.command==='redo'){
      const from=event.command==='undo'?undo:redo,to=event.command==='undo'?redo:undo;
      const target=from.at(-1);
      const before=event.command==='undo'?target?.after:target?.before;
      const after=event.command==='undo'?target?.before:target?.after;
      if(!target||target.id!==event.targetId||!same(event.before,before)||!same(event.after,after))fail();
      // A reapplication is itself the latest application of the change.
      // Older readers regarded redo as an ordinary reversible operation;
      // targeting its event on a subsequent undo keeps their journals valid.
      from.pop();to.push(event.command==='redo'?event:target);
    }else{
      if(event.before!==null)undo.push(event);
      redo.length=0;
    }
    previous=event;
  }
  if(previous?(previous.sequence!==expected.revision||!same(previous.after,expected.edition)):expected.revision!==1)fail();
  return {undo,redo};
}
