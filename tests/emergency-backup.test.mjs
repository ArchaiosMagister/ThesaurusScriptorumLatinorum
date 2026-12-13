import test from 'node:test';
import assert from 'node:assert/strict';
import { captureEmergencySnapshot, emergencyFormat, emergencySyncKey, openEmergencyDatabase, readEmergencyDatabase } from '../app/recovery-history.js';

test('la recuperación conserva texto bruto y almacenes accesibles aunque otro falle', async () => {
  const saved = {'teacher:valid':'{"title":"Roma"}','teacher:broken':'{bad','teacher:withdrawn':'old','credential':'secret'};
  const storage = Object.assign({},saved);
  Object.defineProperty(storage,'getItem',{value:key=>storage[key]??null});
  const copy = await captureEmergencySnapshot({storage,allowedPreference:key=>key.startsWith('teacher:'),
    sources:{corpus:{corpus:null,'pau-sources':null},blocked:{exams:null},recovery:{records:null}},
    reader:async (name,allowed)=>{
      if(name==='blocked') throw Error('bloqueado');
      return {status:'read',stores:name==='corpus'?{corpus:[['current',{bad:true}]],'pau-sources':[['current',{revision:2}]]}:{records:[['one',{raw:'{bad'}]]},absentStores:[],issues:[]};
    },now:()=> '2026-12-13T00:00:00.000Z'});
  assert.equal(copy.format,emergencyFormat);
  assert.equal(copy.restorable,false);
  assert.deepEqual(copy.preferences,{'teacher:valid':saved['teacher:valid'],'teacher:broken':'{bad','teacher:withdrawn':'old'});
  assert.deepEqual(copy.databases.corpus.stores['pau-sources'],[['current',{revision:2}]]);
  assert.equal(copy.databases.blocked.status,'unavailable');
  assert.equal(copy.databases.recovery.stores.records[0][1].raw,'{bad');
  assert.deepEqual(copy.issues,[{section:'blocked',message:'bloqueado'}]);
  assert.deepEqual({...storage},saved);
});

test('solo se admiten diarios y puntos de control, nunca credenciales de Dropbox',()=>{
 for(const key of ['withdrawn:app:account','checkpoint:app:account','checkpoint-pending:app:account','damaged-checkpoint:app:account'])
  assert.equal(emergencySyncKey(key),true);
 for(const key of ['connection','session','oauth','refresh','checkpoint','withdrawn:','unknown'])
  assert.equal(emergencySyncKey(key),false);
});

test('abrir un almacén inexistente aborta su creación y no ejecuta migraciones',async()=>{
 const request={transaction:{abort(){request.onerror();}}};
 const factory={open(...args){assert.deepEqual(args,['rescue']);return request;}};
 const pending=openEmergencyDatabase('rescue',factory);
 request.onupgradeneeded();
 assert.equal(await pending,null);
});

test('una apertura bloqueada no deja una conexión tardía abierta',async()=>{
 const request={};
 let closed=0;
 const pending=openEmergencyDatabase('rescue',{open:()=>request});
 request.onblocked();
 await assert.rejects(pending,/bloquea/);
 request.result={close(){closed++;}};
 request.onsuccess();
 assert.equal(closed,1);
});

test('lee los dos almacenes físicos sin unión y excluye claves ajenas',async()=>{
 const data={corpus:[['current',{revision:1}]],'pau-sources':[['current',{revision:2}]],
   state:[['withdrawn:x',{teacher:['abc']}],['connection',{refresh:'secret'}]]};
 const open={};
 let closed=0;
 const db={version:2,close(){closed++;},objectStoreNames:{contains:k=>Object.hasOwn(data,k)},
   transaction(store,mode){
     assert.equal(mode,'readonly');
     const tx={objectStore(){
       return {openCursor(){
         const request={};
         let i=0;
         function step(){
           const row=data[store][i++];
           request.result=row?{key:row[0],value:row[1],continue(){queueMicrotask(step);}}:null;
           request.onsuccess();
           if(!row)tx.oncomplete();
         }
         queueMicrotask(step);
         return request;
       }};
     }};
     return tx;
   }};
 const promise=readEmergencyDatabase('rescue',{corpus:null,'pau-sources':null,state:emergencySyncKey,absent:null},{open:()=>open});
 open.result=db;
 open.onsuccess();
 const result=await promise;
 assert.equal(result.status,'read');
 assert.deepEqual(result.stores.corpus,data.corpus);
 assert.deepEqual(result.stores['pau-sources'],data['pau-sources']);
 assert.deepEqual(result.stores.state,[data.state[0]]);
 assert.deepEqual(result.absentStores,['absent']);
 assert.equal(closed,1);
});
