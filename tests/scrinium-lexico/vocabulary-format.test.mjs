import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecognizer,vocabularyPlan} from '../../scripts/scrinium-lexico/recognizer.mjs';
import {formatMeaning,formatVocabularyEntry} from '../../scripts/scrinium-lexico/vocabulary-format.mjs';
import {createGaffiotLookup} from '../../scripts/scrinium-lexico/gaffiot.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../../scripts/scrinium-lexico/'+name,import.meta.url),'utf8'));
const phrases=json('phrases.json'),names=json('names.json');
const engine=makeRecognizer(phrases,names);

for(const [surface,kind,headword,meaning] of [
  ['Prima luce','phrase','prima luce','al amanecer'],
  ['Magnis itineribus','phrase','magnis itineribus','a marchas forzadas'],
  ['L. Caesar adulescens','name','L. Cæsar, –aris','Lucio César'],
  ['Lucius Caesar adulescens','name','Lucius, –i Cæsar, –aris','Lucio César'],
  ['Lucio Cæsari','name','Lucius, –i Cæsar, –aris','Lucio César'],
  ['M. Tullium Ciceronem','name','M. Tullius, –i Cicero, –onis','Marco Tulio Cicerón'],
  ['Castra posuit','phrase','castra ponere','acampar'],
  ['rei publicæ','phrase','res publica','Estado, república, asuntos públicos'],
])test('Comillas dobles exactas para '+surface,()=>{
  const h=engine.detect(surface).automatic[0];assert.ok(h);
  const before=structuredClone(h),f=formatVocabularyEntry(h);
  assert.equal(f.kind,kind);assert.equal(f.quoteStyle,'double');
  assert.equal(f.quotedMeaning,'"'+meaning+'"');assert.equal(f.text,headword+': "'+meaning+'"');
  assert.deepEqual(f.runs,[{text:headword,italic:true},{text:': ',italic:false},{text:'"'+meaning+'"',italic:false}]);
  assert.deepEqual(h,before);
});
test('Una palabra latina, aunque la glosa tenga varias palabras',()=>{
  const f=formatVocabularyEntry({kind:'word',headword:'proficiscor, profectus sum (3.ª)',meaning:'ponerse en marcha'});
  assert.equal(f.quotedMeaning,'‘ponerse en marcha’');assert.equal(f.quoteStyle,'single');assert.equal(f.runs,null);
  assert.equal(formatMeaning('jefe militar','word'),'‘jefe militar’');
});
test('Una locución traducida con una sola palabra conserva dobles',()=>{
  assert.equal(formatMeaning('acampar','phrase'),'"acampar"');
});
test('Sugerencias discontinuas también se presentan con dobles sin aceptarlas',()=>{
  const r=engine.detect('Consilium statim cepit.');
  const h=r.suggestions.find(x=>x.id==='phrase:consilium-capere');assert.ok(h);
  assert.equal(formatVocabularyEntry(h).quoteStyle,'double');
  assert.equal(r.automatic.length,0);assert.equal(vocabularyPlan(r).groups.length,0);
});
test('No duplica comillas externas en nuevas glosas',()=>{
  for(const s of ['"al amanecer"','‘al amanecer’','“al amanecer”',"'al amanecer'",'«al amanecer»']){
    assert.equal(formatMeaning(s,'phrase'),'"al amanecer"');
    assert.equal(formatMeaning(s,'word'),'‘al amanecer’');
  }
});
test('Conserva las comillas internas, apóstrofos y alternativas de la glosa',()=>{
  assert.equal(formatMeaning('término «A» o «B»','phrase'),'"término «A» o «B»"');
  assert.equal(formatMeaning("d'Artagnan",'name'),'"d\'Artagnan"');
  assert.equal(formatMeaning('"A", "B"','phrase'),'"«A», «B»"');
});
test('Rechaza unidades sin tipo, enunciado o significado',()=>{
  assert.throws(()=>formatMeaning('algo','unknown'));
  assert.throws(()=>formatMeaning('algo','constructor'));
  assert.throws(()=>formatVocabularyEntry({headword:'prima luce',meaning:'al amanecer'}));
  assert.throws(()=>formatVocabularyEntry({kind:'phrase',headword:'',meaning:'al amanecer'}));
  assert.throws(()=>formatVocabularyEntry({kind:'phrase',headword:'prima luce',meaning:' '}));
});
test('Todas las entradas actuales de nombres y frases tienen glosa doble sin alterar sus datos',()=>{
  for(const [kind,entries] of [['phrase',phrases.entries],['name',names.entries]]){
    for(const entry of entries){
      const f=formatVocabularyEntry({kind,headword:entry.headword??entry.components.map(c=>c.headword).join(' '),meaning:entry.meaning});
      assert.equal(f.quotedMeaning,'"'+entry.meaning+'"',entry.id);
    }
  }
});
test('Formatear no consulta Gaffiot ni convierte el francés en traducción castellana',async()=>{
  let loads=0;const g=createGaffiotLookup(async()=>{loads++;return [{id:1,latin_raw:'lux',latin:'lux',french:'lumière'}];});
  formatVocabularyEntry(engine.detect('Prima luce').automatic[0]);assert.equal(loads,0);
  const r=await g.consult({requested:true,surface:'lux'});
  assert.equal(loads,1);assert.equal(r.entries[0].record.french,'lumière');assert.ok(!('meaning'in r.entries[0]));
});

test('Los tramos individuales conservan género y conjugación en redonda',()=>{
  const input={kind:'word',headword:'amo, amavi, amatum (1.ª)',meaning:'amar',headwordRuns:[{text:'amo, amavi, amatum',italic:true},{text:' (1.ª)',italic:false}]};
  const f=formatVocabularyEntry(input);
  assert.deepEqual(f.runs,[...input.headwordRuns,{text:': ',italic:false},{text:'‘amar’',italic:false}]);
  assert.throws(()=>formatVocabularyEntry({...input,headwordRuns:[{text:'amo',italic:true}]}));
});
