import test from 'node:test';
import assert from 'node:assert/strict';
import { grammarEvidence, matchesGrammarCriteria, matchesRatifiedGrammarTag, infinitiveId } from '../scripts/bank-curriculum.js';

const tag = id => 'gram.ratified.' + id;
const equal = (a,b) => a === b || matchesRatifiedGrammarTag(a,b);
const span = (latin, exact, ...tagIds) => {
  const startUtf16 = latin.indexOf(exact);
  return { exact, startUtf16, endUtf16: startUtf16 + exact.length, tagIds };
};
const matches = (text, tags, options = {}) => matchesGrammarCriteria(text, text.tagIds ?? tags, { tags, mode: 'all', ...options }, equal);

test('el filtro combinado exige anclas vigentes y el lector destaca solo las que justifican el resultado', () => {
  const latin = 'urbe capta, sole oriente';
  const tags = [tag('aa'),tag('morph.part.perfecto.pasiva')];
  const text = { latin, grammaticalSpans: [
    span(latin, 'urbe capta', 'gram.ablativo.absoluto'), span(latin, 'capta', 'gram.part.perfecto.pasivo'),
    span(latin, 'sole oriente', tags[0])
  ] };
  assert.equal(matches(text,tags), true);
  assert.deepEqual(grammarEvidence(text,{tags},equal).spans.map(s => s.exact), ['urbe capta','capta']);
  assert.equal(matches({...text,latin:latin.replace('capta','facta')},tags),false);
  text.grammaticalSpans[1].reviewRequired = true;
  assert.equal(matches(text,tags),false);
  assert.equal(matches(text,tags,{mode:'text'}),true);
  assert.equal(matches(text,tags,{mode:'any'}),true);
  assert.equal(matches(text,[tags[0],tag('irr.sum')]),true);
});

test('la forma del infinitivo se vincula a la construcción más interna y respeta tiempo y voz', () => {
  const latin = 'dicit eum velle abire';
  const aci = tag('inf.aci'), cd = tag('inf.cd');
  const text = { latin, tagIds: [aci, cd, tag('morph.inf.presente.activa')], grammaticalSpans: [
    span(latin,'eum velle abire',aci),span(latin,'velle abire',cd),span(latin,'abire',tag('morph.inf.presente.activa'))
  ] };
  const opts = {infTime:'presente',infVoice:'activo'};
  assert.equal(matches(text,[aci,infinitiveId],opts),false);
  assert.equal(matches(text,[cd,infinitiveId],opts),true);
  assert.equal(matches(text,[cd,infinitiveId],{...opts,infVoice:'pasivo'}),false);
});

test('los valores relativos no se combinan entre cláusulas distintas', () => {
  const latin = 'qui venit, qui videat';
  const tags = [tag('rel.final'),tag('rel.subjuntivo')];
  const text = {latin, grammaticalSpans: [span(latin,'qui venit',tags[0]),span(latin,'qui videat',tags[1])]};
  assert.equal(matches(text,tags),false);
  text.grammaticalSpans.push(span(latin,'qui videat',tags[0]));
  assert.equal(matches(text,tags),true);
});

test('los ejes de una forma se resuelven juntos y la exclusión prevalece en cualquier modo', async () => {
  const {matchesFacet} = await import('../scripts/bank-curriculum.js');
  const match = (candidate, id) => id.startsWith('facet:') ? matchesFacet(candidate, id) : equal(candidate, id);
  const ids = ['sub.ut.final','sub.ne.completiva','verb.infectum.indicativo.activa',
    'verb.perfectum.subjuntivo.pasiva','aa'].map(tag);
  const accepts = (tags, mode='all') => matchesGrammarCriteria({},ids,{tags,mode},match);
  assert.ok(accepts(['facet:subordinate:final:ut','facet:finite:infectum::activa']));
  assert.ok(!accepts(['facet:subordinate:final:ne']));
  assert.ok(!accepts(['facet:finite:perfectum:indicativo:']));
  assert.ok(accepts(['facet:subordinate::ne']));
  for (const mode of ['any','all','text']) {
    assert.ok(!accepts(['facet:subordinate:final:', 'exclude:'+tag('aa')],mode));
    assert.ok(accepts(['exclude:'+tag('part.concertado')],mode));
  }
});

test('la búsqueda de participio por tiempo exige una forma de ese tiempo en el mismo ablativo absoluto', async () => {
  const {matchesFacet} = await import('../scripts/bank-curriculum.js');
  const match = (candidate,id) => id.startsWith('facet:') ? matchesFacet(candidate,id) : equal(candidate,id);
  const latin = 'anno agente, legatus missus';
  const ids = ['aa','morph.part.presente.activa','morph.part.perfecto.pasiva'].map(tag);
  const text = {latin, grammaticalSpans:[span(latin,'anno agente',ids[0]),span(latin,'agente',ids[1]),span(latin,'missus',ids[2])]};
  const accepts = tense => matchesGrammarCriteria(text,ids,{tags:[ids[0],'facet:participle:'+tense+':']},match);
  assert.ok(accepts('presente'));
  assert.ok(!accepts('perfecto'));
});
