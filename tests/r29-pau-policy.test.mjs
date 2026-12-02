import test from 'node:test';
import assert from 'node:assert/strict';
import {isBundledPau,projectPauCorpus} from '../app/pau-corpus-policy.js';
import {groupPauDuplicates} from '../scripts/pau-national-storage.js';
import {requiresPauRecovery} from '../scripts/pau-canonical.js';
test('las nuevas fichas R29 tienen el mismo tratamiento que las fuentes PAU distribuidas',()=>{
 const t={id:'pau.national.ampliacion.fixture',latin:'Roma est.',tagIds:[],selectividad:{community:'Aragón',year:2025,session:'Ordinaria',option:'A'}};
 const own={id:'doc.own',latin:'Gallia est.',tagIds:[]};
 const corpus={schemaVersion:1,texts:[t,own],notebooks:[],tags:[]};
 assert.equal(isBundledPau(t),true);
 assert.equal(isBundledPau(own),false);
 assert.deepEqual(projectPauCorpus(corpus).texts,[own]);
 assert.deepEqual(projectPauCorpus({...corpus,notebooks:[{id:'book',textIds:[t.id]}]}).texts,[t,own]);
 const copy={...t,id:'doc.copy',createdAt:'2020-01-01'};
 assert.deepEqual(groupPauDuplicates([copy,t],()=>null).active,[t]);
 assert.equal(requiresPauRecovery({...corpus,texts:[{...t,selectividad:undefined}]},{...corpus,texts:[]}),true);
});
