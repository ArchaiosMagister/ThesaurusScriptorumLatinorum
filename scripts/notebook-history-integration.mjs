import { requiredPatch } from './required-patch.mjs';
import { replayNotebookHistory } from './notebook-history-model.mjs';

export function integrateNotebookHistoryRepository(source){
  const fix=(a,b)=>{source=requiredPatch(source,a,()=>b,'Historial reversible de Cuadernos: '+String(a).slice(0,100));};
  fix("function checkMutation(m) {",
    "const replayNotebookHistory = "+replayNotebookHistory.toString()+";\nfunction checkMutation(m) {");
  fix("m.command === 'undo' || !validIso(m.timestamp)",
    "['undo','redo'].includes(m.command) || !validIso(m.timestamp)");
  // Retain the original transaction and CAS, extending its semantics only.
  fix("    async undoLast(id, expectedRevision, at) {",
    "    undoLast(id, expectedRevision, at, expectedEdition) {\n        return this.moveHistory(id, expectedRevision, at, 'undo', expectedEdition);\n    }\n    redoLast(id, expectedRevision, at, expectedEdition) {\n        return this.moveHistory(id, expectedRevision, at, 'redo', expectedEdition);\n    }\n    async moveHistory(id, expectedRevision, at, direction, expectedEdition) {");
  const start=source.indexOf('    async moveHistory('),end=source.indexOf('\n    /** Solo se invoca',start);
  if(start<0||end<=start)throw Error('No se encuentra la transacción reversible de Cuadernos.');
  let method=source.slice(start,end);
  const change=(a,b)=>{method=requiredPatch(method,a,()=>b,'Transacción reversible: '+String(a).slice(0,100));};
  change("if (!validId(id) || !validIso(at))","if (!validId(id) || !validIso(at) || !['undo','redo'].includes(direction))");
  change("const events = tx.objectStore('history').getAll();",
    "const events = tx.objectStore('history').getAll(IDBKeyRange.bound([id,1],[id,MAX_REVISION]));");
  change("if (!old)\n                        throw new WorkspaceHistoryError('No existe el cuaderno que quieres deshacer.');",
    "if (!old) throw new WorkspaceHistoryError('No existe el cuaderno que quieres recuperar.');\n                    if (expectedEdition !== undefined && JSON.stringify(old.edition) !== expectedEdition)\n                        throw new WorkspaceHistoryError('El cuaderno guardado cambió. Vuelve a abrirlo antes de recuperar una edición.');");
  change(/const undone = new Set\(items\.filter[\s\S]*?const restored = validateEdition\(last\.before\);/,
    "const branch = replayNotebookHistory(items,old);\n                    const last = branch[direction].at(-1);\n                    if (!last) throw new WorkspaceHistoryError(direction === 'undo' ? 'No hay más operaciones reversibles.' : 'No hay operaciones para rehacer.');\n                    const restored = validateEdition(direction === 'undo' ? last.before : last.after);");
  change("{ command: 'undo', targetId: last.id, timestamp: at }",
    "{ command: direction, targetId: last.id, timestamp: at }");
  source=source.slice(0,start)+method+source.slice(end);
  // A complete backup already checks sequence/row integrity. Also reject
  // forged inverse/reapplication events before installing such a backup.
  fix("const last = items.at(-1);\n        // La revisión inicial 1",
    "const last = items.at(-1);\n        if (items.some(event => event.command === 'undo' || event.command === 'redo')) replayNotebookHistory(items,item);\n        // La revisión inicial 1");
  return source;
}

export function integrateNotebookHistoryControls(source){
  const fix=(a,b)=>{source=requiredPatch(source,a,()=>b,'Controles reversibles de Cuadernos: '+String(a).slice(0,100));};
  fix(/    async function undo\(\) \{[\s\S]*?\n    \}\n    async function backup\(\) \{/,
    "    let historyMoving = false;\n"+
    "    function undo(){return moveNotebookHistory('undo');}\n"+
    "    function redo(){return moveNotebookHistory('redo');}\n"+
    "    async function moveNotebookHistory(direction) {\n"+
    "        if(historyMoving||!current||!draft)return;\n"+
    "        const id=current.edition.id;\n"+
    "        historyMoving=true;\n"+
    "        element.inert=true;\n"+
    "        try{\n"+
    "            if(!await flush()||current?.edition.id!==id||draft?.id!==id)return;\n"+
    "            const baseline=current, expected=JSON.stringify(baseline.edition);\n"+
    "            if(JSON.stringify(draft)!==expected)throw Error('Hay cambios pendientes de guardar.');\n"+
    "            academics.clear();\n"+
    "            const task=async()=>{\n"+
    "                try{\n"+
    "                    const restored=await workspace[direction==='undo'?'undoLast':'redoLast'](id,baseline.revision,now(),expected);\n"+
    "                    if(current!==baseline||!draft||JSON.stringify(draft)!==expected){\n"+
    "                        setMessage('Se recuperó una revisión guardada, pero la edición local cambió. No se han sustituido tus cambios; conserva una copia antes de reabrir el cuaderno.',true);\n"+
    "                        return false;\n"+
    "                    }\n"+
    "                    current=restored;\n"+
    "                    editions=editions.map(e=>e.edition.id===id?restored:e);\n"+
    "                    draft=structuredClone(restored.edition);\n"+
    "                    vocabPreview=null;exportReview=null;academics.clear();\n"+
    "                    if(session&&!draft.placements.some(p=>p.id===session.activePlacementId))\n"+
    "                        session={...session,activePlacementId:draft.placements[0]?.id??null};\n"+
    "                    setMessage((direction==='undo'?'Último cambio deshecho.':'Último cambio rehecho.')+' Revisión '+restored.revision);\n"+
    "                    paint();return true;\n"+
    "                }catch(error){setMessage((direction==='undo'?'No se puede deshacer: ':'No se puede rehacer: ')+error.message,true);return false;}\n"+
    "            };\n"+
    "            saving=task().finally(()=>{saving=null;});\n"+
    "            await saving;\n"+
    "        }catch(error){setMessage(error.message,true);}\n"+
    "        finally{historyMoving=false;element.inert=false;element.querySelector('[data-atl-notebook-history=\"'+direction+'\"]')?.focus({preventScroll:true});}\n"+
    "    }\n"+
    "    async function backup() {");
  // The original toolbar is retained for existing programmatic export
  // actions. Remove its old undo entry; place the pair in the visible workbar.
  fix("action('Deshacer', undo), action('Copia JSON', backup)",
    "action('Copia JSON', backup)");
  fix('        workbar.append(navMenus);',
    "        const historyControls=node('div','atl-notebook-history');\n"+
    "        historyControls.setAttribute('role','group');\n"+
    "        historyControls.setAttribute('aria-label','Historial de edición del cuaderno');\n"+
    "        for(const [direction,label,callback] of [['undo','Deshacer',undo],['redo','Rehacer',redo]]){\n"+
    "            const control=action(label,callback,'btn btn-outline');\n"+
    "            control.dataset.atlNotebookHistory=direction;\n"+
    "            control.title=label+' el último cambio guardado del cuaderno completo';\n"+
    "            control.disabled=!current||current.revision<=1;\n"+
    "            historyControls.append(control);\n"+
    "        }\n"+
    "        workbar.append(navMenus,historyControls);");
  return source;
}
