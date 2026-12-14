import { authorityOfText, bibliographyLabel, bibliographySearch, exportBibliography } from '../cuaderno-integrado/core/bibliographic-authority.js';
import * as latinContext from './js/atl-exam-context.js';
import { IndexedDbCorpusRepository } from '../cuaderno-integrado/storage/indexeddb-corpus-repository.js';
import { foldLatin } from '../cuaderno-integrado/core/library.js';
import { normalizedLatinKey } from '../cuaderno-integrado/core/text-duplicates.js';
import { WorkspaceRepository } from '../cuaderno-integrado/storage/workspace-repository.js';
import { combineNotebookCorpora } from '../cuaderno-integrado/storage/workspace-backup.js';
import { validateCorpus } from '../cuaderno-integrado/core/validation.js';
import { allGrammarTags } from '../cuaderno-integrado/core/grammar-tags.js';
import { compareSelectividadYear, infinitiveId, matchesInfinitive, matchesPauFilters,
  selectividadLabel, selectividadMetadata } from '../cuaderno-integrado/ui/atl-bank-curriculum.js';
import { createBankFilters, matchesBankGrammarTag, pauSessionsDisclosure } from '../cuaderno-integrado/ui/atl-bank-catalog.js';
import { bankTagIds } from '../cuaderno-integrado/ui/atl-bank-review.js';
import { registerBankExam, registerBankReview, showTeacherHistory } from '../cuaderno-integrado/ui/atl-teacher-bank.js';
import { installPauCvSeed, pauCvIdentity } from '../cuaderno-integrado/ui/atl-pau-cv-seed.js';
import { installNationalSeed } from '../cuaderno-integrado/ui/pau-national-seed.js';
import { isPauModel, isPauPassage, groupPauPassages, samePauPassage } from '../cuaderno-integrado/ui/pau-national-storage.js';
import nationalSeedSignatures from '../cuaderno-integrado/ui/atl-pau-national-signatures.js';
import { findTextUses, indexTextUses, isRecordedUse, loadUsageIndex, notifyUsageChange, recordExamRevision, importArchivedExam, savedExam, savedExamVersions, captureExamDelivery, savedExamDelivery, loadExamVersionCatalogue, retireSavedExamVersions, usageList, watchUsageChanges } from '../shared/text-usage.js';

import { academicYear, examPassages, isTeacherKey, levelKey, levels, evaluations, examStatuses, localDate,
  searchFields, teacherKey, teacherRecordsOf, assertTeacherRecord, putTeacherRecord, validateTeacherRow, readTeacherRecord, yearKey } from '../../teacher-records.js';
import { withWorkspaceLock } from '../../dropbox-plan.js';
import { assertNoPendingRestore } from '../../workspace-restore-journal.js';
import { documentPassageSignature, historyKinds, labelOf, examRegistrationChoices, examRegistrationPassages, examPassageStates, matchesExamDelivery, isHistoryUse } from '../../usage-history-model.js';
import { createExamVariant } from '../../exam-variants.js';
import { comparisonPanel } from '../../passage-comparison.js';
import { choiceField, inputField, lastExamOptions, rememberExamOptions } from '../shared/teacher-forms.js';

const exam = window.M;
const editPassage = () => exam.editPassage();
exam.atlExportBibliography = exportBibliography;
let reviewing = false;
const unreviewed = new Map();
const passageState = current => JSON.stringify(examPassages(current));
function dirtyField() {
  for (const [field, current] of unreviewed) {
    if (!field.isConnected || current !== exam.S) unreviewed.delete(field);
    else return field;
  }
}
exam.atlReusePending = () => reviewing || Boolean(dirtyField());
exam.atlRequireReviewed = () => {
  if (!exam.atlReusePending()) return true;
  if (!reviewing) checkManualChange(dirtyField());
  exam.toast('Revisa los usos anteriores del pasaje antes de guardar, exportar o registrar el examen.', 6500);
  return false;
};
const examRecords = id => id ? teacherRecordsOf('exam').filter(([, row]) => row.documentId === id)
  .sort((a, b) => b[1].recordedAt.localeCompare(a[1].recordedAt)) : [];
function examScope(current) {
  const records = examRecords(current.atlArchiveId);
  return (records.find(([, row]) => row.status === 'prepared') ?? records[0])?.[1];
}

