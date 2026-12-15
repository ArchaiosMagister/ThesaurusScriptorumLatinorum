import { lexicalKinds, normalizeLexical, lexicalEntry, lexicalKey, lexicalMatches, lexicalRisk, rankLexicalCandidates,
  buildLexicalIndex, extractExamLexicalUses, extractNotebookLexicalUses, examLexicalEntry, notebookOptionEntries } from './lexical-history-model.js';
import { academicYear, inspectTeacherRecords, isTeacherKey, levelKey, levels, evaluations, notebookScope, notebookPassages } from './teacher-records.js';
import { documentPassageSignature, matchesExamDelivery } from './usage-history-model.js';

// No second database: the authoritative records are the existing academic-use records.
// Older deliveries are reconstructed only when their original revision can be identified.
let records=[], index=null, invalid=0, generation=0, watching=false;
const inBrowser=()=>typeof window!=='undefined'&&typeof document!=='undefined';
const listeners=new Set();
const scopes=new WeakMap();
let mode='all';
const preferenceKey='atl-v1:lexical-preference';
const validMode=value=>['all','exams','off'].includes(value)?value:'all';
function setMode(value,persist=false){
  mode=validMode(value);
  if(persist)try{localStorage.setItem(preferenceKey,mode);}catch{/* Preference remains available in this tab. */}
  if(inBrowser())for(const select of document.querySelectorAll('.atl-lexical-preference select'))select.value=mode;
}
function readMode(){try{return validMode(localStorage.getItem(preferenceKey));}catch{return 'all';}}
function emit(){for(const f of [...listeners])f();}
function reload(){
  let state={records:[],invalid:[]};
  if(inBrowser())try{state=inspectTeacherRecords();}catch{state.invalid=[{}];}
  records=state.records;invalid=state.invalid.length;
  index=buildLexicalIndex(records);
  index.invalid=invalid;index.recovering=false;
  return index;
}
export function getLexicalHistory(){return index??reload();}
export function refreshLexicalHistory(){
  const rev=++generation;
  reload();
  if(!index.missing.length){emit();return Promise.resolve(index);}
  index.recovering=true;emit();
  return recover(index.missing).then(recovered=>{
    if(rev!==generation)return getLexicalHistory();
    index=buildLexicalIndex(records,recovered);index.invalid=invalid;index.recovering=false;
    emit();return index;
  }).catch(()=>{
    if(rev===generation){index.recovering=false;emit();}
    return getLexicalHistory();
  });
}
async function recover(missing){
  const recovered=new Map();
  const examRows=missing.filter(r=>r.record.deliveryRevision&&(r.type==='exam'||r.record.editor==='examinator'));
  if(examRows.length)try{
    const {savedExamDelivery}=await import('./modulos/shared/text-usage.js');
    for(const {key,record} of examRows)try{
      const snapshot=await savedExamDelivery(record.documentId,record.deliveryRevision);
      if(matchesExamDelivery(snapshot,record))recovered.set(key,extractExamLexicalUses(snapshot,record.passages));
    }catch{/* Preserve the gap, never infer from a later draft. */}
  }catch{/* Archive unavailable; still consult the notebook journal. */}
  const notebookRows=missing.filter(r=>r.type!=='exam'&&r.record.editor!=='examinator');
  if(notebookRows.length)try{
    const {WorkspaceRepository}=await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
    const workspace=new WorkspaceRepository();
    const editions=new Map((await workspace.listEditions()).map(({edition})=>[edition.id,edition]));
    const histories=new Map();
    for(const {key,record} of notebookRows)try{
      const matches=edition=>edition&&documentPassageSignature(record.passages)===documentPassageSignature(notebookPassages(edition));
      let edition=editions.get(record.documentId);
      if(edition?.updatedAt!==record.recordedAt||!matches(edition)){
        if(!histories.has(record.documentId))histories.set(record.documentId,await workspace.history(record.documentId));
        edition=histories.get(record.documentId).find(event=>event.timestamp===record.recordedAt&&event.command==='ui.edit-notebook-metadata'&&matches(event.after))?.after;
      }
      if(edition)recovered.set(key,extractNotebookLexicalUses(edition));
    }catch{/* A missing snapshot must not be reported as a verified non-use. */}
  }catch{/* A notebook failure must not discard recovered exam evidence. */}
  return recovered;
}
function startWatching(){
  if(watching||!inBrowser())return;
  watching=true;
  setMode(readMode());
  window.addEventListener('storage',e=>{
    if(!e.key||e.key===preferenceKey)setMode(readMode());
    if(!e.key||isTeacherKey(e.key))void refreshLexicalHistory();
  });
  import('./modulos/shared/text-usage.js').then(({watchUsageChanges})=>{
    watchUsageChanges(()=>void refreshLexicalHistory());
    return refreshLexicalHistory();
  }).catch(()=>void refreshLexicalHistory());
}
export function subscribeLexicalHistory(listener){
  startWatching();listeners.add(listener);return ()=>listeners.delete(listener);
}
const typeLabels={exam:'Examen',review:'Texto de repaso',notebook:'Cuaderno'};
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const n=node('button',text);n.type='button';n.addEventListener('click',fn);return n;};
const levelLabel=id=>levels.find(([key])=>key===id)?.[1]||id||'Nivel sin indicar';
const evaluationLabel=id=>evaluations.find(([key])=>key===String(id))?.[1]||id||'Evaluación sin indicar';
function description(row){
  const r=row.record;
  return [typeLabels[row.type],r.title,r.date||r.recordedAt?.slice(0,10),r.year||'Curso sin indicar',levelLabel(r.level),evaluationLabel(r.evaluation),
    row.positions.map(p=>typeof p==='number'?'Texto '+p:p).join(', ')].filter(Boolean).join(' · ');
}
function useList(rows){
  const ul=node('ul');ul.className='atl-lexical-uses';
  for(const row of rows)ul.append(node('li',description(row)+(row.forms.length?' · '+row.forms.join(', '):'')));
  return ul;
}
function detailsFor(entry,scope){
  const all=lexicalMatches(getLexicalHistory(),entry);
  const same=scope?.year&&scope?.level?lexicalMatches(getLexicalHistory(),entry,{year:scope.year,level:scope.level}):[];
  const dialog=node('dialog');dialog.className='atl-lexical-dialog';
  const heading=node('h3',lexicalKinds[entry.kind]+' · '+entry.value);
  heading.id='atl-lexical-heading-'+crypto.randomUUID();
  dialog.setAttribute('aria-labelledby',heading.id);dialog.append(heading);
  if(same.length)dialog.append(node('p','Usos con este curso académico y nivel: '+same.length));
  if(all.length)dialog.append(useList(all));
  else dialog.append(node('p','No constan usos registrados.'));
  const status=getLexicalHistory();
  if(status.missing.length||status.invalid||status.recovering)dialog.append(node('p','Hay registros sin evidencia léxica verificable. La ausencia de coincidencias no garantiza que nunca se haya usado.'));
  dialog.append(button('Cerrar',()=>dialog.close()));
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
}
let indicatorSubscription=false;
function refreshIndicators(){
  // Notebook controls are assembled in detached subtrees. Query the actual
  // document when records change, rather than pruning not-yet-mounted markers.
  for(const marker of document.querySelectorAll('.atl-lexical-warning')){
    if(scopes.has(marker))paintMarker(marker);
  }
}
function paintMarker(marker){
    const {entry,scope}=scopes.get(marker);
    const all=lexicalMatches(getLexicalHistory(),entry),current=scope();
    const same=current.year&&current.level?lexicalMatches(getLexicalHistory(),entry,{year:current.year,level:current.level}):[];
    const risk=lexicalRisk(getLexicalHistory(),entry,current);
    const count=same.length||all.length;
    marker.hidden=!count;
    marker.dataset.lexicalRisk=String(risk);
    marker.textContent=count?((risk===2?'! Examen':risk===1?'! Repaso/cuaderno':'Uso anterior')+' · '+count):'';
    marker.title=count?'Consultar coincidencias de '+entry.value:'';
    marker.setAttribute('aria-label',marker.title);
}
function indicator(entry,scope){
  if(!entry)return null;
  if(!indicatorSubscription){indicatorSubscription=true;subscribeLexicalHistory(refreshIndicators);}
  const marker=button('',()=>detailsFor(entry,scope()));
  marker.className='atl-lexical-warning';marker.hidden=true;
  scopes.set(marker,{entry,scope});
  return marker;
}
function addMarker(parent,entry,scope,before=null){
  const marker=indicator(entry,scope);if(!marker)return;
  if(before)parent.insertBefore(marker,before);else parent.append(marker);
  paintMarker(marker);
}
export function annotateExamLexical(box,passage,scope){
  if(!box)return;
  // Called explicitly after the native editor updates the exercise. A
  // second input listener + microtask can run before the native mutation.
  for(const marker of box.querySelectorAll('.atl-lexical-warning'))marker.remove();
  for(const input of box.querySelectorAll('input[data-q]')){
    if(!['prev','evol','pref','latin'].includes(input.dataset.q))continue;
    const row=input.closest('.qrow');if(!row)continue;
    const entry=examLexicalEntry(passage,input.dataset.q,Number(input.dataset.k));
    if(entry)addMarker(row.parentNode,entry,scope,row.nextSibling);
  }
  if(!box.querySelector('.atl-lexical-preference'))box.prepend(preferenceControl());
}
export function appendNotebookSlotIndicator(section,option,slotId,edition){
  if(option.kind==='preverb'||!option.enabled)return;
  const slot=option.slots.find(s=>s.id===slotId);
  if(slot&&!slot.sourceAnchor?.reviewRequired)addMarker(section,lexicalEntry(option.kind,slot.value),()=>edition?notebookScope(edition):{});
}
export function appendNotebookBaseIndicators(section,option,edition){
  if(option.kind!=='preverb')return;
  for(const entry of notebookOptionEntries(option)){
    addMarker(section,entry,()=>edition?notebookScope(edition):{});
  }
}
export function preferenceControl(){
  startWatching();
  const label=node('label');label.className='atl-lexical-preference';
  const select=node('select');select.setAttribute('aria-label','Preferencia de usos léxicos');
  for(const [key,text] of [['all','Evitar léxico usado (si hay alternativas)'],['exams','Evitar solo el de exámenes'],['off','No priorizar por usos anteriores']]){
    const option=node('option',text);option.value=key;select.append(option);
  }
  select.value=mode;
  select.addEventListener('change',()=>setMode(select.value,true));
  label.append(node('span','Historial léxico'),select);return label;
}
export function orderExamLexical(candidates,kind,scope){
  startWatching();
  const make=c=>kind==='preverb'?lexicalEntry(kind,c.txt,'Léxico',c.lplain):lexicalEntry(kind,kind==='phonetics'?c.w:c);
  return rankLexicalCandidates(getLexicalHistory(),candidates,make,scope,mode);
}
export function preferNotebookLexical(candidates,kind,edition){
  startWatching();
  if(!inBrowser()||!edition||kind==='preverb'||mode==='off'||!candidates.length)return candidates;
  const scope=notebookScope(edition);
  const risk=c=>{const r=lexicalRisk(getLexicalHistory(),lexicalEntry(kind,c.value),scope);return mode==='exams'?Number(r===2):r;};
  const best=Math.min(...candidates.map(risk));
  return candidates.filter(c=>risk(c)===best);
}
export function notebookHistoricalBases(edition){
  startWatching();
  if(!inBrowser()||!edition||mode==='off')return [];
  const scope=notebookScope(edition);
  if(!scope.year||!scope.level)return [];
  return getLexicalHistory().rows.filter(r=>r.entry.kind==='preverb'&&r.entry.lemma&&r.record.year===scope.year&&r.record.level===scope.level&&(mode!=='exams'||r.type==='exam')).map(r=>r.entry.lemma);
}
export function installLexicalHistoryPanel(panel){
  const original=panel.querySelector('.history-layout');
  const nav=node('div');nav.className='atl-lexical-history-tabs';
  const layout=node('section');layout.className='history-layout atl-lexical-history';layout.hidden=true;
  const heading=node('h2','Historial de léxico'), filters=node('div');filters.className='history-filters';
  const status=node('p');status.setAttribute('role','status');
  const list=node('div');list.className='atl-lexical-history-list';
  const query=node('input');query.type='search';query.placeholder='Palabra, lema o expresión';
  function field(text,input){const label=node('label');label.append(node('span',text),input);filters.append(label);input.addEventListener('input',render);return input;}
  function selector(text,items){const s=node('select');s.append(new Option('Todos',''));for(const [v,t] of items)s.append(new Option(t,v));return field(text,s);}
  field('Buscar léxico',query);
  const year=selector('Curso académico',[]),level=selector('Nivel educativo',levels),evaluation=selector('Evaluación',evaluations),
    type=selector('Tipo de documento',Object.entries(typeLabels)),kind=selector('Ejercicio',Object.entries(lexicalKinds));
  const more=button('Mostrar más',()=>{limit+=100;render(false);});
  let limit=100;
  function render(reset=true){
    if(layout.hidden)return;
    if(reset===true||typeof reset==='object')limit=100;
    const data=getLexicalHistory(),selected=year.value;
    const years=[...new Set(data.rows.map(r=>r.record.year).filter(Boolean))].sort().reverse();
    if([...year.options].slice(1).map(o=>o.value).join('|')!==years.join('|')){
      year.replaceChildren(new Option('Todos',''),...years.map(y=>new Option(y,y)));if(years.includes(selected))year.value=selected;
    }
    const term=normalizeLexical(query.value);
    const rows=data.rows.filter(r=>(!term||[r.entry.value,r.entry.lemma,...r.forms].some(v=>normalizeLexical(v).includes(term)))&&
      (!year.value||r.record.year===year.value)&&(!level.value||r.record.level===level.value)&&(!evaluation.value||String(r.record.evaluation)===evaluation.value)&&
      (!type.value||r.type===type.value)&&(!kind.value||r.entry.kind===kind.value));
    const groups=new Map();
    for(const row of rows){const key=lexicalKey(row.entry);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
    const sorted=[...groups.values()].sort((a,b)=>normalizeLexical(a[0].entry.lemma||a[0].entry.value).localeCompare(normalizeLexical(b[0].entry.lemma||b[0].entry.value),'es'));
    status.textContent=groups.size+' términos · '+rows.length+' usos registrados'+(data.recovering?' · Consultando entregas anteriores…':'')+
      (data.missing.length?' · '+data.missing.length+' registros sin léxico verificable':'')+(data.invalid?' · '+data.invalid+' registros dañados':'');
    const expanded=new Set([...list.querySelectorAll('details[open]')].map(item=>item.dataset.lexicalKey));
    list.replaceChildren();
    for(const group of sorted.slice(0,limit)){
      const entry=group[0].entry,details=node('details');details.className='atl-lexical-history-item';
      details.dataset.lexicalKey=lexicalKey(entry);details.open=expanded.has(details.dataset.lexicalKey);
      const summary=node('summary');const term=node('i',entry.lemma||entry.value);
      summary.append(term,node('span',lexicalKinds[entry.kind]+' · '+group.length+' usos'));
      details.append(summary,useList(group));list.append(details);
    }
    more.hidden=sorted.length<=limit;
  }
  const textButton=button('Textos',showText),lexicalButton=button('Léxico',()=>{
    original.hidden=true;layout.hidden=false;
    textButton.setAttribute('aria-pressed','false');lexicalButton.setAttribute('aria-pressed','true');
    if(!subscribed){subscribed=true;subscribeLexicalHistory(()=>render(false));}
    render();void refreshLexicalHistory();
  });
  function showText(){original.hidden=false;layout.hidden=true;textButton.setAttribute('aria-pressed','true');lexicalButton.setAttribute('aria-pressed','false');}
  nav.append(textButton,lexicalButton);original.before(nav);layout.append(heading,filters,status,list,more);original.after(layout);
  let subscribed=false;
  showText();
  return {showText};
}
