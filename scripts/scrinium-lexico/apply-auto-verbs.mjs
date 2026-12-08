// Merge only the audit snapshot, not production assets or saved vocabularies.
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { resolveVerbalParadigm,canFormatVerbalParadigm,formatVerbalParadigm,MODEL_CONJUGATIONS } from './verbal-paradigm.mjs';
import assert from 'node:assert/strict';
const rules=new Set(['all-four','gaffiot-collatinus-prinparlat','gaffiot-collatinus-ls','supplement-ls-prinparlat','supplement-elementary-prinparlat','expanded-gaffiot-prinparlat','words-explicit-fourth-prinparlat']);
const deps=new Set(['imitor','uereor','sequor','patior','morior','potior']);
const evidence='rule-certified-explicit-gaffiot-and-independent-source';
const verified=(form,rule)=>({state:'verified',form,evidence:rule==='words-explicit-fourth-prinparlat'?'rule-certified-explicit-lexical-fourth-stem':rule?.startsWith('supplement-')?'rule-certified-explicit-supplement':evidence});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function mergeAuto(records,manualBytes,registry){
 const manual=JSON.parse(manualBytes).records;
 if(registry.schema!=='scrinium-auto-verbs-v1'||registry.ruleVersion!==1||registry.manualSha256!==hash(manualBytes)||!Array.isArray(registry.rows))throw Error('Stale or invalid automatic registry');
 const byKey=new Map(records.map(r=>[r.key,r]));
 if(byKey.size!==records.length)throw Error('Duplicate motor identities');
 const combined={...manual};
 const auto=new Set();
 for(const entry of registry.rows){
  if(!Array.isArray(entry)||entry.length!==12)throw Error('Invalid automatic row');
  const [key,model,sourceLine,uid,gaffiotId,conjugation,kind,present,perfect,supine,rule,lsId]=entry;
  const r=byKey.get(key);
  if(!r||Object.hasOwn(combined,key)||r.model!==model||r.line!==sourceLine||r.uid!==uid||
     !Number.isInteger(gaffiotId)||gaffiotId<=0||MODEL_CONJUGATIONS[model]!==conjugation||
     !rules.has(rule)||((rule==='all-four'||rule==='gaffiot-collatinus-ls'||rule.startsWith('supplement-')||rule==='words-explicit-fourth-prinparlat')!==Boolean(lsId))||
     (rule.startsWith('supplement-')&&!String(lsId).startsWith(rule.includes('elementary')?'elementary:':'ls:'))||
     (rule==='words-explicit-fourth-prinparlat'&&!/^words:[1-9]\d*$/.test(String(lsId)))||
     r.flags?.includes('engine-parity-difference'))throw Error('Automatic identity mismatch: '+key);
  const peri=deps.has(model);
  if(kind!==(peri?'periphrastic':'active')||
     !r.forms[121]?.includes(present)||typeof perfect!=='string'||
     !r.forms[peri?375:139]?.includes(peri?perfect.replace(/ sum$/,''):perfect)||
     (peri?(!perfect.endsWith(' sum')||supine!==null):!r.forms[265]?.includes(supine)))throw Error('Automatic forms mismatch: '+key);
  combined[key]={key,model,sourceLine,uid,gaffiotId,conjugation,kind,
    reviewMethod:'automatic',rule,lsId,parts:{present:verified(present,rule),perfect:verified(perfect,rule),
    supine:peri?{state:'not-applicable',evidence:'periphrastic-layout'}:verified(supine,rule)}};
  auto.add(key);
 }
 if(Object.keys(combined).length!==Object.keys(manual).length+registry.rows.length)throw Error('Registry census mismatch');
 for(const k of Object.keys(combined))if(!byKey.has(k))throw Error('Unbound registry key '+k);
 const paradigms=records.map(r=>{
  const p=resolveVerbalParadigm(r,combined);
  if(p.reviewed){
    if(!canFormatVerbalParadigm(p)||!formatVerbalParadigm(p))throw Error('Reviewed paradigm cannot be rendered: '+r.key);
    p.reviewMethod=auto.has(r.key)?'automatic':'manual';
  }
  return p;
 });
 return paradigms;
}
async function main(){
 const [recordsPath,manualPath,registryPath,output,committedPath]=process.argv.slice(2);
 if(!output)throw Error('Usage: apply-auto-verbs RECORDS MANUAL AUTO OUTPUT [COMMITTED]');
 const [records,manual,registry]=await Promise.all([readFile(recordsPath,'utf8'),readFile(manualPath),readFile(registryPath,'utf8')]);
 const parsed=JSON.parse(registry);
 if(committedPath){
  try{assert.deepEqual(JSON.parse(await readFile(committedPath,'utf8')),parsed,'Committed automatic registry differs from recomputation');}
  catch(e){if(e.code!=='ENOENT')throw e;}
 }
 const paradigms=mergeAuto(records.split('\n').filter(Boolean).map(JSON.parse),manual,parsed);
 await writeFile(output,paradigms.map(p=>JSON.stringify(p)).join('\n')+'\n');
 console.log('AUTO_MERGED '+JSON.stringify({manual:paradigms.filter(p=>p.reviewMethod==='manual').length,automatic:paradigms.filter(p=>p.reviewMethod==='automatic').length,total:paradigms.length}));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