function examAcademicRecords(id) {
  if(!id)return [];
  return [...examRecords(id),...teacherRecordsOf('notebook').filter(([,row])=>
    row.documentId===id&&row.editor==='examinator')];
}
const usageStateLabel={unregistered:'Sin registrar',prepared:'Preparado',used:'Utilizado'};
function registerExam() {
  const current=exam.S;
  if(!current||!exam.atlRequireReviewed())return;
  const passages=examPassages(current);
  if(!passages.length){exam.toast('Añade un texto antes de registrar su uso.');return;}
  const originalId=current.atlArchiveId,documentId=originalId??crypto.randomUUID();
  const version=passageState(current),mode=current.documento;
  const originalScope=[current.asig,current.trimestre,current.titulo];
  const options=lastExamOptions();
  let originalRecords;
  try {originalRecords=examAcademicRecords(originalId);}
  catch(issue){exam.toast(issue.message,6500);return;}
  const kind=choiceField('Tipo de uso',historyKinds.filter(([id])=>id!=='notebook'),
    mode==='repaso'?'review':mode==='final'?'final':'partial',null);
  const selections=examRegistrationChoices(passages);
  const selection=choiceField('Pasajes del registro',selections,'both',null);
  const title=inputField('Título del registro',current.titulo||'');title.input.maxLength=500;
  const year=inputField('Curso académico',academicYear());year.input.maxLength=20;
  const level=choiceField('Nivel educativo',levels,levelKey(current.asig)||options.level||'');
  const evaluation=choiceField('Evaluación',evaluations,String(current.trimestre||options.evaluation||''));
  const status=choiceField('Estado',examStatuses,'held',null);
  status.input.setAttribute('aria-label','Estado');
  const date=inputField('Fecha del examen (opcional)',localDate(),'date');
  const error=document.createElement('p');error.setAttribute('role','alert');
  const note=document.createElement('p');note.className='small muted';
  const form=document.createElement('div');form.className='atl-notebook-metadata-form atl-teacher-usage-form';
  const controls=[kind,selection,title,year,level,evaluation,status,date];
  form.append(kind.label);
  if(selections.length>1)form.append(selection.label);
  form.append(title.label,status.label,year.label,level.label,evaluation.label,date.label,note,error);
  const sourceFor=p=>p.position==='Texto B'?current.textoB:p.position==='Literatura'?current.literatura:current;
  function capturedPassages(){
    return examRegistrationPassages(passages,selection.input.value).map(p=>{
      const source=sourceFor(p);
      const fields={title:source.atlBankSource?.title||(source===current.textoB?source.titulo:''),
        author:source.refAutor||source.autor,work:source.refObra||source.obra,reference:source.refCita||source.cita};
      const bibliography=Object.fromEntries(Object.entries(fields).filter(([,value])=>value).map(([field,value])=>[field,value.slice(0,500)]));
      return {...p,bibliography};
    });
  }
  function preparation(records,type,captured){
    return records.find(([key,row])=>key.startsWith('atl-v1:docente:exam:')&&row.status==='prepared'&&
      row.type===type&&documentPassageSignature(row.passages)===documentPassageSignature(captured));
  }
  // Prefill from a matching preparation without overwriting fields the user
  // has already changed while choosing a different passage or document type.
  const dirty=new Set();
  for(const control of [title,year,level,evaluation,date])for(const event of ['input','change'])
    control.input.addEventListener(event,()=>dirty.add(control));
  function update(){
    const review=kind.input.value==='review',old=status.input.value;
    status.input.replaceChildren(...(review?[['delivered','Entregado']]:examStatuses).map(([id,label])=>new Option(label,id)));
    status.input.value=review?'delivered':old==='prepared'?'prepared':'held';
    const prepared=status.input.value==='prepared';
    const previous=review?null:preparation(originalRecords,kind.input.value,capturedPassages())?.[1];
    if(!dirty.has(title))title.input.value=current.titulo||(review?'Ficha de repaso sin título':'Examen sin título');
    if(!dirty.has(year))year.input.value=previous?.year??academicYear();
    if(!dirty.has(level))level.input.value=previous?.level??(levelKey(current.asig)||options.level||'');
    if(!dirty.has(evaluation))evaluation.input.value=previous?.evaluation??String(current.trimestre||options.evaluation||'');
    if(!dirty.has(date))date.input.value=prepared?previous?.date??'':localDate();
    date.label.firstChild.textContent=review?'Fecha del repaso (opcional)':'Fecha del examen (opcional)';
    const state=examPassageStates(passages,originalRecords,originalId);
    note.textContent='Pasajes actuales: '+state.map(p=>p.position+' · '+usageStateLabel[p.status]).join(' / ');
  }
  for(const control of [kind,selection,status])control.input.addEventListener('change',update);
  update();
  function canSave(){
    if(exam.S!==current||current.atlArchiveId!==originalId||current.documento!==mode||
      JSON.stringify([current.asig,current.trimestre,current.titulo])!==JSON.stringify(originalScope)||
      passageState(current)!==version||!exam.atlRequireReviewed())
      throw Error('El documento cambió. Vuelve a abrir Registrar uso.');
  }
  let busy=false;
  exam.modal('Registrar uso',form,[{label:'Cancelar'},{label:'Guardar registro',primary:true,onclick:async()=>{
    if(busy)return false;
    busy=true;error.textContent='';
    const type=kind.input.value,review=type==='review',state=status.input.value;
    const scope={year:yearKey(year.input.value),level:level.input.value,evaluation:evaluation.input.value};
    const name=title.input.value.trim(),useDate=date.input.value;
    for(const control of controls)control.input.disabled=true;
    let deliveryBase;
    try{
      const captured=capturedPassages();
      await withWorkspaceLock(async()=>{
        await assertNoPendingRestore();
        canSave();
        if(JSON.stringify(examAcademicRecords(originalId))!==JSON.stringify(originalRecords))
          throw Error('Los registros de este documento cambiaron. Vuelve a abrir Registrar uso.');
        if(!name)throw Error('Indica un título para el registro.');
        const previous=review?null:preparation(originalRecords,type,captured);
        const key=state==='prepared'&&previous?previous[0]:teacherKey(review?'notebook':'exam');
        const original=state==='prepared'&&previous?previous[1]:null;
        assertTeacherRecord(key,original);
        const record={title:name,documentId,passages:captured,...scope,
          recordedAt:original?.recordedAt??new Date().toISOString(),date:useDate,
          ...(review?{editor:'examinator',purpose:'repaso',status:'delivered'}:{type,status:state,editor:'examinator'})};
        if(review||state==='held') {
          // Capture the complete document as it stands at registration,
          // without replacing a working archive or exposing a new draft.
          const revision=crypto.randomUUID();
          record.deliveryRevision=revision;
          validateTeacherRow(key,record);
          const snapshot=JSON.parse(JSON.stringify({...current,examinator:1,
            atlArchiveId:documentId,atlArchiveRevision:revision}));
          latinContext.validateExamContext(snapshot);
          const result=await captureExamDelivery(documentId,name,snapshot,record.recordedAt);
          if(result.current)deliveryBase=revision;
          canSave();
          assertTeacherRecord(key,original);
        }
        putTeacherRecord(key,record);
        if(!review)rememberExamOptions(scope,type);
      });
    }catch(issue){
      // A failure after the archive commit never destroys the saved copy.
      // Keep its identity attached to the same draft for a later retry.
      if(deliveryBase&&exam.S===current&&current.atlArchiveId===originalId){
        current.atlArchiveId=documentId;current.atlArchiveRevision=deliveryBase;
        notifyUsageChange();void exam.persistNow();
        error.textContent='La copia completa quedó conservada, pero no se registró el uso: '+issue.message+' Cierra y vuelve a abrir el formulario.';
        busy=false;return false;
      }
      error.textContent=issue.message;busy=false;for(const control of controls)control.input.disabled=false;return false;
    }
    if(exam.S===current&&current.atlArchiveId===originalId){
      current.atlArchiveId=documentId;
      if(deliveryBase)current.atlArchiveRevision=deliveryBase;
    }
    notifyUsageChange();
    // Once the teacher record is committed, never offer a second submission
    // of the same realization if persisting the active draft fails.
    try{
      const persisted=await exam.persistNow();
      exam.toast(persisted===false?'Uso registrado. No se pudo guardar el editor activo.':'Registro docente guardado.');
    }catch{exam.toast('Uso registrado. No se pudo guardar el editor activo.',6500);}
    return true;
  }}]);
}
document.getElementById('btnAcademicHistory')?.addEventListener('click', () => registerExam());
exam.atlMarkUsage = registerExam;

