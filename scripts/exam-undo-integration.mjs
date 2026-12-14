import { requiredPatch } from './required-patch.mjs';
import { createExamUndoHistory } from './exam-undo-model.mjs';
import { validateExamStructure } from '../app/exam-file-validation.js';

function examUndoControls() {
  const undoHistory=createUndoHistory();
  let undoOwner,undoScope='a',undoBusy=false,undoTasks=0,inputGroup=null,groupCounter=0;
  const fields=new WeakMap();
  document.addEventListener('input',event=>{
    const field=event.target;
    if(!field.matches?.('textarea,input[type="text"],input[type="number"],input:not([type])')||field.closest('.atl-exam-undo'))return;
    if(!fields.has(field))fields.set(field,++groupCounter);
    const group={id:fields.get(field),at:Date.now()};
    inputGroup=group;
    queueMicrotask(()=>{if(inputGroup===group)inputGroup=null;});
  },true);
  document.addEventListener('focusout',event=>fields.delete(event.target),true);
  function pendingPassages() {
    return [M.S,M.S?.textoB].filter(Boolean).some(passage=>analyses.has(passage)||timers.has(passage)||
      !undoHistory.scopeStable(passage,'a'));
  }
  function undoReady() {
    return Boolean(M.S&&!M.atlPauseAutosave&&!M.atlReusePending?.()&&!undoTasks&&!pendingPassages()&&
      ![...document.querySelectorAll('.modal-bg,dialog[open]')].some(item=>item.getClientRects().length));
  }
  function refreshUndoControls() {
    const controls=$('#editor .atl-exam-undo');
    if(!controls)return;
    const count=undoHistory.counts(undoScope);
    const ready=!undoBusy&&undoReady();
    controls.querySelector('select').value=undoScope;
    controls.querySelector('[data-undo="undo"]').disabled=!ready||!count.undo;
    controls.querySelector('[data-undo="redo"]').disabled=!ready||!count.redo;
    controls.querySelector('.atl-undo-state').textContent=undoBusy?'Guardando…':M.atlReusePending?.()?'Termina la edición del texto y revisa sus usos anteriores':!ready?'Edición o análisis pendiente':
      count.oversize?'Pasaje demasiado extenso':count.undo+' pasos · '+count.redo+' para rehacer';
  }
  // Format profiles and academic context can save from a modal. Re-enable
  // immediately when it closes, without observing the whole editor subtree.
  new MutationObserver(records=>{
    if(records.some(record=>[...record.addedNodes,...record.removedNodes].some(node=>
      node.nodeType===1&&node.matches('.modal-bg,dialog'))))refreshUndoControls();
  }).observe(document.body,{childList:true});
  function observeUndo(group=inputGroup) {
    if(!M.S||M.atlPauseAutosave||M.atlReusePending?.())return;
    if(undoOwner!==M.S){undoOwner=M.S;undoHistory.reset(M.S);}
    else {
      const defer=[];
      if(analyses.has(M.S))defer.push('a');
      if(M.S.textoB&&analyses.has(M.S.textoB))defer.push('b');
      undoHistory.observe(M.S,{group,defer});
    }
    refreshUndoControls();
  }
  function resetUndo(exam){
    undoOwner=exam;undoScope='a';undoHistory.reset(exam);refreshUndoControls();
  }
  async function trackUndoTask(work){
    undoTasks++;refreshUndoControls();
    try{return await work();}
    finally{undoTasks--;refreshUndoControls();}
  }
  async function moveUndo(direction){
    if(undoBusy||!undoReady())return;
    observeUndo(null);
    const scope=undoScope,current=M.S,baseline=JSON.stringify(current);
    if(!undoHistory.counts(scope)[direction])return;
    undoBusy=true;refreshUndoControls();
    try{
      // Ordinary autosave may skip unchanged drafts; verify the revision
      // against the authoritative receipt before applying a history step.
      if(!await M.persistNow()||!await M.atlVerifyUndoDraft())
        throw Error('El borrador guardado cambió o no pudo verificarse. No se ha aplicado el paso.');
      if(M.S!==current||JSON.stringify(current)!==baseline||undoScope!==scope||!undoReady())
        throw Error('La edición cambió durante la comprobación. Vuelve a intentarlo.');
      const proposal=undoHistory.prepare(current,scope,direction);
      if(!proposal)return;
      validateUndoStructure(proposal.next);
      M.atlLatinContext?.validateExamContext?.(proposal.next);
      const position=$('#editor').scrollTop;
      closePop();
      const next=undoHistory.commit(current,proposal);
      // Only replacing A requires a new root identity. Retain the actual B
      // object and all other scope objects unless that scope is restored.
      if(scope==='a')M.S=next;
      else {
        for(const key of Object.keys(current))if(!Object.hasOwn(next,key))delete current[key];
        Object.assign(current,next);
      }
      undoOwner=M.S;
      if(!M.S.textoB)editingB=false;
      M.renderEditor();syncBusy();M.preview();
      $('#editor').scrollTop=position;
      const control=$('#editor .atl-exam-undo select');
      const saved=await M.persistNow();
      if(!saved)M.toast('El paso está aplicado en este borrador, pero no se pudo guardar. Descarga una copia .examen antes de recargar.',10000);
      else M.toast(direction==='undo'?'Edición deshecha.':'Edición rehecha.');
      if(control?.isConnected&&(document.activeElement===document.body||document.activeElement===control))control.focus({preventScroll:true});
    }catch(error){M.toast(error.message,8000);}
    finally{undoBusy=false;refreshUndoControls();}
  }
  function mountUndoControls(ed){
    const row=el('div',{class:'atl-exam-undo'});
    row.setAttribute('role','group');row.setAttribute('aria-label','Historial de edición del borrador');
    const select=el('select');select.setAttribute('aria-label','Ámbito de deshacer y rehacer');
    for(const [key,label] of [['a','Texto A y preguntas comunes'],['b','Texto B'],['document','Documento y formato'],['literature','Literatura']])
      select.add(new Option(label,key));
    select.addEventListener('change',()=>{undoScope=select.value;refreshUndoControls();});
    row.append(select);
    for(const [direction,label] of [['undo','Deshacer'],['redo','Rehacer']]){
      const button=el('button',{type:'button',class:'tbtn'});button.textContent=label;button.dataset.undo=direction;
      button.addEventListener('click',()=>void moveUndo(direction));row.append(button);
    }
    const status=el('span',{class:'atl-undo-state small muted'});status.setAttribute('role','status');
    row.append(status);
    row.title='Historial temporal de este borrador. No revierte preferencias ni correcciones permanentes.';
    ed.prepend(row);
    refreshUndoControls();
  }
}

