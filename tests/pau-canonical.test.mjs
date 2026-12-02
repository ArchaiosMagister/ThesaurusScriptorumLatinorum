import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcilePauCorpus,emptyPauCorpus,requiresPauRecovery} from '../scripts/pau-canonical.js';
const source={id:'pau.cv.2026.a',title:'Original',latin:'Roma est.',tagIds:['gram.nom'],selectividad:{year:2026}};
const tag={id:'gram.nom',label:'Nom.',kind:'catalogue',parentId:null};
const fresh={...emptyPauCorpus(),texts:[source],tags:[tag]};
const validate=value=>value;
test('restaura bajas y es idempotente',()=>{
 const old={...emptyPauCorpus(),pauCvSeedVersion:3};
 const result=reconcilePauCorpus(old,fresh,validate);
 assert.equal(result.added,1);
 assert.deepEqual(result.corpus.texts,[source]);
 assert.equal(result.corpus.pauCvSeedVersion,3);
 assert.equal(reconcilePauCorpus(result.corpus,fresh,validate).corpus,result.corpus);
});
test('repara fuente alterada, mantiene marca antigua y fija el texto histórico',()=>{
 const oldText={...source,latin:'Roma magna est.',selectividad:{year:2026,hecho:true}};
 const old={...fresh,texts:[oldText],notebooks:[{id:'book',textIds:[source.id]}]};
 const result=reconcilePauCorpus(old,fresh,validate);
 assert.equal(result.repaired,1);
 assert.equal(result.corpus.texts[0].latin,source.latin);
 assert.equal(result.corpus.texts[0].selectividad.hecho,true);
 assert.deepEqual(result.corpus.textRevisions[0].text,oldText);
 assert.equal(result.corpus.notebooks[0].retainedTexts[0].revisionId,result.corpus.textRevisions[0].id);
 assert.equal(reconcilePauCorpus(result.corpus,fresh,validate).corpus,result.corpus);
 assert.equal(old.notebooks[0].retainedTexts,undefined);
});
test('no reemplaza definiciones incompatibles ni toca fichas personales',()=>{
 const own={id:'doc.a',latin:'Caesar venit.',tagIds:[]};
 const result=reconcilePauCorpus({...emptyPauCorpus(),texts:[own]},fresh,validate);
 assert.equal(result.corpus.texts[0],own);
 assert.throws(()=>reconcilePauCorpus({...fresh,tags:[{...tag,label:'Distinta'}]},fresh,validate),/incompatible/);
});


test('la recuperación compara el original con el resultado completo de la migración',()=>{
 const model={...source,id:'pau.national.seed.model.a',selectividad:{model:'Modelo orientativo'}};
 const own={id:'doc.a',latin:'Caesar venit.',tagIds:[]};
 const old={...fresh,texts:[source,model,own]};
 assert.equal(requiresPauRecovery(old,{...old,texts:[source,own]}),true);
 assert.equal(requiresPauRecovery(old,{...old,texts:[{...source,tagIds:[]},model,own]}),true);
 assert.equal(requiresPauRecovery(old,structuredClone(old)),false);
 assert.equal(requiresPauRecovery(old,{...old,texts:[...old.texts,{...source,id:'pau.cv.other'}]}),false);
 assert.equal(requiresPauRecovery(old,{...old,texts:[source,model,{...own,latin:'Caesar fugit.'}]}),false);
});

test('archiva las modificaciones anteriores aunque no haya un cuaderno histórico asociado',()=>{
 const edited={...source,notes:'Anotación propia',latin:'Roma magna est.'};
 const repaired=reconcilePauCorpus({...fresh,texts:[edited]},fresh,validate).corpus;
 assert.deepEqual(repaired.texts,[source]);
 assert.deepEqual(repaired.textRevisions[0].text,edited);
 assert.equal(reconcilePauCorpus(repaired,fresh,validate).corpus,repaired);
});
