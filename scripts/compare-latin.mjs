// Run from the repository root after a teaching build. Output goes to stdout only.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { groupPauPassages, pauLatinKey } from './pau-national-storage.js';
import { pauCvIdentity } from './pau-cv-seed.js';

const bank=JSON.parse(readFileSync('data/pau/bank.json'));
const {active}=groupPauPassages(bank.exchange.bank.payload.corpus.texts,pauCvIdentity);
const sha=s=>createHash('sha256').update(s).digest('hex');
const rank=(seed,all)=>all.map(t=>[sha(seed+'|'+t.id),t]).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,t])=>t);
const original=rank('1db35502975776f1398e4cae7e27ef6a',active).slice(0,50);
// Discard near duplicates that share eight consecutive words with an earlier text.
function spans(t){
 const words=pauLatinKey(t.latin).replaceAll('v','u').replaceAll('j','i').split(/\s+/);
 return words.slice(7).map((_,i)=>words.slice(i,i+8).join(' '));
}
const excluded=new Set(original.flatMap(spans));
const ids=new Set(original.map(o=>o.id));
function draw(seed){
 const sample=[];
 for(const t of rank(seed,active)){
  const parts=spans(t);
  if(ids.has(t.id)||parts.some(p=>excluded.has(p)))continue;
  sample.push(t);
  ids.add(t.id);
  for(const part of parts)excluded.add(part);
  if(sample.length===50)break;
 }
 assert.equal(sample.length,50);
 return sample;
}
const diagnostic=draw('17c9d10fed8d3361411f7f236772d374');
const validation=draw('b464670eecc64c26e9df8e042d2e518f');
const sample=draw('2a1ba0d340529cc8254ffe34826aebe2');
const train=process.argv.includes('--previous');
const baseline=execFileSync('git',['show','5b5dbe0e76afefefcde37aa5c0f6b4eb7a6dc894:lexicon-backup/puente.mjs'],{encoding:'utf8'});
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,THESAURUS_CANDIDATE:'1'},stdio:['ignore','ignore','inherit']});
const base='http://127.0.0.1:8125/ThesaurusScriptorumLatinorum/modulos/';
let browser;
try{
 browser=await (process.argv.includes('--webkit')?webkit:chromium).launch();
 const exam=await browser.newPage({serviceWorkers:'block'}),book=await browser.newPage({serviceWorkers:'block'});
 const errors=[];
 for(const p of [exam,book]){
  p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(u=>u.protocol.startsWith('http')&&u.origin!==new URL(base).origin,r=>r.abort());
 }
 await exam.route('**/js/shim.js*',async r=>{
  const response=await r.fetch(),src=await response.text();
  assert(src.includes('const native=(method,args)=>'));
  await r.fulfill({response,body:src.replace('const native=(method,args)=>','const native=window.original=(method,args)=>')});
 });
 await exam.route('**/lexicon-backup/c32.mjs',r=>r.fulfill({body:baseline,contentType:'text/javascript'}));
 await book.route('**/ui/atl-repertorios.js*',async r=>{
  const response=await r.fetch();
  await r.fulfill({response,body:await response.text()+'\nObject.assign(window,{callCollatinus,analyzeLatin,collatinusVocabulary});'});
 });
 await exam.goto(base+'examinator/index.html');
 await exam.waitForFunction(()=>window.M?.lists?.preverbios?.length);
 await book.goto(base+'cuaderno-integrado/examinator-cuadernos/atl-repertorios.html');
 await book.waitForFunction(()=>window.analyzeLatin);
 const selected=train?original:process.argv.includes('--diagnostic')?diagnostic:
   process.argv.includes('--validation')?validation:sample;
 for(const {id,latin:text,literaryForm} of selected){
  const [results,notebook]=await Promise.all([
   exam.evaluate(async text=>{
    const ref=await import('./lexicon-backup/c32.mjs');
    const get=async f=>{
     const tokens=await f('analyze',{text});
     const lids=[...new Set(tokens.filter(t=>t.sel?.lid!=null).map(t=>t.sel.lid))];
     const entries=await f('vocabEntries',{lids,mode:'ninguna',tokens});
     return {tokens,entries};
    };
    return {reader:await get(window.original),lex:await get(ref.call),previous:await get((m,a)=>ref.hybrid(m,a,window.original)),combined:await get((m,a)=>M.call(m,a))};
   },text),
   book.evaluate(async text=>{
    const raw=await callCollatinus('analyze',{text});
    const tokens=await analyzeLatin(text),entries=await collatinusVocabulary(text,'ninguna',undefined,tokens,true);
    return {raw,tokens,entries:entries.map(e=>({...e,head:e.headword,trad:e.meaning}))};
   },text)
  ]);
  // Los tres motores enmascaran los suplementos editoriales entre corchetes.
  const source=text.replace(/\[[^\]]*\]/gu,s=>' '.repeat(s.length));
  const expected=[...source.matchAll(/[\p{L}\p{M}]+/gu)].map(m=>[m.index,m.index+m[0].length,m[0]]);
  for(const r of [...Object.values(results),notebook])assert.deepEqual(r.tokens.map(t=>[t.s,t.e,t.w]),expected,id);
  const keys=ts=>ts.map(t=>[t.sel?.lid,t.sel?.morpho]);
  assert.deepEqual(keys(notebook.raw),keys(results.reader.tokens));
  assert.deepEqual(keys(notebook.tokens),keys(results.combined.tokens),id);
  delete notebook.raw;
  console.log(JSON.stringify({id,text,literaryForm,...results,notebook}));
 }
 assert.deepEqual(errors,[]);
} finally {await browser?.close();server.kill()}
