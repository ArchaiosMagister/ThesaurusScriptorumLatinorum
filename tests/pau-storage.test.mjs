import test from 'node:test';
import assert from 'node:assert/strict';
import {splitCorpusRow,joinCorpusRow} from '../app/pau-storage.js';
import {appendNationalPassages} from '../scripts/pau-national-storage.js';

const personal={id:'doc.a',latin:'Roma est.'};
const official={id:'doc.b',latin:'Caesar venit.',selectividad:{year:2025},notes:'Nota docente'};
const factory={id:'pau.cv.2025.a',latin:'Gallia est.'};
const row={key:'current',revision:7,corpus:{schemaVersion:1,texts:[personal,official,factory],tags:[],notebooks:[{id:'book',textIds:[official.id]}],textRevisions:[{id:'rev.a',text:official}]}};

test('separa sin mutar ni perder referencias, orden o anotaciones',()=>{
 const before=structuredClone(row), split=splitCorpusRow(row);
 assert.deepEqual(split.personal.corpus.texts,[personal]);
 assert.deepEqual(split.pau.entries,[[1,official],[2,factory]]);
 assert.deepEqual(joinCorpusRow(split.personal,split.pau),before);
 assert.deepEqual(row,before);
 assert.equal(joinCorpusRow(undefined,undefined),undefined);
});
test('rechaza revisiones incompatibles, pérdida de un almacén y posiciones repetidas',()=>{
 const {personal,pau}=splitCorpusRow(row);
 assert.throws(()=>joinCorpusRow(personal,undefined),/incompleto/);
 assert.throws(()=>joinCorpusRow(undefined,pau),/incompleto/);
 assert.throws(()=>joinCorpusRow(personal,{...pau,revision:8}),/incoherente/);
 assert.throws(()=>joinCorpusRow(personal,{...pau,entries:[[1,official],[1,factory]]}),/Índice/);
});
test('no duplica exámenes con otro PDF pero conserva convocatorias y series distintas',async()=>{
 const existing={...official,selectividad:{community:'Aragón',year:2025,session:'Ordinaria',option:'A',model:'Examen oficial'}};
 const corpus={texts:[existing]};
 const row={doc:{title:'Examen',latin:existing.latin},community:'Aragón',year:2025,session:'Ordinaria',option:'A',model:'Examen oficial',digest:'uno',source:'A'};
 const helpers={upsertText:(c,d,id)=>({...c,texts:[...c.texts,{...d,id}]}),validateCorpus:x=>x,now:'2026-12-02'};
 const result=await appendNationalPassages(corpus,corpus,[row,{...row,session:'Extraordinaria',digest:'dos'},{...row,session:'Extraordinaria',digest:'tres'},{...row,series:'2',digest:'cuatro'}],helpers);
 assert.equal(result.duplicates,2);
 assert.equal(result.saved,2);
 assert.equal(result.corpus.texts[0],existing);
});
