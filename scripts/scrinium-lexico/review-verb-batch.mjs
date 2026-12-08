// Manual review aid: exact dictionary IDs and grammatical headers only.
// No candidate is promoted, no engine or PAU data is changed.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export function grammaticalHeader(text) {
  let tail=String(text??'').trimStart(), groups=[];
  // Preserve dictionary ordering and raw abbreviations. Never copy glosses.
  for(let n=0;n<12;n++){
    const m=/^(?:(?:,|;|ou\b|et\b)\s*)?\\des\{([^{}\\]{1,120})\}/u.exec(tail);
    if(!m)break;
    groups.push(m[1]);tail=tail.slice(m[0].length).trimStart();
  }
  return {groups,followingMarkup:(/^(?:,\s*)?\\([A-Za-z]+)\b/u.exec(tail)||[])[1]??null};
}
// Read only leading editorial/grammatical groups, including variant spellings.
// This is evidence for a reviewer, not a parser that assigns principal parts.
export function grammaticalPreamble(text){
  let tail=String(text??'').trimStart(), groups=[];
  for(let n=0;n<12;n++){
    const m=/^(?:(?:[,;]|\bou\b|\bet\b|\bv\.|\bvoy\.|\bvoir\b)\s*)?\\(des|desv|es|refch|refchp)\{([^{}\\]{1,120})\}/u.exec(tail);
    if(!m)break;
    groups.push({tag:m[1],value:m[2]});
    tail=tail.slice(m[0].length).trimStart();
  }
  return groups;
}
export function reviewBatch(queue, rows, dictionary, reviewed, limit=40, completeLimit=limit){
  const byKey=new Map(rows.map(r=>[r.key,r]));
  const byId=new Map();
  for(const g of dictionary){const entries=byId.get(g.id)??[];entries.push(g);byId.set(g.id,entries);}
  if(byKey.size!==rows.length)throw Error('Nonunique Collatinus identity');
  const pending=queue.filter(q=>q.category!=='reviewed-formattable'&&!Object.hasOwn(reviewed,q.key));
  const select=category=>pending.filter(q=>(q.category==='complete-candidate')===category).slice(0,category?completeLimit:limit);
  // Revisit a bounded set of previously reviewed but non-formattable records.
  const incomplete=Object.values(reviewed).filter(r=>Object.values(r.parts??{}).some(p=>p.state==='unknown')||r.parts?.present?.state==='absent'&&r.kind!=='perfect-only');
  const queued=new Map(queue.map(q=>[q.key,q]));
  const partial=incomplete.map(r=>{
    const row=byKey.get(r.key);
    if(!row||row.uid!==r.uid||row.model!==r.model||row.line!==r.sourceLine)throw Error('Incomplete review identity mismatch: '+r.key);
    return {...(queued.get(r.key)??{key:r.key,uid:r.uid,model:r.model,sourceLine:r.sourceLine,category:'outside-pau',unique:0,possible:0}),gaffiotIds:[...new Set([...(queued.get(r.key)?.gaffiotIds??row.gaffiot?.candidates??[]),...(r.gaffiotId!=null?[r.gaffiotId]:[])])]};
  });
  return [...select(false),...select(true),...partial].map(q=>{
    const row=byKey.get(q.key);
    if(!row||row.uid!==q.uid||row.model!==q.model||row.line!==q.sourceLine)throw Error('Queue identity mismatch: '+q.key);
    return {key:row.key,uid:row.uid,sourceLine:row.line,model:row.model,category:q.category,revisit:Object.hasOwn(reviewed,q.key),
      unique:q.unique,possible:q.possible,head:row.head,
      forms:Object.fromEntries([121,123,139,141,187,188,265,303,375].map(c=>[c,row.forms[c]??[]])),
      explicitStems:row.source.slice(2,4),flags:row.flags,
      entries:[...new Set(q.gaffiotIds??[])].flatMap(id=>{
        const entries=byId.get(id);
        if(!entries)throw Error('Missing dictionary ID: '+id);
        return entries.map(entry=>({id,duplicateId:entries.length>1,head:entry.latin_raw,...grammaticalHeader(entry.french),preamble:grammaticalPreamble(entry.french)}));
      })};
  });
}
async function main(){
  const [queuePath,recordsPath,dictPath,reviewPath]=process.argv.slice(2);
  if(!reviewPath)throw Error('Usage: review-verb-batch.mjs QUEUE RECORDS GAFFIOT REVIEWED');
  const read=p=>readFile(p,'utf8');
  const lines=async p=>(await read(p)).split('\n').filter(Boolean).map(JSON.parse);
  const batch=reviewBatch(await lines(queuePath),await lines(recordsPath),JSON.parse(await read(dictPath)),JSON.parse(await read(reviewPath)).records,40,240);
  for(const row of batch)console.log('VERB_REVIEW '+JSON.stringify(row));
  console.log('VERB_REVIEW_COUNT '+batch.length);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