// The compact state is a read-only projection of academic records, not an
// additional history or an inferred declaration that a saved exam was used.
let academicStateTimer;
function paintAcademicState() {
  const button=document.querySelector('[data-act="atlMarkUsage"]');
  if(!button?.isConnected)return;
  let indicator=button.parentElement.querySelector('[data-atl-exam-use-state]');
  if(!indicator){
    indicator=document.createElement('span');
    indicator.dataset.atlExamUseState='';
    indicator.className='small muted';
    indicator.style.cssText='max-width:100%;overflow-wrap:anywhere;align-self:center';
    indicator.setAttribute('role','status');
    button.after(indicator);
  }
  let label='';
  const current=exam.S;
  if(current){
    const passages=examPassages(current);
    if(passages.length){
      try{
        const states=examPassageStates(passages,examAcademicRecords(current.atlArchiveId),current.atlArchiveId);
        label=states.map(p=>p.position+': '+usageStateLabel[p.status]).join(' · ');
      }catch{label='Estado docente no disponible';}
    }
  }
  if(indicator.textContent!==label)indicator.textContent=label;
  indicator.hidden=!label;
}
function scheduleAcademicState(){
  clearTimeout(academicStateTimer);
  academicStateTimer=setTimeout(paintAcademicState,120);
}
const renderAcademicEditor=exam.renderEditor;
exam.renderEditor=function(...args){
  const result=renderAcademicEditor.apply(this,args);
  scheduleAcademicState();
  return result;
};
document.addEventListener('input',({target})=>{
  if(target.matches('textarea[data-k="texto"], textarea[data-lit="texto"]'))scheduleAcademicState();
});
watchUsageChanges(scheduleAcademicState);
window.addEventListener('storage',event=>{
  if(!event.key||isTeacherKey(event.key))scheduleAcademicState();
});
scheduleAcademicState();
exam.atlLatinContext = latinContext;
exam.atlRecordExam = recordExamRevision;
exam.atlImportArchivedExam = importArchivedExam;
exam.atlComparePassages = () => {
  const A=exam.S,B=A?.textoB;
  if(!A?.texto?.trim()||!B?.texto?.trim()){exam.toast('Completa los textos A y B para compararlos.');return;}
  const passage=(row,id)=>({id,title:row.titulo||'Texto '+id,latin:row.texto,attribution:[row.refAutor,row.refObra,row.refCita].filter(Boolean).join(' · ')});
  exam.modal('Comparar pasajes',comparisonPanel(passage(A,'A'),[passage(B,'B')],{choose:false}),[{label:'Cerrar'}],{width:'min(60rem, 96vw)',noFocus:true});
};
function openExamVariant(snapshot,current) {
  const baseline=JSON.stringify(current);
  const body=document.createElement('div');body.className='atl-exam-variant';
  const choice=choiceField('Textos que se conservan',[
    ['both',snapshot.textoB?'Textos A y B':'Texto original'],
    ...(snapshot.textoB&&snapshot.texto.trim()?[['a','Solo texto A']]:[]),
    ...(snapshot.textoB?.texto.trim()?[['b','Solo texto B']]:[])
  ],'both',null);
  const literature=document.createElement('input');literature.type='checkbox';literature.checked=true;
  const literatureLabel=document.createElement('label');
  literatureLabel.append(literature,document.createTextNode(' Conservar literatura'));
  const info=document.createElement('p');info.className='small muted';
  function paint(){
    info.textContent=choice.input.value==='b'&&!snapshot.textoB?.atlPauLexical
      ? 'B conserva sus análisis y vocabulario. Del léxico común se mantienen los ejercicios independientes; los vinculados a A se vacían para que los revises.'
      : 'Se conservan los análisis, vocabulario y preguntas de los textos seleccionados.';
  }
  choice.input.addEventListener('change',paint);paint();
  const status=document.createElement('p');status.setAttribute('role','status');
  const warning=document.createElement('p');
  warning.textContent='Se creará un borrador independiente. No cambiará el documento guardado ni sus registros de uso. Guarda antes el borrador activo si quieres conservarlo como documento.';
  body.append(choice.label,literatureLabel,info,warning,status);
  let busy=false;
  exam.modal('Crear variante de examen',body,[
    {label:'Cancelar'},
    {label:'Crear variante',primary:true,onclick:async()=>{
      if(busy)return false;
      busy=true;status.textContent='';
      try{
        if(exam.S!==current||JSON.stringify(current)!==baseline||!exam.atlRequireReviewed())
          throw Error('El borrador activo ha cambiado. Cierra y vuelve a abrir la variante.');
        const next=createExamVariant(snapshot,{passages:choice.input.value,literature:literature.checked},crypto.randomUUID());
        latinContext.validateExamContext(next);
        if(!await exam.persistNow())throw Error('No se pudo guardar el borrador activo.');
        if(!body.isConnected)return false;
        if(exam.S!==current||JSON.stringify(current)!==baseline)throw Error('El borrador activo ha cambiado.');
        exam.atlRestoreExam(next);
        if(!await exam.persistNow()){
          exam.toast('La variante está abierta, pero no se pudo guardar. Descarga el archivo para conservarla.',8000);
        }else exam.toast('Variante creada. El original se conserva.');
        return true;
      }catch(error){status.textContent=error.message;return false;}
      finally{busy=false;}
    }}
  ]);
}

