import { latinPreview } from './latin-preview.js';
import { createGlobalSearch, projectNotebookSearchRows, projectHistorySearchRows, matchingExcerpt, searchKinds } from './global-search-model.js';
import { inspectTeacherRecords } from './teacher-records.js';
import { assertNoPendingRestore } from './workspace-restore-journal.js';

const node=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
async function loadSnapshot(readBank) {
  await assertNoPendingRestore();
  const banks=Promise.resolve().then(readBank);
  const notebooks=import('./modulos/cuaderno-integrado/storage/workspace-repository.js').then(({WorkspaceRepository})=>new WorkspaceRepository().listEditions());
  const history=Promise.resolve().then(async()=>{
    const inspected=inspectTeacherRecords();
    let documents=[],warning=inspected.invalid.length?inspected.invalid.length+' registros docentes requieren recuperación.':'';
    try{documents=await (await import('./modulos/shared/text-usage.js')).loadHistoryExamDocuments();}
    catch(error){warning=[warning,'Archivo histórico no disponible: '+error.message].filter(Boolean).join(' · ');}
    return {records:inspected.records,documents,warning};
  });
  const [bank,books,uses]=await Promise.allSettled([banks,notebooks,history]);
  await assertNoPendingRestore();
  const warnings=[];
  for(const [label,result] of [['Banco',bank],['Cuadernos',books],['Historial',uses]])
    if(result.status==='rejected')warnings.push(label+': '+(result.reason?.message??'No disponible'));
  const b=bank.status==='fulfilled'?bank.value:{rows:[],historical:[],sources:new Map(),warnings:[]};
  warnings.push(...(b.warnings??[]));
  const n=books.status==='fulfilled'?books.value:[];
  const h=uses.status==='fulfilled'?uses.value:{records:[],documents:[]};
  if(h.warning)warnings.push(h.warning);
  return {rows:[...b.rows,...projectNotebookSearchRows(n,b.historical),...projectHistorySearchRows(h.records,h.documents,b.sources)],warnings,exams:h.documents.filter(d=>d.related).map(d=>({
    kind:'exam',id:d.archive.id,title:d.archive.title,reference:d.related
  }))};
}
export function setupGlobalSearch(dialog,{readBank,openResult,report,recentItems,forgetRecent}) {
  const query=dialog.querySelector('#global-query'),scope=dialog.querySelector('#global-scope'),
    status=dialog.querySelector('#global-status'),results=dialog.querySelector('#global-results'),
    refresh=dialog.querySelector('#global-refresh'),close=dialog.querySelector('#global-close');
  let generation=0,loaded=null,search=null,loading=false,timer,opening=null;
  let renderedSearch,renderedKey;
  const limits=new Map();
  function render(){
    const key=JSON.stringify([query.value,scope.value,loading,[...limits]]);
    if(renderedSearch===search&&renderedKey===key)return;
    renderedSearch=search;renderedKey=key;
    results.replaceChildren();
    if(query.value.trim().length<2){
      status.textContent=loading?'Consultando recientes…':'Escribe al menos dos caracteres.';
      if(!query.value && loaded){
        const section=node('section');section.className='recent-list';
        for(const ref of recentItems()){
          const row=(ref.kind==='exam'?loaded.exams:loaded.rows).find(r=>r.kind===ref.kind&&r.id===ref.id);
          if(!row)continue;
          const label={bank:'Texto',notebook:'Cuaderno',exam:'Examen'}[ref.kind];
          const open=node('button',label+' · '+row.title);
          open.type='button';
          open.onclick=()=>{dialog.close();openResult(row).catch(e=>report(e.message));};
          section.append(open);
        }
        if(!section.childElementCount)status.textContent='No hay documentos recientes disponibles. Escribe al menos dos caracteres para buscar.';
        if(section.childElementCount){
          const clear=node('button','Borrar recientes');
          clear.type='button';clear.onclick=()=>{forgetRecent();section.remove();};
          section.prepend(node('h3','Recientes'));section.append(clear);results.append(section);
        }
      }
      return;
    }
    if(!search){
      status.textContent=loading?'Consultando los datos locales…':'Actualiza los resultados para volver a consultar.';
      return;
    }
    const matches=search(query.value,scope.value);
    const total=Object.values(matches).reduce((sum,rows)=>sum+rows.length,0);
    status.textContent=total+' resultados'+(loaded.warnings.length?' · búsqueda parcial':'');
    if(loaded.warnings.length){
      const issues=node('details');issues.className='global-search-issues';
      issues.append(node('summary','Fuentes con incidencias'));
      for(const warning of loaded.warnings)issues.append(node('p',warning));
      results.append(issues);
    }
    for(const [kind,title] of searchKinds){
      if(scope.value!=='all'&&scope.value!==kind)continue;
      const rows=matches[kind],limit=limits.get(kind)??20;
      const section=node('section');section.className='global-search-group';
      section.setAttribute('aria-label',title);
      section.append(node('h3',title+' · '+rows.length));
      for(const row of rows.slice(0,limit)){
        const article=node('article');article.className='global-search-result';
        article.dataset.searchKind=kind;article.dataset.searchId=row.id;
        const heading=node('h4',row.title);
        const meta=node('p',row.meta);meta.className='global-search-meta';
        const excerpt=node('p',latinPreview(matchingExcerpt(row,query.value)));excerpt.lang='la';excerpt.className='global-search-latin';
        const action=node('button',kind==='bank'?'Abrir ficha':kind==='notebook'?'Abrir cuaderno':'Ver registro');
        action.type='button';
        action.setAttribute('aria-label',action.textContent+' «'+row.title+'»');
        action.addEventListener('click',()=>{
          if(opening)return;
          action.disabled=true;
          dialog.close();
          opening=Promise.resolve().then(()=>openResult(row))
            .catch(error=>report(error.message))
            .finally(()=>{opening=null;});
        });
        article.append(heading,meta,excerpt,action);section.append(article);
      }
      if(rows.length>limit&&limit<200){
        const more=node('button','Mostrar más ('+title+')');more.type='button';
        more.addEventListener('click',()=>{limits.set(kind,Math.min(200,limit+20));render();});
        section.append(more);
      }else if(rows.length>limit)section.append(node('p','Afina la búsqueda para consultar los demás resultados.'));
      results.append(section);
    }
  }
  async function load(){
    if(!dialog.open||loading)return;
    clearTimeout(timer);
    const token=++generation;
    loading=true;refresh.disabled=true;loaded=search=null;render();
    try{
      const data=await loadSnapshot(readBank);
      if(token!==generation||!dialog.open)return;
      loaded=data;search=createGlobalSearch(data.rows);
    }catch(error){
      if(token===generation&&dialog.open)status.textContent=error.message;
      return;
    }finally{
      if(token===generation){loading=false;refresh.disabled=false;}
    }
    render();
  }
  function changed(){
    clearTimeout(timer);limits.clear();
    if(query.value.trim().length<2||search){render();return;}
    if(!loading)timer=setTimeout(()=>void load(),120);
  }
  query.addEventListener('input',changed);
  scope.addEventListener('change',()=>{limits.clear();search?render():void load();});
  dialog.querySelector('#global-recent').onclick=()=>{
    query.value='';scope.value='all';limits.clear();
    if(loaded)render();else void load();
    query.focus();
  };
  refresh.addEventListener('click',()=>{limits.clear();void load();});
  close.addEventListener('click',()=>dialog.close());
  function reset(){
    clearTimeout(timer);++generation;loading=false;refresh.disabled=false;loaded=search=null;results.replaceChildren();limits.clear();
    renderedSearch=renderedKey=undefined;
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)reset();});
  return async()=>{
    if(opening)await opening;
    if(dialog.open)return;
    reset();
    dialog.showModal();
    query.focus({preventScroll:true});
    render();if(query.value.trim().length>=2||recentItems().length)void load();
  };
}
