/** Read-only verification with the original local dictionary supplied by the teacher.
 * Do not bundle the licensed source or print its French definitions. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {indexGaffiot,createGaffiotLookup,createContextualGaffiot} from './gaffiot.mjs';
import {tokenize} from './recognizer.mjs';
const reference=JSON.parse(readFileSync(new URL('./gaffiot-observations-v05.json',import.meta.url),'utf8'));
const paths=process.argv.slice(2);
if(paths.length!==1)throw Error('Uso: node verify-gaffiot.mjs /ruta/gaffiot.json');
const bytes=readFileSync(paths[0]);
const sha=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const records=JSON.parse(bytes.toString('utf8')),index=indexGaffiot(records),isReference=sha===reference.blobSha;
const queries=Object.fromEntries(Object.keys(reference.expectedQueries).map(q=>[q,index.lookup(q).map(x=>x.id)]));
if(isReference){assert.equal(index.size,reference.rows);assert.deepEqual(index.duplicateIds,reference.duplicateIds);assert.deepEqual(queries,reference.expectedQueries);}
const contextual=createContextualGaffiot(createGaffiotLookup(async()=>records));
const groups=[];
for(const [latin,groupLemma,expected] of [['rem publicam','res publica',56983],['senatus consulto','senatus consultum',60284],['patrem familias','pater familias',47697],['ius iurandum','ius iurandum',36294],['Actorius Naso','Actorius Naso',951]]){
  const members=tokenize(latin).map(t=>({start:t.start,end:t.end,exact:t.word}));
  const result=await contextual.consultAt({requested:true,latin,members,groupLemma});
  const found=result.group.entries.map(e=>e.record.id);
  if(isReference)assert.ok(found.includes(expected),latin);
  groups.push({latin,groupLemma,status:result.group.status,ids:found});
}
console.log(JSON.stringify({sha,reference:isReference,bytes:bytes.length,rows:index.size,duplicateIds:index.duplicateIds,queries,groups,note:isReference?'Coincide con la referencia y pasan las comprobaciones del motor Node.':'Edición o serialización distinta: se muestran los resultados sin certificarlos contra la referencia.'},null,2));
