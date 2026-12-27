// These functions are embedded in the integrated editors, with their local helpers.
export function bankReader(bank, listing, toolbar, button, el) {
  const wide = matchMedia('(min-width: 768px) and (min-height: 420px)');
  const panel = el('aside','study-pane');
  panel.setAttribute('aria-label','Lectura en paralelo');
  const toggle = button('Doble panel', () => {
    enabled = !enabled;
    try { localStorage.setItem('scrinium-side', String(enabled)); } catch {}
    update();
  }, 'hbtn study-toggle');
  let enabled = true;
  try { enabled = localStorage.getItem('scrinium-side') !== 'false'; } catch {}
  toolbar.append(toggle);
  bank.append(panel);
  let current;
  const preference = {
    ligatures: true,
    toggle() {
      this.ligatures = !this.ligatures;
      bank.dataset.ligatures = String(this.ligatures);
      listing.querySelectorAll('.cuaderno-home-text-snippet').forEach(node => node.refreshPreview());
    }
  };
  const heading = el('h4','','Ficha de lectura');
  const body = el('div','study-body');
  panel.append(heading,body);
  const desktop = parent.matchMedia('(min-width: 1600px)');
  const analysis = el('section','study-analysis');
  analysis.setAttribute('aria-label','Análisis del texto');
  let pinned = false;
  try { pinned = localStorage.getItem('scrinium-analysis') === 'true'; } catch {}
  let drawer = false;
  const showAnalysis = button('Análisis', () => {
    if (desktop.matches) {
      pinned = !pinned;
      try { localStorage.setItem('scrinium-analysis', String(pinned)); } catch {}
    } else drawer = !drawer;
    arrange();
  }, 'hbtn study-analysis-toggle');
  heading.append(showAnalysis);
  panel.append(analysis);
  function arrange() {
    const open = desktop.matches ? pinned : drawer;
    panel.classList.toggle('pinned', desktop.matches && open);
    panel.classList.toggle('drawer', !desktop.matches && open);
    analysis.hidden = !open;
    showAnalysis.setAttribute('aria-expanded',String(open));
    showAnalysis.textContent = open && !desktop.matches ? 'Cerrar análisis' : 'Análisis';
    showAnalysis.title = open ? 'Reunir los detalles bajo el texto' : 'Mostrar los detalles en un panel lateral';
    const extra = panel.querySelector('.study-extra');
    const target = open ? analysis : body.querySelector('.atl-bank-reader');
    if (extra && target && extra.parentNode !== target) target.append(extra);
  }
  desktop.addEventListener('change', () => { drawer = false; arrange(); });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drawer) { drawer = false; arrange(); showAnalysis.focus(); }
  });
  function divider(container, name, label, initial, min, max) {
    const handle = el('div','study-divider ' + name);
    handle.tabIndex = 0;
    handle.setAttribute('role','separator');
    handle.setAttribute('aria-orientation','vertical');
    handle.setAttribute('aria-label',label);
    handle.setAttribute('aria-valuemin',min);
    handle.setAttribute('aria-valuemax',max);
    panel.append(handle);
    const key = 'scrinium-width-' + name;
    let value = initial;
    try { value = Number(localStorage.getItem(key)) || initial; } catch {}
    function resize(next, save) {
      value = Math.max(min,Math.min(max,Math.round(next)));
      container.style.setProperty('--' + name,value + '%');
      handle.setAttribute('aria-valuenow',value);
      if (save) try { localStorage.setItem(key,String(value)); } catch {}
    }
    resize(value,false);
    handle.onpointerdown = e => { handle.setPointerCapture(e.pointerId); e.preventDefault(); };
    handle.onpointermove = e => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      const rect = container.getBoundingClientRect();
      resize(100 * (e.clientX - rect.left - 12) / rect.width,false);
    };
    handle.onlostpointercapture = () => resize(value,true);
    handle.onkeydown = e => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();
      resize(({Home:min,End:max,ArrowLeft:value-2,ArrowRight:value+2})[e.key],true);
    };
    handle.ondblclick = () => resize(initial,true);
  }
  divider(bank,'listWidth','Ancho del listado',parent.innerWidth < 1366 ? 38 : 36,29,46);
  divider(panel,'readingWidth','Ancho de lectura',57,44,65);
  arrange();
  function select(card,userSelected=false) {
    current?.removeAttribute('aria-current');
    current = card;
    analysis.replaceChildren();
    if (!card) {
      body.textContent = 'Sin resultados para leer.';
      return;
    }
    card.setAttribute('aria-current','true');
    card.study({body,preference,userSelected});
    arrange();
    analysis.scrollTop = 0;
  }
  function update() {
    const actions = bank.querySelector('.cuaderno-bank-main-actions');
    const menu = actions?.querySelector('.atl-management .atl-actions-panel');
    const create = actions?.querySelector(':scope > button, .atl-quarterly-entry');
    if (menu && create) {
      create.classList.add('atl-quarterly-entry');
      if (wide.matches) actions.append(create);
      else menu.prepend(create);
    }
    toggle.hidden = !wide.matches;
    panel.hidden = !enabled || !wide.matches;
    toggle.setAttribute('aria-pressed',String(enabled));
    bank.classList.toggle('study-split',!panel.hidden);
    if (panel.hidden) current?.removeAttribute('aria-current');
    else select(listing.contains(current) ? current : listing.querySelector('.atl-bank-card'));
  }
  // Keep the same passage across reordering, tagging and filter refreshes.
  new MutationObserver(() => {
    if (panel.hidden || listing.contains(current)) return;
    const cards = [...listing.querySelectorAll('.atl-bank-card')];
    select(cards.find(card=>card.dataset.sourceId===current?.dataset.sourceId) || cards[0]);
  }).observe(listing,{childList:true,subtree:true});
  listing.addEventListener('click', event => {
    const card = event.target.closest('.atl-bank-card');
    if (!card || panel.hidden) return;
    event.stopPropagation();
    select(card,true);
  },true);
  wide.onchange = update;
  update();
}