export function integrateExamUndo(source){
  // Use a replacement function: embedded JavaScript may contain literal
  // dollar signs, which String.replace must not interpret as references.
  const fix=(a,b)=>{source=requiredPatch(source,a,()=>b,'Historial de edición de Examinator: '+a.slice(0,80));};
  const body=examUndoControls.toString().slice(examUndoControls.toString().indexOf('{')+1,-1);
  fix('  let saveTimer = null;',
    '  const createUndoHistory = '+createExamUndoHistory.toString()+';\n  const validateUndoStructure = '+validateExamStructure.toString()+';\n'+body+'\n  let saveTimer = null;');
  fix('  M.persist = () => {\n    if (saveTimer !== null)',
    '  M.persist = () => {\n    observeUndo();\n    if (saveTimer !== null)');
  fix("    const result = await autosave.save(M.S);","    observeUndo(null);\n    const result = await autosave.save(M.S);");
  fix("  const syncBusy = () => $('#busy').classList.toggle('hidden', !analyses.has(M.editPassage()));",
    "  const syncBusy = () => { $('#busy').classList.toggle('hidden', !analyses.has(M.editPassage())); refreshUndoControls(); };");
  fix('    clearTimeout(timers.get(S));','    clearTimeout(timers.get(S));\n    timers.delete(S);\n    refreshUndoControls();');
  fix('    editingB = useB;',"    editingB = useB;\n    undoScope = editingB ? 'b' : 'a';");
  fix('    ed.onclick = onClick;',
    "    ed.onclick = event => {\n      if(event.target.closest('.atl-exam-undo'))return;\n      void trackUndoTask(()=>onClick(event)).catch(error=>M.toast(error.message,6500));\n    };\n    mountUndoControls(ed);");
  fix('  async function setLemma(t, lid) {','  function setLemma(t,lid){return trackUndoTask(()=>setLemmaUndoCore(t,lid));}\n  async function setLemmaUndoCore(t, lid) {');
  fix('  async function requantify(S) {','  function requantify(S){return trackUndoTask(()=>requantifyUndoCore(S));}\n  async function requantifyUndoCore(S) {');
  fix('  M.refreshVocab = async function (S = M.editPassage()) {','  M.refreshVocab = (S = M.editPassage()) => trackUndoTask(()=>refreshVocabUndoCore(S));\n  async function refreshVocabUndoCore(S) {');
  fix("        M.toast('Corrección guardada para futuros exámenes en este dispositivo.');",
    "        undoHistory.resetScope(M.S,S===M.S?'a':'b'); refreshUndoControls();\n        M.toast('Corrección guardada para futuros exámenes en este dispositivo.');");
  fix('    M.renderEditor(); M.preview(); M.persist();','    M.renderEditor(); resetUndo(S); M.preview(); M.persist();');
  fix('    }, 700));\n  }','    }, 700));\n    refreshUndoControls();\n  }');
  return source;
}