async function openExamVersions(preferred) {
  if(!exam.atlRequireReviewed())return;
  const current=exam.S,baseline=JSON.stringify(current);
  const catalogue=async()=>(await loadExamVersionCatalogue()).filter(row=>!preferred||row.id===preferred)
    .sort((a,b)=>a.title.localeCompare(b.title,'es')||a.id.localeCompare(b.id));
  let rows=await catalogue();
  if(exam.S!==current||JSON.stringify(current)!==baseline)return;
  if(preferred&&!rows.some(row=>row.id===preferred)){
    exam.toast('No quedan versiones disponibles de este documento. El Historial se conserva.',6500);return;
  }
  const node=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
  const body=node('div');body.className='atl-exam-versions';
  const documents=choiceField('Documento guardado',[],'',null);
  const scopedTitle=node('p');scopedTitle.className='atl-version-document-title';
  const completed=node('input');completed.type='checkbox';
  // History always opens a single document, including a completed one.
  // The legacy general catalogue remains a rescue route for local files.
  completed.checked=Boolean(preferred);
  const completedLabel=node('label');
  completedLabel.append(completed,document.createTextNode(' Mostrar exámenes realizados y repasos entregados'));
  const count=node('p');count.className='small muted';
  let available=[];
  function paintDocuments(prefer){
    available=rows.filter(row=>completed.checked||!row.completed);
    documents.input.replaceChildren(...available.map(row=>new Option(row.title+' · '+row.count+
      (row.count===1?' versión':' versiones')+(row.completed?' · uso registrado':'')+(row.withdrawn?' · referencia retirada':''),row.id)));
    if(!available.length)documents.input.add(new Option(rows.length?'No hay documentos pendientes':'No hay versiones disponibles',''));
    documents.input.value=available.some(row=>row.id===prefer)?prefer:available[0]?.id??'';
    scopedTitle.textContent=preferred?(available[0]?.title??'No quedan versiones de este documento'):'';
    const hidden=rows.filter(row=>row.completed).length;
    count.textContent=!completed.checked&&hidden?hidden+' documento'+(hidden===1?' realizado o entregado oculto':'s realizados o entregados ocultos')+'.':'';
  }
  paintDocuments(preferred||current.atlArchiveId);
  const versions=choiceField('Versión',[],'','Selecciona una versión');
  const preview=node('div');preview.className='atl-version-preview';
  const status=node('p');status.setAttribute('role','status');
  const notice=node('p','Abrir una versión crea un borrador independiente. Guarda antes el borrador activo si quieres conservarlo como documento. Eliminar de Versiones retira la copia del catálogo sin borrar el Historial, el documento histórico ni sus registros de uso.');
  const actions=node('div');actions.className='atl-exam-versions-actions';
  actions.style.cssText='display:flex;flex-wrap:wrap;gap:.5rem';
  const removeOne=node('button','Eliminar versión');removeOne.type='button';removeOne.className='tbtn';
  const removeAll=node('button','Eliminar del archivo de versiones');removeAll.type='button';removeAll.className='tbtn';
  actions.append(removeOne,removeAll);
  let entries=[],request=0,loading=false,busy=false;
  function refreshControls(){
    documents.input.disabled=Boolean(preferred)||busy||!available.length;
    completed.disabled=busy;
    versions.input.disabled=busy||loading||!entries.length;
    removeOne.disabled=removeAll.disabled=busy||loading||!entries.length||versions.input.value==='';
  }
  function paint(){
    preview.replaceChildren();refreshControls();
    const entry=entries[Number(versions.input.value)];
    if(!entry||versions.input.value==='')return;
    const S=entry.snapshot;
    for(const [label,p] of [['Texto A',S],['Texto B',S.textoB],['Literatura',S.literatura]]){
      if(!p?.texto?.trim())continue;
      const title=node('strong',label+(p.titulo?' · '+p.titulo:''));
      const latin=node('p',p.texto);latin.lang='la';latin.className='atl-comparison-latin';
      preview.append(title,latin);
    }
  }
  async function load(){
    const token=++request;
    loading=true;entries=[];versions.input.replaceChildren(new Option('Consultando…',''));
    refreshControls();preview.replaceChildren();status.textContent='';
    try{
      const data=documents.input.value?await savedExamVersions(documents.input.value):[];
      if(token!==request||!body.isConnected)return;
      entries=data;
      versions.input.replaceChildren(...entries.map((entry,i)=>new Option(
        (entry.current?'Última copia local':'Versión anterior')+' · '+entry.title+' · '+
        (entry.savedAt?new Date(entry.savedAt).toLocaleString('es-ES'):'Fecha no registrada')+
        (entry.snapshot.atlArchiveRevision?' · '+entry.snapshot.atlArchiveRevision.slice(0,8):''),String(i))));
      if(!entries.length)versions.input.add(new Option('No hay versiones completas',''));
      versions.input.value=entries.length?'0':'';
      paint();
    }catch(error){if(token===request)status.textContent=error.message;}
    finally{if(token===request){loading=false;refreshControls();}}
  }
  async function remove(all){
    if(busy||loading||versions.input.value===''||!entries.length)return;
    const id=documents.input.value, expected=entries,index=Number(versions.input.value);
    const message=all?'¿Eliminar todas las versiones de este documento del catálogo?':'¿Eliminar esta versión del catálogo?';
    if(!window.confirm(message+' El Historial y los registros de uso se conservarán.'))return;
    busy=true;refreshControls();status.textContent='';
    try{
      await retireSavedExamVersions(id,expected,all?null:index);
      if(!body.isConnected)return;
      rows=await catalogue();
      if(!body.isConnected)return;
      paintDocuments(id);await load();
      status.textContent=all?'Documento retirado del archivo de versiones.':'Versión eliminada del catálogo.';
    }catch(error){status.textContent=error.message;}
    finally{busy=false;refreshControls();}
  }
  removeOne.addEventListener('click',()=>void remove(false));
  removeAll.addEventListener('click',()=>void remove(true));
  completed.addEventListener('change',()=>{paintDocuments(documents.input.value);void load();});
  documents.input.addEventListener('change',()=>void load());
  versions.input.addEventListener('change',paint);
  if(preferred)body.append(scopedTitle);
  else body.append(completedLabel,count,documents.label);
  body.append(versions.label,status,preview,actions,notice);
  exam.modal(preferred?'Versiones del documento':'Versiones de exámenes',body,[{label:'Cerrar'},{label:'Abrir como borrador independiente',primary:true,onclick:async()=>{
    if(busy||loading||versions.input.value==='')return false;
    const entry=entries[Number(versions.input.value)],id=documents.input.value;
    if(!entry)return false;
    busy=true;refreshControls();status.textContent='';
    try{
      if(exam.S!==current||JSON.stringify(current)!==baseline||!exam.atlRequireReviewed())
        throw Error('El borrador activo cambió. Vuelve a abrir las versiones.');
      const next=createExamVariant(entry.snapshot,{},crypto.randomUUID());
      latinContext.validateExamContext(next);
      if(!await exam.persistNow()||!await exam.atlVerifyUndoDraft())throw Error('No se pudo verificar el borrador activo.');
      if(!body.isConnected)return false;
      if(!(await savedExamVersions(id)).some(saved=>JSON.stringify(saved)===JSON.stringify(entry)))
        throw Error('La versión cambió o fue retirada. Vuelve a abrir el archivo de versiones.');
      if(!body.isConnected)return false;
      if(exam.S!==current||JSON.stringify(current)!==baseline)throw Error('El borrador activo cambió durante la comprobación. Vuelve a abrir las versiones.');
      exam.atlRestoreExam(next);
      if(!await exam.persistNow())exam.toast('La copia está abierta, pero no se pudo guardar. Descarga el archivo para conservarla.',8000);
      else exam.toast('Versión recuperada como borrador independiente.');
      return true;
    }catch(error){status.textContent=error.message;return false;}
    finally{busy=false;refreshControls();}
  }}],{width:'min(48rem,96vw)'});
  await load();
}
document.getElementById('btnExamVersions')?.addEventListener('click',()=>void openExamVersions().catch(error=>exam.toast(error.message,8000)));

