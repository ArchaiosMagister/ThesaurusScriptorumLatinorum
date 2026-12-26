import { requiredPatch } from './required-patch.mjs';
import { replayNotebookHistory, notebookVersionCatalogue, selectNotebookVersion } from './notebook-history-model.mjs';

export function integrateNotebookHistoryRepository(source){
  const fix=(a,b)=>{source=requiredPatch(source,a,()=>b,'Historial reversible de Cuadernos: '+String(a).slice(0,100));};
  fix("function checkMutation(m) {",
    "const replayNotebookHistory = "+replayNotebookHistory.toString()+";\nconst notebookVersionCatalogue = "+notebookVersionCatalogue.toString()+";\nconst selectNotebookVersion = "+selectNotebookVersion.toString()+";\nfunction checkMutation(m) {");
  fix("m.command === 'undo' || !validIso(m.timestamp)",
    "['undo','redo','ui.restore-version'].includes(m.command) || !validIso(m.timestamp)");
  // Retain the original transaction and CAS, extending its semantics only.
  fix("    async undoLast(id, expectedRevision, at) {",
    "    undoLast(id, expectedRevision, at, expectedEdition) {\n        return this.moveHistory(id, expectedRevision, at, 'undo', expectedEdition);\n    }\n    redoLast(id, expectedRevision, at, expectedEdition) {\n        return this.moveHistory(id, expectedRevision, at, 'redo', expectedEdition);\n    }\n    async listVersions(id, expectedRevision, expectedEdition) {\n        const snapshot=await this.loadEdition(id);\n        if(!snapshot||snapshot.revision!==expectedRevision||JSON.stringify(snapshot.edition)!==expectedEdition)throw new WorkspaceHistoryError('El cuaderno guardado cambió. Vuelve a abrirlo.');\n        return notebookVersionCatalogue(await this.history(id),snapshot);\n    }\n    restoreVersion(id,expectedRevision,at,expectedEdition,revision,expectedSnapshot) {\n        return this.moveHistory(id,expectedRevision,at,'restore',expectedEdition,revision,expectedSnapshot);\n    }\n    async moveHistory(id, expectedRevision, at, direction, expectedEdition, version, expectedSnapshot) {");
  const start=source.indexOf('    async moveHistory('),end=source.indexOf('\n    /** Solo se invoca',start);
  if(start<0||end<=start)throw Error('No se encuentra la transacción reversible de Cuadernos.');
  let method=source.slice(start,end);
  const change=(a,b)=>{method=requiredPatch(method,a,()=>b,'Transacción reversible: '+String(a).slice(0,100));};
  change("if (!validId(id) || !validIso(at))","if (!validId(id) || !validIso(at) || !['undo','redo','restore'].includes(direction))");
  change("const events = tx.objectStore('history').getAll();",
    "const events = tx.objectStore('history').getAll(IDBKeyRange.bound([id,1],[id,MAX_REVISION]));");
  change("if (!old)\n                        throw new WorkspaceHistoryError('No existe el cuaderno que quieres deshacer.');",
    "if (!old) throw new WorkspaceHistoryError('No existe el cuaderno que quieres recuperar.');\n                    if (expectedEdition !== undefined && JSON.stringify(old.edition) !== expectedEdition)\n                        throw new WorkspaceHistoryError('El cuaderno guardado cambió. Vuelve a abrirlo antes de recuperar una edición.');");
  change(/const undone = new Set\(items\.filter[\s\S]*?const restored = validateEdition\(last\.before\);/,
    "const branch = replayNotebookHistory(items,old);\n                    const target = direction === 'restore' ? selectNotebookVersion(branch,version,expectedSnapshot,old.revision) : null;\n                    const last = target ?? branch[direction].at(-1);\n                    if (!last) throw new WorkspaceHistoryError(direction === 'undo' ? 'No hay más operaciones reversibles.' : 'No hay operaciones para rehacer.');\n                    const restored = validateEdition(direction === 'restore' ? target.edition : direction === 'undo' ? last.before : last.after);");
  change("{ command: 'undo', targetId: last.id, timestamp: at }",
    "{ command: direction === 'restore' ? 'ui.restore-version' : direction, targetId: target ? 'rev.'+target.revision : last.id, timestamp: at }");
  source=source.slice(0,start)+method+source.slice(end);
  // A complete backup already checks sequence/row integrity. Also reject
  // forged inverse/reapplication events before installing such a backup.
  fix("const last = items.at(-1);\n        // La revisión inicial 1",
    "const last = items.at(-1);\n        if (items.some(event => ['undo','redo','ui.restore-version'].includes(event.command))) replayNotebookHistory(items,item);\n        // La revisión inicial 1");
  return source;
}

async function notebookVersionDialog() {
    if(historyMoving||!current||!draft)return;
    const id=current.edition.id;
    if(!await flush()||current?.edition.id!==id)return;
    const baseline=current,expected=JSON.stringify(baseline.edition);
    let versions;
    try{versions=await workspace.listVersions(id,baseline.revision,expected);}
    catch(error){setMessage(error.message,true);return;}
    if(current!==baseline||!draft||JSON.stringify(draft)!==expected)return;
    const panel=node('div','atl-notebook-versions');
    const label=node('label','','Revisión');
    const select=node('select','field-control');
    select.setAttribute('aria-label','Revisión del cuaderno');
    const preview=node('div','atl-notebook-version-preview');
    const status=node('p','hint');status.setAttribute('role','status');
    const notice=node('p','hint','Recuperar una versión crea una revisión nueva del mismo cuaderno. Las demás versiones, el corpus y los registros de uso se conservan.');
    for(const entry of versions){
        const date=entry.timestamp?new Date(entry.timestamp).toLocaleString('es-ES'):'Fecha no registrada';
        const option=node('option','','Revisión '+entry.revision+' · '+date+(entry.revision===baseline.revision?' · actual':''));
        option.value=String(entry.revision);select.append(option);
    }
    select.value=String(baseline.revision);
    function paintVersion(){
        preview.replaceChildren();
        const entry=versions.find(row=>String(row.revision)===select.value);
        if(!entry)return;
        preview.append(node('h3','',entry.edition.title),node('p','hint',entry.edition.placements.length+' textos'));
        const list=node('ol');
        for(const placement of entry.edition.placements){
            const item=node('li');
            const title=node('strong','',placement.text.title);
            const latin=node('p','edition-latin',latinPreview(placement.text.latin));latin.lang='la';
            item.append(title,latin);list.append(item);
        }
        preview.append(list);
    }
    label.append(select);panel.append(label,status,preview,notice);
    select.addEventListener('change',()=>{status.textContent='';paintVersion();});paintVersion();
    let busy=false;
    M.modal('Versiones del cuaderno',panel,[{label:'Cerrar'},{label:'Recuperar como nueva revisión',primary:true,onclick:async()=>{
        if(busy)return false;
        const entry=versions.find(row=>String(row.revision)===select.value);
        if(!entry||entry.revision===baseline.revision){status.textContent='Selecciona una revisión anterior.';return false;}
        if(!panel.isConnected||current!==baseline||JSON.stringify(draft)!==expected){
            status.textContent='El cuaderno cambió. Vuelve a consultar las versiones.';return false;
        }
        busy=true;
        try{
            const ok=await moveNotebookHistory('restore',{baselineRevision:baseline.revision,baseline:expected,
                revision:entry.revision,snapshot:JSON.stringify(entry.edition)});
            if(!ok){status.textContent=message||'No se pudo recuperar la versión.';return false;}
            return true;
        }finally{busy=false;}
    }}],{width:'min(48rem,96vw)'});
}

export function integrateNotebookHistoryControls(source){
  const fix=(a,b)=>{source=requiredPatch(source,a,()=>b,'Controles reversibles de Cuadernos: '+String(a).slice(0,100));};
  fix(/    async function undo\(\) \{[\s\S]*?\n    \}\n    async function backup\(\) \{/,
    "    let historyMoving = false;\n"+
    "    function undo(){return moveNotebookHistory('undo');}\n"+
    "    function redo(){return moveNotebookHistory('redo');}\n"+
    "    async function moveNotebookHistory(direction, version) {\n"+
    "        if(historyMoving||!current||!draft)return;\n"+
    "        const id=current.edition.id;\n"+
    "        historyMoving=true;\n"+
    "        element.inert=true;\n"+
    "        try{\n"+
    "            if(!await flush()||current?.edition.id!==id||draft?.id!==id)return;\n"+
    "            const baseline=current, expected=JSON.stringify(baseline.edition);\n"+
    "            if(version&&(baseline.revision!==version.baselineRevision||expected!==version.baseline))throw Error('El cuaderno ha cambiado. Vuelve a abrir Versiones.');\n"+
    "            if(JSON.stringify(draft)!==expected)throw Error('Hay cambios pendientes de guardar.');\n"+
    "            academics.clear();\n"+
    "            const task=async()=>{\n"+
    "                try{\n"+
    "                    const restored=direction==='restore'?await workspace.restoreVersion(id,baseline.revision,now(),expected,version.revision,version.snapshot):await workspace[direction==='undo'?'undoLast':'redoLast'](id,baseline.revision,now(),expected);\n"+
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
    "                    setMessage((direction==='restore'?'Versión recuperada.':direction==='undo'?'Último cambio deshecho.':'Último cambio rehecho.')+' Revisión '+restored.revision);\n"+
    "                    paint();return true;\n"+
    "                }catch(error){setMessage((direction==='restore'?'No se puede recuperar la versión: ':direction==='undo'?'No se puede deshacer: ':'No se puede rehacer: ')+error.message,true);return false;}\n"+
    "            };\n"+
    "            saving=task().finally(()=>{saving=null;});\n"+
    "            return await saving;\n"+
    "        }catch(error){setMessage(error.message,true);}\n"+
    "        finally{historyMoving=false;element.inert=false;element.querySelector('[data-atl-notebook-history=\"'+direction+'\"]')?.focus({preventScroll:true});}\n"+
    "    }\n"+
    "    async function backup() {");
  fix("    async function backup() {", notebookVersionDialog.toString().replace("function notebookVersionDialog()", "function openNotebookVersions()")+"\n    async function backup() {");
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
    "            control.disabled=!current||!draft;\n"+
    "            historyControls.append(control);\n"+
    "        }\n"+
    "        const versions=action('Versiones…',openNotebookVersions,'btn btn-outline');\n"+
    "        versions.disabled=!current||!draft;historyControls.append(versions);\n"+
    "        workbar.append(navMenus,historyControls);");
  return "import { latinPreview } from '../../../latin-preview.js';\n" + source;
}
