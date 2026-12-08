import assert from 'node:assert/strict';
import test from 'node:test';
import { persistBankWithdrawal } from '../scripts/editor-operation-safety.mjs';

function fixture({ firstError=false, secondError=false, rollbackError=false, protectionError=false, changeHistorical=true, changeWorking=true } = {}) {
  const historical = {corpus:{texts:['historical']},revision:7};
  const working = {corpus:{texts:['working']},revision:12};
  let h=historical, w=working;
  const calls=[];
  const options={
    historical,working,
    nextHistorical:changeHistorical?{texts:[]}:historical.corpus,
    nextWorking:changeWorking?{texts:[]}:working.corpus,
    protect:async()=>{
      calls.push('protect');
      if(protectionError) throw Error('Cuota agotada');
      return 'copia-verificada';
    },
    saveHistorical:async(corpus,revision)=>{
      calls.push(['historical',revision,corpus]);
      assert.equal(revision,h.revision);
      if(firstError&&revision===7)throw Error('Conflicto histórico');
      if(rollbackError&&revision===8)throw Error('Revisión posterior');
      h={corpus,revision:revision+1};
      return h;
    },
    saveWorking:async(corpus,revision)=>{
      calls.push(['working',revision,corpus]);
      assert.equal(revision,w.revision);
      if(secondError)throw Error('Conflicto editorial');
      w={corpus,revision:revision+1};
      return w;
    }
  };
  return {options,calls,state:()=>({h,w})};
}

test('retirada mixta exige protección verificada y conserva las revisiones CAS',async()=>{
  const {options,calls,state}=fixture();
  await persistBankWithdrawal(options);
  assert.deepEqual(calls.map(x=>typeof x==='string'?x:x.slice(0,2)),['protect',['historical',7],['working',12]]);
  assert.deepEqual(state(),{h:{corpus:{texts:[]},revision:8},w:{corpus:{texts:[]},revision:13}});
});
test('retirada de un solo almacén no cambia el otro ni exige una copia mixta',async()=>{
  for(const name of ['historical','working']){
    const {options,calls,state}=fixture({changeHistorical:name==='historical',changeWorking:name==='working'});
    await persistBankWithdrawal(options);
    assert.deepEqual(calls.map(x=>x[0]),[name]);
    assert.deepEqual(name==='historical'?state().w:state().h,name==='historical'?options.working:options.historical);
  }
  const empty=fixture({changeHistorical:false,changeWorking:false});
  await persistBankWithdrawal(empty.options);
  assert.deepEqual(empty.calls,[]);
});
test('si no se puede proteger o la primera escritura falla no se toca el segundo almacén',async()=>{
  for(const error of ['protectionError','firstError']){
    const {options,calls,state}=fixture({[error]:true});
    await assert.rejects(persistBankWithdrawal(options),/Cuota agotada|Conflicto histórico/);
    assert.deepEqual(state(),{h:options.historical,w:options.working});
    assert.ok(!calls.some(x=>x[0]==='working'));
  }
});
test('un conflicto en la segunda escritura restaura la primera con su revisión nueva',async()=>{
  const {options,calls,state}=fixture({secondError:true});
  await assert.rejects(persistBankWithdrawal(options),/se ha revertido la primera escritura/);
  assert.deepEqual(calls.at(-1),['historical',8,options.historical.corpus]);
  assert.deepEqual(state(),{h:{corpus:options.historical.corpus,revision:9},w:options.working});
});
test('una compensación en conflicto no sobrescribe otra revisión e identifica la copia recuperable',async()=>{
  const {options,calls}=fixture({secondError:true,rollbackError:true});
  await assert.rejects(persistBankWithdrawal(options),error=>error.partialBankWithdrawal===true&&error.message.includes('copia-verificada'));
  assert.equal(calls.length,4);
});
