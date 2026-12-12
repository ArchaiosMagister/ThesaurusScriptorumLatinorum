import test from 'node:test';
import assert from 'node:assert/strict';
import {preferredLemmaKey,preferenceRowKey,resolvePreference,forgetPreference,planPreferenceRemoval,uniquePreferredKeys,identityMotor,notebookCandidateKey,notebookVocabularyIndex,identityNotebookGrouping} from '../scripts/preferred-identity.mjs';
import {readFile} from 'node:fs/promises';

test('homonyms have independent preference identities; unresolved legacy rows are kept',()=>{
  const legacy={lemma:'liber',meaning:'glosa antigua'};
  const book={lemma:'lĭber',collatinusLid:41,meaning:'libro'};
  const free={lemma:'līber',collatinusLid:42,meaning:'libre'};
  assert.equal(preferredLemmaKey(book.lemma),preferredLemmaKey(free.lemma));
  assert.notEqual(preferenceRowKey(book.lemma,41),preferenceRowKey(free.lemma,42));
  const rows=[legacy,book,free];
  assert.equal(resolvePreference(rows,['liber'],41),book);
  assert.equal(resolvePreference(rows,['liber'],42),free);
  assert.equal(resolvePreference(rows,['liber'],43),undefined);
  assert.equal(resolvePreference([legacy],['liber'],41),undefined);
  assert.equal(resolvePreference(rows,['liber']),legacy);
  assert.deepEqual(forgetPreference(rows,['liber'],41),[legacy,free]);
  assert.equal(resolvePreference(rows,['ignotus'],41),undefined);
});
test('legacy corrections are applied to recognized readings only when certified unique',()=>{
  const rows=[{lemma:'cælum',meaning:'firmamento'},{lemma:'malum',meaning:'glosa sin identificar'}];
  const unique=uniquePreferredKeys(['cāelum','mălum','mālum'],v=>v);
  assert.deepEqual([...unique],['caelum']);
  assert.equal(resolvePreference(rows,['caelum'],7,'caelum'),rows[0]);
  assert.equal(resolvePreference(rows,['malum'],8),undefined);
  assert.deepEqual(forgetPreference(rows,['caelum'],7,'caelum'),[rows[1]]);
});
test('both pinned engines expose dictionary-wide uniqueness without changing the lexeme id',async()=>{
  for(const path of ['../vendor/examinator/js/motor.js','../vendor/cuaderno/reference/examinator2/js/motor.js']){
    const source=await readFile(new URL(path,import.meta.url),'utf8');
    const integrated=identityMotor(source);
    assert.match(integrated,/preferredLemmaUnique: atlPreferredDictionary\.get/);
    assert.match(integrated,/vocabularyIdentities\(\{lemmas\}\)/);
    assert.doesNotThrow(()=>new Function(integrated));
  }
});

test('deferred removal preserves concurrent preference changes and unrelated rows',()=>{
  const a={lemma:'liber',collatinusLid:41,meaning:'libro'};
  const b={lemma:'liber',collatinusLid:42,meaning:'libre'};
  let rows=[a,b];
  const remove=planPreferenceRemoval(()=>rows,next=>{rows=next;},['liber'],41);
  rows=[{...a,meaning:'códice'},b];
  assert.throws(remove,/corrección preferente cambió/);
  assert.deepEqual(rows,[{...a,meaning:'códice'},b]);
  const remove2=planPreferenceRemoval(()=>rows,next=>{rows=next;},['liber'],41);
  const c={lemma:'malum',collatinusLid:43,meaning:'manzana'};
  rows=[...rows,c];remove2();
  assert.deepEqual(rows,[b,c]);
});


