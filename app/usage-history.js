import { latinPreview } from './latin-preview.js';
import { installLexicalHistoryPanel } from './lexical-history.js';
import { extractExamLexicalUses, portableLexicalUses } from './lexical-history-model.js';
import { assertTeacherRecord, evaluations, inspectTeacherRecords, isTeacherKey, levels, localTeacherRecords, putTeacherRecord,
  notebookPassages, examPassages, teacherKey, validateTeacherRow, repairTeacherRecord, withdrawTeacherRecord } from './teacher-records.js';
import { preserveDamagedTeacherRecord, readDamagedTeacherOriginals } from './recovery-history.js';
import { teachingSummary, historyRows, createHistoryFilter, historyRecord, historyDefaults, historyKinds, historyStates, historyStatusFilters, isHistoryUse, isHistoryPending, groupHistoryDocuments, matchesExamDelivery,
  statesForMode, historyKindLabel, labelOf, passageSignature, documentPassageSignature,
  groupHistoryMonths, historyDay, historyUseCounts, historySessionKey, normalizeHistorySession } from './usage-history-model.js';
import { loadArchivedExamUsages, loadHistoryExamDocuments, loadExamVersionCatalogue, savedExam, savedExamDelivery, savedExamVersions, captureExamDelivery, retireSavedExamVersions, removeArchivedExamUsage,
  loadUsageSourceBibliography, notifyUsageChange, watchUsageChanges } from './modulos/shared/text-usage.js';
import { WorkspaceRepository } from './modulos/cuaderno-integrado/storage/workspace-repository.js';
import { normalizedLatinKey } from './modulos/cuaderno-integrado/core/text-duplicates.js';
import { questionDisplayText } from './modulos/cuaderno-integrado/core/edition-operations.js';
import { displayedAcademicSlotValue } from './modulos/cuaderno-integrado/core/academic-engine.js';
import { formattedVocabularyMeaning } from './modulos/cuaderno-integrado/core/vocabulary-format.js';
import { comparisonPanel } from './passage-comparison.js';
import { assertNoPendingRestore } from './workspace-restore-journal.js';

const node = (tag, text) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text });
function field(name, input) {
  const label = node('label');
  label.append(node('span', name), input);
  return { label, input };
}
function selectField(name, choices, value = '', empty = 'Todos') {
  const select = node('select');
  if (empty !== null) select.add(new Option(empty, ''));
  for (const [key, label] of choices) select.add(new Option(label, key));
  select.value = value;
  return field(name, select);
}
function inputField(name, type, value = '') {
  const input = node('input');
  input.type = type;
  input.value = value;
  return field(name, input);
}
function button(label, callback) {
  const control = node('button', label);
  control.type = 'button';
  control.addEventListener('click', callback);
  return control;
}

const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function displayMonth(month) {
  if (!month) return 'Sin fecha';
  const label = monthFormat.format(new Date(month + '-01T00:00:00Z'));
  return label[0].toUpperCase() + label.slice(1);
}
const notebookMatches = (row, edition) => documentPassageSignature(row.passages) ===
  documentPassageSignature(notebookPassages(edition));
const positionLabel = (position, index) => typeof position === 'number' ? 'Texto ' + position : position || 'Texto ' + (index + 1);
const excerptOf = (latin, length) => latinPreview(latin.length > length
  ? latin.slice(0, length).replace(/\s+\S*$/u, '').trimEnd() + '…' : latin);

function notebookAcademicContent(placement) {
  const content = node('div');
  content.className = 'history-academic';
  const vocabulary = placement.vocabulary.filter(entry => entry.included);
  if (vocabulary.length) {
    const list = node('ul');
    for (const entry of vocabulary) {
      const item = node('li');
      item.append(node('i', entry.headword), ' · ' + (entry.meaning
        ? formattedVocabularyMeaning(entry.meaning, entry.glossesSeparated) : 'Significado pendiente'),
      entry.note ? ' (' + entry.note + ')' : '');
      list.append(item);
    }
    content.append(node('strong', 'Vocabulario'), list);
  }
  const questions = placement.questions.filter(question => question.enabled);
  if (questions.length) {
    const list = node('ol');
    for (const question of questions) {
      const item = node('li', questionDisplayText(question));
      if (question.kind === 'choice') {
        const options = node('ol');
        options.type = 'a';
        for (const option of question.options.filter(item => item.enabled)) {
          const words = option.kind === 'preverb' ? [] :
            option.slots.map(slot => displayedAcademicSlotValue(option.kind, slot));
          options.append(node('li', [option.statement.value, words.join(', ')].filter(Boolean).join(' ')));
        }
        item.append(options);
      }
      list.append(item);
    }
    content.append(node('strong', 'Preguntas'), list);
  }
  if (!content.childElementCount) content.append(node('p', 'El pasaje se guardó sin vocabulario ni preguntas.'));
  return content;
}

