import { test, expect } from './isolated-bank.mjs';

test('léxico de una entrega exacta, avisos en el editor, filtros y conservación tras editar',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame=page.frameLocator('#panel-examinator iframe'),root=frame.locator('html');
  await expect(root).toHaveAttribute('data-atl-exam-ready','true');
  await root.evaluate(async()=>{
    const state={...structuredClone(M.S),titulo:'Entrega de léxico',documento:'parcial',
      texto:'Roma est.',textAnalyzed:'Roma est.',tokens:[],subr:[],
      prev:[{txt:'',n:3,rows:[],lplain:''},{txt:'',n:2,rows:[],lplain:''}],
      evol:[{w:'caelum',g:''},{w:'',g:''},{w:'',g:''},{w:'',g:''}],
      pref:['deshacer','','',''],latin:['ex æquo','','',''],vocabItems:[],
      literatura:{texto:'',traduccion:''}};
    // A one-passage document omits textoB; null is correctly rejected.
    delete state.textoB;
    const {validateExamStructure}=await import('../../exam-file-validation.js');
    validateExamStructure(state);
    M.loadExam(state);await M.persistNow();
  });
  if(!await frame.locator('#btnAcademicHistory').isVisible())await frame.locator('#btnMobileMenu').click();
  await frame.locator('#btnAcademicHistory').click();
  const form=frame.locator('.atl-teacher-usage-form');
  await form.getByLabel('Estado',{exact:true}).selectOption('held');
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await frame.getByRole('button',{name:'Guardar registro',exact:true}).click();
  try{await expect(form).toBeHidden({timeout:15000});}
  catch(error){throw new Error('Registrar uso: '+(await form.locator('[role=alert]').allTextContents()).join(' · '),{cause:error});}
  const captured=await root.evaluate(async()=>{
    const {teacherRecordsOf}=await import('../../teacher-records.js');
    const {savedExamDelivery}=await import('../shared/text-usage.js');
    const {extractExamLexicalUses}=await import('../../lexical-history-model.js');
    const [,record]=teacherRecordsOf('exam')[0];
    const snapshot=await savedExamDelivery(record.documentId,record.deliveryRevision);
    return {uses:record.lexicalUses,exact:extractExamLexicalUses(snapshot,record.passages),revision:snapshot?.atlArchiveRevision,expected:record.deliveryRevision};
  });
  expect(captured.revision).toBe(captured.expected);
  expect(captured.uses).toEqual(captured.exact);
  expect(captured.uses).toEqual(expect.arrayContaining([{kind:'phonetics',value:expect.stringMatching(/^c(?:ae|æ)lum$/i),position:'Léxico'},{kind:'prefix',value:'deshacer',position:'Léxico'}]));
  await expect(frame.getByRole('button',{name:'Consultar coincidencias de deshacer'})).toBeVisible();
  await expect(frame.getByRole('button',{name:'Consultar coincidencias de deshacer'})).toHaveAttribute('data-lexical-risk','2');
  const preference=frame.getByRole('combobox',{name:'Preferencia de usos léxicos'});
  await preference.selectOption('exams');
  await root.evaluate(()=>M.renderEditor());
  await expect(preference).toHaveValue('exams');
  await preference.selectOption('all');
  await frame.getByRole('button',{name:'Consultar coincidencias de deshacer'}).click();
  const dialog=frame.locator('dialog.atl-lexical-dialog');
  await expect(dialog).toContainText('Entrega de léxico');
  await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  // Edit via the real control: the alert must follow the typed prompt,
  // and the evidence of the original delivery must stay immutable.
  await frame.locator('input[data-q="pref"][data-k="0"]').fill('rehacer');
  await expect(frame.getByRole('button',{name:'Consultar coincidencias de deshacer'})).toHaveCount(0);
  await root.evaluate(async()=>{await M.persistNow();});
  await page.getByRole('tab',{name:'Historial'}).click();
  const panel=page.locator('#panel-historial');
  await panel.getByRole('button',{name:'Léxico',exact:true}).click();
  const lexical=panel.locator('.atl-lexical-history');
  await expect(lexical).toBeVisible();
  await lexical.getByRole('searchbox',{name:'Buscar léxico'}).fill('deshacer');
  await expect(lexical.locator('.atl-lexical-history-item')).toHaveCount(1);
  await lexical.getByText('deshacer',{exact:true}).click();
  await expect(lexical).toContainText('Entrega de léxico');
  await lexical.getByRole('searchbox',{name:'Buscar léxico'}).fill('rehacer');
  await expect(lexical.locator('.atl-lexical-history-item')).toHaveCount(0);
  await panel.getByRole('button',{name:'Textos',exact:true}).click();
  await expect(panel.locator('#history-filters')).toBeVisible();
});

test('avisos de cuaderno montados juntos se actualizan todos al registrar y retirar una entrega',async({page})=>{
  await page.goto('/ThesaurusScriptorumLatinorum/');
  const state=await page.evaluate(async()=>{
    const {appendNotebookSlotIndicator,refreshLexicalHistory}=await import('./lexical-history.js');
    const {putTeacherRecord,withdrawTeacherRecord}=await import('./teacher-records.js');
    const edition={academicYear:'2026-2027',notebookCourse:'2bach',academicEvaluation:'1'};
    const option={enabled:true,kind:'prefix',slots:[{id:'one',value:'rehacer'},{id:'two',value:'deshacer'}]};
    const wrapper=document.createElement('section');
    for(const slot of option.slots)appendNotebookSlotIndicator(wrapper,option,slot.id,edition);
    document.body.append(wrapper);
    const markers=[...wrapper.querySelectorAll('.atl-lexical-warning')];
    const states=()=>markers.map(m=>({hidden:m.hidden,risk:m.dataset.lexicalRisk}));
    const before=states();
    const key='atl-v1:docente:exam:lexical-detached';
    const record={title:'Prueba de actualización',documentId:'lexical-detached',year:'2026-2027',level:'latin-ii',evaluation:'1',
      status:'held',type:'partial',date:'2026-12-15',recordedAt:'2026-12-15T12:00:00.000Z',
      passages:[{latin:'Roma est.'}],lexicalUses:option.slots.map(slot=>({kind:'prefix',value:slot.value,position:'Léxico'}))};
    putTeacherRecord(key,record);await refreshLexicalHistory();
    const registered=states();
    withdrawTeacherRecord(key,record);await refreshLexicalHistory();
    const removed=states();wrapper.remove();
    return {before,registered,removed};
  });
  expect(state.before).toEqual([{hidden:true,risk:'0'},{hidden:true,risk:'0'}]);
  expect(state.registered).toEqual([{hidden:false,risk:'2'},{hidden:false,risk:'2'}]);
  expect(state.removed).toEqual(state.before);
});
