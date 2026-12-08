// Read-only corpus priority. Counts candidates, never asserts contextual readings.
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { loadMotor,unpackCollatinus } from './verb-audit.mjs';
import { canFormatVerbalParadigm } from './verbal-paradigm.mjs';

export function visiblePauTexts(bank) {
 const texts=bank.exchange.bank.payload.corpus.texts;
 const aliases=new Set(bank.commonOptions.map(p=>p.aliasId));
 const pau=new Set(bank.exchange.annotations.filter(a=>a.PAU).map(a=>a.id));
 const selected=texts.filter(t=>pau.has(t.id)&&!aliases.has(t.id));
 if(new Set(selected.map(t=>t.id)).size!==selected.length||selected.some(t=>typeof t.latin!=='string'))throw Error('Invalid corpus');
 return selected;
}

const complete=new Set(['three-source-candidate','gaffiot-preferred-candidate','two-source-gaffiot-candidate']);
const supplement=new Set(['ls-supplement-gaffiot-candidate','ls-no-gaffiot-candidate']);
const partial=new Set(['partial-gaffiot-candidate','infinitive-only-candidate']);
export function category(c,l,p) {
 if(canFormatVerbalParadigm(p))return 'reviewed-formattable';
 if(c.collatinus_disagreement_fields?.length||l.state==='gaffiot-preserved-ls-differs')return 'discrepancy';
 if(complete.has(c.state)||supplement.has(l.state))return 'complete-candidate';
 if(partial.has(c.state))return 'partial-candidate';
 return 'unresolved';
}
function exactMap(rows,field) {
 const map=new Map(rows.map(r=>[String(r[field]),r]));
 if(map.size!==rows.length)throw Error('Duplicate '+field);
 return map;
}
export function rankCorpus(texts,records,cross,ls,paradigms,analyse) {
 const byUid=exactMap(records,'uid');
 const byKey=exactMap(records,'key');
 const cm=exactMap(cross,'key'),lm=exactMap(ls,'key'),pm=exactMap(paradigms,'key');
 for(const m of [cm,lm,pm])if(m.size!==byKey.size||[...byKey.keys()].some(k=>!m.has(k)))throw Error('Audit matrices do not match');
 const stats=new Map(),cache=new Map();
 let tokens=0,unanalysed=0,possibleVerbal=0,uniqueVerbal=0,onlyVerbal=0,ambiguousVerbal=0;
 for(const t of texts){
   const masked=t.latin.replace(/\[[^\]]*\]/g,m=>' '.repeat(m.length));
   // Same lexical token regex as Examinator. No contextual ranking or correction.
   for(const hit of masked.matchAll(/[A-Za-zÀ-ÖØ-öø-ÿĀ-ſ]+/gu)){
     const w=hit[0];tokens++;
     if(!cache.has(w)){
       const ids=[...new Set(analyse(w).map(a=>String(a.lid)))];
       cache.set(w,{ids,verbal:ids.filter(id=>byUid.has(id))});
     }
     const {ids,verbal}=cache.get(w);
     if(!ids.length)unanalysed++;
     if(!verbal.length)continue;
     possibleVerbal++;
     const unique=ids.length===1;
     const allVerbal=ids.length===verbal.length;
     if(unique)uniqueVerbal++;
     else ambiguousVerbal++;
     if(allVerbal)onlyVerbal++;
     for(const id of verbal){
       const r=byUid.get(id);
       if(!stats.has(id))stats.set(id,{key:r.key,uid:r.uid,model:r.model,sourceLine:r.line,possible:0,unique:0,allAnalysesVerbal:0,textIds:new Set(),forms:new Map(),examples:[]});
       const s=stats.get(id);s.possible++;if(unique)s.unique++;
       if(allVerbal)s.allAnalysesVerbal++;
       s.textIds.add(t.id);s.forms.set(w,(s.forms.get(w)||0)+1);
       if(s.examples.length<3 && !s.examples.some(e=>e.textId===t.id)){
         s.examples.push({textId:t.id,offset:hit.index,form:w,unique});
       }
     }
   }
 }
 const sorted=[...stats.values()].map(s=>{
   const c=cm.get(s.key),l=lm.get(s.key),p=pm.get(s.key);
   const state=category(c,l,p);
   return {...s,category:state,distinctTexts:s.textIds.size,
     textIds:undefined,forms:[...s.forms].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'en')).slice(0,8),
     crossState:c.state,lsState:l.state,gaffiotIds:c.gaffiot_ids??[],lsId:l.ls_id??null,
     reviewKind:p.kind,reviewed:p.reviewed,reviewMethod:p.reviewMethod??(p.reviewed?'manual':null),
     discrepancyFields:[...new Set([...(c.collatinus_disagreement_fields??[]),...(l.mismatch_fields??[])])]};
 }).sort((a,b)=>b.unique-a.unique||b.possible-a.possible||a.key.localeCompare(b.key,'en'));
 const counts={},possibleCounts={},uniqueCounts={},methods={},methodUnique={};
 for(const s of sorted){
   counts[s.category]=(counts[s.category]??0)+1;
   if(s.category==='reviewed-formattable'){methods[s.reviewMethod]=(methods[s.reviewMethod]??0)+1;methodUnique[s.reviewMethod]=(methodUnique[s.reviewMethod]??0)+s.unique;}
   possibleCounts[s.category]=(possibleCounts[s.category]??0)+s.possible;
   uniqueCounts[s.category]=(uniqueCounts[s.category]??0)+s.unique;
 }
 const pending=sorted.filter(s=>!['reviewed-formattable','complete-candidate'].includes(s.category));
 return {summary:{status:'corpus-priority-not-contextually-certified',texts:texts.length,tokens,distinctTokenStrings:cache.size,
    tokensWithoutAnyAnalysis:unanalysed,tokensWithPossibleVerb:possibleVerbal,tokensWithUniqueVerb:uniqueVerbal,
    tokensWithOnlyVerbalAnalyses:onlyVerbal,tokensWithAmbiguousVerbalAnalyses:ambiguousVerbal,
    possibleVerbLemmas:sorted.length,uniqueVerbLemmas:sorted.filter(s=>s.unique).length,
    reviewedByMethod:methods,uniqueReviewedByMethod:methodUnique,countsByCategory:counts,possibleLemmaAssignmentsByCategory:possibleCounts,uniqueTokenAssignmentsByCategory:uniqueCounts,
    topUnresolved:pending.slice(0,60).map(({key,uid,model,unique,possible,category,gaffiotIds,lsId})=>({key,uid,model,unique,possible,category,gaffiotIds,lsId})),
    allCorpusDiscrepancies:sorted.filter(s=>s.discrepancyFields.length).map(({key,unique,possible,category,discrepancyFields})=>({key,unique,possible,category,discrepancyFields}))},
    rows:sorted};
}
async function main(){
 const [first,crossDir,lsDir,output]=process.argv.slice(2);
 if(!output)throw Error('Usage: node scripts/scrinium-lexico/pau-verb-priority.mjs FIRST CROSS LS OUTPUT');
 const read=p=>readFile(new URL('../../'+p,import.meta.url),'utf8');
 const lines=async p=>(await readFile(p,'utf8')).split('\n').filter(Boolean).map(JSON.parse);
 const bankBytes=await read('data/pau/bank.json');
 const texts=visiblePauTexts(JSON.parse(bankBytes));
 const data=unpackCollatinus(await read('vendor/examinator/js/datos.js'));
 const X=loadMotor(await read('vendor/examinator/js/motor.js'),data);
 const core=X.lat('/app/data');
 const {summary,rows}=rankCorpus(texts,await lines(join(first,'records.jsonl')),await lines(join(crossDir,'records.jsonl')),
   await lines(join(lsDir,'records.jsonl')),await lines(join(first,'paradigms.jsonl')),word=>core.analyse(word));
 summary.bankSha256=createHash('sha256').update(bankBytes).digest('hex');
 if(texts.length!==1194)throw Error('Unexpected PAU census: '+texts.length);
 await mkdir(output);
 await writeFile(join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
 await writeFile(join(output,'queue.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'});
 console.log(JSON.stringify(summary,null,2));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