export function setupUsageHistory(panel, { setStatus, withWorkspaceLock }) {
  const lexicalPanel=installLexicalHistoryPanel(panel);
  const filters = panel.querySelector('#history-filters'), list = panel.querySelector('#history-list');
  const status = panel.querySelector('#history-status'), more = panel.querySelector('#history-more');
  const dialog = panel.querySelector('#history-edit'), form = panel.querySelector('#history-edit-form');
  const editTitle = dialog.querySelector('#history-edit-title'), fields = dialog.querySelector('.history-edit-fields');
  const error = dialog.querySelector('#history-edit-error'), cancel = dialog.querySelector('#history-cancel');
  const submit = form.querySelector('button[type=submit]');
  const search = inputField('Buscar título o texto latino', 'search');
  const view = selectField('Vista', [['cards', 'Por documento'], ['records', 'Por registro'], ['list', 'Lista compacta']], 'cards', null);
  const controls = {
    query: search, mode: selectField('Tipo de uso', [['exam', 'Todos los exámenes'], ...historyKinds]),
    status: selectField('Estado', historyStatusFilters),
    year: selectField('Curso académico', [['unknown', 'Sin especificar']]),
    level: selectField('Nivel educativo', [...levels, ['unknown', 'Sin especificar']]),
    group: selectField('Grupo', []),
    evaluation: selectField('Evaluación', [...evaluations, ['unknown', 'Sin especificar']]),
    order: selectField('Orden', [['newest', 'Más recientes'], ['oldest', 'Más antiguos'], ['title', 'Título dentro del mes']], 'newest', null)
  };
  let remembered;
  try { remembered = normalizeHistorySession(JSON.parse(sessionStorage.getItem(historySessionKey))); }
  catch { remembered = normalizeHistorySession(null); }
  for (const [key,control] of Object.entries(controls)) {
    const value = remembered.filters[key] || '';
    // The available academic years are populated after loading records.
    if (['year','group'].includes(key) && value && ![...control.input.options].some(option=>option.value===value))
      control.input.add(new Option(value,value));
    control.input.value = value;
  }
  view.input.value = remembered.view;
  function downloadRecovery(records, filename) {
    const payload = { format: 'scrinium-teacher-recovery', version: 1,
      exportedAt: new Date().toISOString(), records };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)], {type:'application/json'}));
    const link = node('a');
    link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const toolbar = node('div');
  toolbar.className = 'history-toolbar';
  toolbar.append(search.label, view.label);
  const moreFilters = node('details');
  moreFilters.className = 'history-more-filters';
  moreFilters.open = remembered.advanced;
  const secondary = node('div');
  secondary.className = 'history-secondary-filters';
  secondary.append(controls.year.label, controls.level.label, controls.group.label, controls.evaluation.label, controls.order.label);
  moreFilters.append(node('summary', 'Más filtros y opciones'), secondary);
  filters.append(toolbar, controls.status.label, controls.mode.label, moreFilters);
  const originalsButton = button('Originales recuperados', async event => {
    const control = event.currentTarget;
    control.disabled = true;
    try {
      const originals = await readDamagedTeacherOriginals();
      if (!originals.length) { setStatus('No hay originales de registros reparados.'); return; }
      downloadRecovery(originals.map(({key,raw,id,date}) => ({key,raw,id,date})),
        'Scrinium-originales-docentes.json');
    } catch (issue) { setStatus(issue.message); }
    finally { control.disabled = false; }
  });
  originalsButton.className = 'history-recovery-download';
  moreFilters.append(originalsButton);
  const overview=node('details');
  overview.className='teaching-overview';
  const report=node('div');
  overview.append(node('summary','Contenidos por grupo y calendario'),report);
  filters.after(overview);
  let selectedDay='';
  function drawOverview(rows) {
    report.replaceChildren(node('p','Usos realizados, entregados o archivados según los filtros actuales.'));
    const groups=teachingSummary(rows,sourceFor);
    if(!groups.size)report.append(node('p','Sin usos confirmados.'));
    for(const [name,authors] of groups){
      const section=node('details');
      section.append(node('summary',name+' · '+authors.size+(authors.size===1?' autor':' autores')));
      const maximum=Math.max(...Array.from(authors.values(),titles=>titles.size));
      for(const [author,titles] of authors){
        const line=node('p');
        const bar=node('meter');
        bar.min=0;bar.max=maximum;bar.value=titles.size;
        bar.setAttribute('aria-label','Lecturas de '+author);
        line.append(bar,node('strong',' '+author+' ('+titles.size+') · '),[...titles].join(' · '));
        section.append(line);
      }
      report.append(section);
    }
    report.append(node('h3','Calendario de registros'),node('p','Si falta la fecha de uso se muestra la de registro.'));
    const days=new Map();
    for(const row of rows){
      const day=historyDay(row);
      if(day)days.set(day,(days.get(day)||0)+1);
    }
    const months=[...new Set([...days.keys()].map(day=>day.slice(0,7)))].sort().reverse();
    if(!months.length)return;
    const month=selectField('Mes',months.map(key=>[key,displayMonth(key)]),selectedDay.slice(0,7)||months[0],null);
    const grid=node('div');grid.className='history-calendar';
    function choose(day){
      selectedDay=day;
      clearLocated(false);
      render({keepPosition:true});
      report.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    }
    function drawMonth(){
      const key=month.input.value;
      const [year,m]=key.split('-').map(Number);
      grid.replaceChildren(...['L','M','X','J','V','S','D'].map(d=>node('strong',d)));
      for(let i=1;i<=new Date(year,m,0).getDate();i++){
        const day=key+'-'+String(i).padStart(2,'0');
        const count=days.get(day);
        const cell=count?button(i+' · '+count,()=>choose(day)):node('span',i);
        if(i===1)cell.style.gridColumnStart=String((new Date(year,m-1,1).getDay()+6)%7+1);
        if(count){
          cell.setAttribute('aria-label',day+' · '+count+' registros');
          cell.setAttribute('aria-pressed',String(day===selectedDay));
        }
        grid.append(cell);
      }
    }
    month.input.onchange=drawMonth;
    report.append(month.label,grid);
    drawMonth();
  }
  overview.ontoggle=()=>{if(overview.open)drawOverview(filterLoadedHistory(filterValues()));};
  const dayFilter=node('div');
  overview.after(dayFilter);
  const workspace = new WorkspaceRepository();
  let rows = [], filterLoadedHistory = createHistoryFilter(rows), sources = new Map(), counts = new Map(), editions = new Map(), limit = remembered.limit;
  let versionDocuments = new Map(), versionCatalogueAvailable = false;
  const localFiles = node('details');localFiles.className='history-local-files';localFiles.hidden=true;
  list.after(localFiles);
  let request = 0, pending = false, editing = null, busy = false, loadError = '', damaged = [];
  let latinKeys = new Map();
  const keyOf = ({ latin }) => {
    if (!latinKeys.has(latin)) latinKeys.set(latin, normalizedLatinKey(latin));
    return latinKeys.get(latin);
  };

  const filterValues = () => Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.input.value]));
  let returning = true, rendered = false, renderingOpened = new Set(), viewTimer;
  let locatedIdentity='';
  const located=node('section');
  located.className='history-located';located.hidden=true;
  located.setAttribute('aria-label','Registro localizado');
  list.before(located);
  const historyIdentity=row=>row.key||'archive:'+row.documentId;
  function clearLocated(restore=true){
    if(!locatedIdentity)return;
    locatedIdentity='';located.hidden=true;located.replaceChildren();
    if(restore)restorePosition(remembered.position);
  }
  function renderLocated(){
    if(!locatedIdentity)return;
    const row=rows.find(item=>historyIdentity(item)===locatedIdentity);
    if(!row){clearLocated();setStatus('El registro ya no está disponible.');return;}
    const close=button('Volver a mis filtros',()=>{clearLocated();rememberView();});
    located.replaceChildren(node('p','Registro localizado por la búsqueda global. Tus filtros no han cambiado.'),close,card(row,true));
    located.hidden=false;
  }
  const openDisclosures = () => [...list.querySelectorAll('details[data-history-disclosure][open]')]
    .map(detail => detail.dataset.historyDisclosure);
  function capturePosition() {
    const top = panel.getBoundingClientRect().top;
    const card = [...list.querySelectorAll('[data-history-identity]')]
      .find(item => item.getBoundingClientRect().bottom > top);
    return {scroll:panel.scrollTop, identity:card?.dataset.historyIdentity ?? '',
      offset:card ? card.getBoundingClientRect().top - top : 0};
  }
  function restorePosition(position) {
    if (!position || panel.hidden) return;
    const card = position.identity && [...list.querySelectorAll('[data-history-identity]')]
      .find(item => item.dataset.historyIdentity === position.identity);
    if (card && position.scroll > 0) panel.scrollTop +=
      card.getBoundingClientRect().top - panel.getBoundingClientRect().top - position.offset;
    else panel.scrollTop = position.scroll;
  }
  function rememberView() {
    if (panel.hidden || returning || !rendered || locatedIdentity) return;
    remembered = normalizeHistorySession({filters:filterValues(),view:view.input.value,
      advanced:moreFilters.open,limit,opened:openDisclosures(),position:capturePosition()});
    try { sessionStorage.setItem(historySessionKey,JSON.stringify(remembered)); }
    catch { /* Optional, per-tab view state must not block editing. */ }
  }
  function scheduleRememberView() {
    clearTimeout(viewTimer);
    viewTimer = setTimeout(rememberView,150);
  }
  panel.addEventListener('atl-history-leave',()=>{
    clearTimeout(viewTimer);
    rememberView();
    clearLocated(false);
    returning = true;
  });
  panel.addEventListener('scroll',scheduleRememberView,{passive:true});
  moreFilters.addEventListener('toggle',scheduleRememberView);
  list.addEventListener('toggle',scheduleRememberView,true);
  window.addEventListener('pagehide',rememberView);
  function sourceFor(row, passage, index) {
    const stored = passage.bibliography ?? row.bibliography?.[index];
    const bank = sources.get(passage.sourceId);
    return { author: stored?.author || bank?.author || 'Autor sin identificar', title: stored?.title || bank?.title,
      attribution: [stored?.author || bank?.author || 'Autor sin identificar',
        stored?.work || bank?.work, stored?.reference || bank?.reference].filter(Boolean).join(' · ') };
  }

  function disclosure(summary, identity, fill) {
    const details = node('details');
    details.dataset.historyDisclosure = identity;
    details.append(summary);
    if (renderingOpened.has(identity)) {
      details.open = true;
      fill(details);
    }
    details.addEventListener('toggle', () => {
      if (details.open && details.childElementCount === 1) fill(details);
    });
    return details;
  }

  function passageItem(row, passage, index, compact, identity) {
    const item = node('li');
    item.className = 'history-passage';
    const { title, attribution } = sourceFor(row, passage, index);
    const position = positionLabel(passage.position, index);
    const uses = counts.get(keyOf(passage)) ?? 0;
    const count = node('small', uses === 1 ? '1 uso registrado' : uses + ' usos registrados');
    count.className = 'history-count';
    const summary = node('summary');
    if (compact) {
      const snippet = node('span', ' — ' + excerptOf(passage.latin, 120));
      snippet.lang = 'la';
      summary.append(node('strong', [position, title].filter(Boolean).join(' · ')), snippet, count);
    } else {
      const heading = node('h5', title || (row.passages.length > 1 ? position : ''));
      const meta = node('div');
      meta.className = 'history-passage-meta';
      if (row.passages.length > 1 && title) meta.append(node('strong', position));
      meta.append(count);
      item.append(meta);
      if (heading.textContent) item.append(heading);
      const author = node('p', attribution);
      author.className = 'history-attribution';
      item.append(author);
      const preview = node('p', excerptOf(passage.latin, 520));
      preview.className = 'history-excerpt';
      preview.lang = 'la';
      item.append(preview);
      const context = node('span', ' · ' + (title || position));
      context.className = 'history-visually-hidden';
      summary.append(node('span', 'Leer texto completo'), node('span', 'Plegar texto'), context);
    }
    const details = disclosure(summary, identity + ':text:' + index, element => {
      const full = node('p', passage.latin);
      full.lang = 'la';
      full.className = 'history-exact';
      element.append(full,button('Acciones del pasaje',()=>window.scriniumPassage(passage.latin,passage.sourceId)));
    });
    item.append(details);
    return item;
  }

  function notebookMaterials(row, identity) {
    return disclosure(node('summary', 'Vocabulario y preguntas'), identity + ':materials', async details => {
      const content = node('div', 'Consultando la entrega guardada…');
      content.className = 'history-materials';
      content.setAttribute('aria-live', 'polite');
      details.append(content);
      try {
        const edition = editions.get(row.documentId);
        const saved = edition?.updatedAt === row.recordedAt && notebookMatches(row, edition) ? edition :
          (await workspace.history(row.documentId)).find(event => event.timestamp === row.recordedAt &&
            event.command === 'ui.edit-notebook-metadata' && notebookMatches(row, event.after))?.after;
        if (!saved) {
          content.textContent = 'Se conserva el texto de la entrega. El vocabulario y las preguntas de esa versión no están disponibles.';
          return;
        }
        content.replaceChildren();
        for (const placement of saved.placements) {
          if (!placement.text.latin.trim()) continue;
          const passage = node('details');
          passage.open = saved.placements.length === 1;
          passage.append(node('summary', [placement.text.title, placement.text.author].filter(Boolean).join(' · ')),
            notebookAcademicContent(placement));
          content.append(passage);
        }
      } catch {
        content.textContent = 'No se pudo consultar la entrega guardada.';
      }
    });
  }

  function compareHistoryPair(row, trigger) {
    const first=row.passages.find(p=>p.position==='Texto A');
    const second=row.passages.find(p=>p.position==='Texto B');
    if(!first||!second)return;
    const passage=(p,id)=>({id,latin:p.latin,title:p.bibliography?.title||'Texto '+id,
      attribution:[p.bibliography?.author,p.bibliography?.work,p.bibliography?.reference].filter(Boolean).join(' · ')});
    const modal=node('dialog');modal.className='atl-history-comparison';
    modal.setAttribute('aria-label','Comparar pasajes');
    const close=button('Cerrar',()=>modal.close());
    modal.append(node('h2','Comparar pasajes'),comparisonPanel(passage(first,'A'),[passage(second,'B')],{choose:false}),close);
    modal.addEventListener('close',()=>{modal.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
    document.body.append(modal);modal.showModal();close.focus({preventScroll:true});
  }
  function isExamHistoryRow(row) {
    return row.mode !== 'notebook' &&
      (row.mode !== 'review' || row.archive || row.record?.editor === 'examinator');
  }
  async function viewDelivery(row, trigger) {
    try { assertTeacherRecord(row.key,row.record); }
    catch (issue) {setStatus(issue.message);return;}
    const modal=node('dialog');modal.className='history-delivery-dialog history-document-modal';
    modal.setAttribute('aria-label','Entrega registrada');
    const heading=node('h2',row.title);
    const description=node('p','Pasajes cuyo uso consta en el registro: '+
      (row.passages.map((p,index)=>positionLabel(p.position,index)).join(' · ')||'Sin pasajes conservados'));
    description.className='history-meta';
    const note=node('p','Consultando la copia completa…');note.setAttribute('role','status');
    const content=node('div');content.className='history-delivery-content';
    const close=button('Cerrar',()=>modal.close());
    modal.append(heading,description,note,content,close);
    modal.addEventListener('close',()=>{modal.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});if(pending&&!panel.hidden)void refresh();},{once:true});
    panel.append(modal);modal.showModal();close.focus({preventScroll:true});
    function passagesOnly(message) {
      if(!modal.open)return;
      note.textContent=message;
      content.replaceChildren();
      for(const [index,p] of row.passages.entries()){
        const title=node('h3',positionLabel(p.position,index));
        const latin=node('p',p.latin);latin.lang='la';latin.className='history-exact';
        content.append(title,latin);
      }
    }
    if(!row.record.deliveryRevision){
      passagesOnly('Registro anterior sin una revisión completa identificada. Se muestran los pasajes exactos conservados, no una edición posterior.');
      return;
    }
    try{
      const snapshot=await savedExamDelivery(row.documentId,row.record.deliveryRevision);
      if(!modal.open)return;
      if(!matchesExamDelivery(snapshot,row.record)){
        passagesOnly('La revisión completa registrada no está disponible en este dispositivo. Se conservan los pasajes exactos.');
        return;
      }
      const rendered=await window.atlRenderHistoricalExam(snapshot);
      if(!modal.open)return;
      assertTeacherRecord(row.key,row.record);
      const frame=node('iframe');frame.title='Documento de la entrega en modo lectura';
      frame.setAttribute('sandbox','');frame.referrerPolicy='no-referrer';
      // The native renderer is reused, but the historical HTML is inert and
      // cannot invoke the editor, access storage or load external resources.
      frame.srcdoc='<!doctype html><html lang="es"><head><meta charset="utf-8">'+
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">'+
        '<style>html,body{margin:0;background:#fff;color:#111;overflow:auto}'+
        String(rendered.css).replace(/<\/style/gi,'<\\/style')+'</style></head><body>'+
        rendered.html+'</body></html>';
      content.replaceChildren(frame);
      note.textContent='Copia completa conservada al registrar el uso. Solo lectura; los pasajes registrados se indican arriba.';
    }catch(issue){
      passagesOnly('No se pudo mostrar la revisión completa: '+issue.message+' Se conservan los pasajes registrados.');
    }
  }
  function openDocumentVersions(row, trigger) {
    const id=row.documentId;
    if(!id||busy||dialog.open||panel.querySelector('.history-document-modal[open]'))return;
    const modal=node('dialog');modal.className='history-document-modal history-delivery-dialog history-version-dialog';
    modal.setAttribute('aria-label','Versiones del documento');
    const heading=node('h2','Versiones del documento');
    const title=node('p',versionDocuments.get(id)?.title||row.title||'Documento guardado');
    title.className='history-meta';
    const version=selectField('Versión',[],'',null);
    const preview=node('div');preview.className='history-version-preview atl-version-preview';
    const feedback=node('p');feedback.setAttribute('role','status');
    const note=node('p','Las versiones son copias de trabajo. Retirarlas no borra el registro docente ni las entregas conservadas.');
    note.className='history-note';
    let entries=[],loading=false,working=false,request=0;
    const recover=button('Abrir como borrador independiente',()=>void restore());recover.className='history-primary';
    const removeOne=button('Eliminar versión',()=>void retire(false));
    const removeAll=button('Eliminar del archivo de versiones',()=>void retire(true));
    const close=button('Cerrar',()=>{if(!working)modal.close();});
    const actions=node('div');actions.className='history-actions';
    actions.append(recover,removeOne,removeAll,close);
    modal.append(heading,title,version.label,preview,feedback,note,actions);
    const controls=()=>{
      const selectable=entries.length>0&&version.input.value!=='';
      version.input.disabled=working||loading||!entries.length;
      recover.disabled=removeOne.disabled=removeAll.disabled=working||loading||!selectable;
      close.disabled=working;
    };
    function paint(){
      preview.replaceChildren();
      const entry=entries[Number(version.input.value)];
      if(entry&&version.input.value!==''){
        for(const [label,p] of [['Texto A',entry.snapshot],['Texto B',entry.snapshot.textoB],['Literatura',entry.snapshot.literatura]]){
          if(!p?.texto?.trim())continue;
          preview.append(node('h3',label+(p.titulo?' · '+p.titulo:'')));
          const latin=node('p',p.texto);latin.lang='la';latin.className='history-exact';
          preview.append(latin);
        }
      }
      controls();
    }
    async function load(){
      const token=++request;
      entries=[];loading=true;
      version.input.replaceChildren(new Option('Consultando…',''));preview.replaceChildren();controls();
      feedback.textContent='';
      try{
        const data=await savedExamVersions(id);
        if(!modal.open||token!==request)return;
        entries=data;
        version.input.replaceChildren(...entries.map((entry,i)=>new Option(
          (entry.current?'Actual':'Anterior '+(i+(entries[0]?.current?0:1)))+' · '+
          (entry.savedAt?new Date(entry.savedAt).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'}):'Sin fecha')+
          (entry.snapshot.atlArchiveRevision?' · '+entry.snapshot.atlArchiveRevision.slice(0,8):''),String(i))));
        if(!entries.length){
          version.input.add(new Option('No hay versiones completas',''));
          feedback.textContent='No quedan versiones de trabajo. El Historial se conserva.';
        }
        version.input.value=entries.length?'0':'';
        paint();
      }catch(issue){if(modal.open&&token===request)feedback.textContent=issue.message;}
      finally{if(token===request){loading=false;controls();}}
    }
    async function retire(all){
      if(working||loading||!entries.length||version.input.value==='')return;
      const expected=entries,index=Number(version.input.value);
      if(!window.confirm((all?'¿Eliminar todas las versiones de este documento del catálogo?':'¿Eliminar esta versión del catálogo?')+
        ' El Historial y los registros de uso se conservarán.'))return;
      working=true;controls();feedback.textContent='';
      try{
        await retireSavedExamVersions(id,expected,all?null:index);
        if(!modal.open)return;
        await load();
        feedback.textContent=all?'Documento retirado del archivo de versiones.':'Versión eliminada del catálogo.';
      }catch(issue){feedback.textContent=issue.message;}
      finally{working=false;controls();}
    }
    async function restore(){
      if(working||loading||version.input.value==='')return;
      const entry=entries[Number(version.input.value)];
      if(!entry)return;
      if(!window.confirm('¿Recuperar esta versión como borrador independiente? Sustituirá el editor activo, no el documento archivado. Guarda antes cualquier borrador que quieras conservar por separado.'))return;
      modal.close();
      try{
        await window.atlOpenRelated({id,type:'examen'},undefined,
          {duplicate:{mode:'recover-version',entry}});
      }catch(issue){setStatus(issue.message);}
    }
    version.input.addEventListener('change',paint);
    modal.addEventListener('cancel',event=>{if(working)event.preventDefault();});
    modal.addEventListener('close',()=>{
      modal.remove();
      if(trigger.isConnected)trigger.focus({preventScroll:true});
      if(pending&&!panel.hidden)void refresh();
    },{once:true});
    panel.append(modal);modal.showModal();close.focus({preventScroll:true});
    void load();
  }
  function versionAction(row) {
    const related = row.related?.type === 'examen' ? row.related : null;
    if (!isExamHistoryRow(row)) return null;
    const item = versionDocuments.get(row.documentId);
    if (!item && (versionCatalogueAvailable || !related)) return null;
    const label = item ? item.count + (item.count === 1 ? ' versión…' : ' versiones…') : 'Versiones…';
    const control = button(label, event => openDocumentVersions(row,event.currentTarget));
    control.title = 'Consultar las versiones de este documento';
    return control;
  }
  function card(row, compact, {includeVersions = true} = {}) {
    const article = node('article');
    const identity = row.key || 'archive:' + row.documentId;
    article.dataset.historyIdentity = identity;
    article.className = 'history-card ' + (compact ? 'history-compact' : 'history-reading') + (row.key ? '' : ' history-archive');
    if (row.key) article.dataset.recordKey = row.key;
    else article.dataset.archiveId = row.documentId;
    if (row.font) article.style.setProperty('--history-latin-font', JSON.stringify(row.font) + ', var(--atl-display-font)');
    article.append(node('h4', row.title));
    const date = historyDay(row);
    const meta = node('p', [historyKindLabel(row), row.fulfilledPreparation?'Preparación completada':labelOf(historyStates, row.status), row.date || (date ? 'Registro del ' + date : 'Sin fecha'),
      row.year, labelOf(levels, row.level), row.group, row.evaluation && labelOf(evaluations, row.evaluation) + ' evaluación'].filter(Boolean).join(' · '));
    meta.className = 'history-meta';
    article.append(meta);
    function passageList(first, end, pair = false) {
      const passages = node('ul');
      passages.className = 'history-passages' + (pair ? ' history-paired' : '');
      for (let index = first; index < end; index++)
        passages.append(passageItem(row, row.passages[index], index, compact, identity));
      return passages;
    }
    const pair = row.passages[0]?.position === 'Texto A' && row.passages[1]?.position === 'Texto B';
    const end = row.mode === 'notebook' && !compact ? Math.min(2, row.passages.length) : row.passages.length;
    article.append(passageList(0, end, pair));
    if (row.passages.length > end) {
      article.append(disclosure(node('summary', 'Ver otros pasajes (' + (row.passages.length - end) + ')'),
        identity + ':more', details => details.append(passageList(end, row.passages.length))));
    }
    if (row.mode === 'notebook') article.append(notebookMaterials(row, identity));
    if (!row.key) {
      const note = node('p', 'Archivo conservado; la realización no está confirmada en el registro docente.');
      note.className = 'history-note';
      article.append(note);
    }
    const actions = node('div');
    actions.className = 'history-actions';
    const delivery=isExamHistoryRow(row)&&Boolean(row.key)&&isHistoryUse(row);
    const exactDelivery=delivery&&row.record.deliveryRevision;
    if(delivery)actions.append(button(row.mode==='review'?'Ver repaso entregado':'Ver examen realizado',
      event=>void viewDelivery(row,event.currentTarget)));
    if (row.related && !exactDelivery) {
      const open = button(row.mode === 'notebook' ? 'Abrir cuaderno actual' : 'Abrir documento guardado', async event => {
        const control = event.currentTarget;
        control.disabled = true;
        try { await window.atlOpenRelated(row.related); }
        catch (issue) { setStatus(issue.message); }
        finally { control.disabled = false; }
      });
      if (row.mode !== 'notebook') open.title = delivery
        ? 'Abrir la copia de trabajo local; no acredita la revisión realizada'
        : 'Consultar el vocabulario y las preguntas del documento guardado';
      actions.append(open);
      if (row.related.type === 'examen') actions.append(button('Duplicar como borrador', async event => {
        const control = event.currentTarget;
        control.disabled = true;
        try { await window.atlOpenRelated(row.related, undefined, { duplicate: true }); }
        catch (issue) { setStatus(issue.message); }
        finally { control.disabled = false; }
      }));
    }
    if (includeVersions) {
      const versions = versionAction(row);
      if (versions) actions.append(versions);
    }
    if (exactDelivery || row.related?.type === 'examen') actions.append(button('Crear variante…', async event => {
      const control=event.currentTarget;control.disabled=true;
      try{
        const related=exactDelivery?{id:row.documentId,type:'examen'}:row.related;
        const duplicate=exactDelivery?{mode:'delivery-variant',key:row.key,revision:row.record.deliveryRevision}:'variant';
        await window.atlOpenRelated(related,undefined,{duplicate});
      }
      catch(issue){setStatus(issue.message);}
      finally{control.disabled=false;}
    }));
    if(pair)actions.append(button('Comparar A y B',event=>compareHistoryPair(row,event.currentTarget)));
    actions.append(button(row.key ? 'Editar registro' : 'Registrar uso', () => openEdit(row)));
    actions.append(button(row.key ? 'Quitar registro' : 'Quitar del historial', event => void remove(row, event.currentTarget)));
    article.append(actions);
    return article;
  }
  function documentCard(group) {
    if (group.members.length === 1) return card(group.members[0], false);
    const identity = 'document:' + group.documentKey;
    const article = node('article');
    article.className = 'history-document';
    article.dataset.historyIdentity = identity;
    article.dataset.documentId = group.documentId;
    const archiveRow = group.members.find(row => !row.key);
    const representative = archiveRow ?? group.members[0];
    const versionDocument = versionDocuments.get(group.documentId);
    article.append(node('h4', versionDocument?.title || representative.title));
    const deliveries=group.members.filter(isHistoryUse).sort((a,b)=>historyDay(b).localeCompare(historyDay(a))||
      (b.recordedAt??'').localeCompare(a.recordedAt??''));
    const lastUse=deliveries[0];
    const used = deliveries.length;
    const pending = group.members.filter(isHistoryPending).length;
    const meta = node('p', [group.members.length + ' registros',
      used ? used + (used === 1 ? ' uso registrado' : ' usos registrados') : '',
      pending ? pending + (pending === 1 ? ' preparación o registro pendiente' : ' preparaciones o registros pendientes') : ''].filter(Boolean).join(' · '));
    meta.className = 'history-meta';
    article.append(meta);
    if(lastUse){
      const details=node('p',['Último uso: '+labelOf(historyStates,lastUse.status),historyDay(lastUse),
        lastUse.year,labelOf(levels,lastUse.level),lastUse.evaluation&&labelOf(evaluations,lastUse.evaluation)+' evaluación'].filter(Boolean).join(' · '));
      details.className='history-meta';article.append(details);
    }
    const passage = representative.passages[0];
    if (passage) {
      const excerpt = node('p', excerptOf(passage.latin, 240));
      excerpt.className = 'history-excerpt';excerpt.lang = 'la';
      article.append(excerpt);
    }
    const actions = node('div');actions.className = 'history-actions';
    const working = group.members.find(row => isHistoryPending(row) && row.related?.type === 'examen');
    if (working) actions.append(button('Continuar edición', async event => {
      const trigger = event.currentTarget;trigger.disabled = true;
      try { await window.atlOpenRelated(working.related); }
      catch (issue) { setStatus(issue.message); }
      finally { trigger.disabled = false; }
    }));
    if(lastUse&&lastUse.key&&isExamHistoryRow(lastUse)){
      const view=button(used===1?(lastUse.mode==='review'?'Ver repaso entregado':'Ver examen realizado'):'Ver último uso',
        event=>void viewDelivery(lastUse,event.currentTarget));
      view.className='history-primary';actions.append(view);
    }
    const versions = versionAction(representative);
    if (versions) actions.append(versions);
    if (actions.childElementCount) article.append(actions);
    article.append(disclosure(node('summary','Ver registros (' + group.members.length + ')'), identity + ':records', details => {
      const records = node('div');records.className = 'history-document-records';
      for (const row of group.members) records.append(card(row, false, {includeVersions:false}));
      details.append(records);
    }));
    return article;
  }
  function renderLocalFiles() {
    // Removing a use reference is not deleting a local file. These copies
    // have a recovery path here without reactivating the academic record.
    const active=new Set(rows.filter(isExamHistoryRow).map(row=>row.documentId));
    const orphans=[...versionDocuments.values()].filter(item=>!active.has(item.id))
      .sort((a,b)=>a.title.localeCompare(b.title,'es')||a.id.localeCompare(b.id));
    localFiles.hidden=!orphans.length;
    localFiles.replaceChildren();
    if(!orphans.length)return;
    const summary=node('summary','Archivos locales sin registro activo ('+orphans.length+')');
    const note=node('p','Copias recuperables de este dispositivo. No se añaden al registro de usos.');
    note.className='history-note';
    const entries=node('ul');
    for(const item of orphans){
      const li=node('li');
      const title=node('span',item.title);
      const control=versionAction({documentId:item.id,title:item.title,mode:'unknown'});
      li.append(title);
      if(control)li.append(control);
      entries.append(li);
    }
    localFiles.append(summary,note,entries);
  }
  function render({keepPosition = false} = {}) {
    const position = returning ? remembered.position : keepPosition ? capturePosition() : null;
    renderingOpened = new Set(returning ? remembered.opened : openDisclosures());
    const values = filterValues();
    const matching = filterLoadedHistory(values);
    if(selectedDay && !matching.some(row=>historyDay(row)===selectedDay))selectedDay='';
    if(overview.open)drawOverview(matching);
    dayFilter.replaceChildren();
    if(selectedDay)dayFilter.append(button(selectedDay+' × Quitar fecha',()=>{selectedDay='';render();}));
    const visible = selectedDay ? matching.filter(row=>historyDay(row)===selectedDay) : matching;
    const grouped = view.input.value === 'cards';
    const entriesToRender = grouped ? groupHistoryDocuments(visible) : visible;
    const count = visible.reduce((n, row) => n + row.passages.length, 0);
    const archived = visible.filter(row => !row.key).length;
    status.textContent = visible.length + ' registros · ' + count + ' pasajes' +
      (archived ? ' · ' + archived + ' sin registro docente' : '') +
      (grouped && entriesToRender.length !== visible.length ? ' · ' + entriesToRender.length + ' documentos' : '') + (loadError ? ' · ' + loadError : '');
    const sections = [];
    let remaining = limit;
    for (const [month, entries] of groupHistoryMonths(entriesToRender, values.order)) {
      if (remaining <= 0) break;
      const section = node('section');
      section.className = 'history-month';
      const heading = node('h3', displayMonth(month));
      heading.className = 'history-month-title';
      section.append(heading, ...entries.slice(0, remaining).map(row => grouped ? documentCard(row) : card(row, view.input.value === 'list')));
      sections.push(section);
      remaining -= entries.length;
    }
    list.replaceChildren(...sections);
    renderLocalFiles();
    renderingOpened = new Set();
    if (damaged.length) {
      const warning = node('section');
      warning.className = 'history-card';
      warning.append(node('h3', 'Registros docentes que requieren recuperación'),
        node('p', damaged.length + ' registros no se pueden interpretar. Se conservan sus datos originales. La sincronización y las comprobaciones de uso seguirán protegidas hasta resolverlos.'));
      const details = node('details'), summary = node('summary','Identificadores de registros dañados');
      const identifiers = node('ul');
      for (const item of damaged) identifiers.append(node('li', item.key));
      details.append(summary, identifiers);
      warning.append(details, button('Descargar registros dañados', () => {
        downloadRecovery(damaged.map(({key,raw}) => [key,raw]), 'Scrinium-registros-docentes-danados.json');
      }));
      const repair = node('details');
      repair.className = 'history-repair';
      repair.append(node('summary','Reparar un registro'));
      const selector = selectField('Registro', damaged.map((item,index) => [item.key, 'Registro ' + (index + 1)]), damaged[0].key, null);
      const identifier = node('p');
      identifier.className = 'history-recovery-id';
      const raw = node('textarea');
      raw.rows = 7; raw.spellcheck = false;
      const explanation = node('p','Corrige únicamente los datos que puedas verificar. Se conservará una copia exacta del original antes de sustituirlo.');
      const result = node('p');
      result.setAttribute('role','status');
      function selectRecord() {
        const item = damaged.find(entry => entry.key === selector.input.value);
        identifier.textContent = item?.key ?? '';
        raw.value = item?.raw ?? '';
        result.textContent = item?.message ?? '';
      }
      selector.input.addEventListener('change', selectRecord);
      selectRecord();
      const apply = button('Validar y reparar', async () => {
        if (busy) return;
        const item = damaged.find(entry => entry.key === selector.input.value);
        const replacement = raw.value;
        if (!item || !window.confirm('¿Sustituir el registro por este JSON corregido? Se conservará el original.')) return;
        busy = true; apply.disabled = selector.input.disabled = raw.disabled = true;
        try {
          await withWorkspaceLock(() => repairTeacherRecord(item, replacement, preserveDamagedTeacherRecord));
          notifyUsageChange();
          setStatus('Registro reparado. Original disponible en «Originales recuperados».');
          pending = true;
        } catch (issue) { result.textContent = issue.message; }
        finally {
          busy = false; apply.disabled = selector.input.disabled = raw.disabled = false;
          if (pending) await refresh();
        }
      });
      repair.append(explanation, selector.label, identifier, field('JSON del registro',raw).label, result, apply);
      warning.append(repair);
      list.prepend(warning);
    }
    if (!visible.length && !loadError) list.append(node('p', 'No hay registros que coincidan.'));
    more.hidden = entriesToRender.length <= limit;
    more.textContent = grouped ? 'Mostrar más documentos' : 'Mostrar más registros';
    returning = false;
    rendered = true;
    restorePosition(locatedIdentity?remembered.position:position);
    renderLocated();
    rememberView();
  }
  for (const control of Object.values(controls)) {
    control.input.addEventListener(control === search ? 'input' : 'change', () => {
      // An explicit change of search is a new result list, not a return.
      clearLocated(false);
      returning = false;
      selectedDay='';
      limit = 40;
      panel.scrollTop = 0;
      render();
    });
  }
  view.input.addEventListener('change', () => render({keepPosition:true}));
  more.addEventListener('click', () => { limit += 40; render({keepPosition:true}); });

  function updateYears() {
    const group = controls.group.input;
    const selected = group.value;
    const names = [...new Set(rows.map(row=>row.group).filter(Boolean))].sort();
    group.replaceChildren(new Option('Todos',''), ...names.map(name=>new Option(name,name)));
    group.value = names.includes(selected) ? selected : '';
    const current = controls.year.input.value;
    const years = [...new Set(rows.map(row => row.year).filter(Boolean))].sort().reverse();
    controls.year.input.replaceChildren(new Option('Todos', ''), ...years.map(year => new Option(year, year)),
      new Option('Sin especificar', 'unknown'));
    controls.year.input.value = years.includes(current) || current === 'unknown' ? current : '';
  }
  async function refresh() {
    if (panel.hidden || dialog.open || panel.querySelector('.history-document-modal[open]') || busy) { pending = true; return; }
    // Reuse the already rendered list immediately on returning. The later
    // asynchronous refresh preserves the user's latest position, not a stale one.
    if (returning && rendered) {
      restorePosition(remembered.position);
      returning = false;
    }
    const revision = ++request;
    pending = false;
    status.textContent = 'Consultando el historial…';
    let records, documents, observedDamage = [], observedError = '';
    try {
      const inspected = inspectTeacherRecords();
      records = inspected.records;
      observedDamage = inspected.invalid;
      documents = await loadHistoryExamDocuments();
      observedError = observedDamage.length ? observedDamage.length + ' registros requieren recuperación' : '';
    } catch (issue) {
      if (revision !== request || panel.hidden) return;
      if (!records) {
        rows = []; versionDocuments = new Map(); versionCatalogueAvailable = false;
        filterLoadedHistory = createHistoryFilter(rows); damaged = []; loadError = 'No se pudieron leer los registros: ' + issue.message;
        render(); return;
      }
      // A failure in the archive does not invalidate the explicit teacher records.
      documents = [];
      observedError = (observedDamage.length ? observedDamage.length + ' registros requieren recuperación · ' : '') +
        'Archivo no disponible: ' + issue.message;
    }
    if (revision !== request || panel.hidden) return;
    if (dialog.open || panel.querySelector('.history-document-modal[open]') || busy) { pending = true; return; }
    const updated = historyRows(records, documents.map(entry => entry.archive));
    const [bibliography, notebooks, versions] = await Promise.allSettled([
      loadUsageSourceBibliography(updated.flatMap(row => row.passages.map(p => p.sourceId).filter(Boolean))),
      updated.some(row => row.mode === 'notebook') ? workspace.listEditions() : [],
      loadExamVersionCatalogue()
    ]);
    if (revision !== request || panel.hidden) return;
    if (dialog.open || panel.querySelector('.history-document-modal[open]') || busy) { pending = true; return; }
    sources = bibliography.status === 'fulfilled' ? bibliography.value : new Map();
    const titles = new Map([...sources].map(([id, source]) => [id, source.title]));
    editions = new Map((notebooks.status === 'fulfilled' ? notebooks.value : []).map(({ edition }) => [edition.id, edition]));
    const archiveById = new Map(documents.map(entry => [entry.archive.id, entry]));
    for (const row of updated) {
      if (row.mode === 'notebook') {
        const edition = editions.get(row.documentId);
        if (!edition) continue;
        row.related = { id: edition.id, type: 'cuaderno' };
        if (!notebookMatches(row, edition)) continue;
        row.bibliography = edition.placements.filter(placement => placement.text.latin.trim()).map(placement => placement.text);
        row.font = edition.format.fontFamily;
      } else {
        const entry = archiveById.get(row.documentId);
        if (!entry || !row.passages.length) continue;
        // A use can cover only one passage of the complete archive.
        const signatures = entry.archive.passages.map(passage => documentPassageSignature([passage]));
        const matchedSources = [];
        let last = -1;
        for (const passage of row.passages) {
          const signature = documentPassageSignature([passage]);
          last = signatures.indexOf(signature, last + 1);
          if (last === -1) break;
          matchedSources.push(entry.bibliography[last]);
        }
        if (last === -1) continue;
        Object.assign(row, { bibliography: matchedSources, font: entry.font, related: entry.related });
      }
    }
    versionCatalogueAvailable = versions.status === 'fulfilled';
    versionDocuments = new Map((versionCatalogueAvailable ? versions.value : []).map(row => [row.id,row]));
    if(!versionCatalogueAvailable)observedError+=(observedError?' · ':'')+'No se pudo consultar el catálogo de versiones locales.';
    damaged = observedDamage;
    loadError = observedError;
    rows = updated;
    filterLoadedHistory = createHistoryFilter(rows, titles);
    latinKeys = new Map();
    counts = historyUseCounts(rows, keyOf);
    updateYears();
    render({keepPosition:true});
  }
  let timer;
  function changed() {
    pending = true;
    if (panel.hidden || dialog.open || panel.querySelector('.history-document-modal[open]') || busy) return;
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), 60);
  }
  watchUsageChanges(changed);
  window.addEventListener('storage', event => { if (!event.key || isTeacherKey(event.key)) changed(); });

  function openEdit(row) {
    if (dialog.open || busy) return;
    const defaults = historyDefaults(row);
    editTitle.textContent = row.key ? 'Editar registro docente' : 'Registrar uso';
    error.textContent = '';
    const title = inputField('Título del registro', 'text', defaults.title);
    title.input.required = true; title.input.maxLength = 500; title.label.className = 'history-wide';
    const mode = selectField('Tipo de uso',
      historyKinds.filter(([kind]) => (kind === 'notebook') === (row.mode === 'notebook')), defaults.mode, null);
    const state = selectField('Estado', statesForMode(defaults.mode), defaults.status, null);
    const year = inputField('Curso académico', 'text', defaults.year); year.input.maxLength = 20;
    const level = selectField('Nivel educativo', levels, defaults.level, 'Sin especificar');
    const evaluation = selectField('Evaluación', evaluations, defaults.evaluation, 'Sin especificar');
    const date = inputField('Fecha de uso', 'date', defaults.date);
    const group = inputField('Grupo (opcional)', 'text', row.group || '');
    group.input.maxLength = 40;
    const edit = { title, mode, status: state, year, level, group, evaluation, date };
    function updateMode() {
      const old = state.input.value;
      const options = statesForMode(mode.input.value);
      state.input.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
      state.input.value = options.some(([id]) => id === old) ? old :
        mode.input.value === 'review' ? 'delivered' : 'held';
      const exam = ['partial', 'final'].includes(mode.input.value);
      for (const control of [year, level, evaluation]) control.input.required = exam;
    }
    mode.input.addEventListener('change', updateMode);
    updateMode();
    const note = node('p', row.passages.length + ' pasajes conservados. '+(!row.key&&row.related?.type==='examen'
      ? 'Se registra la copia guardada, no el documento abierto en Examinator. Si marcas su realización, se conservará esa revisión completa.'
      : 'Los cambios se aplican al registro completo, no al latín. Una corrección no acredita una revisión que no estuviera identificada.'));
    note.className = 'history-note history-wide';
    fields.replaceChildren(...Object.values(edit).map(control => control.label), note);
    editing = { row, edit };
    submit.textContent = row.key ? 'Guardar cambios' : 'Guardar registro';
    dialog.showModal();
  }
  cancel.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { editing = null; if (pending) void refresh(); });

  async function save(row, values) {
    await withWorkspaceLock(async () => {
      await assertNoPendingRestore();
      if (row.key) assertTeacherRecord(row.key, row.record);
      else {
        const archived = await loadArchivedExamUsages();
        const current = historyRows(localTeacherRecords(), archived).find(item => !item.key && item.documentId === row.documentId &&
          passageSignature(item.passages) === passageSignature(row.passages) && item.mode === row.mode);
        if (!current) throw Error('El archivo cambió o ya se registró. Vuelve a abrir el historial.');
      }
      const { kind, record } = historyRecord(row, values);
      const oldKind = row.key?.split(':')[2];
      const key = oldKind === kind ? row.key : teacherKey(kind);
      validateTeacherRow(key, record);
      if (key !== row.key) assertTeacherRecord(key, null);
      if(!row.key&&row.related?.type==='examen'){
        const snapshot=await savedExam(row.documentId,row.related.archiveSignature);
        if(!snapshot||documentPassageSignature(examPassages(snapshot))!==documentPassageSignature(record.passages))
          throw Error('La copia guardada cambió. Vuelve a abrir el registro.');
        const lexicalUses=portableLexicalUses(extractExamLexicalUses(snapshot,record.passages));
        if(lexicalUses!==undefined)record.lexicalUses=lexicalUses;
        if(isHistoryUse(record)){
          const revision=crypto.randomUUID();
          const exact={...snapshot,atlArchiveId:row.documentId,atlArchiveRevision:revision};
          record.deliveryRevision=revision;
          validateTeacherRow(key,record);
          await captureExamDelivery(row.documentId,record.title,exact,record.recordedAt);
          assertTeacherRecord(key,null);
        }
      }
      putTeacherRecord(key, record);
      if (row.key && key !== row.key) {
        try { withdrawTeacherRecord(row.key, row.record); }
        catch (issue) { localStorage.removeItem(key); throw issue; }
      }
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!editing || busy) return;
    const { row, edit } = editing;
    const values = Object.fromEntries(Object.entries(edit).map(([key, control]) => [key, control.input.value]));
    error.textContent = '';
    busy = true;
    for (const control of [...form.elements]) control.disabled = true;
    try {
      await save(row, values);
      notifyUsageChange();
      pending = true;
      dialog.close();
      setStatus('Registro docente guardado.');
    } catch (issue) { error.textContent = issue.message; }
    finally {
      busy = false;
      for (const control of [...form.elements]) control.disabled = false;
      if (!dialog.open && pending) void refresh();
    }
  });
  async function remove(row, control) {
    if (busy) return;
    const message = row.mode === 'notebook'
      ? '¿Quitar la marca docente de esta entrega? El cuaderno seguirá disponible.'
      : row.key
      ? '¿Quitar la marca docente de este registro y sus ' + row.passages.length +
        ' pasajes? No se modificará el banco ni se borrará ningún archivo de Examinator.' +
        (row.archive ? ' El archivo seguirá constando como evidencia documental.' : '')
      : '¿Quitar esta entrada y sus ' + row.passages.length +
        ' pasajes del historial de usos? Se retirará también de las referencias compartidas al sincronizar. ' +
        'No se borrará ningún examen guardado ni ningún texto del banco.';
    if (!window.confirm(message)) return;
    busy = true; control.disabled = true;
    try {
      await withWorkspaceLock(async () => {
        if (row.key) {
          withdrawTeacherRecord(row.key, row.record);
        } else {
          // A teacher record may have been added after this card was drawn.
          if (!historyRows(localTeacherRecords(), [row.archive]).some(item => !item.key && item.documentId === row.documentId))
            throw Error('El uso ya tiene un registro docente. Vuelve a abrir el historial.');
          await removeArchivedExamUsage(row.archive);
        }
      });
      notifyUsageChange();
      setStatus(row.key ? 'Registro docente eliminado.' : 'Entrada retirada del historial.');
    } catch (issue) { setStatus(issue.message); }
    finally { busy = false; control.disabled = false; await refresh(); }
  }
  refresh.reveal = async identity => {
    lexicalPanel.showText();
    if(panel.hidden||dialog.open||panel.querySelector('.history-document-modal[open]')||busy)throw Error('Cierra primero la ventana abierta en Historial.');
    await refresh();
    if(!rows.some(row=>historyIdentity(row)===identity))throw Error('El registro ya no está disponible. Actualiza la búsqueda.');
    if(!locatedIdentity)rememberView();
    locatedIdentity=identity;renderLocated();
    located.scrollIntoView({block:'start'});
    located.querySelector('button')?.focus({preventScroll:true});
  };
  return refresh;
}
