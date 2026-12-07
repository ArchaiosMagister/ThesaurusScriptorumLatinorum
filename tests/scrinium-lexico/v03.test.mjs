import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecognizer,selectionAt,vocabularyPlan} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {createSelectionSession} from '../../scripts/scrinium-lexico/selection.mjs';
import {formatVocabularyEntry} from '../../scripts/scrinium-lexico/vocabulary-format.mjs';
import {createGaffiotLookup,createContextualGaffiot} from '../../scripts/scrinium-lexico/gaffiot.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const engine=makeRecognizer(json('phrases.json'),json('names.json'));
for(const [surface,headword,meaning] of [
 ['T. Labienum','T. Labienus, –i','Tito Labieno'],
 ['Numa Pompilius','Numa, –æ Pompilius, –i','Numa Pompilio'],
 ['Tarquinii Superbi','Tarquinius, –i Superbus, –i','Tarquinio el Soberbio'],
 ['Q. Hortensii','Q. Hortensius, –i','Quinto Hortensio'],
 ['D. Silani','D. Silanus, –i','Décimo Silano'],
 ['Ti. Gracchum','Ti. Gracchus, –i','Tiberio Graco'],
 ['L. Sergius Catilina','L. Sergius, –i Catilina, –æ','Lucio Sergio Catilina'],
 ['Gaius Sallustius Crispus','Gaius, –i Sallustius, –i Crispus, –i','Cayo Salustio Crispo'],
 ['M. Varrone','M. Varro, –onis','Marco Varrón'],
 ['citerioris Hispaniae','Hispania citerior','Hispania Citerior'],
 ['ulteriorem Galliam','Gallia ulterior','Galia Ulterior'],
 ['campo Martio','Campus Martius','Campo de Marte'],
 ['Circum Maximum','Circus Maximus','Circo Máximo'],
 ['Punico bello','bellum Punicum','guerra púnica'],
 ['terga uerterunt','terga vertere','dar la espalda, huir'],
 ['eodem tempore','eodem tempore','al mismo tiempo'],
 ['usque ad','usque ad','hasta']
])test('Ampliación: '+surface,()=>{
 const hit=engine.detect(surface).automatic[0];assert.ok(hit,surface);assert.equal(hit.headword,headword);assert.equal(hit.meaning,meaning);assert.equal(formatVocabularyEntry(hit).quotedMeaning,'"'+meaning+'"');
});
test('Los topónimos no admiten discordancias',()=>{
 for(const t of ['Galliam citerior','Hispaniæ citeriore','Circum Maximo','Campo Martium'])assert.equal(engine.detect(t).automatic.length,0,t);
});
test('Dos nombres abreviados contiguos no se bloquean por mayúscula',()=>{
 const r=engine.detect('P. Scipio Ti. Gracchum');assert.deepEqual(r.automatic.map(h=>h.exact),['P. Scipio','Ti. Gracchum']);assert.equal(r.unresolvedNames.length,0);
});
test('Un nombre invertido conserva identidad, orden de enunciado y glosa',()=>{
 const a=engine.detect('Tarquinius Priscus').automatic[0],b=engine.detect('Priscus Tarquinius').automatic[0];
 assert.equal(a.id,b.id);assert.equal(b.headword,'Priscus, –i Tarquinius, –i');assert.equal(a.meaning,b.meaning);
});
test('Variante verbal inversa nueva es sugerencia; la explícita conserva modo',()=>{
 const r=engine.detect('Gessit bellum. Posuit castra.');assert.equal(r.suggestions.find(h=>h.id==='phrase:bellum-gerere').reason,'orden inverso; comprobar colocación');assert.ok(r.automatic.some(h=>h.id==='phrase:castra-ponere'));
});
test('No inventa lemas o glosas de un nombre desconocido',()=>{
 const r=engine.detect('M. Novicius venit.');assert.equal(r.automatic.length,0);assert.equal(r.unresolvedNames.length,1);const h=r.unresolvedNames[0];assert.equal(h.exact,'M. Novicius');assert.ok(!('headword'in h)&&!('meaning'in h)&&!('id'in h));assert.equal(selectionAt(r,4).unresolvedNames[0].exact,h.exact);
});
test('No agrupa un sufijo dentro de nombre desconocido',()=>{const r=engine.detect('L. Tullius Cicero');assert.equal(r.automatic.length,0);assert.ok(r.unresolvedNames.length);});
test('Un nombre separado no reaparece como candidato desconocido o alias',()=>{
 const text='M. Tullius Cicero';const original=engine.detect(text).automatic[0];const r=engine.detect(text,{excludedOccurrences:[original.occurrenceId]});assert.equal(r.automatic.length,0);assert.equal(r.unresolvedNames.length,0);assert.equal(r.suggestions.length,0);
});
test('Confirmar expresión discontinua conserva palabras intercaladas',()=>{
 const s=createSelectionSession(engine,'Consilium statim cepit.');const h=s.detect().suggestions[0];assert.ok(h);s.accept(h.occurrenceId);const r=s.plan({mode:'all'});assert.equal(r.groups.length,1);assert.deepEqual(r.individuals.map(t=>t.word),['statim']);assert.equal(formatVocabularyEntry(r.groups[0]).quotedMeaning,'"tomar una decisión"');
});
test('En modo elegir una aceptación expresa basta para añadir solo ese grupo',()=>{
 const s=createSelectionSession(engine,'Consilium statim cepit. Prima luce.');s.accept(s.detect().suggestions[0].occurrenceId);const p=s.plan();assert.equal(p.groups.length,1);assert.equal(p.individuals.length,0);
});
test('Un nombre nuevo exige enunciado y glosa, no se genera en francés',()=>{
 const s=createSelectionSession(engine,'M. Novicius venit.');const h=s.detect().unresolvedNames[0];assert.throws(()=>s.accept(h.occurrenceId));const accepted=s.accept(h.occurrenceId,{headword:'M. Novicius, –i',meaning:'Marco Novicio'});assert.equal(formatVocabularyEntry(accepted).text,'M. Novicius, –i: "Marco Novicio"');assert.equal(s.plan().groups.length,1);
});
test('Desagrupar una aparición conserva la otra',()=>{
 const s=createSelectionSession(engine,'M. Tullius Cicero. M. Tullius Cicero.');const r=s.detect();s.separate(r.automatic[0].occurrenceId);assert.equal(s.plan({mode:'all'}).groups.length,1);assert.equal(s.plan({mode:'all'}).individuals.length,3);assert.equal(s.detect().unresolvedNames.length,0);
});
test('Una selección protegida no puede convertirse en nombre desconocido',()=>{
 const r=engine.detect('M. Novicius',{protectedRanges:[{start:3,end:11}]});assert.equal(r.unresolvedNames.length,0);
});
test('Restauración de decisiones valida revisión del texto y no modifica snapshot',()=>{
 const text='Consilium statim cepit.';const s=createSelectionSession(engine,text);s.accept(s.detect().suggestions[0].occurrenceId,{meaning:'adoptar una decisión'});const state=s.snapshot(),saved=structuredClone(state);const t=createSelectionSession(engine,text);t.restore(state);assert.deepEqual(state,saved);assert.equal(t.plan().groups[0].meaning,'adoptar una decisión');assert.throws(()=>createSelectionSession(engine,'Consilium mox cepit.').restore(state));state.accepted[0].members[0].start=3;assert.throws(()=>t.restore(state));
});
const fake=[{id:1,latin_raw:'lux',latin:'lux',french:'entrée fictive'},{id:2,latin_raw:'primus',latin:'primus',french:'entrée fictive'},{id:3,latin_raw:'Caesar',latin:'Caesar',french:'entrée fictive'}];
test('Gaffiot contextual solo llama a resolver y diccionario a petición expresa',async()=>{
 let loads=0,resolveCalls=0;const g=createGaffiotLookup(async()=>{loads++;return fake;});const c=createContextualGaffiot(g,{resolve:async({member})=>{resolveCalls++;return [member.exact==='Prima'?'primus':'lux'];}});
 const latin='Prima luce';const members=engine.detect(latin).automatic[0].members;await assert.rejects(()=>c.consultAt({latin,members}));assert.equal(loads,0);assert.equal(resolveCalls,0);
 const r=await c.consultAt({requested:true,latin,members});assert.equal(loads,1);assert.equal(resolveCalls,2);assert.deepEqual(r.components.map(x=>x.entries[0].matchedLemma),['primus','lux']);assert.ok(r.components.every(x=>!('meaning'in x)));
});
test('Gaffiot conserva la abreviatura sin tratarla como lema de diccionario',async()=>{
 let resolveCalls=0;const c=createContextualGaffiot(createGaffiotLookup(async()=>fake),{resolve:async()=>{resolveCalls++;return ['Caesar'];}});const latin='L. Caesar',members=engine.detect(latin).automatic[0].members;
 const r=await c.consultAt({requested:true,latin,members});assert.equal(r.components[0].status,'abbreviation');assert.equal(resolveCalls,1);assert.equal(r.components[1].entries[0].matchedLemma,'caesar');
});
test('Gaffiot no resuelve anclajes obsoletos ni usa glosas francesas',async()=>{
 let loads=0;const c=createContextualGaffiot(createGaffiotLookup(async()=>{loads++;return fake;}));await assert.rejects(()=>c.consultAt({requested:true,latin:'Lux',members:[{start:0,end:3,exact:'Nox'}]}));assert.equal(loads,0);
});
test('Gaffiot invalida la caché tras sustituir el diccionario',async()=>{
 let data=fake;const g=createGaffiotLookup(async()=>data);assert.equal((await g.consult({requested:true,surface:'lux'})).entries.length,1);data=[fake[1]];g.invalidate();assert.equal((await g.consult({requested:true,surface:'lux'})).entries.length,0);
});
