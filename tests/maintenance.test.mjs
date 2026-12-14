import test from 'node:test';
import assert from 'node:assert/strict';
import { fullExportReceipt, recordFullExport, readFullExport, storageEstimateLabel, validCacheStatus, offlineStatusLabel, queryMaintenanceWorker } from '../app/maintenance.js';

test('la constancia de exportación contiene solo la fecha y tolera almacenamiento bloqueado',()=>{
 const rows=new Map(),storage={getItem:key=>rows.get(key),setItem:(key,value)=>rows.set(key,value)};
 const date='2026-12-13T10:00:00.000Z';
 recordFullExport(date,storage);
 recordFullExport('no es una fecha',storage);
 assert.deepEqual([...rows],[[fullExportReceipt,date]]);
 assert.equal(readFullExport(storage),date);
 rows.set(fullExportReceipt,'dañado');
 assert.equal(readFullExport(storage),null);
 const blocked={getItem(){throw Error('bloqueado')},setItem(){throw Error('bloqueado')}};
 assert.doesNotThrow(()=>recordFullExport(date,blocked));
 assert.equal(readFullExport(blocked),null);
});
test('el espacio estimado se distingue del de Scrinium y de los datos desconocidos',()=>{
 assert.equal(storageEstimateLabel({usage:64*1048576,quota:256*1048576}),'64 MiB de 256 MiB (aprox., origen compartido)');
 assert.equal(storageEstimateLabel({usage:0}),'0 MiB (aprox., origen compartido)');
 assert.equal(storageEstimateLabel({usage:-1,quota:123}),'No disponible');
 assert.equal(storageEstimateLabel({usage:Infinity}),'No disponible');
});
test('una marca antigua de descarga no oculta una caché parcial',()=>{
 const complete={ok:true,revision:'a'.repeat(20),total:100,present:100,marker:true,preparing:false};
 assert.equal(validCacheStatus(complete),true);
 assert.match(offlineStatusLabel(complete),/Descarga completa registrada.*huellas no comprobadas/);
 assert.equal(offlineStatusLabel({...complete,present:99}),'Caché parcial · 99/100 recursos');
 assert.match(offlineStatusLabel({...complete,marker:false}),/no acreditada/);
 assert.match(offlineStatusLabel({...complete,preparing:true}),/en curso/);
 for(const invalid of [null,{...complete,present:101},{...complete,revision:'bad'},{...complete,marker:'true'}])
  assert.equal(offlineStatusLabel(invalid),'Estado de la caché no disponible');
});
test('el diagnóstico consulta solo al controlador y tolera trabajadores antiguos',async()=>{
 const good={ok:true,revision:'b'.repeat(20),total:2,present:1,marker:false,preparing:false};
 const worker={postMessage(message,[port]){assert.equal(message,'cache-status');port.postMessage(good);port.close();}};
 assert.deepEqual(await queryMaintenanceWorker(worker,'cache-status',validCacheStatus,1000),good);
 assert.equal(await queryMaintenanceWorker({postMessage(){}},'cache-status',validCacheStatus,10),null);
 assert.equal(await queryMaintenanceWorker({postMessage(){throw Error('inactivo')}},'cache-status',validCacheStatus,10),null);
 assert.equal(await queryMaintenanceWorker(null,'cache-status',validCacheStatus,10),null);
});
