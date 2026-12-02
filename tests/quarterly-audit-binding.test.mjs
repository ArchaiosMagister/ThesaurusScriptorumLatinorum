import test from 'node:test';
import assert from 'node:assert/strict';
import {quarterlySnapshot,assertQuarterlyStructure} from '../scripts/quarterly-snapshot.js';
import {r29ProjectionHashes} from '../scripts/ratified-data.js';
import {packagePublicR29Projection} from '../scripts/ratified-release.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('los cuadernos R29 registran su auditoría y no se cambia al editarlos',()=>{
 const edition={curriculumProgram:JSON.stringify({sequenceVersion:29,auditReleaseSha256:r29ProjectionHashes.local}),placements:[]};
 assert.equal(quarterlySnapshot(edition).auditReleaseSha256,r29ProjectionHashes.local);
 const changed={...edition,curriculumProgram:JSON.stringify({sequenceVersion:29,auditReleaseSha256:r29ProjectionHashes['public-pau']})};
 assert.throws(()=>assertQuarterlyStructure(edition,changed),/protegida/);
 assert.throws(()=>quarterlySnapshot({...edition,curriculumProgram:JSON.stringify({sequenceVersion:29})}),/incompatible/);
 assert.throws(()=>quarterlySnapshot({...edition,curriculumProgram:JSON.stringify({sequenceVersion:18,auditReleaseSha256:r29ProjectionHashes.local})}),/incompatible/);
 assert.equal(quarterlySnapshot({curriculumProgram:'{"sequenceVersion":18}'}).sequenceVersion,18);
});
test('el modo público rechaza cualquier archivo que no tenga la huella exacta',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'r29-public-check-'));
 try{
  const path=join(temp,'private.json');
  await writeFile(path,'{"r29Projection":{"scope":"local"}}');
  await assert.rejects(packagePublicR29Projection(path,temp),/huella/);
 }finally{await rm(temp,{recursive:true,force:true});}
});