window.atlOpenRelated = async (id, placementId, type, archiveSignature, duplicate = false) => {
  if(duplicate==='versions')return openExamVersions(id);
  if (!exam.atlRequireReviewed()) return;
  const current = exam.S;
  const delivery=duplicate&&typeof duplicate==='object'&&duplicate.mode==='delivery-variant';
  let snapshot;
  if(delivery){
    const record=readTeacherRecord(duplicate.key);
    if(!record||!isHistoryUse(record)||record.documentId!==id||record.deliveryRevision!==duplicate.revision)
      throw Error('El registro de la entrega cambió. Vuelve a abrir Historial.');
    snapshot=await savedExamDelivery(id,record.deliveryRevision);
    if(!matchesExamDelivery(snapshot,record))
      throw Error('La copia completa de esta entrega no está disponible en este dispositivo.');
    assertTeacherRecord(duplicate.key,record);
  }else snapshot=await savedExam(id, archiveSignature);
  if (!snapshot) throw new Error('La copia local no está disponible o ya no coincide con la referencia histórica.');
  if (exam.S !== current || !exam.atlRequireReviewed()) return;
  if (delivery||duplicate === 'variant') { openExamVariant(snapshot,current); return; }
  const message = duplicate ? '¿Duplicar el documento guardado y sustituir el borrador activo?' :
    '¿Abrir el examen guardado? Sustituirá el examen que estás editando.';
  if ((examPassages(current).length || current.titulo) && !window.confirm(message)) return;
  if (duplicate) {
    snapshot.atlArchiveId = crypto.randomUUID();
    delete snapshot.atlArchiveRevision;
  }
  exam.atlRestoreExam(snapshot);
  if (duplicate && !await exam.persistNow()) throw Error('El nuevo borrador está abierto, pero no se pudo guardar.');
};

async function loadBank() {
  const repo = new IndexedDbCorpusRepository();
  const workspace = new WorkspaceRepository();
  const loadCombinedCorpus = async () => {
    const [historical, editorial] = await Promise.all([repo.load(), workspace.loadCorpus()]);
    return combineNotebookCorpora(editorial.corpus, historical.corpus);
  };
  const options = {repo, loadCombinedCorpus, validateCorpus, grammarCatalogue:allGrammarTags,
    protect: async reason => (await import('../../backup-store.js')).protectLocal(reason)};
  for (const install of [installPauCvSeed, installNationalSeed]) {
    try { await install({...options, signatures:nationalSeedSignatures}); }
    catch (error) {
      console.warn('Banco inicial de Selectividad:', error);
      exam.toast('No se ha podido cargar el banco inicial de Selectividad.', 7000);
    }
  }
  const corpus = await loadCombinedCorpus();
  return { ...corpus, texts: corpus.texts.filter(text => !isPauModel(text)) };
}

function sourceData(text) {
  const bib = authorityOfText(text);
  const doc = text.teacherDocx;
  const national = doc && !doc.pauCv && (doc.nationalPau || isPauPassage(text) &&
    (doc.underlines?.length || doc.preverbBases?.length || doc.vocabulary?.length ||
      Object.values(doc.lexical ?? {}).some(items => items.length)));
  return {
    urn: '', text: text.latin, author: bib.author.kind === 'uncredited' ? '' : bib.author.label,
    obra: bib.work ?? '', cita: bib.reference ?? '',
    bank: { id: text.id, updatedAt: text.updatedAt, title: text.title, pauPassage: isPauPassage(text),
      underlines: doc?.pauCv ? [] : text.editorialUnderlines ?? (national ? [] : doc?.underlines ?? []),
      ...(doc?.pauCv && { pau: doc }),
      ...(national && { national: doc }),
      ...(doc?.textTemplate && { textTemplate: doc }) }
  };
}

// The editor receives a detached copy, never a writable bank record.
window.atlUseBankText = async (text, options = {}) => {
  const current = exam.S;
  if (isPauModel(text)) throw Error('Los modelos orientativos no pertenecen al banco oficial.');
  if (!current) throw Error('Examinator aún no está preparado.');
  const passage = editPassage();
  const canApply = () => editPassage() === passage && (options.canApply?.() ?? true);
  const checkOtherOption = () => {
    const other = passage === current ? current.textoB : current;
    if (isPauPassage(text) && other?.texto?.trim() &&
        samePauPassage(text, other.texto, other.atlBankSource?.id, options.aliases))
      throw Error('Este pasaje ya está en la otra opción del examen.');
  };
  checkOtherOption();
  if (!(await confirmUses([text], current, { ...options, canApply }))) return false;
  if (passage.texto && !window.confirm('¿Usar este texto en lugar del pasaje actual del examen?')) return false;
  if (exam.S !== current || !canApply()) return false;
  checkOtherOption();
  exam.setTextFromLibrary(sourceData(structuredClone(text)));
  return true;
};

async function refreshFromBank() {
  const owner = exam.S;
  const current = editPassage();
  const link = current.atlBankSource;
  if (typeof link?.id !== 'string' || !link.id) return;
  const original = [current.texto, current.refAutor, current.refObra, current.refCita];
  const corpus = await loadBank();
  if (editPassage() !== current || current.atlBankSource !== link ||
      [current.texto, current.refAutor, current.refObra, current.refCita].some((value, index) => value !== original[index])) {
    throw new Error('El examen cambió mientras se consultaba la ficha. Vuelve a intentarlo.');
  }
  const text = corpus.texts.find(item => item.id === link.id);
  if (!text) throw new Error('La ficha ya no está en el banco. El examen conserva su copia.');
  const data = sourceData(text);
  const changes = [data.text, data.author, data.obra, data.cita].some((value, index) => value !== original[index]);
  if (!changes) {
    exam.toast('El latín y la referencia del examen coinciden con el banco.');
    return;
  }
  const question = data.text === current.texto
    ? '¿Copiar la referencia actual del banco?'
    : '¿Copiar el latín y la referencia del banco? El latín se volverá a analizar. Revisa el vocabulario y los subrayados después del cambio.';
  if (!window.confirm(question)) return;
  if (data.text !== current.texto && !await confirmUses([text], owner, { canApply: () => editPassage() === current })) return;
  if (editPassage() !== current || current.atlBankSource !== link || current.texto !== original[0]) return;
  exam.refreshFromBank(data);
  exam.toast('Copia actualizada desde el banco.');
}