test('Cuadernos separates recognized homonyms when adding, refreshing or consulting an entry',()=>{
  const normalize=preferredLemmaKey;
  const legacy={lemma:'liber',headword:'liber',meaning:'glosa histórica',origin:'manual'};
  const book={lemma:'lĭber',headword:'lĭber, librī',collatinusLid:41,meaning:'libro'};
  const free={lemma:'līber',headword:'līber, lībera, līberum',collatinusLid:42,meaning:'libre'};
  const a={lemma:'liber',headword:'liber, libri',lid:41,preferredLemmaUnique:false};
  const b={lemma:'liber',headword:'liber, libera, liberum',lid:42,preferredLemmaUnique:false};
  assert.notEqual(notebookCandidateKey(a,normalize),notebookCandidateKey(b,normalize));
  assert.equal(notebookVocabularyIndex([legacy,book,free],a,normalize),1);
  assert.equal(notebookVocabularyIndex([legacy,book,free],b,normalize),2);
  assert.equal(notebookVocabularyIndex([legacy,book],b,normalize),-1);
  assert.equal(notebookVocabularyIndex([legacy],a,normalize),-1);
  assert.equal(notebookVocabularyIndex([book],{lemma:'liber'},normalize),-1);
  assert.equal(notebookVocabularyIndex([legacy],{lemma:'liber'},normalize),0);
  const caelum={lemma:'cælum',headword:'cælum, -i'};
  assert.equal(notebookVocabularyIndex([caelum],{lemma:'caelum',lid:7,preferredLemmaUnique:true},normalize),0);
  assert.equal(notebookVocabularyIndex([caelum,{...caelum,meaning:'otra'}],{lemma:'caelum',lid:7,preferredLemmaUnique:true},normalize),-1);
});

test('the grouping patch replaces the two spelling-only loops without merging recognized homonyms',()=>{
  const source=`function add(p,entries){
        const seen = new Set(p.vocabulary.flatMap(v => [vocabularyIdentity(v.headword), vocabularyIdentity(v.lemma)]));
        const manual = new Set(p.vocabulary.filter(v=>v.origin==='manual').map(v=>v.lemma));
        let order = p.vocabulary.reduce((m,v)=>Math.max(m,v.order??0),-1)+1;
        const next=[];
        for(const entry of entries){
            const headword=entry.headword,lemma=entry.lemma;
            const key = vocabularyIdentity(lemma), headKey = vocabularyIdentity(headword);
            if (!headword || !key || seen.has(headKey) || manual.has(key)) continue;
            seen.add(headKey);seen.add(key);
            next.push({lemma,headword,collatinusLid:entry.lid,order:order++});
        }
        return next;
    }
    function refresh(old,entries,fromTextEdit){
        const retained=new Set(),seen=new Set();
        for(const candidate of entries){
            const lemma=candidate.lemma,headword=candidate.headword;
            const key = vocabularyIdentity(lemma);
            if (!key || !headword || seen.has(key)) continue;
            seen.add(key);
            const headKey=vocabularyIdentity(headword);
            const i = old.findIndex(v=>vocabularyIdentity(v.lemma)===headKey);
            if (i >= 0) {
                retained.add(old[i].id);
            } else {
                const id='new-'+candidate.lid;
                retained.add(id);
                old.push({id,lemma,headword,collatinusLid:candidate.lid,collatinusSource:true,origin:'generated'});
            }
        }
        return fromTextEdit ? old.filter(v=>v.origin!=='generated'||v.locked||!v.collatinusSource || retained.has(v.id)) : old;
    }`;
  const integrated=identityNotebookGrouping(source).replace(/^import[^\n]+\n/,'');
  const {add,refresh}=Function('vocabularyIdentity','notebookCandidateKey','notebookVocabularyIndex',
    integrated+'\nreturn {add,refresh};')(preferredLemmaKey,notebookCandidateKey,notebookVocabularyIndex);
  const a={lemma:'liber',headword:'liber, libri',lid:41,preferredLemmaUnique:false};
  const b={lemma:'liber',headword:'liber, libera, liberum',lid:42,preferredLemmaUnique:false};
  assert.deepEqual(add({vocabulary:[]},[a,b]).map(v=>v.collatinusLid),[41,42]);
  const manual={id:'legacy',lemma:'liber',headword:'liber',origin:'manual',meaning:'conservar'};
  const result=refresh([manual],[a,b],true);
  assert.deepEqual(result.map(v=>v.collatinusLid),[undefined,41,42]);
  assert.equal(result[0].meaning,'conservar');
});

test('a preference changed during the engine query must not be deleted after resetting',()=>{
 const old={lemma:'liber',collatinusLid:41,meaning:'original'};
 const newer={...old,meaning:'posterior'};
 let rows=[newer];
 const remove=planPreferenceRemoval(()=>rows,next=>rows=next,['liber'],41,undefined,[old]);
 assert.throws(remove,/corrección preferente cambió/);
 assert.deepEqual(rows,[newer]);
});
