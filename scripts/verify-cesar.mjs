import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>console.log('ERR',e.message));
 page.on('requestfailed',r=>console.log('ERR',r.url(),r.failure()));
 await page.route('**/lexicon-backup/contexto-latino.mjs',r=>r.fulfill({path:'lexicon-backup/contexto-latino.mjs',contentType:'text/javascript'}));
 await page.route('**/lexicon-backup/puente.mjs',r=>r.fulfill({path:'lexicon-backup/puente.mjs',contentType:'text/javascript'}));
 await page.route('**/scrinium-lexico/vocabulary-projection.mjs',r=>r.fulfill({path:'scripts/scrinium-lexico/vocabulary-projection.mjs',contentType:'text/javascript'}));
 await page.goto('https://archaiosmagister.github.io/ThesaurusScriptorumLatinorum/modulos/examinator/index.html');
 await page.waitForFunction(()=>window.M?.lists?.preverbios?.length);
 for(const text of ["Cognita militum voluntate Ariminum cum ea legione proficiscitur ibique tribunos plebis, qui ad eum profugerant, convenit; reliquas legiones ex hibernis evocat et [eas] subsequi iubet. Eo L. Cæsar adulescens venit, cuius pater Cæsaris erat legatus.","Cognita militum voluntate Ariminum cum ea legione proficiscitur ibique tribunos plebis, qui ad eum profugerant, convenit; reliquas legiones ex hibernis evocat et [eas] subsequi iubet. Eo L. Caesar adulescens venit, cuius pater Caesaris erat legatus.",'Magister fabrum venit. Magister discipulos docet.']){
  const info=await page.evaluate(async text=>{
   const tokens=await M.call('analyze',{text});
   const lids=[...new Set(tokens.filter(t=>t.sel?.lid!=null).map(t=>t.sel.lid))];
   const entries=await M.vocabEntries({lids,mode:'ninguna'},tokens);
   const exam={tokens,texto:text,textAnalyzed:text,vocMode:'elegir',vocabItems:entries.map(e=>({...e,on:!!e.proper,explicitSelection:false}))};
   const visible=M.Exam.vocabList(exam);
   exam.vocMode='todo';for(const v of exam.vocabItems)v.on=true;
   return {all:M.Exam.vocabList(exam).map(r=>r.head),last:tokens.at(-1).cands.map(c=>[c.lemma,c.pos,c.morphos]),selected:tokens.filter(t=>/^(?:L|C|trib|pleb|mag|fab)/i.test(t.w)).map(t=>[t.w,t.s,t.e,t.sel?.lid,t.lemma]),visible:visible.map(v=>[v.head,M.Exam.vocabGlosses(v),v.note])};
  },text);
  console.log('ROWS',JSON.stringify(info.selected.at(-1)),JSON.stringify(info.last).slice(0,320),JSON.stringify(info.visible));
  if(text.startsWith('Cognita')){
   const rows=JSON.stringify(info.visible);
   for(const name of ['Lucio César','Julio César','tribuno de la plebe'])assert.ok(rows.includes(name),name);
   assert.ok(!rows.includes('emperador')&&!rows.includes('prenombre romano'));
  }else {assert.ok(JSON.stringify(info.visible).includes('jefe de los artesanos'));assert.equal(info.all.filter(h=>h.normalize('NFD').replace(/\p{M}/gu,'').startsWith('magister')).length,2);}
 }
}finally{await browser.close()}