async function confirmUses(texts, current, options) {
  if (reviewing) {
    exam.toast('Termina la comprobación de reutilización en curso.', 6500);
    return false;
  }
  reviewing = true;
  try { return await inspectUses(texts, current, options); }
  finally { reviewing = false; }
}

async function inspectUses(texts, current, { excludeId = current?.atlArchiveId, aliases = [], canApply = () => true,
  closePicker = () => {}, scope, reopening = false, beforeWarning = () => {} } = {}) {
  const live = () => exam.S === current && canApply();
  if (!texts.some(text => text.latin?.trim())) return live();
  let matches;
  try {
    const index = await loadUsageIndex();
    matches = texts.flatMap(text => findTextUses(index, text, excludeId, aliases))
      .filter(match => match.document.type !== 'reserva' && (!reopening || match.document.id !== excludeId));
  } catch {
    if (!live()) return false;
    beforeWarning();
    exam.toast('No se pudo consultar el historial académico. Vuelve a intentar la incorporación.', 6500);
    return false;
  }
  if (!live() || !matches.length) return live();
  beforeWarning();
  return new Promise(resolve => {
    let accepted = false;
    const list = usageList(matches, (document, placement) => {
      review.close();
      closePicker();
      window.parent.atlOpenRelated(document, placement).catch(error => exam.toast(error.message, 6500));
    }, { scope: scope ?? examScope(current) });
    const review = exam.modal('Usos anteriores del pasaje', list, [
      { label: 'Volver' }, { label: 'Usar de todos modos', primary: true, onclick: () => { accepted = true; } }
    ], { onClose: () => resolve(accepted && live()) });
  });
}
exam.atlReviewImportedExam = (loaded, current) => confirmUses(
  examPassages(loaded).map(item => ({ latin: item.latin, id: item.sourceId })), current, { excludeId: loaded.atlArchiveId, reopening: true });
exam.atlReviewLibraryUse = async (passage, apply) => {
  const target = editPassage();
  if (await confirmUses([{ latin: passage.text }], exam.S, {
    canApply: () => editPassage() === target && !document.getElementById('lib').classList.contains('hidden'),
    closePicker: () => document.querySelector('#lib [data-act="close"]')?.click()
  })) apply();
};

