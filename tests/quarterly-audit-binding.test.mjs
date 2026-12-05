import test from 'node:test';
import assert from 'node:assert/strict';
import {quarterlySnapshot,assertQuarterlyStructure} from '../scripts/quarterly-snapshot.js';
import {r29ProjectionHashes} from '../scripts/ratified-data.js';
test('los cuadernos R29 registran su auditoría y no se cambia al editarlos',()=>{
 const edition={curriculumProgram:JSON.stringify({sequenceVersion:29,auditReleaseSha256:r29ProjectionHashes.local}),placements:[]};
 assert.equal(quarterlySnapshot(edition).auditReleaseSha256,r29ProjectionHashes.local);
 const changed={...edition,curriculumProgram:JSON.stringify({sequenceVersion:29,auditReleaseSha256:r29ProjectionHashes['public-pau']})};
 assert.throws(()=>assertQuarterlyStructure(edition,changed),/protegida/);
 assert.throws(()=>quarterlySnapshot({...edition,curriculumProgram:JSON.stringify({sequenceVersion:29})}),/incompatible/);
 assert.throws(()=>quarterlySnapshot({...edition,curriculumProgram:JSON.stringify({sequenceVersion:18,auditReleaseSha256:r29ProjectionHashes.local})}),/incompatible/);
 assert.equal(quarterlySnapshot({curriculumProgram:'{"sequenceVersion":18}'}).sequenceVersion,18);
});
