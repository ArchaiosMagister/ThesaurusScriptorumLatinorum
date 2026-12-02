import test from 'node:test';
import assert from 'node:assert/strict';
import { loadQuarterlyPrograms, defaultQuarterlyProgram } from '../dist-candidate/modulos/cuaderno-integrado/ui/quarterly-program.js';
const data = { concepts: new Map([['a', { id:'a', role:'progresivo', label:'A', diagnosticRequired:true }]]), program:[{position:[1,1],ids:['a']}] };
const id = '12345678-1234-1234-1234-123456789abc';
const key = 'atl-v1:programacion:' + id;
function setup(){
 const storage=Object.create({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}});
 const repo=loadQuarterlyPrograms(storage,data.concepts);
 const program=defaultQuarterlyProgram(data);
 return {storage,repo,program};
}
test('restaurar otra rama de la misma revisión no permite sobrescribir la programación recuperada',()=>{
 const {storage,repo,program}=setup();
 const old=repo.save(program,undefined,()=>id);
 const branch={revision:old.revision,program:{...program,title:'Rama restaurada',rescue:true}};
 storage.setItem(key,JSON.stringify(branch));
 assert.throws(()=>repo.save({...program,title:'Edición de pestaña antigua'},old,()=>id),/Otra pestaña|restauración/);
 assert.deepEqual(JSON.parse(storage.getItem(key)),branch);
 const fresh=repo.list()[0];
 assert.equal(repo.save({...fresh.program,title:'Edición tras recuperar'},fresh,()=>id).revision,2);
});
test('reordenar las propiedades JSON de una misma programación no crea un falso conflicto',()=>{
 const {storage,repo,program}=setup();
 const old=repo.save(program,undefined,()=>id);
 const reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).reverse().map(k=>[k,reorder(v[k])])):v;
 storage.setItem(key,JSON.stringify(reorder({revision:old.revision,program:old.program})));
 assert.equal(repo.save({...program,title:'Cambio legítimo'},old,()=>id).revision,2);
});
test('el rechazo de una escritura por cuota conserva el registro y permite reintentar',()=>{
 const {storage,repo,program}=setup();
 const old=repo.save(program,undefined,()=>id);
 const raw=storage.getItem(key);
 storage.setItem=()=>{throw new DOMException('Cuota agotada','QuotaExceededError')};
 assert.throws(()=>repo.save({...program,title:'Cambio pendiente'},old,()=>id),{name:'QuotaExceededError'});
 assert.equal(storage.getItem(key),raw);
 delete storage.setItem;
 assert.equal(repo.save({...program,title:'Cambio pendiente'},old,()=>id).revision,2);
});
