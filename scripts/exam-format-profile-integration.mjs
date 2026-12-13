import { requiredPatch } from './required-patch.mjs';

async function mountFormatProfiles(body, exam) {
  const details = document.createElement('details');
  details.className = 'atl-format-profiles field';
  const create = (tag,text) => Object.assign(document.createElement(tag), text===undefined?{}:{textContent:text});
  const summary = create('summary','Perfiles de formato');
  const label = create('label','Perfil guardado');
  const select = create('select');
  select.setAttribute('aria-label','Perfil guardado');
  label.append(select);
  const nameLabel = create('label','Nombre del perfil');
  const name = create('input');
  name.type='text'; name.maxLength=80; name.autocomplete='off';
  name.setAttribute('aria-label','Nombre del perfil');
  nameLabel.append(name);
  const buttons = create('div'); buttons.className='row atl-format-profile-actions';
  const status=create('p'); status.className='small muted'; status.setAttribute('role','status');
  const hint=create('p','Se aplica solo al examen activo, sin cambiar sus textos ni preguntas. Los perfiles se incluyen en las copias integrales y Dropbox.');
  hint.className='small muted';
  function button(text,run) {
    const control=create('button',text);
    control.type='button'; control.className='tbtn'; control.disabled=true;
    control.addEventListener('click',run);
    buttons.append(control);
    return control;
  }
  let rows=new Map(), busy=false, ready=false;
  const modules=()=>Promise.all([
    import('../../../exam-format-model.js'),import('../../../teacher-records.js'),
    import('../../../dropbox-plan.js'),import('../../../workspace-restore-journal.js')
  ]);
  let api;
  function showError(error) { status.textContent=error?.message || 'No se pudo consultar el perfil.'; }
  function selected() { return rows.get(select.value); }
  function paint() {
    const inactive=!ready || busy || M.S!==exam;
    select.disabled=name.disabled=inactive;
    apply.disabled=update.disabled=remove.disabled=inactive || !selected();
    save.disabled=inactive;
  }
  function refresh(id=select.value) {
    rows=new Map(api.teacher.teacherRecordsOf('format').sort((a,b)=>
      a[1].title.localeCompare(b[1].title,'es',{sensitivity:'base'}) || a[0].localeCompare(b[0])));
    select.replaceChildren(new Option(rows.size?'Elegir perfil':'No hay perfiles guardados',''),
      ...[...rows].map(([key,row])=>new Option(row.title,key)));
    select.value=rows.has(id)?id:'';
    name.value=selected()?.title ?? '';
    paint();
  }
  async function run(work) {
    if (!ready || busy || M.S!==exam) return;
    busy=true; paint(); status.textContent='';
    try { await work(); }
    catch (error) { showError(error); }
    finally { busy=false; paint(); }
  }
  function withProfileLock(work) {
    // When Web Locks are unavailable, share the shell's same-document queue
    // with backup and Dropbox rather than creating a separate iframe queue.
    const parentLock = window.parent?.atlWithWorkspaceLock;
    return parentLock ? parentLock(work) : api.lock.withWorkspaceLock(work);
  }
  function formatNameConflict(title, except='') {
    const key=api.model.formatTitleKey(title);
    if(api.teacher.teacherRecordsOf('format').some(([id,row])=>id!==except && api.model.formatTitleKey(row.title)===key))
      throw Error('Ya existe un perfil con ese nombre. Elige otro o actualiza el perfil existente.');
  }
  function syncControls() {
    const size=body.querySelector('.sz'), value=String(exam.tamano);
    if (![...size.options].some(option=>option.value===value)) size.add(new Option(value.replace('.',','),value));
    size.value=value;
    body.querySelector('.sf').value=exam.fuente;
    body.querySelector('.sq').value=String(exam.espacioPreguntas);
    body.querySelector('.si').value=String(M.Exam.latinLineSpacingPt(exam));
    body.querySelector('.sh').value=String(M.Exam.q4Space(exam));
    M.syncLatinSpacingControls();
  }
  const apply=button('Aplicar',()=>void run(async()=>{
    const id=select.value, expected=selected();
    if(!expected)return;
    api.teacher.assertTeacherRecord(id,expected);
    api.model.applyExamFormat(exam,expected.format);
    syncControls();
    // The existing draft revision guard owns persistence. Do not regenerate
    // either passage, change preferences for future exams or reload the editor.
    M.persist(); M.preview();
    status.textContent='Perfil aplicado a este examen.';
  }));
  const save=button('Guardar formato actual',()=>void run(async()=>{
    const title=api.model.normalizeFormatTitle(name.value);
    const format=api.model.captureExamFormat(exam,M.Exam);
    const id=api.teacher.teacherKey('format');
    await withProfileLock(async()=>{
      await api.journal.assertNoPendingRestore();
      formatNameConflict(title);
      api.teacher.putTeacherRecord(id,{title,format,recordedAt:new Date().toISOString()});
    });
    refresh(id); status.textContent='Perfil guardado.';
  }));
  const update=button('Actualizar perfil',()=>void run(async()=>{
    const id=select.value, expected=selected();
    if(!expected)return;
    const title=api.model.normalizeFormatTitle(name.value);
    const format=api.model.captureExamFormat(exam,M.Exam);
    if(!window.confirm('¿Sustituir el nombre y el formato guardado de «'+expected.title+'»?'))return;
    await withProfileLock(async()=>{
      await api.journal.assertNoPendingRestore();
      api.teacher.assertTeacherRecord(id,expected);
      formatNameConflict(title,id);
      api.teacher.putTeacherRecord(id,{title,format,recordedAt:new Date().toISOString()});
    });
    refresh(id); status.textContent='Perfil actualizado.';
  }));
  const remove=button('Eliminar perfil',()=>void run(async()=>{
    const id=select.value, expected=selected();
    if(!expected || !window.confirm('¿Eliminar el perfil «'+expected.title+'»? Los exámenes no cambiarán.'))return;
    await withProfileLock(async()=>{
      await api.journal.assertNoPendingRestore();
      api.teacher.withdrawTeacherRecord(id,expected);
    });
    refresh(''); status.textContent='Perfil eliminado.';
  }));
  select.addEventListener('change',()=>{name.value=selected()?.title??'';status.textContent='';paint();});
  details.append(summary,label,nameLabel,buttons,status,hint);
  body.prepend(details);
  async function load() {
    if(ready || busy || !details.open)return;
    busy=true;paint();status.textContent='Consultando perfiles…';
    try {
      const [model,teacher,lock,journal]=await modules();
      api={model,teacher,lock,journal};
      ready=true;refresh();status.textContent='';
    } catch (error) {ready=false;showError(error);}
    finally {busy=false;paint();}
  }
  details.addEventListener('toggle',()=>void load());
  // A second tab may modify the selected record while this modal is open.
  // Never update a selection implicitly; explicit writes compare the snapshot.
  paint();
}

export function integrateExamFormatProfiles(source) {
  const fix=(before,after)=>{source=requiredPatch(source,before,after,'Perfiles de formato de Examinator');};
  fix('  function settings() {','  '+mountFormatProfiles.toString()+'\n  function settings() {');
  fix("    b.querySelector('.sz').value = String(S.tamano ?? 11);",
    "    const size = b.querySelector('.sz'), currentSize = String(M.Exam.fontSize(S));\n"+
    "    if (![...size.options].some(option=>option.value===currentSize)) size.add(new Option(currentSize.replace('.',','),currentSize));\n"+
    "    size.value = currentSize;");
  fix("    M.syncLatinSpacingControls();\n    b.addEventListener('input', (e) => {",
    "    M.syncLatinSpacingControls();\n    void mountFormatProfiles(b,S).catch(error=>M.toast(error.message,6500));\n    b.addEventListener('input', (e) => {");
  fix("    b.addEventListener('change', (e) => {\n      if (e.target.classList.contains('stheme')) {",
    "    b.addEventListener('change', (e) => {\n      if (e.target.closest('.atl-format-profiles')) return;\n      if (e.target.classList.contains('stheme')) {");
  return source;
}
