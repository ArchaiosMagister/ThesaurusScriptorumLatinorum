// Run locally on the original bank.json; never writes to the original.
import {readFileSync} from 'node:fs';
import {makeRecognizer} from './recognizer.mjs';
const json=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const args=process.argv.slice(2),summary=args.includes('--summary'),paths=args.filter(x=>x!=='--summary');
if(paths.length!==1)throw Error('Uso: node scan-corpus.mjs ruta/al/bank.json [--summary] > concordancias.json');
const input=JSON.parse(readFileSync(paths[0],'utf8'));
const exchange=input.exchange??input;
const rows=exchange.bank?.payload?.corpus?.texts;
if(!Array.isArray(rows)||!Array.isArray(exchange.annotations))throw Error('Banco no reconocido.');
const pau=new Set(exchange.annotations.filter(x=>x.PAU===true).map(x=>x.id));
const engine=makeRecognizer(json('phrases.json'),json('names.json'));
const counts=new Map(), concordances=[], unresolvedNames=[];
let unresolvedCount=0,automaticCount=0,suggestionCount=0;
const keep=(list,record)=>{if(!summary||list.length<10)list.push(record);};
for(const row of rows.filter(x=>pau.has(x.id))){
  const r=engine.detect(row.latin);
  for(const h of r.unresolvedNames??[]){unresolvedCount++;keep(unresolvedNames,{cardId:row.id,...h,context:row.latin.slice(Math.max(0,h.start-90),h.end+90)});}
  for(const h of [...r.automatic,...r.suggestions]){
    const stat=counts.get(h.id)??{automatic:0,suggest:0,forms:new Set()};stat[h.mode==='auto'?'automatic':'suggest']++;stat.forms.add(h.exact);counts.set(h.id,stat);
    if(h.mode==='auto')automaticCount++;else suggestionCount++;
    keep(concordances,{cardId:row.id,...h,context:row.latin.slice(Math.max(0,h.start-90),h.end+90)});
  }
}
console.log(JSON.stringify({cards:rows.filter(x=>pau.has(x.id)).length,stats:engine.stats,summaryOnly:summary,totals:{automatic:automaticCount,suggest:suggestionCount,unresolvedNames:unresolvedCount},counts:[...counts].map(([id,v])=>({id,...v,forms:[...v.forms]})),concordances,unresolvedNames},null,2));