const latinField = 'textarea[data-k="texto"], textarea[data-lit="texto"]';
const beforeEdit = new WeakMap();
document.addEventListener('focusin', ({ target }) => {
  if (target.matches(latinField) && !unreviewed.has(target)) beforeEdit.set(target, target.value);
});
function applyManual(field, value) {
  field.value = value;
  beforeEdit.set(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function detachManualSource(field, current, original, value) {
  if (field.dataset.k !== 'texto' || !current.atlBankSource) return;
  // A deliberate short excerpt still belongs to the source even when it is below
  // the general duplicate detector's eight-word overlap threshold.
  const excerpt = normalizedLatinKey(value), source = normalizedLatinKey(original);
  if (excerpt && (' ' + source + ' ').includes(' ' + excerpt + ' ')) return;
  if (findTextUses([{ latin: original, document: { type: 'examen', title: current.titulo } }], { latin: value }).length) return;
  delete current.atlBankSource;
  document.querySelector('[data-act="atlBankRefresh"]')?.classList.add('hidden');
}
async function reviewManual(field, value, original = field.value, alreadyEdited = false) {
  const current = exam.S;
  let expected = alreadyEdited ? value : original;
  const canApply = () => field.isConnected && field.value === expected;
  const beforeWarning = () => {
    if (!alreadyEdited) return;
    expected = original;
    applyManual(field, original);
  };
  const accepted = await confirmUses([{ latin: value }], current, { canApply, beforeWarning });
  if (!accepted) {
    if (alreadyEdited && canApply() && exam.S === current) applyManual(field, original);
    return;
  }
  detachManualSource(field, editPassage(), original, value);
  if (expected === value) { beforeEdit.set(field, value); unreviewed.delete(field); }
  else applyManual(field, value);
}
for (const type of ['paste', 'drop']) {
  document.addEventListener(type, event => {
    const field = event.target;
    if (!field.matches(latinField)) return;
    const content = (event.clipboardData ?? event.dataTransfer)?.getData('text/plain');
    if (!content) return;
    event.preventDefault();
    const value = field.value.slice(0, field.selectionStart) + content + field.value.slice(field.selectionEnd);
    void reviewManual(field, value).catch(error => exam.toast(error.message, 6500));
  });
}
document.addEventListener('input', ({ target }) => {
  if (!target.matches(latinField) || !beforeEdit.has(target)) return;
  const original = beforeEdit.get(target);
  if (target.value !== original && target.value.trim()) unreviewed.set(target, exam.S);
  else unreviewed.delete(target);
});
function checkManualChange(field) {
  if (!field?.isConnected || !field.matches(latinField) || !beforeEdit.has(field) || reviewing) return;
  const original = beforeEdit.get(field), value = field.value;
  if (value === original || !value.trim()) return;
  const current = exam.S;
  void reviewManual(field, value, original, true)
    .catch(error => {
      if (field.isConnected && field.value === value && exam.S === current) applyManual(field, original);
      exam.toast(error.message, 6500);
    })
    .finally(() => {
      if (exam.S !== current) return;
      if (!field.isConnected) unreviewed.delete(field);
      if (unreviewed.get(field) === current) checkManualChange(field);
      else exam.persist();
      scheduleAcademicState();
    });
}
document.addEventListener('change', ({ target }) => checkManualChange(target));

document.addEventListener('click', async event => {
  const trigger = event.target.closest('[data-act="atlBank"], [data-act="atlBankRefresh"]');
  if (!trigger || trigger.disabled) return;
  trigger.disabled = true;
  try {
    if (trigger.dataset.act === 'atlBankRefresh') {
      await refreshFromBank();
      return;
    }
    const corpus = await loadBank();
    const panel = document.createElement('div');
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Título, autor, latín o datos de Selectividad';
    search.setAttribute('aria-label', 'Buscar en el banco de textos');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const list = document.createElement('div');
    list.className = 'atl-exam-bank-list';
    panel.className = 'atl-exam-bank-picker';
    panel.append(search);
    const refresh = exam.debounce(refreshUsage, 80);
    const unsubscribe = watchUsageChanges(refresh);
    const onStorage = ({ key }) => { if (!key || isTeacherKey(key)) refresh(); };
    window.addEventListener('storage', onStorage);
    const picker = exam.modal('Banco de textos', panel, [{ label: 'Cerrar' }], { onClose() {
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    } });
    const compare = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
    const groups = corpus.groups ?? groupPauPassages(corpus.texts, pauCvIdentity);
    const aliasesFor = text => groups.membersById.get(text.id) ?? [text];
    const entries = groups.active.map(text => ({
      text, author: authorityOfText(text).author.label,
      key: foldLatin([text.title, ...aliasesFor(text).flatMap(item =>
        [item.title, item.latin, bibliographySearch(item), selectividadLabel(item)])].join(' '))
    }));
    let limit = 50;
    const catalogue = allGrammarTags(corpus);
    const grammar = document.createElement('details');
    grammar.className = 'atl-exam-bank-grammar';
    const grammarTitle = document.createElement('summary');
    grammarTitle.textContent = 'Gramática';
    const filters = createBankFilters(groups.active, catalogue,
      { ...searchFields, grammarOpen: {} }, resetResults, { showPending: false, collapseFamilies: true, membersFor: aliasesFor });
    grammar.append(grammarTitle, filters.panel);
    const filterFields = document.createElement('div');
    filterFields.className = 'atl-exam-bank-filters';
    function control(label, select) {
      const field = document.createElement('label');
      const caption = document.createElement('span');
      caption.textContent = label;
      if (select.hasAttribute('aria-label')) select.setAttribute('aria-label', label);
      field.append(caption, select);
      filterFields.append(field);
    }
    function choice(label, options, value, empty, changed = resetResults) {
      const field = choiceField(label, options, value, empty);
      field.input.addEventListener('change', changed);
      filterFields.append(field.label);
      return field.input;
    }
    const origin = choice('Procedencia', [['only', 'Solo PAU'], ['exclude', 'Excluir PAU']], '', 'Todos',
      () => filters.setExamMode(origin.value));
    const authors = [...new Set(entries.map(entry => entry.author))].sort(compare);
    const author = choice('Autor', authors.map(name => [name, name]), '', 'Todos los autores');
    control('Año de PAU', filters.examYear);
    control('Convocatoria', filters.examSession);
    control('Comunidad', filters.examCommunity);
    control('Modelo', filters.examModel);
    control('Opción', filters.examOption);
    const kinds = historyKinds;
    const previous = choice('Uso anterior', [['used', 'Usados'], ['unused', 'Sin uso registrado'], ...kinds], '', 'Cualquier uso');
    const year = choice('Curso académico', [], '', 'Todos los cursos');
    const order = choice('Orden', [['author', 'Autor'], ['title', 'Título'], ['pau', 'Año de PAU'], ['used', 'Último uso']], 'author', '');
    panel.append(filterFields, grammar, status, list);

    const grammarMatches = new Map();
    function matchesCached(tag, filter) {
      let cache = grammarMatches.get(filter);
      if (!cache) grammarMatches.set(filter, cache = new Map());
      if (!cache.has(tag)) cache.set(tag, matchesBankGrammarTag(tag, filter, catalogue));
      return cache.get(tag);
    }
    const tagsFor = text => bankTagIds(text);
    const usageBadges = new Map(), cachedUses = new Map();
    let usageLookup, usageFailed = false, usageRequest = 0;
    const kindOf = doc => doc.type === 'examen' ? doc.typeOfExam : doc.purpose === 'repaso' ? 'review' : 'notebook';
    const usageDate = doc => doc.date || '';
    function usesOf(text) {
      if (!cachedUses.has(text)) {
        const uses = usageLookup?.(text, aliasesFor(text)).filter(isRecordedUse) ?? [];
        const unique = new Map(uses.map(({document: doc}) => [doc.key ?? doc.id, doc]));
        cachedUses.set(text, [...unique.values()].sort((a, b) => usageDate(b).localeCompare(usageDate(a)) ||
          (b.recordedAt ?? '').localeCompare(a.recordedAt ?? '')));
      }
      return cachedUses.get(text);
    }
    function paintUsage(text, badge) {
      if (!usageLookup) {
        badge.textContent = usageFailed ? 'Historial no disponible' : '';
        return;
      }
      const scoped = usesOf(text).filter(doc => (!year.value || doc.year === year.value) &&
        (!kinds.some(([id]) => id === previous.value) || kindOf(doc) === previous.value));
      const latest = new Map();
      for (const doc of scoped) if (!latest.has(kindOf(doc))) latest.set(kindOf(doc), doc);
      badge.textContent = [...latest].map(([kind, doc]) => [labelOf(kinds, kind) || 'Examen',
        usageDate(doc) || 'Sin fecha de uso', labelOf(levels, doc.level) || 'Nivel sin especificar'].join(' · ')).join(' / ');
    }
    async function refreshUsage() {
      if (!panel.isConnected) return;
      const request = ++usageRequest;
      try {
        const index = await loadUsageIndex();
        if (request !== usageRequest || !panel.isConnected) return;
        usageLookup = indexTextUses(index, { variants: false });
        usageFailed = false;
        const current = year.value;
        const years = [...new Set(index.filter(isRecordedUse).map(({document}) => document.year).filter(Boolean))].sort().reverse();
        year.replaceChildren(new Option('Todos los cursos', ''), ...years.map(value => new Option(value, value)));
        year.value = years.includes(current) ? current : '';
      } catch {
        if (request !== usageRequest || !panel.isConnected) return;
        usageLookup = undefined;
        usageFailed = true;
      }
      cachedUses.clear();
      if (previous.value || year.value || order.value === 'used') showResults();
      else for (const [text, badge] of usageBadges) paintUsage(text, badge);
    }
    const report = message => exam.toast(message, 6000);
    const modal = (...args) => panel.isConnected ? exam.modal(...args) : undefined;
    const saved = notifyUsageChange;
    function register(text, review = false) {
      return review ? registerBankReview(text, modal, saved, report)
        : registerBankExam(text, aliasesFor(text), modal, saved, report);
    }
    async function showHistory(text) {
      try {
        const matches = findTextUses(await loadUsageIndex(), text, undefined, aliasesFor(text));
        if (!panel.isConnected) return;
        showTeacherHistory({ text, matches, modal,
          open: (related, placement) => {
            picker.close();
            window.parent.atlOpenRelated(related, placement).catch(error => report(error.message));
          },
          updated: reopen => { saved(); if (reopen) void showHistory(text); },
          report, register: () => register(text), registerReview: () => register(text, true) });
      } catch (error) { report(error.message); }
    }
    function action(label, handler) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'tbtn';
      control.textContent = label;
      control.addEventListener('click', async () => {
        control.disabled = true;
        try { await handler(); }
        catch (error) { report(error.message); }
        finally { control.disabled = false; }
      });
      return control;
    }
    function resetResults() { limit = 50; showResults(); }

    function showResults() {
      const query = foldLatin(search.value.trim());
      const criteria = filters.read();
      const mode = criteria.exam ? 'only' : criteria.excludeExam ? 'exclude' : '';
      origin.value = mode;
      for (const field of [filters.examYear, filters.examSession, filters.examCommunity, filters.examModel, filters.examOption])
        field.disabled = mode === 'exclude';
      const available = entries.flatMap(entry => {
        if (!entry.key.includes(query) || author.value && author.value !== entry.author) return [];
        const members = aliasesFor(entry.text);
        const witness = members.find(text => matchesPauFilters(text, criteria)) ??
          (matchesPauFilters(entry.text, criteria) ? members[0] : undefined);
        return witness ? [{ ...entry, witness }] : [];
      });
      const matching = available.filter(({text}) => {
        if (year.value || previous.value) {
          if (!usageLookup) return false;
          const inYear = usesOf(text).filter(doc => !year.value || doc.year === year.value);
          if (previous.value === 'unused' ? inYear.length :
              !inYear.some(doc => !previous.value || previous.value === 'used' || kindOf(doc) === previous.value)) return false;
        }
        const ids = tagsFor(text);
        const matches = id => id === infinitiveId ? matchesInfinitive(ids, criteria.infTime, criteria.infVoice)
          : ids.some(tag => matchesCached(tag, id));
        return !criteria.tags.length || (criteria.mode === 'any' ? criteria.tags.some(matches) : criteria.tags.every(matches));
      });
      const byTitle = (a, b) => compare(a.text.title, b.text.title);
      const byAuthor = (a, b) => compare(a.author, b.author) || byTitle(a, b);
      const lastUse = text => usageDate(usesOf(text)[0] ?? {});
      const sort = {
        author: byAuthor, title: (a, b) => byTitle(a, b) || byAuthor(a, b),
        pau: (a, b) => compareSelectividadYear(a.witness, b.witness, true) || byAuthor(a, b),
        used: (a, b) => lastUse(b.text).localeCompare(lastUse(a.text)) || byAuthor(a, b)
      };
      matching.sort(sort[order.value]);
      if (grammar.open) filters.refresh(available.map(entry => entry.text), tagsFor);
      grammarTitle.textContent = criteria.tags.length ? 'Gramática (' + criteria.tags.length + ')' : 'Gramática';
      status.textContent = (previous.value || year.value) && !usageLookup ?
        usageFailed ? 'Historial no disponible. Revisa los registros del Historial.' : 'Consultando el historial…' :
        matching.length ? matching.length + ' textos' : 'No hay textos que coincidan.';
      list.replaceChildren();
      usageBadges.clear();
      for (const { text, witness } of matching.slice(0, limit)) {
        const row = document.createElement('button');
        row.className = 'hbtn atl-exam-bank-text';
        row.type = 'button';
        const title = document.createElement('strong');
        title.textContent = text.title;
        const reference = document.createElement('span');
        reference.textContent = bibliographyLabel(text);
        const excerpt = document.createElement('i');
        excerpt.textContent = text.latin.length > 160 ? text.latin.slice(0, 160) + '…' : text.latin;
        row.append(title);
        if (reference.textContent) row.append(reference);
        if (selectividadMetadata(witness)) {
          const examSource = document.createElement('span');
          examSource.textContent = selectividadLabel(witness);
          row.append(examSource);
        }
        row.append(excerpt);
        const members = aliasesFor(text);
        const choose = async (original, button) => {
          button.disabled = true;
          try {
            if (await window.atlUseBankText(original, { canApply: () => button.isConnected,
              closePicker: picker.close, aliases: members })) picker.close();
          } catch (error) {
            exam.toast(error.message, 6500);
          } finally {
            button.disabled = false;
          }
        };
        row.addEventListener('click', () => choose(witness, row));
        const card = document.createElement('div');
        card.className = 'atl-exam-bank-result';
        card.dataset.sourceId = text.id;
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', text.title);
        const actions = document.createElement('div');
        actions.className = 'atl-exam-bank-actions';
        const badge = document.createElement('span');
        badge.className = 'small muted atl-exam-bank-use';
        usageBadges.set(text, badge);
        paintUsage(text, badge);
        actions.append(action('Marcar usado en examen', () => register(text)),
          action('Marcar usado en repaso', () => register(text, true)),
          action('Historial', () => showHistory(text)));
        const preview = document.createElement('details');
        preview.className = 'atl-exam-bank-preview';
        const summary = document.createElement('summary');
        summary.textContent = 'Previsualizar texto completo';
        const full = document.createElement('i');
        full.textContent = text.latin;
        full.style.cssText = 'display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--text-font,inherit)';
        preview.append(summary, full);
        card.append(row);
        if (members.length > 1) card.append(pauSessionsDisclosure(members, choose));
        card.append(preview, badge, actions);
        list.append(card);
      }
      if (matching.length > limit) {
        const more = document.createElement('button');
        more.className = 'hbtn';
        more.type = 'button';
        more.textContent = 'Mostrar más textos';
        more.addEventListener('click', () => { limit += 50; showResults(); });
        list.append(more);
      }
    }
    search.addEventListener('input', resetResults);
    grammar.addEventListener('toggle', () => { if (grammar.open) showResults(); });
    showResults();
    void refreshUsage();
  } catch (error) {
    exam.toast(error.message || String(error), 7000);
  } finally {
    trigger.disabled = false;
  }
});
