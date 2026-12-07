import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecognizer,tokenize} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {createSelectionSession} from '../../scripts/scrinium-lexico/selection.mjs';
import {formatVocabularyEntry} from '../../scripts/scrinium-lexico/vocabulary-format.mjs';
import {indexGaffiot,createGaffiotLookup,createContextualGaffiot} from '../../scripts/scrinium-lexico/gaffiot.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const phrases=json('phrases.json'),names=json('names.json'),engine=makeRecognizer(phrases,names);
const hits=t=>{const r=engine.detect(t);return [...r.automatic,...r.suggestions];};
const members=(text,...indices)=>indices.map(i=>{const t=tokenize(text)[i];return {start:t.start,end:t.end,exact:t.word};});
const row=(id,latin_raw)=>({id,latin_raw,latin:latin_raw,french:'contenu synthétique'});
const fake=[row(1,'1 Caesar'),row(2,'2 Caesar'),row(3,'? bombinator'),row(4,'*derbiosus'),row(5,'ha !'),row(6,'respublica'),row(7,'res'),row(8,'publicus'),row(9,'Actorius Naso'),row(10,'senatusconsultum'),row(11,'paterfamilias'),row(12,'jusjurandum'),row(13,'lux'),row(14,'primus'),row(15,'prima luce'),row(16,'1 Actorius Naso'),row(17,'Naso')];
const context=()=>createContextualGaffiot(createGaffiotLookup(async()=>fake));
const corpus=json('corpus-observations-v05.json');
for(const unit of corpus.units){
  test('Concordancias PAU: '+unit.id,()=>{
    assert.equal(unit.examples.length,unit.raw);
    let retained=0;
    for(const x of unit.examples){const hit=hits(x.latin).find(h=>h.id===unit.id);assert.equal(Boolean(hit),x.retain,x.cardId);if(hit){retained++;assert.equal(formatVocabularyEntry(hit).quoteStyle,'double');assert.equal(x.latin.slice(hit.start,hit.end),hit.exact);}}
    assert.equal(retained,unit.expectedRetained);
  });
}
test('Contextos negativos de ad unum y qua re',()=>{
  for(const t of ['ad unum locum','omnes ad unum locum','ad unum, omnes','qua re cognita','qua re comperta','qua re accepta'])assert.ok(!hits(t).some(h=>['phrase:ad-unum','phrase:qua-re'].includes(h.id)),t);
  assert.ok(hits('Qua re, Caesar proficiscitur.').some(h=>h.id==='phrase:qua-re'));
});
test('in animo no es siempre una intención',()=>{
  assert.ok(!hits('quod in animo fideliter sedeat').some(h=>h.id==='phrase:in-animo-esse'));
  assert.ok(hits('erat in animo postulare').some(h=>h.id==='phrase:in-animo-esse'&&h.mode==='suggest'));
});
test('Validación de reglas contextuales, sin configuración silenciosamente ignorada',()=>{
  const base={id:'phrase:test',lemma:'ad unum',headword:'ad unum',meaning:'x',mode:'suggest',patterns:['ad unum']};
  for(const bad of [{nonsense:['omnes']},{requireFollowing:[]},{requireFollowing:['ad unum']},{orBetween:['omnes idem']},{requireFollowing:['omnes'],orBetween:['omnes']}])assert.throws(()=>makeRecognizer([{...base,context:bad}],[]),/Regla contextual/);
});
test('Gaffiot: signos editoriales no impiden localizar entradas y se conservan literalmente',async()=>{
  const copy=structuredClone(fake),lookup=createGaffiotLookup(async()=>fake);
  for(const [surface,id,marker,trailing] of [['bombinator',3,'?',null],['derbiosus',4,'*',null],['ha',5,null,'!']]){
    const r=await lookup.consult({requested:true,surface});assert.equal(r.entries[0].record.id,id);assert.equal(r.entries[0].editorialMarker,marker);assert.equal(r.entries[0].trailingMarker,trailing);assert.deepEqual(r.entries[0].record,copy[id-1]);
  }
  const r=await lookup.consult({requested:true,candidates:['Cæsar']});assert.equal(r.status,'ambiguous');assert.deepEqual(r.entries.map(e=>e.homograph),['1','2']);assert.deepEqual(fake,copy);
});
test('Gaffiot: exactitud de entrada pluriverbal y conservación de homógrafos',async()=>{
  const latin='Actorius Naso';const result=await context().consultAt({requested:true,latin,members:members(latin,0,1)});
  assert.equal(result.group.status,'ambiguous');assert.deepEqual(result.group.entries.map(e=>e.record.id),[9,16]);assert.equal(result.group.queries.length,1);assert.equal(result.components.length,2);assert.equal(result.components[1].entries[0].record.id,17);assert.ok(result.requiresConfirmation&&!('meaning'in result.group));
});
for(const [latin,lemma,id] of [['rem publicam','res publica',6],['senatus consulto','senatus consultum',10],['patrem familias','pater familias',11],['ius iurandum','ius iurandum',12]])test('Gaffiot: grafía unida documentada '+lemma,async()=>{
 const result=await context().consultAt({requested:true,latin,members:members(latin,0,1),groupLemma:lemma});assert.equal(result.group.entries[0].record.id,id);assert.ok(result.group.entries[0].matches.some(q=>q.reason==='joined-headword'));assert.equal(result.group.status,'dictionary-match');assert.equal(result.components.length,2);
});
test('Gaffiot: no se unen términos arbitrarios ni se inventa una entrada',async()=>{
 const fakeJoined=[row(1,'magnisitineribus')];const g=createContextualGaffiot(createGaffiotLookup(async()=>fakeJoined));const latin='magnis itineribus';const r=await g.consultAt({requested:true,latin,members:members(latin,0,1)});assert.equal(r.group.status,'not-found');assert.equal(r.group.queries.length,1);assert.equal(r.components.length,2);
});
test('Gaffiot: no consulta el texto intercalado como si fuera el lema completo',async()=>{
 const latin='prima statim luce';const g=context();const a=await g.consultAt({requested:true,latin,members:members(latin,0,2)});assert.equal(a.group.status,'no-group-query');assert.deepEqual(a.group.queries,[]);const b=await g.consultAt({requested:true,latin,members:members(latin,0,2),groupLemma:'prima luce'});assert.equal(b.group.entries[0].record.id,15);assert.equal(b.group.queries[0].reason,'group-lemma');
});
test('Gaffiot: rechaza el lema con enunciados, una sola palabra y puntuación cruzada antes de cargar',async()=>{
 let loaded=0;const g=createContextualGaffiot(createGaffiotLookup(async()=>{loaded++;return fake;}));const latin='prima luce';for(const lemma of ['prima, –ae luce','lux','',null])await assert.rejects(()=>g.consultAt({requested:true,latin,members:members(latin,0,1),groupLemma:lemma}),/Lema de agrupación/);await assert.rejects(()=>g.consultAt({requested:true,latin:'prima. luce',members:members('prima. luce',0,1),groupLemma:'prima luce'}),/puntuación/);assert.equal(loaded,0);
});
test('Menú contextual: consulta de palabra frente a agrupación, sin llamadas al abrir',async()=>{
 const latin='Prima luce. Prima luce.';const s=createSelectionSession(engine,latin);const at=s.contextAt(2);assert.ok(at.automatic);assert.equal(at.confirmed,null);assert.throws(()=>s.gaffiotRequestAt({offset:2}),/expresa/);
 const a=s.gaffiotRequestAt({requested:true,offset:2});assert.equal(a.members.length,1);assert.ok(!('groupLemma'in a));const b=s.gaffiotRequestAt({requested:true,offset:2,occurrenceId:at.automatic.occurrenceId});assert.equal(b.groupLemma,'prima luce');assert.equal(b.members.length,2);assert.throws(()=>s.gaffiotRequestAt({requested:true,offset:13,occurrenceId:at.automatic.occurrenceId}));const r=await context().consultAt(b);assert.equal(r.group.entries[0].record.id,15);
 s.accept(at.automatic.occurrenceId,{meaning:'al alba'});assert.equal(s.contextAt(2).confirmed.meaning,'al alba');assert.equal(s.contextAt(2).automatic,null);assert.ok(s.contextAt(13).automatic);s.separate(at.automatic.occurrenceId);assert.equal(s.contextAt(2).confirmed,null);assert.equal(s.contextAt(2).automatic,null);assert.ok(s.contextAt(13).automatic);
});
test('Menú contextual: agrupación manual y alternativa solapada no resucitan',()=>{
 const latin='prima luce venit';const s=createSelectionSession(engine,latin);const g=s.groupManual({kind:'phrase',members:members(latin,1,2),headword:'lux venit',meaning:'llegó la luz'});assert.equal(s.contextAt(7).confirmed.occurrenceId,g.occurrenceId);assert.equal(s.contextAt(0).automatic,null);const req=s.gaffiotRequestAt({requested:true,offset:7,occurrenceId:g.occurrenceId});assert.equal(req.members.length,2);assert.ok(!('groupLemma'in req));
});
