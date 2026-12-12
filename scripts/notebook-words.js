import { latinWords, overlaps, readRange } from '../../shared/latin-context-edit.js';
import { dismissLatinContext, openLatinWordMenu } from '../../shared/latin-context-menu.js';
import { vocabularyIdentity } from '../core/vocabulary-preferences.js';

export function renderNotebookWords(node, field, placement, analyze, lastAnalysis) {
  const section = node('section', 'edition-words-card card');
  const box = node('div', 'edition-words');
  box.lang = 'la';
  const status = node('p', 'small muted edition-words-status');
  status.setAttribute('role', 'status');
  const heading = node('div', 'edition-words-heading');
  heading.append(node('h3', '', 'Palabras del texto'), status);
  section.append(heading, box);
  let latin, buttons = [], tokens, timer;
  let revision = 0;

  function update() {
    const current = placement();
    if (!current) return;
    if (latin !== field.value) {
      dismissLatinContext(field);
      latin = field.value;
      tokens = lastAnalysis.latin === latin ? lastAnalysis.tokens : undefined;
      buttons = [];
      const contents = document.createDocumentFragment();
      let previous = 0;
      for (const match of latinWords(latin)) {
        const word = match[0], start = match.index, end = start + word.length;
        const range = { start, end };
        const button = node('button', 'wd', word);
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'menu');
        button.addEventListener('click', () => openLatinWordMenu(field, range, button));
        contents.append(latin.slice(previous, start), button);
        buttons.push({ button, range, word });
        previous = end;
      }
      contents.append(latin.slice(previous));
      box.replaceChildren(contents);
      status.textContent = !buttons.length ? 'Escribe un texto latino para consultar sus palabras.' :
        tokens ? '' : 'Analizando con Collatinus…';
      clearTimeout(timer);
      const request = ++revision, text = latin;
      const isCurrent = () => section.isConnected && revision === request &&
        field.value === text && placement()?.text.latin === text;
      if (buttons.length && !tokens) timer = setTimeout(async () => {
        if (!isCurrent()) return;
        try {
          const result = await analyze(text);
          if (!isCurrent()) return;
          tokens = new Map(result.map(token => [token.s, token]));
          lastAnalysis.latin = text;
          lastAnalysis.tokens = tokens;
          status.textContent = '';
          update();
        } catch {
          if (isCurrent()) status.textContent = 'No se pudo analizar el texto. Abre una palabra para volver a consultar.';
        }
      }, 350);
    }
    const selectedVocabulary = current.vocabulary.filter(entry => entry.included);
    const includedLids = new Set(selectedVocabulary.filter(entry=>entry.collatinusLid!==undefined)
      .map(entry=>entry.collatinusLid));
    const includedLegacy = new Set(selectedVocabulary.filter(entry=>entry.collatinusLid===undefined)
      .flatMap(entry => [vocabularyIdentity(entry.lemma), vocabularyIdentity(entry.headword)]));
    const morph = new Set(current.questions.find(question => question.kind === 'morphology' && question.enabled)
      ?.words.map(word => word.markId));
    const marks = current.text.markup.filter(mark => mark.kind === 'morph-underline' && !mark.reviewRequired);
    const readings = new Map(current.grammarReview?.filter(item => item.kind === 'reading' && !item.reviewRequired)
      .map(item => [item.startUtf16, item]));
    const spans = current.grammaticalSpans?.filter(item => !item.reviewRequired) ?? [];
    for (const { button, word, range } of buttons) {
      const match = tokens?.get(range.start);
      const token = match?.e === range.end && match.w === word ? match : null;
      const correction = readings.get(range.start);
      const reviewed = correction?.endUtf16 === range.end && correction.exact === word;
      const lemma = (reviewed && token?.cands?.find(item => item.lid === correction.lid)?.lemma) ||
        token?.lplain || word;
      const lid = reviewed && token?.cands?.some(item=>item.lid===correction.lid)
        ? correction.lid : token?.sel?.lid;
      const inVocabulary = lid !== undefined ? includedLids.has(lid) :
        includedLegacy.has(vocabularyIdentity(lemma)) || includedLegacy.has(vocabularyIdentity(word));
      const hits = marks.filter(mark => overlaps(range, readRange(mark)));
      const marked = hits.some(mark => morph.has(mark.id));
      const tagged = spans.some(span => overlaps(range, readRange(span)));
      button.classList.toggle('inv', inVocabulary);
      button.classList.toggle('u', hits.length > 0);
      button.classList.toggle('edition-word-morph', marked);
      button.classList.toggle('edition-word-academic', tagged || reviewed);
      button.classList.toggle('unk', Boolean(tokens && !token?.cands?.length));
      const state = [marked ? 'análisis morfológico' : hits.length ? 'subrayado' : '',
        inVocabulary && 'vocabulario', tagged && 'etiqueta gramatical', reviewed && 'lectura elegida',
        tokens && !token?.cands?.length && 'sin análisis'].filter(Boolean).join(', ');
      button.setAttribute('aria-label', state ? word + ' · ' + state : word);
    }
  }

  update();
  field.addEventListener('input', update);
  field.addEventListener('atl-latin-change', update);
  return { section, update };
}