export function reviewExam(exam, engine) {
  const issues = [];
  const questions = [...engine.questionList(exam)];
  if (engine.hasLiterature(exam)) {
    questions.push(engine.literatureQuestion(exam));
    if (!exam.literatura.traduccion?.trim()) issues.push('Literatura sin traducción.');
  }
  const marks = questions.map(q=>q.match(/\((\d+)p\.\)/)?.[1]);
  const points = marks.every(Boolean) ? marks.reduce((a,b)=>a+Number(b),0) : null;
  if (points !== null && points !== 10) issues.push('La puntuación impresa suma '+points+' puntos. Comprueba si es la prevista.');
  const passages = [exam,exam.textoB].filter(Boolean);
  const words = [];
  for (const [i,p] of passages.entries()) {
    const name = passages.length===1 ? 'Texto' : 'Texto '+(i?'B':'A');
    words.push(p.texto.trim() ? p.texto.trim().split(/\s+/).length : 0);
    if (!words[i]) issues.push(name+' sin pasaje latino.');
    if (questions.some(q=>q.includes('morfológico')) && !p.subr?.length)
      issues.push(name+' sin palabras subrayadas para morfología.');
    if (p.vocabItems?.some(v=>v.manual && v.on && (!v.head?.trim() || !v.trad?.trim())))
      issues.push(name+' con entradas de vocabulario incompletas que se omitirán.');
    if (!exam.atlNationalPau && (!i || engine.optionLexical?.(exam)?.length)) {
      for (const [key,label,field] of [['prev','modificación preverbial','txt'],['evol','evolución fonética','w'],['pref','prefijos'],['latin','latinismos']]) {
        const entries=(p[key]||[]).map(x=>String((field?x?.[field]:x)||'').trim().toLowerCase()).filter(Boolean);
        if (!entries.length) issues.push(name+' sin ejemplos de '+label+'.');
        if (entries.length!==new Set(entries).size) issues.push(name+' con repeticiones en '+label+'.');
      }
    }
  }
  if (exam.textoB && words[0] && exam.texto.trim().toLowerCase()===exam.textoB.texto.trim().toLowerCase())
    issues.push('Las opciones A y B tienen el mismo pasaje.');
  return {issues,points,words,questions};
}

