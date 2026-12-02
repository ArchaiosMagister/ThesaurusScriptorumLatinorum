import test from 'node:test';
import assert from 'node:assert/strict';
import {planRatifiedUpgrade} from '../scripts/ratified-bank.js';
test('un censo previo verificado conserva retiradas y no resucita ni modelos ni textos propios',()=>{
 const t=(id,model)=>({id,latin:'Testis '+id,tagIds:[],bankProvenance:model?'selectividad':'personal',...(model&&{selectividad:{model}})});
 const retained=t('own-retained'), removed=t('own-removed'), model=t('old-model','Modelo orientativo'), added=t('new','Examen oficial');
 const empty={schemaVersion:1,texts:[],notebooks:[],tags:[]};
 const current={...empty,texts:[retained,model],notebooks:[{id:'old-book',textIds:[model.id]}]};
 const seed={...empty,texts:[retained,removed,added]};
 const previous={active:true,additions:[retained,removed,model],tags:[]};
 const plan=planRatifiedUpgrade(current,empty,seed,previous,[retained.id,removed.id,model.id]);
 assert.deepEqual(plan.additions,[added]);
 assert.deepEqual(plan.corpus.texts,[retained,model,added]);
 assert.deepEqual(plan.corpus.notebooks,current.notebooks);
});
