/* Lexicon Classicum adapter for the pinned GPL-3.0 Collatinus/Examinator motor. */
'use strict';
globalThis.lexiconCollatinusGloss = function(core, lemma, shortGloss) {
  if (!lemma?.uid) return null;
  const raw = {text: lemma.trad, languageCode: lemma.lang};
  // This is the exact text that Scrinium supplies to shortGloss in vocabEntries.
  const legacy = core.traduction(lemma);
  const scrinium = shortGloss(legacy.text || raw.text);
  const id = item => String(item.uid);
  const seen = new Set([lemma]);
  const references = [];
  let target = lemma;
  let resolved = true;
  while (true) {
    // Match the native motor's grammatical and textual cross-reference syntax.
    const textual = /^(?:part(?:\.|icipio)(?: (?:pres|pas|perf|fut)\.?)?(?: de)?|=|véase|cf\.)\s+([\p{L}]+\d?)\.?$/u.exec(target.trad.trim());
    const key = target.renvoi || textual?.[1];
    if (!key) break;
    const next = core.lemmeByCle(key);
    references.push({kind: target.renvoi ? 'grammar' : 'gloss', key,
      sourceId: next?.uid ? id(next) : null, head: next?.grq ?? null});
    if (!next?.uid || seen.has(next)) { resolved = false; break; }
    seen.add(next);
    target = next;
  }
  const text = resolved ? target.trad : '';
  const languageCode = resolved ? target.lang : '';
  // 'ia' is a source marker with no declared language. It is not Interlingua.
  const language = ['es', 'fr', 'en', 'it', 'de', 'ca', 'pt'].includes(languageCode) ? languageCode : null;
  const abbreviated = shortGloss(text);
  return {
    sourceId: id(lemma), sourceKey: lemma.cle, model: lemma.modeleNom, head: lemma.grq,
    homograph: lemma.cle.match(/\d+$/u)?.[0] ?? null,
    raw, references, resolved: {sourceId: resolved ? id(target) : null, text, languageCode, language},
    scrinium: {text: legacy.text || raw.text, short: scrinium.trad, note: scrinium.note},
    short: abbreviated.trad, note: abbreviated.note
  };
};