export function installReview(M, review) {
  const control = document.createElement('button');
  control.type='button';
  control.className='hbtn';
  control.id='exam-review';
  control.textContent='Revisar';
  control.disabled=true;
  document.getElementById('btnDocx').before(control);
  function refresh() {
    if (!M.S || !M.Exam?.questionList) return;
    control.disabled=false;
    const result=review(M.S,M.Exam);
    const {points,issues}=result;
    const label='Revisar'+(points===null?'':' · '+points+' p.')+(issues.length?' · '+issues.length+' avisos':'');
    if(control.textContent!==label)control.textContent=label;
    control.title=issues.join('\n')||'Ver resumen del documento';
    return result;
  }
  document.addEventListener('click',event=>{
    if(!event.target.closest('.exam-passage-actions'))return;
    const p=M.editPassage?.()||M.S;
    if(!p.texto.trim())return M.toast('Añade primero el texto latino.');
    window.parent.scriniumPassage?.(p.texto,p.atlBankSource?.id);
  });
  control.onclick=()=>{
    const result=refresh();
    if (!result) return;
    const panel=document.createElement('div');
    const add=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;panel.append(item);};
    add('strong',result.words.join(' / ')+' palabras · '+result.questions.length+' preguntas · '+(result.points===null?'Sin total impreso':result.points+' puntos'));
    for(const issue of result.issues)add('p','• '+issue);
    if (!result.issues.length)add('p','Sin avisos en las comprobaciones automáticas.');
    result.questions.forEach((q,i)=>add('p',(i+1)+'. '+q));
    M.modal('Revisión del documento',panel,[{label:'Cerrar'}]);
  };
  let timer;
  function schedule(){clearTimeout(timer);timer=setTimeout(refresh,120);}
  new MutationObserver(schedule).observe(document.getElementById('preview'),{childList:true,subtree:true});
  document.addEventListener('input',schedule);
  schedule();
  M.checkBeforeExport=()=>{
    const result=refresh();
    if(result?.issues.length)M.toast('Revisión · '+result.issues[0]+(result.issues.length>1?' Consulta los demás avisos en Revisar.':''),6500);
  };
}

export function notebookTools(draft,selected,action,navigate) {
  const panel=document.createElement('div');
  panel.className='notebook-tools';
  const placements=draft.placements;
  const show=(classroom)=>{
    const dialog=document.createElement('dialog');
    dialog.className=classroom?'classroom':'placement-index';
    dialog.setAttribute('aria-label',classroom?'Modo clase':'Índice de textos');
    const close=action(classroom?'Salir del modo clase':'Cerrar',()=>dialog.close(),'hbtn');
    const heading=document.createElement('h2');
    heading.textContent=draft.title;
    dialog.append(close,heading);
    if(classroom){
      let index=Math.max(0,placements.indexOf(selected)),size=2;
      const title=document.createElement('h3');
      const latin=document.createElement('p');latin.lang='la';
      const bar=document.createElement('div');
      const prev=action('Anterior',()=>move(-1),'hbtn');
      const next=action('Siguiente',()=>move(1),'hbtn');
      function move(delta){
        index=Math.max(0,Math.min(index+delta,placements.length-1));
        prev.disabled=!index;next.disabled=index===placements.length-1;
        const text=placements[index].text;
        title.textContent=(index+1)+' / '+placements.length+' · '+text.title;
        latin.textContent=text.latin;latin.style.fontSize=size+'rem';
        dialog.scrollTop=0;
      }
      bar.append(close,prev,next,action('A−',()=>{size=Math.max(1,size-.25);move(0);},'hbtn'),
        action('A+',()=>{size=Math.min(5,size+.25);move(0);},'hbtn'));
      dialog.replaceChildren(bar,title,latin);
      dialog.onkeydown=e=>{
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}
      };
      move(0);
    }else{
      placements.forEach((p,i)=>{
        const link=action((i+1)+'. '+p.text.title,()=>{dialog.close();navigate({placementId:p.id});},'hbtn');
        if(p.id===selected?.id)link.setAttribute('aria-current','true');
        dialog.append(link);
      });
    }
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
  };
  if(placements.length)panel.append(action('Índice',()=>show(false),'hbtn'),action('Modo clase',()=>show(true),'hbtn'));
  if(selected)panel.append(action('Acciones del pasaje',()=>window.parent.scriniumPassage?.(selected.text.latin,selected.source?.sourceId),'hbtn'));
  return panel;
}
