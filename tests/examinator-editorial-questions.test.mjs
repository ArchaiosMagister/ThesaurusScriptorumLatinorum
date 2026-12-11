import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { editorialQuestions, syntaxSentenceRuns } from '../scripts/exam-editorial-improvements.mjs';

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
        test('PAU nacional: '+JSON.stringify({documento,hasMorphology,hasLexicon,hasSyntax}), () => {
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
