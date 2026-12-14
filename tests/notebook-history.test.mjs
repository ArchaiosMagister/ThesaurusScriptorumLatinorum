import test from 'node:test';
import assert from 'node:assert/strict';
import { replayNotebookHistory, notebookVersionCatalogue, selectNotebookVersion } from '../scripts/notebook-history-model.mjs';
const book=title=>({id:'book',title,placements:[{id:'p',text:{latin:'Roma est.'}}]});
const evt=(n,command,before,after,targetId='p')=>({id:'evt.'+n,editionId:'book',sequence:n,revisionBefore:n-1,
 revisionAfter:n,command,targetId,before,after});
const initial=book('Original'),a=book('A'),b=book('B'),c=book('C');
const chain=[evt(1,'ui.create',null,initial),evt(2,'ui.edit',initial,a),evt(3,'ui.edit',a,b)];
const snapshot=(items,edition)=>({revision:items.at(-1)?.sequence??1,edition});
const ids=branch=>({undo:branch.undo.map(e=>e.id),redo:branch.redo.map(e=>e.id)});
test('deshacer y rehacer reconstruyen una rama sin modificar el historial original',()=>{
 const items=[...chain,evt(4,'undo',b,a,'evt.3'),evt(5,'undo',a,initial,'evt.2')];
 const raw=JSON.stringify(items);
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,initial))),{undo:[],redo:['evt.3','evt.2']});
 items.push(evt(6,'redo',initial,a,'evt.2'),evt(7,'redo',a,b,'evt.3'));
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,b))),{undo:['evt.6','evt.7'],redo:[]});
 assert.equal(JSON.stringify(items.slice(0,5)),raw);
 // A legacy undo after redo targets the last applied event, rather than
 // the original event which is still withdrawn in the legacy journal.
 items.push(evt(8,'undo',b,a,'evt.7'),evt(9,'redo',a,b,'evt.7'));
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,b))),{undo:['evt.6','evt.9'],redo:[]});
});
test('una edición nueva cancela exclusivamente la rama de rehacer',()=>{
 const items=[...chain,evt(4,'undo',b,a,'evt.3'),evt(5,'ui.edit',a,c)];
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,c))),{undo:['evt.2','evt.5'],redo:[]});
 items.push(evt(6,'undo',c,a,'evt.5'));
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,a))),{undo:['evt.2'],redo:['evt.5']});
 assert.throws(()=>replayNotebookHistory([...items,evt(7,'redo',a,b,'evt.3')],{revision:7,edition:b}));
});
test('rechaza inversas o reaplicaciones forjadas, cadenas rotas y revisiones obsoletas',()=>{
 for(const bad of [evt(4,'undo',b,a,'evt.2'),evt(4,'undo',b,c,'evt.3'),evt(4,'redo',b,a,'evt.3'),
   evt(5,'ui.edit',b,c),evt(4,'ui.edit',a,c),{...evt(4,'ui.edit',b,c),id:'evt.2'}]){
   const items=[...chain,bad];
   assert.throws(()=>replayNotebookHistory(items,snapshot(items,bad.after)));
 }
 assert.throws(()=>replayNotebookHistory(chain,{revision:2,edition:b}));
 assert.throws(()=>replayNotebookHistory(chain,{revision:3,edition:c}));
});
test('admite una edición migrada con revisión inicial sin evento, sin poder deshacer su creación',()=>{
 assert.deepEqual(ids(replayNotebookHistory([],{revision:1,edition:initial})),{undo:[],redo:[]});
 const items=[evt(2,'ui.edit',initial,a),evt(3,'undo',a,initial,'evt.2')];
 assert.deepEqual(ids(replayNotebookHistory(items,snapshot(items,initial))),{undo:[],redo:['evt.2']});
 assert.throws(()=>replayNotebookHistory([],{revision:3,edition:initial}));
});


test('recuperar una versión agrega una revisión verificable y conserva todas las posteriores',()=>{
 const catalogue=notebookVersionCatalogue(chain,snapshot(chain,b));
 assert.deepEqual(catalogue.map(v=>v.revision),[3,2,1]);
 const branch=replayNotebookHistory(chain,snapshot(chain,b));
 assert.equal(selectNotebookVersion(branch,1,JSON.stringify(initial),3).edition,initial);
 assert.throws(()=>selectNotebookVersion(branch,1,JSON.stringify(c),3));
 assert.throws(()=>selectNotebookVersion(branch,3,JSON.stringify(b),3));
 const items=[...chain,evt(4,'ui.restore-version',b,initial,'rev.1')];
 const restored=replayNotebookHistory(items,snapshot(items,initial));
 assert.deepEqual(ids(restored),{undo:['evt.2','evt.3','evt.4'],redo:[]});
 assert.deepEqual(notebookVersionCatalogue(items,snapshot(items,initial)).map(v=>v.edition.title),['Original','B','A','Original']);
 assert.throws(()=>replayNotebookHistory([...chain,evt(4,'ui.restore-version',b,c,'rev.1')],{revision:4,edition:c}));
 assert.throws(()=>replayNotebookHistory([...chain,evt(4,'ui.restore-version',b,initial,'rev.4')],{revision:4,edition:initial}));
 assert.equal(notebookVersionCatalogue([],{revision:1,edition:initial})[0].timestamp,null);
});
