import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { editorialQuestions, syntaxSentenceRuns, prepareNationalExamExercises } from '../scripts/exam-editorial-improvements.mjs';

// Ejecuta la misma función que se inserta en el renderizador del navegador.
const renderQuestions = vm.runInNewContext('(' + editorialQuestions.toString() + ')');
const translation = 'Traducción del texto.';
const syntax = 'Análisis sintáctico de la siguiente oración del texto traducido.';
const morphology = 'Análisis morfológico de las palabras subrayadas.';
const lexicon = 'Léxico.';
const E = {
  questions: [translation + ' (4p.)', 'Análisis sintáctico del texto. (1p.)', morphology + ' (1p.)', lexicon + ' (2p.)'],
  q4: state => state.lexical || [],
  syntaxText: state => state.selected || ''
};
for (const documento of ['examen', 'repaso']) {
  for (const hasMorphology of [false,true]) {
    for (const hasLexicon of [false,true]) {
      for (const hasSyntax of [false,true]) {
        test('Documento PAU nacional histórico: '+JSON.stringify({documento,hasMorphology,hasLexicon,hasSyntax}), () => {
          const state = {atlNationalPau:true, documento,
            subr:hasMorphology ? [{}] : [], lexical:hasLexicon ? [{}] : [],
            selected:hasSyntax ? 'Puer aquam portat.' : ''};
          const expected = [translation, ...(hasSyntax ? [syntax] : []),
            ...(hasMorphology ? [morphology] : []), ...(hasLexicon ? [lexicon] : [])];
          assert.deepEqual(editorialQuestions(state,E),expected);
          assert.deepEqual(Array.from(renderQuestions(state,E)),expected);
        });
      }
    }
  }
}
test('Examen ordinario mantiene preguntas y puntuaciones, con o sin oración seleccionada', () => {
  assert.deepEqual(editorialQuestions({},E), E.questions);
  assert.deepEqual(editorialQuestions({selected:'Puer aquam portat.'},E),
    [E.questions[0],syntax+' (1p.)',...E.questions.slice(2)]);
});
test('Repaso ordinario elimina las puntuaciones y conserva la selección sintáctica', () => {
  assert.deepEqual(editorialQuestions({documento:'repaso',selected:'Puer aquam portat.'},E),
    [translation,syntax,morphology,lexicon]);
});

test('La selección sintáctica suprime únicamente omisiones entre corchetes y deja las elipsis en redonda', () => {
  const original = 'Pons [...] tempestate … interruptus erat... [Caesar]';
  assert.deepEqual(syntaxSentenceRuns(original), [
    {t:'Pons tempestate ',i:true}, {t:'…'}, {t:' interruptus erat',i:true},
    {t:'...'}, {t:' [Caesar]',i:true}
  ]);
  assert.equal(syntaxSentenceRuns('[…] Caesar [...] venit [...] , dixit. [...]').map(r => r.t).join(''), 'Caesar venit, dixit.');
  assert.deepEqual(syntaxSentenceRuns(''), [{t:'Todo el texto'}]);
  assert.equal(original, 'Pons [...] tempestate … interruptus erat... [Caesar]');
  const compiled = vm.runInNewContext('(' + syntaxSentenceRuns.toString() + ')');
  assert.equal(JSON.stringify(compiled(original)), JSON.stringify(syntaxSentenceRuns(original)));
});


// Probar la misma función que se inserta en el editor, con todas las
// combinaciones de apartados documentados y ausentes.
const prepareNational = vm.runInNewContext('(' + prepareNationalExamExercises.toString() + ')');
for (const hasMorphology of [false,true])
for (const hasPreverbs of [false,true])
for (const hasEvolution of [false,true])
for (const hasPrefix of [false,true])
for (const hasLatinism of [false,true]) {
  test('Nueva importación PAU: ' + JSON.stringify({hasMorphology,hasPreverbs,hasEvolution,hasPrefix,hasLatinism}), () => {
    const doc = {underlines:hasMorphology ? [{exact:'aquam',startUtf16:5,endUtf16:10}] : [],
      preverbBases:hasPreverbs ? ['portat'] : [],
      lexical:{phonetics:hasEvolution ? ['aquam','aurum','focum','lignum','noctem'] : [],
        prefix:hasPrefix ? ['interponer'] : [], latinism:hasLatinism ? ['ex aequo'] : []}};
    const source = JSON.stringify(doc);
    const S = {texto:'Puer aquam portat.',atlNationalPau:true,atlPauMorph:{text:'anterior'},
      subr:[{toks:[1]}],prev:[{txt:'anterior'}],evol:[{w:'anterior'}],pref:['anterior'],latin:['anterior']};
    const P = {evol:s=>{s.evol=[{w:'noctem',g:'grupo'}];},pref:s=>{s.pref=['releer'];},
      latin:s=>{s.latin=['in situ'];}};
    prepareNational(S,doc,P);
    assert.equal(S.atlNationalPau,undefined);
    assert.equal(S.atlPauLexical,true);
    assert.equal(S.subr.length,0);
    assert.equal(Boolean(S.atlPauMorph),hasMorphology);
    if (hasMorphology) {
      assert.equal(JSON.stringify(S.atlPauMorph.underlines),JSON.stringify(doc.underlines));
      assert.notEqual(S.atlPauMorph.underlines,doc.underlines);
      assert.notEqual(S.atlPauMorph.underlines[0],doc.underlines[0]);
    }
    assert.equal(JSON.stringify(S.prev.map(p=>[p.txt,p.n])),JSON.stringify([[hasPreverbs?'portat':'',3],['',2]]));
    assert.equal(JSON.stringify(S.evol.map(row=>row.w)),JSON.stringify(hasEvolution?doc.lexical.phonetics:['noctem']));
    assert.equal(JSON.stringify(S.pref),JSON.stringify(hasPrefix?doc.lexical.prefix:['releer']));
    assert.equal(JSON.stringify(S.latin),JSON.stringify(hasLatinism?doc.lexical.latinism:['in situ']));
    assert.equal(JSON.stringify(doc),source);
    assert.deepEqual(editorialQuestions(S,E),E.questions);
    assert.deepEqual(editorialQuestions({...S,documento:'repaso'},E),
      [translation,'Análisis sintáctico del texto.',morphology,lexicon]);
  });
}
