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
      pref:['deshacer','','',''],latin:['ex æquo','','',''],vocabItems:[],textoB:null,
      literatura:{texto:'',traduccion:''}};
    M.loadExam(state);await M.persistNow();
  });
  if(!await frame.locator('#btnAcademicHistory').isVisible())await frame.locator('#btnMobileMenu').click();
  await frame.locator('#btnAcademicHistory').click();
  const form=frame.locator('.atl-teacher-usage-form');
  await form.getByLabel('Estado',{exact:true}).selectOption('held');
  await form.getByLabel('Nivel educativo').selectOption('latin-ii');
  await form.getByLabel('Evaluación').selectOption('1');
  await frame.getByRole('button',{name:'Guardar registro',exact:true}).click();
  await expect(form).toBeHidden();
  const captured=await root.evaluate(async()=>{
    const {teacherRecordsOf}=await import('../../teacher-records.js');
    return teacherRecordsOf('exam')[0][1].lexicalUses;
  });
  expect(captured).toEqual(expect.arrayContaining([{kind:'phonetics',value:expect.stringMatching(/^c(?:ae|æ)lum$/i),position:'Léxico'},{kind:'prefix',value:'deshacer',position:'Léxico'}]));
  await expect(frame.getByRole('button',{name:'Consultar coincidencias de deshacer'})).toBeVisible();
  await frame.getByRole('button',{name:'Consultar coincidencias de deshacer'}).click();
  const dialog=frame.locator('dialog.atl-lexical-dialog');
  await expect(dialog).toContainText('Entrega de léxico');
  await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
  await root.evaluate(async()=>{M.S.pref=['rehacer','','',''];M.renderEditor();await M.persistNow();});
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
