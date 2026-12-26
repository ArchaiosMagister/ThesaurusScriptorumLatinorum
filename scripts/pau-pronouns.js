// Search-only readings for the PAU witnesses. They never enter featureStates,
// the quarterly matrix or the persisted seed. Offsets refer to unmodified Latin.
const fold = word => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('æ', 'ae');
const forms = new Map();
function add(category, words) {
  for (const word of words.split(' ')) forms.set(word, category);
}
add('reflexivo', 'se sese sibi secum semet semetipsum sibimet');
add('personal.primera', 'ego me mihi mecum nos nobis nobiscum');
add('personal.segunda', 'tu te tibi tecum vos uos vobis uobis vobiscum uobiscum');
add('anaforico', 'is ea id eum eam eius ei ii eae eos eas eorum earum eis iis');
add('enfatico', 'ipse ipsa ipsum ipsam ipsius ipsi ipso ipsae ipsos ipsas ipsorum ipsarum ipsis');
add('identidad', 'idem eadem eundem eumdem eandem eiusdem eidem eodem iidem eosdem easdem eorundem earundem eisdem iisdem isdem');
add('proximo', 'haec hoc hunc hanc huius huic hac hi hae hos has horum harum his');
add('medio', 'iste ista istud istum istam istius isti isto istae istos istas istorum istarum istis');
add('lejano', 'ille illa illud illum illam illius illi illo illae illos illas illorum illarum illis');
add('indefinido', 'aliquis aliquid aliqui aliqua aliquod aliquam aliquo aliquos aliquot quidam quaedam quoddam quiddam cuiusdam quemdam quandam quadam quodam quibusdam quosdam quasdam quisquam quicquam quidquam cuiquam quispiam quisque cuiusque quemque quemlibet nemo neminem nemini nihil nil nullus nulla nullum nullam nullo nulli nullae nullis ullus ulla ullum ullo ulli ullius ullas ullis uterque alter altera alteram alterum alteri alterius altero');
add('indefinido', 'alius alia aliud alium aliam alii alios aliae aliis aliorum aliudve omnis omne omnem omni omnes omnia omnibus omnium utroque utrosque utrorumque utramque utriusque utraque');
add('interrogativo', 'quidnam');
add('relativo', 'quisquis quidquid quicquid quicumque quaecumque quodcumque quacumque');

function reading(word, before, after, relative, question) {
  // All twelve sui in this edition are possessive, including substantival
  // sui profusus. Do not extrapolate this reading to personal additions.
  if (word === 'sui') return /\b(?:liberti|imperii|generi|reditus|corrupisset)$/u.test(before) ||
    after.startsWith('profusus') ? 'posesivo.suus' : null;
  if (/^su(?:us|a|um|am|ae|o|os|as|is)$/u.test(word)) return 'posesivo.suus';
  if (word === 'mi') return /\bda$/u.test(before) ? 'personal.primera' : 'posesivo.otros';
  if (word === 'mei' && /\bpars$/u.test(before)) return 'personal.primera';
  if (word === 'nostrum' && /\butriusque$/u.test(before)) return 'personal.primera';
  if (word === 'vestrum' && /\bomnium$/u.test(before)) return 'personal.segunda';
  if (/^(?:(?:me|tu)(?:us|a|um|am|i|ae|o|os|as|is)|(?:nost|[vu]est)(?:er|r(?:a|um|am|i|ae|o|os|as|is)))$/u.test(word))
    return 'posesivo.otros';
  if (word === 'eo') return /\b(?:ab|in|ex|cum)$/u.test(before) ||
    /^(?:die|tempore|anno|concilio|biduo|mortuo|nomine|ipso|modo|animo|negotio)\b/u.test(after) ? 'anaforico' : null;
  if (word === 'alias') return after.startsWith('urbes') ? 'indefinido' : null;
  if (word === 'alio') return /\b(?:alius|ab)$/u.test(before) ? 'indefinido' : null;
  if (word === 'hic') return /^(?:\[sext|,?\s*(?:locus|quoque|numerum|quoniam|romae|tertio|media|bella|cum|omnem|sabinos|est|uxorem|collem|piscem|inflexit|durae|portas|primum|se iactat|clausus|epicrates|primus|et populum|praeter|tractus|in vulnera))\b/u.test(after) ? 'proximo' : null;
  if (/^(?:quis|quid|qua|quod|qui|quae)$/u.test(word) && /\b(?:si|ne|nisi|num)$/u.test(before)) return 'indefinido';
  if (word === 'quis' && /\bcum$/u.test(before) && after.startsWith('et naris')) return 'relativo';
  if (word === 'quis' && /\b(?:nescio|facilius)$/u.test(before)) return 'indefinido';
  if (word === 'quis' || word === 'quid') return 'interrogativo';
  if (question && /^(?:quae|quo|quantum)$/u.test(word)) return 'interrogativo';
  if ((word === 'quae' && /^(?:tibi manet|nunc tellus|me aequora|mulier infamis)/u.test(after)) ||
      (word === 'quem' && /^(?:nunc amabis|basiabis|alienum fidum|ad finem)/u.test(after)) ||
      (word === 'cui' && /^(?:videberis|labella)/u.test(after)) ||
      (word === 'cuius' && after.startsWith('esse diceris')) ||
      (word === 'qua' && after.startsWith('urbe vivimus'))) return 'interrogativo';
  if (relative && /^(?:qui|quae|quod|quem|quam|cuius|cui|quo|qua|quos|quas|quorum|quarum|quibus)$/u.test(word)) return 'relativo';
  return forms.get(word);
}

const cache = new WeakMap();
export function pauPronounSpans(data, text) {
  const source = data?.texts.get(text.id);
  if (!data?.teachingBank || !source || source.latin !== text.latin || !data.annotations.get(text.id)?.PAU) return [];
  if (cache.has(source)) return cache.get(source);
  const { featureStates } = data.annotations.get(text.id);
  const starts = prefix => new Set(Object.entries(featureStates).filter(([id]) => id.startsWith(prefix))
    .flatMap(([, state]) => state.evidence?.presencia_confirmada ?? []).map(id => data.records.get(id)?.anchor.startUtf16));
  const relative = starts('rel.'), question = starts('sub.interrogativa');
  const spans = [];
  for (const match of text.latin.matchAll(/[\p{L}\p{M}]+/gu)) {
    const startUtf16 = match.index, exact = match[0], endUtf16 = startUtf16 + exact.length;
    if (/^hīc$/iu.test(exact.normalize('NFC'))) continue;
    const word = fold(exact);
    const before = fold(text.latin.slice(Math.max(0, startUtf16 - 22), startUtf16)).trimEnd();
    const after = fold(text.latin.slice(endUtf16, endUtf16 + 28)).trimStart();
    const classify = form => reading(form, before, after, relative.has(startUtf16), question.has(startUtf16));
    const category = classify(word) ?? (word.endsWith('que') && word !== 'quoque' && classify(word.slice(0, -3)));
    if (category) spans.push({startUtf16, endUtf16, exact, inferredPronoun: true, tagIds:['gram.pron.' + category]});
  }
  cache.set(source, spans);
  return spans;
}
