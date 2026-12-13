import test from 'node:test';
import assert from 'node:assert/strict';
import { isBankCollectionKey, validateBankCollection, changeCollectionMembership, hasCollectionText, collectionAvailability, collectionTitleKey, readBankCollections, maxCollectionMembers } from '../app/bank-collections-model.js';
import { isTeacherKey, validateTeacherRow, isTeacherWithdrawalKey, searchCriteria } from '../app/teacher-records.js';
import { withoutWithdrawn, mergeUsages } from '../app/dropbox-plan.js';

const key='atl-v1:docente:collection:fixture', date='2026-12-13T10:00:00.000Z';
const empty={title:'Textos de diciembre',members:[],recordedAt:date};
test('una colección contiene exclusivamente nombre, referencias exactas y fecha',()=>{
 assert.equal(isBankCollectionKey(key),true);
 assert.equal(isTeacherKey(key),true);
 assert.equal(isTeacherWithdrawalKey('atl-v1:docente-retirado:'+key),true);
 assert.deepEqual(validateTeacherRow(key,empty),empty);
 for(const row of [{...empty,title:''},{...empty,title:' A '},{...empty,members:['a','a']},
   {...empty,members:['']},{...empty,members:[null]},{...empty,members:['x'.repeat(401)]},
   {...empty,members:Array.from({length:maxCollectionMembers+1},(_,i)=>'id'+i)},
   {...empty,latin:'Roma'},{...empty,recordedAt:'no'}])
   assert.throws(()=>validateBankCollection(row));
 assert.equal(collectionTitleKey('  TEXTOS   de diciembre '),'textos de diciembre');
});
test('las agrupaciones documentales PAU no duplican referencias ni confunden variantes',()=>{
 const a={id:'pau.a',latin:'Roma est.'},b={id:'pau.b',latin:'Roma est.'},c={id:'personal.c',latin:'Roma est.'};
 const row=changeCollectionMembership(empty,a,[b],true,date);
 assert.deepEqual(row.members,['pau.a']);
 assert.equal(hasCollectionText(row.members,b,[a]),true);
 assert.equal(hasCollectionText(row.members,c),false);
 assert.equal(changeCollectionMembership(row,b,[a],true,date),row);
 assert.deepEqual(changeCollectionMembership(row,b,[a],false,date).members,[]);
 const other={...row,members:['pau.a','pau.b','personal.c','no-disponible']};
 assert.deepEqual(changeCollectionMembership(other,b,[a],false,date).members,['personal.c','no-disponible']);
 assert.equal(collectionAvailability(other,new Set(['pau.a','pau.b','personal.c'])),1);
});
test('la lectura tolera una colección dañada sin modificar ni confundir otras preferencias',()=>{
 const broken='atl-v1:docente:collection:broken',raw='{dañado';
 const storage={[key]:JSON.stringify(empty),[broken]:raw,'atl-v1:docente:profile:a':'{}',
   getItem(name){return this[name]??null;}};
 assert.deepEqual(readBankCollections(storage),{rows:[[key,empty]],invalid:[broken]});
 assert.equal(storage[broken],raw);
});
test('las búsquedas pueden referirse a una colección sin guardar sus miembros y Dropbox conserva las bajas',()=>{
 const record={title:'Búsqueda',section:'general',criteria:{query:'Cæsar',collection:key}};
 assert.deepEqual(validateTeacherRow('atl-v1:docente:search:fixture',record),record);
 assert.equal(searchCriteria({}).collection,'');
 assert.throws(()=>validateTeacherRow('atl-v1:docente:search:fixture',{...record,criteria:{collection:'otra-clave'}}));
 const other='atl-v1:docente:collection:other',second={...empty,title:'Otra'};
 assert.deepEqual(mergeUsages([[key,empty]],[[other,second]],new Map(),JSON.stringify),[[key,empty],[other,second]]);
 assert.deepEqual(withoutWithdrawn({teacher:[[key,empty],[other,second]]},{teacher:[key]}).teacher,[[other,second]]);
});
