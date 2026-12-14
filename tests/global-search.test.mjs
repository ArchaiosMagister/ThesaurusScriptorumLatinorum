import test from 'node:test';
import assert from 'node:assert/strict';
import { createGlobalSearch, projectNotebookSearchRows, projectHistorySearchRows, matchingExcerpt, foldSearch } from '../app/global-search-model.js';

const latin='Cæsar  magnīs itineribus vēnit.';
const bank={kind:'bank',id:'pau.a',title:'César llega',meta:'Aragón · 2026',
  aliases:['Título documental antiguo','Cataluña · 2019'],passages:[{latin,bibliography:{author:'Julio César'}}]};
const notebook={kind:'notebook',id:'book',title:'Cuaderno de otoño',meta:'2026-2027',
  passages:[{latin:'Milites pontem fecerunt.'},{latin:'Caesar venit.'}]};
const history={kind:'history',id:'atl-v1:docente:exam:a',title:'Examen anterior',meta:'Realizado',
  passages:[{latin:'Caesar venit.'}]};
test('búsqueda por términos, ligaduras, diacríticos, autor y alias sin alterar identidad ni texto',()=>{
 const rows=[bank,notebook,history],before=JSON.stringify(rows);
 const find=createGlobalSearch(rows);
 assert.deepEqual(find('Caesar venit').bank,[bank]);
 assert.deepEqual(find('Caesar venit').notebook,[notebook]);
 assert.deepEqual(find('Caesar venit').history,[history]);
 assert.deepEqual(find('cataluna antiguo').bank,[bank]);
 assert.deepEqual(find('cesar aragon').bank,[bank]);
 assert.deepEqual(find('Caesar','history'),{bank:[],notebook:[],history:[history]});
 assert.deepEqual(find('x'),{bank:[],notebook:[],history:[]});
 assert.equal(JSON.stringify(rows),before);
 assert.equal(matchingExcerpt(bank,'caesar'),latin);
 assert.equal(foldSearch(' CÆSAR  VĒNIT '),'caesar venit');
 assert.deepEqual(createGlobalSearch(rows,{maxIndexChars:0})('Caesar venit'),find('Caesar venit'));
});
test('se muestran versiones de cuadernos y registros históricos, no sustitutos del banco',()=>{
 const placement={text:{title:'El puente',latin:'Pontem fecerunt.',author:'César'},source:{sourceId:'pau.a'}};
 const migrated={kind:'notebook',id:'legacy:old',legacyId:'old',title:'Antiguo',passages:[{latin:'Antiguo.'}]};
 const retained={...migrated,id:'legacy:retained',legacyId:'retained'};
 const books=projectNotebookSearchRows([{edition:{id:'book',title:'Actual',legacyNotebookId:'old',placements:[placement]}}],[migrated,retained]);
 assert.deepEqual(books.map(b=>b.id),['book','legacy:retained']);
 assert.equal(books[0].passages[0].latin,'Pontem fecerunt.');
 const records=[['atl-v1:docente:exam:a',{title:'Original',type:'final',status:'held',documentId:'archive',
   passages:[{latin:'Roma fuit.',position:'Texto A',sourceId:'pau.a'}]}]];
 const documents=[{archive:{id:'archive',title:'Revisado',mode:'final',passages:[{latin:'Roma est.',position:'Texto A',sourceId:'pau.a'}]},
   bibliography:[{author:'Autor de la revisión'}]}];
 const uses=projectHistorySearchRows(records,documents,new Map([['pau.a',{author:'Autor del banco'}]]));
 assert.equal(uses.length,2);
 assert.equal(uses[0].passages[0].latin,'Roma fuit.');
 assert.equal(uses[0].passages[0].bibliography.author,'Autor del banco');
 assert.equal(uses[1].passages[0].bibliography.author,'Autor de la revisión');
 assert.equal(uses[0].reference.identity,records[0][0]);
 assert.equal(uses[1].reference.identity,'archive:archive');
});
test('resultados ordenados por título exacto y limitado índice transitorio',()=>{
 const matching={...bank,id:'second',title:'Caesar',passages:[{latin:'Roma.'}]};
 assert.deepEqual(createGlobalSearch([bank,matching])('caesar').bank,[matching,bank]);
 const large={...bank,passages:[{latin:'Cæsar '.repeat(400)+'magnis itineribus venit.'}]};
 const excerpt=matchingExcerpt(large,'itineribus');
 assert.ok(excerpt.includes('itineribus'));
 assert.ok(excerpt.length<=262);
 const longWords={...bank,passages:[{latin:'x'.repeat(250)+' itineribus Roma est.'}]};
 assert.ok(matchingExcerpt(longWords,'itineribus').includes('itineribus'));
 assert.equal(matchingExcerpt({...bank,passages:[{latin:' '.repeat(400)}]},'Roma').length,261);
});
