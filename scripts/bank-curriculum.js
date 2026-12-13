import { isPauSource } from '../app/pau-corpus-policy.js';

export const periods = [
  ['trimestre-1', 'Primer trimestre'],
  ['trimestre-2', 'Segundo trimestre'],
  ['trimestre-3', 'Tercer trimestre'],
  ['repaso', 'Repaso y refuerzo'],
  ['refuerzo-1', 'Refuerzo del primer trimestre'],
  ['refuerzo-2', 'Refuerzo del segundo trimestre'],
  ['refuerzo-3', 'Refuerzo del tercer trimestre']
];

// Use the immutable programme stored with the edition, never the current template.
export function notebookPeriodLabel(edition, period) {
  const fallback = periods.find(([key]) => key === period)?.[1];
  const match = /^(trimestre|refuerzo)-([123])$/u.exec(period ?? '');
  if (!match || !edition?.curriculumProgram) return fallback;
  try {
    const program = JSON.parse(edition.curriculumProgram);
    const title = program?.terms?.[Number(match[2]) - 1]?.title;
    if (program?.version !== 1 || typeof title !== 'string' || !title.trim() || title.length > 140) return fallback;
    return match[1] === 'refuerzo' ? 'Refuerzo · ' + title.trim() : title.trim();
  } catch { return fallback; }
}

export const communities = [
  'Andalucía', 'Aragón', 'Asturias', 'Canarias', 'Cantabria', 'Castilla-La Mancha',
  'Castilla y León', 'Cataluña', 'Ceuta', 'Comunidad de Madrid', 'Comunidad Valenciana',
  'Extremadura', 'Galicia', 'Islas Baleares', 'La Rioja', 'Melilla', 'Navarra',
  'País Vasco', 'Región de Murcia'
];
export const unedSelectividad = 'UNED';

const retiredTags = new Set(['gram.interrogativa.indirecta', 'gram.gerundio', 'gram.gerundivo', 'gram.concordancia.nominal']);
export const isRetiredTag = id => retiredTags.has(id);
export const grammarGroupIds = new Set(['gram.voz.pasiva', 'gram.deponente', 'gram.subjuntivo']);
export const isGrammarGrouping = id => grammarGroupIds.has(id);
const finiteForm = /^gram\.verbo\.[^.]+\.(indicativo|subjuntivo|imperativo)\.(activo|pasivo|deponente)$/u;
// The generic labels remain stable search/template IDs, not new assignments.
export function matchesGrammarGrouping(id, group) {
  if (!isGrammarGrouping(group)) return false;
  if (id === group) return true; // old confirmed tags still work
  const finite = finiteForm.exec(id);
  if (group === 'gram.subjuntivo') return finite?.[1] === 'subjuntivo';
  if (group === 'gram.voz.pasiva') return finite?.[2] === 'pasivo' ||
    /^gram\.inf\.(presente|perfecto|futuro)\.pasivo$/u.test(id);
  return finite?.[2] === 'deponente' || id === 'gram.part.perfecto.deponente' ||
    /^gram\.inf\.(presente|perfecto|futuro)\.deponente$/u.test(id);
}
export function compactGrammarTags(ids) {
  return [...new Set(ids)].filter(id => id !== 'gram.concordancia.nominal' &&
    (!isGrammarGrouping(id) || !ids.some(other => other !== id && matchesGrammarGrouping(other, id))));
}

const hiddenTags = new Set([
  'gram.oracion', 'gram.formas', 'gram.pronombres', 'gram.funciones', 'gram.verbo',
  'gram.part.forma', 'gram.inf.forma', 'gram.pron.demostrativo', 'gram.cum.preposicion',
  'gram.cum.conjuncion', 'gram.ut'
]);

export const compoundPassiveTags = new Set([
  'gram.verbo.perfecto.indicativo.pasivo', 'gram.verbo.pluscuamperfecto.indicativo.pasivo',
  'gram.verbo.perfecto.subjuntivo.pasivo', 'gram.verbo.pluscuamperfecto.subjuntivo.pasivo'
]);
export const bankTagVisible = id => !isRetiredTag(id) && !hiddenTags.has(id) &&
  (!id.startsWith('gram.verbo.') || compoundPassiveTags.has(id));
export const infinitiveId = 'gram.inf.forma';
export const infinitiveTenses = ['presente', 'perfecto', 'futuro'];
export const infinitiveVoices = ['activo', 'pasivo', 'deponente'];
const infinitiveForm = /^gram\.inf\.(presente|perfecto|futuro)(?:\.(activo|pasivo|deponente))?$/u;
const infinitiveVoice = /^gram\.inf\.(activo|pasivo|deponente)$/u;
export const isInfinitiveTag = id => id === infinitiveId || infinitiveForm.test(id) || infinitiveVoice.test(id);
export const bankTagAssignable = id => !isGrammarGrouping(id) && (bankTagVisible(id) || Boolean(finiteForm.test(id))) && (!isInfinitiveTag(id) || Boolean(infinitiveForm.exec(id)?.[2]));
// Read-only compatibility between historical editor labels and the audited
// PAU catalogue. Never infer a narrower concept from a broader annotation.
// These aliases are for searching, not for modifying the stored tag IDs.
const ratifiedPrefix = 'gram.ratified.';
const equivalentRatifiedConcepts = new Map([
  ['gram.ablativo.absoluto', 'aa'],
  ['gram.participio', 'part.concertado'],
  ['gram.infinitivo', 'inf.aci'],
  ['gram.relativo.enlace', 'rel.enlace'],
  ['gram.cum.historico', 'cum.historico'],
  ['gram.ut.final', 'sub.ut.final'],
  ['gram.ut.completiva', 'sub.ut.completiva'],
  ['gram.ut.consecutiva', 'sub.ut.consecutiva'],
  ['gram.ne.final', 'sub.ne.final'],
  ['gram.ne.completiva', 'sub.ne.completiva'],
  ['gram.condicional', 'sub.condicional'],
  ['gram.doble.dativo', 'dat.doble'],
  ['gram.deponente', 'deponente'],
  ['gram.gerundio', 'ex.gerundio'],
  ['gram.gerundivo', 'ex.gerundivo'],
  ['gram.interrogativa.indirecta', 'sub.interrogativa'],
  ['gram.concordancia.nominal', 'concordancia'],
  ['gram.part.presente.activo', 'morph.part.presente.activa'],
  ['gram.part.perfecto.pasivo', 'morph.part.perfecto.pasiva'],
  ['gram.part.perfecto.deponente', 'morph.part.perfecto.deponente'],
  ['gram.part.futuro.activo', 'morph.part.futuro.activa']
]);

export function legacyRatifiedEquivalent(id) {
  const concept = equivalentRatifiedConcepts.get(id);
  return concept ? ratifiedPrefix + concept : undefined;
}

const ratifiedInfinitive = /^gram\.ratified\.morph\.inf\.(presente|perfecto|futuro)\.(activa|pasiva|deponente)$/u;
const toLegacyVoice = voice => voice === 'activa' ? 'activo' : voice === 'pasiva' ? 'pasivo' : voice;
const toRatifiedVoice = voice => voice === 'activo' ? 'activa' : voice === 'pasivo' ? 'pasiva' : voice;

export function matchesRatifiedGrammarTag(tagId, filterId) {
  const auditedTag = tagId.startsWith(ratifiedPrefix);
  const auditedFilter = filterId.startsWith(ratifiedPrefix);
  // Preserve the exact audit matrix for every one of the official concepts.
  if (auditedTag && auditedFilter) return tagId === filterId;
  if (!auditedTag && !auditedFilter) return false;

  if (auditedFilter) {
    if (legacyRatifiedEquivalent(tagId) === filterId) return true;
    if (filterId === ratifiedPrefix + 'deponente' && matchesGrammarGrouping(tagId, 'gram.deponente')) return true;
    const inf = infinitiveForm.exec(tagId);
    if (inf?.[2]) return filterId === ratifiedPrefix + 'morph.inf.' + inf[1] + '.' + toRatifiedVoice(inf[2]);
    // The audited finite families deliberately exclude future and imperative.
    const finite = /^gram\.verbo\.(presente|imperfecto|perfecto|pluscuamperfecto)\.(indicativo|subjuntivo)\.(activo|pasivo)$/u.exec(tagId);
    if (finite) {
      const [, tense, mood, voice] = finite;
      const theme = ['presente', 'imperfecto'].includes(tense) ? 'infectum' : 'perfectum';
      return filterId === ratifiedPrefix + 'verb.' + theme + '.' + mood + '.' + toRatifiedVoice(voice);
    }
    return false;
  }

  if (legacyRatifiedEquivalent(filterId) === tagId) return true;
  const concept = tagId.slice(ratifiedPrefix.length);
  const inf = ratifiedInfinitive.exec(tagId);
  if (inf) {
    const [, tense, voice] = inf;
    if (filterId === infinitiveId || filterId === 'gram.inf.' + tense ||
        filterId === 'gram.inf.' + toLegacyVoice(voice) ||
        filterId === 'gram.inf.' + tense + '.' + toLegacyVoice(voice)) return true;
  }
  switch (filterId) {
    case 'gram.relativo': return concept.startsWith('rel.');
    case 'gram.ut': return concept.startsWith('sub.ut.');
    case 'gram.acus.ext': return concept === 'acc.temporal' || concept === 'acc.espacial';
    case 'gram.subjuntivo': return /^verb\.[^.]+\.subjuntivo\./u.test(concept);
    case 'gram.voz.pasiva': return /^verb\.[^.]+\.[^.]+\.pasiva$/u.test(concept) || inf?.[2] === 'pasiva';
    case 'gram.part.forma': return concept.startsWith('morph.part.');
    case 'gram.verbo': return concept.startsWith('verb.');
    case 'gram.oracion': return /^(rel\.|sub\.|cum\.|inf\.|part\.concertado$|aa$)/u.test(concept);
    case 'gram.formas': return /^(verb\.|morph\.|irr\.|ex\.|supino\.|grado\.|deponente$|concordancia$)/u.test(concept);
    case 'gram.pronombres': return concept === 'pronombres';
    case 'gram.funciones': return /^(dat\.|acc\.|casos$)/u.test(concept);
    default: return false;
  }
}


/** Visual families for the shared bank filter, independent of stored tag
 * ancestry and of the curriculum planner. Every selectable ID occurs once. */
export const filterGrammarFamilies = [
  ['finite', 'Formas verbales personales'],
  ['irregular', 'Verbos irregulares, deponentes e impersonales'],
  ['infinitive', 'Infinitivos: formas y construcciones'],
  ['participle', 'Participios y ablativo absoluto'],
  ['relative', 'Oraciones de relativo'],
  ['subordinate', 'Otras subordinadas'],
  ['nominal', 'Pronombres, determinantes y adjetivos'],
  ['cases', 'Casos y funciones sintácticas'],
  ['other-verbal', 'Otras formas verbales'],
  ['custom', 'Etiquetas propias'],
  ['other', 'Otras etiquetas gramaticales']
];

export function filterGrammarFamily(tag, byId = new Map(), visited = new Set()) {
  const { id } = tag;
  if (tag.kind === 'custom') return 'custom';
  if (id.startsWith(ratifiedPrefix)) {
    const concept = id.slice(ratifiedPrefix.length);
    if (/^verb\./u.test(concept)) return 'finite';
    if (/^(irr\.|deponente$|impersonal$)/u.test(concept)) return 'irregular';
    if (/^(inf\.|morph\.inf\.|ex\.inf\.)/u.test(concept)) return 'infinitive';
    if (/^(aa$|part\.|morph\.part\.)/u.test(concept)) return 'participle';
    if (/^rel\./u.test(concept)) return 'relative';
    if (/^(sub\.|cum\.)/u.test(concept)) return 'subordinate';
    if (/^(pronombres$|grado\.|numeral$|concordancia$)/u.test(concept)) return 'nominal';
    if (/^(dat\.|acc\.|casos$)/u.test(concept)) return 'cases';
    if (/^(ex\.|supino\.)/u.test(concept)) return 'other-verbal';
    return 'other';
  }
  if (id === 'gram.deponente' || /^gram\.(?:irr\.|impersonal)/u.test(id)) return 'irregular';
  if (/^gram\.(?:verbo(?:\.|$)|subjuntivo$|voz\.pasiva$)/u.test(id)) return 'finite';
  if (isInfinitiveTag(id) || id === 'gram.infinitivo') return 'infinitive';
  if (/^gram\.(?:part(?:\.|$)|participio$|ablativo\.absoluto(?:\.|$))/u.test(id)) return 'participle';
  if (/^gram\.relativo(?:\.|$)/u.test(id)) return 'relative';
  if (/^gram\.(?:ut(?:\.|$)|ne\.|cum\.|condicional$|interrogativa\.|oracion$)/u.test(id)) return 'subordinate';
  if (/^gram\.(?:pron(?:\.|$)|pronombres$|grado\.|concordancia\.|numeral)/u.test(id)) return 'nominal';
  if (/^gram\.(?:funciones$|agente$|acus\.|dativo\.|doble\.dativo$|genitivo\.)/u.test(id)) return 'cases';
  if (/^gram\.(?:gerundio$|gerundivo$|supino|formas$)/u.test(id)) return 'other-verbal';
  if (!visited.has(id) && byId.has(tag.parentId)) {
    visited.add(id);
    return filterGrammarFamily(byId.get(tag.parentId), byId, visited);
  }
  return 'other';
}

// Treat only known exact equivalences as aliases. Infinitive facets are a
// separate aggregate, and canonical infinitive forms remain selectable.
export function grammarFilterOptions(catalogue) {
  const byId = new Map(catalogue.map(tag => [tag.id, tag]));
  const preferred = id => {
    const equivalent = legacyRatifiedEquivalent(id);
    return equivalent && byId.has(equivalent) && bankTagVisible(id) ? equivalent : id;
  };
  const labels = new Map();
  for (const tag of byId.values()) {
    const id = preferred(tag.id);
    if (!labels.has(id)) labels.set(id, []);
    labels.get(id).push(tag.label);
  }
  const options = [...byId.values()].filter(tag => bankTagVisible(tag.id) && !isInfinitiveTag(tag.id) && preferred(tag.id) === tag.id)
    .map(tag => ({ ...tag, family: filterGrammarFamily(tag, byId), aliases: labels.get(tag.id) }));
  return { options, preferred };
}

export function grammarSearchTerms(value) {
  return String(value ?? '').toLocaleLowerCase('es').replace(/æ/g,'ae').replace(/œ/g,'oe')
    .normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ')
    .replace(/\b(activa|pasiva)\b/gu, word => word.slice(0,-1)+'o').trim();
}

export function grammarSearchMatches(query, terms) {
  const normalized = grammarSearchTerms(query);
  const words = normalized.split(/\s+/u).filter(Boolean);
  return words.every(word => terms.includes(word));
}

// Presentation only. The bank and templates continue to use the original IDs.
export const plannerFiniteFamilies = [
  'Infectum · indicativo activo', 'Infectum · indicativo pasivo',
  'Infectum · subjuntivo activo', 'Infectum · subjuntivo pasivo',
  'Perfectum · indicativo activo', 'Perfectum · indicativo pasivo',
  'Perfectum · subjuntivo activo', 'Perfectum · subjuntivo pasivo',
  'Imperativo'
];

export function plannerFiniteFeatures(id) {
  const form = /^gram\.verbo\.(.+?)\.(indicativo|subjuntivo|imperativo)\.(activo|pasivo|deponente)$/u.exec(id);
  if (!form) return null;
  const [, tense, mood, voice] = form;
  const theme = /^(presente|imperfecto|futuro|futuro-imperfecto|futuro\.imperfecto)$/u.test(tense) ? 'Infectum' :
    /^(perfecto|pluscuamperfecto|futuro-anterior|futuro-perfecto|futuroperfecto|futuro\.perfecto)$/u.test(tense) ? 'Perfectum' : '';
  return { theme, mood, voice };
}

export function plannerFiniteFamily(id) {
  const form = plannerFiniteFeatures(id);
  if (!form) return null;
  const { theme, mood, voice } = form;
  if (voice === 'deponente') return 'Verbos deponentes';
  if (mood === 'imperativo') return 'Imperativo';
  return theme ? theme + ' · ' + mood + ' ' + voice : null;
}

const plannerSections = [
  ['Tiempos personales', [...plannerFiniteFamilies, 'Otros tiempos']],
  ['Deponentes', ['Infectum · indicativo', 'Infectum · subjuntivo', 'Perfectum · indicativo',
    'Perfectum · subjuntivo', 'Imperativo', 'Otros tiempos']],
  ['Infinitivos', ['Formas · presente', 'Formas · perfecto', 'Formas · futuro', 'Construcciones']],
  ['Participios', ['Formas', 'Construcciones']],
  ['Pronombres', ['Demostrativos', 'Idem e ipse', 'Relativo', 'Otros pronombres']],
  ['Otras subordinadas', ['Completivas con ut o ne', 'Finales con ut o ne', 'Consecutivas con ut',
    'Cum histórico', 'Condicionales', 'Otras construcciones']],
  ['Funciones sintácticas', []],
  ['Etiquetas propias', ['Otras etiquetas del banco']]
];
const historical = 'Filtros históricos';
const historicalPaths = new Map([
  ...['gram.verbo', 'gram.formas', 'gram.voz.pasiva', 'gram.subjuntivo'].map(id => [id, ['Tiempos personales', historical]]),
  ['gram.deponente', ['Deponentes', historical]],
  ['gram.part.forma', ['Participios', historical]],
  ['gram.pronombres', ['Pronombres', historical]],
  ['gram.pron.demostrativo', ['Pronombres', historical]],
  ['gram.oracion', ['Otras subordinadas', historical]],
  ['gram.ut', ['Otras subordinadas', historical]],
  ['gram.funciones', ['Funciones sintácticas', historical]]
]);

function plannerPath(tag, catalogue, visited = new Set()) {
  if (tag.kind === 'custom') return ['Etiquetas propias'];
  const { id } = tag;
  if (historicalPaths.has(id)) return historicalPaths.get(id);
  const finite = plannerFiniteFeatures(id);
  if (finite) {
    const { theme, mood, voice } = finite;
    if (voice === 'deponente') {
      const family = mood === 'imperativo' ? 'Imperativo' : theme && theme + ' · ' + mood;
      return ['Deponentes', family || 'Otros tiempos'];
    }
    return ['Tiempos personales', plannerFiniteFamily(id) || 'Otros tiempos'];
  }
  if (isInfinitiveTag(id)) {
    const form = infinitiveForm.exec(id);
    return ['Infinitivos', form?.[2] ? 'Formas · ' + form[1] : historical];
  }
  if (id === 'gram.infinitivo') return ['Infinitivos', 'Construcciones'];
  if (id.startsWith('gram.part.')) return ['Participios', 'Formas'];
  if (id === 'gram.participio' || id === 'gram.ablativo.absoluto') return ['Participios', 'Construcciones'];
  if (/^gram\.(?:pron\.relativo|relativo)(?:\.|$)/u.test(id)) return ['Pronombres', 'Relativo'];
  if (/^gram\.pron\.(?:proximo|medio|lejano)$/u.test(id)) return ['Pronombres', 'Demostrativos'];
  if (id === 'gram.pron.identidad' || id === 'gram.pron.enfatico') return ['Pronombres', 'Idem e ipse'];
  if (id.startsWith('gram.pron.')) return ['Pronombres', 'Otros pronombres'];
  if (id === 'gram.ut.completiva' || id === 'gram.ne.completiva') return ['Otras subordinadas', 'Completivas con ut o ne'];
  if (id === 'gram.ut.final' || id === 'gram.ne.final') return ['Otras subordinadas', 'Finales con ut o ne'];
  if (id === 'gram.ut.consecutiva') return ['Otras subordinadas', 'Consecutivas con ut'];
  if (id === 'gram.cum.historico') return ['Otras subordinadas', 'Cum histórico'];
  if (id === 'gram.condicional') return ['Otras subordinadas', 'Condicionales'];

  const parent = catalogue.get(tag.parentId);
  if (parent && !visited.has(parent.id)) {
    if (parent.id === 'gram.oracion' || parent.id === 'gram.ut') return ['Otras subordinadas', 'Otras construcciones'];
    if (parent.id === 'gram.funciones') return ['Funciones sintácticas'];
    if (parent.id === 'gram.pronombres') return ['Pronombres', 'Otros pronombres'];
    if (parent.id === 'gram.pron.demostrativo') return ['Pronombres', 'Demostrativos'];
    visited.add(id);
    return plannerPath(parent, catalogue, visited);
  }
  return ['Etiquetas propias', 'Otras etiquetas del banco'];
}

export function plannerTagTree(catalogue) {
  const byId = new Map(catalogue.map(tag => [tag.id, tag]));
  const sections = new Map(plannerSections.map(([label, families]) => [label, {
    label, tags: [], children: [], families: new Map([...families, historical].map(name => [name, {
      label: name, tags: [], children: [], historical: name === historical
    }]))
  }]));
  for (const tag of byId.values()) {
    if (isRetiredTag(tag.id)) continue;
    const [label, family] = plannerPath(tag, byId);
    const section = sections.get(label);
    (family ? section.families.get(family) : section).tags.push(tag);
  }
  return [...sections.values()].map(({ families, ...section }) => ({
    ...section, children: [...families.values()].filter(family => family.tags.length)
  }));
}

export const curriculumTags = catalogue => catalogue.filter(tag => tag.kind === 'catalogue' &&
  (tag.id === infinitiveId || (bankTagVisible(tag.id) && !isInfinitiveTag(tag.id))));

export function matchesInfinitive(ids, tense, voice) {
  if (!tense && !voice) return ids.some(id => isInfinitiveTag(id) || ratifiedInfinitive.test(id));
  return ids.some(id => {
    const audited = ratifiedInfinitive.exec(id);
    if (audited) return (!tense || audited[1] === tense) && (!voice || toLegacyVoice(audited[2]) === voice);
    const form = infinitiveForm.exec(id);
    if (form) return (!tense || form[1] === tense) && (!voice || form[2] === voice);
    return !tense && infinitiveVoice.exec(id)?.[1] === voice;
  });
}


export const unknownSelectividad = '__unknown__';

/** Read both PAU formats without modifying the source record or its import identity. */
export function selectividadMetadata(text) {
  const current = text.selectividad;
  const keys = [text.pauCv, text.teacherDocx?.pauCv];
  if (!isPauSource(text)) return null;
  const key = keys.map(value => /^(\d{4})\s+(.+?)\s*\/\s*([AB])$/iu.exec(value ?? '')).find(Boolean);
  const note = current && /^PAU CV\s*·\s*(.+?)\s+(\d{4})\s*·\s*Opción\s+([AB])\b/iu.exec(text.notes ?? '');
  const legacy = key || note;
  const cv = 'Comunidad Valenciana';
  const legacyYear = Number(key?.[1] ?? note?.[2]);
  const legacyMatches = legacy && (!current?.community || current.community === cv) &&
    (!current?.year || current.year === legacyYear);
  const raw = legacyMatches ? (key?.[2] ?? note[1]).trim() : '';
  const source = raw.toLocaleLowerCase('es');
  const reserve = /\breserva\b/u.test(source);
  const name = source.replace(/\s*\(reserva\)\s*/gu, '').trim();
  const legacySession = /^(junio|ordinaria)$/u.test(name) ? 'Ordinaria'
    : /^(julio|septiembre|extraordinaria)$/u.test(name) ? 'Extraordinaria' : undefined;
  const compatibleSession = !current?.session || current.session === legacySession;
  const month = compatibleSession && /^(junio|julio|septiembre)$/u.test(name) ? name : '';
  const session = current?.session ?? legacySession;
  const call = [session ?? raw, month && '(' + month + ')'].filter(Boolean).join(' ');
  return {
    year: current?.year ?? (legacy && (!current?.community || current.community === cv) && legacyYear >= 1900 && legacyYear <= 2099 ? legacyYear : undefined),
    community: current?.community ?? (legacyMatches ? cv : undefined),
    session,
    call,
    reserve: Boolean(compatibleSession && reserve),
    model: current?.model,
    option: current?.option ?? (legacyMatches && compatibleSession ? (key?.[3] ?? note[3]).toUpperCase() : undefined),
    series: current?.series
  };
}

export function selectividadSession(text) {
  const metadata = selectividadMetadata(text);
  if (!metadata) return null;
  const { session: kind, call, reserve, model, option, series } = metadata;
  const label = [call, reserve && 'Reserva', model, series && 'Serie ' + series, option && 'Opción ' + option].filter(Boolean).join(' · ');
  return label ? { kind, reserve, option, label } : null;
}

export function selectividadLabel(text) {
  const metadata = selectividadMetadata(text);
  if (!metadata) return '';
  return ['Selectividad', metadata.year ?? 'Año sin indicar', selectividadSession(text)?.label,
    metadata.community ?? 'Comunidad sin indicar'].filter(Boolean).join(' · ');
}

/** Undated records always trail dated exams. Same-year calls keep chronological order. */
export function compareSelectividadYear(a, b, descending = false) {
  const x = selectividadMetadata(a), y = selectividadMetadata(b);
  const left = x?.year, right = y?.year;
  const byYear = left === undefined || right === undefined ? Number(right !== undefined) - Number(left !== undefined)
    : descending ? right - left : left - right;
  const rank = m => m?.session === 'Ordinaria' ? Number(m.reserve)
    : m?.session === 'Extraordinaria' ? 2 + Number(m.reserve) : m?.model === 'Modelo orientativo' ? 4 : 5;
  const option = m => m?.option === 'A' ? 0 : m?.option === 'B' ? 1 : 2;
  return byYear || rank(x) - rank(y) || option(x) - option(y);
}

export function matchesSelectividad(text, year, community, only, exclude = false) {
  if (!only && !exclude && !year && !community) return true;
  const metadata = selectividadMetadata(text);
  if (exclude) return !metadata;
  return Boolean(metadata &&
    (!year || (metadata.year === undefined ? unknownSelectividad : String(metadata.year)) === year) &&
    (!community || (metadata.community ?? unknownSelectividad) === community));
}

export function matchesPauFilters(text, { examYear, examCommunity, exam, excludeExam, examSession, examModel, examOption }) {
  if (!matchesSelectividad(text, examYear, examCommunity, exam || Boolean(examSession || examModel || examOption), excludeExam)) return false;
  const metadata = selectividadMetadata(text);
  return (!examSession || (metadata?.session ?? unknownSelectividad) === examSession) &&
    (!examModel || (metadata?.model ?? unknownSelectividad) === examModel) &&
    (!examOption || metadata?.option === examOption);
}

const compare = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
const levelOf = row => row.level ?? 6;
const byDifficulty = (a, b) => levelOf(a) - levelOf(b) || compare(a.text.title, b.text.title) ||
  (a.text.id < b.text.id ? -1 : a.text.id > b.text.id ? 1 : 0);

function coveringSubset(rows, required, capacity) {
  const bits = new Map([...required].map((id, index) => [id, 1n << BigInt(index)]));
  const all = (1n << BigInt(bits.size)) - 1n;
  const signatures = new Map();
  for (const row of rows) {
    const mask = row.tags.reduce((value, id) => value | (bits.get(id) ?? 0n), 0n);
    if (mask && !signatures.has(mask)) signatures.set(mask, row);
  }
  // Search only when greedy selection uses every slot and leaves real gaps.
  const masks = [...signatures.keys()];
  if (masks.length > 2000) return null;
  const byBit = [...bits.values()].map(bit => [bit, masks.filter(mask => mask & bit)])
    .sort((a, b) => a[1].length - b[1].length);
  const visited = new Map();
  let budget = 12000;
  function find(needed, slots) {
    if (!needed) return [];
    if (!slots || --budget < 0 || (visited.get(needed) ?? 0) >= slots) return null;
    visited.set(needed, slots);
    const [, options] = byBit.find(([bit]) => needed & bit);
    for (const mask of options) {
      if (budget < 0) break;
      const rest = find(needed & ~mask, slots - 1);
      if (rest) return [signatures.get(mask), ...rest];
    }
    return null;
  }
  return find(all, capacity);
}

export function buildCurriculum(rows, requested, sizes) {
  const capacity = sizes.reduce((sum, size) => sum + size, 0);
  const available = [...new Map(rows.map(row => [row.text.id, row])).values()].sort(byDifficulty);
  const required = new Set(requested);
  const missing = [...required].filter(tag => !available.some(row => row.tags.includes(tag)));
  const remaining = new Set([...required].filter(tag => !missing.includes(tag)));
  const taken = new Set();
  const chosen = [];
  const take = row => {
    taken.add(row.text.id);
    chosen.push(row);
    for (const tag of row.tags) remaining.delete(tag);
  };

  while (remaining.size && chosen.length < capacity) {
    let best, gain = 0;
    for (const row of available) {
      if (taken.has(row.text.id)) continue;
      const added = row.tags.filter(tag => remaining.has(tag)).length;
      if (added > gain) { best = row; gain = added; }
    }
    if (!best) break;
    take(best);
  }

  if (remaining.size && chosen.length === capacity) {
    const solution = coveringSubset(available, [...required].filter(tag => !missing.includes(tag)), capacity);
    if (solution) {
      chosen.length = 0;
      taken.clear();
      for (const row of solution) take(row);
    }
  }

  // Space the remaining examples across the range of difficulties.
  const fillers = available.filter(row => !taken.has(row.text.id));
  const slots = Math.min(capacity - chosen.length, fillers.length);
  for (let i = 0; i < slots; i++) take(fillers[Math.floor((i + 0.5) * fillers.length / slots)]);

  chosen.sort(byDifficulty);
  const coreSize = sizes.slice(0, 3).reduce((sum, size) => sum + size, 0);
  const reviewCount = Math.max(0, chosen.length - coreSize);
  const review = new Set();
  const seen = new Set();
  for (let index = 0; index < reviewCount; index++) {
    const target = 1 + index * 4 / Math.max(1, reviewCount - 1);
    let best, score = Infinity;
    for (const row of chosen) {
      if (review.has(row)) continue;
      const next = Math.abs(levelOf(row) - target) * 2 - Number(row.tags.some(tag => !seen.has(tag)));
      if (next < score) { best = row; score = next; }
    }
    review.add(best);
    for (const tag of best.tags) seen.add(tag);
  }
  const core = chosen.filter(row => !review.has(row));
  let cursor = 0;
  const groups = periods.slice(0, 4).map(([period, label], index) => {
    const entries = index === 3 ? [...review].sort(byDifficulty) : core.slice(cursor, cursor + sizes[index]);
    cursor += sizes[index];
    return { period, label, entries };
  });
  return { groups, missing, uncovered: [...remaining], count: chosen.length, capacity };
}

export function planCurriculum(rows, settings, equivalent) {
  const { terms, progression, exam, excludedCourses } = settings;
  const available = [...new Map(rows.filter(({ text }) => {
    const courses = text.courseIds ?? [];
    return matchesSelectividad(text, '', '', exam === 'only', exam === 'exclude') &&
      !courses.some(course => excludedCourses.includes(course)) &&
      (courses.length > 0 || !excludedCourses.includes('unassigned'));
  }).map(row => [row.text.id, row])).values()].sort(byDifficulty);
  const groups = [];
  const introduced = new Set();
  const specifications = terms.map((term, index) => {
    const tags = [...new Set(term.tags)];
    for (const tag of tags) introduced.add(tag);
    return {
      requested: tags,
      applicable: progression === 'specific' ? tags : [...new Set([...tags, ...introduced])],
      later: [...new Set(terms.slice(index + 1).flatMap(term => term.tags).filter(tag => !introduced.has(tag)))]
    };
  });
  const pools = new Map();
  function candidates(group) {
    if (!pools.has(group)) {
      const applicable = new Set(group.applicable);
      pools.set(group, !applicable.size ? available : available.filter(row => row.tags.some(tag => applicable.has(tag))));
    }
    return pools.get(group);
  }
  function choose(group, omitted) {
    const entries = groups.flatMap(section => section.entries).filter(row => row !== omitted);
    const covered = new Set(group.entries.filter(row => row !== omitted).flatMap(row => row.tags));
    const authors = new Map();
    const origins = new Map();
    for (const { text } of entries) {
      const author = text.source.author;
      const origin = text.origin?.kind;
      authors.set(author, (authors.get(author) ?? 0) + 1);
      origins.set(origin, (origins.get(origin) ?? 0) + 1);
    }
    let best;
    let bestScore = -Infinity;
    const inUse = new Set(entries);
    for (const row of candidates(group)) {
      if (row === omitted || inUse.has(row)) continue;
      const gains = group.requested.filter(tag => row.tags.includes(tag) && !covered.has(tag));
      const later = group.later.some(tag => row.tags.includes(tag));
      const target = group.review ? 1 + 4 * (group.entries.length % 5) / 4 : 1 + 2 * group.term;
      const score = gains.length * 100 + Number(!later) * 50 +
        group.requested.filter(tag => row.tags.includes(tag)).length * 5 -
        Math.abs(levelOf(row) - target) -
        Math.min(authors.get(row.text.source.author) ?? 0, 8) / 2 -
        Math.min(origins.get(row.text.origin?.kind) ?? 0, 8) / 10;
      if (score > bestScore && !entries.some(used => equivalent(used.text, row.text))) {
        best = row;
        bestScore = score;
      }
    }
    return best;
  }
  for (const review of [false, true]) {
    terms.forEach((term, index) => {
      const [period, label] = periods[review ? index + 4 : index];
      groups.push({ period, label, review, term: index, size: review ? term.review : term.count,
        ...specifications[index], entries: [] });
    });
  }
  const allocationOrder = groups.filter(group => group.size).map(group => [group, candidates(group).length])
    .sort(([a, aCount], [b, bCount]) => aCount - bCount ||
      b.requested.length - a.requested.length || a.term - b.term || Number(a.review) - Number(b.review));
  for (const [group] of allocationOrder) {
    while (group.entries.length < group.size) {
      const row = choose(group);
      if (!row) break;
      group.entries.push(row);
    }
    const order = row => group.applicable.findIndex(tag => row.tags.includes(tag));
    group.entries.sort((a, b) => (order(a) < 0 ? Infinity : order(a)) -
      (order(b) < 0 ? Infinity : order(b)) || byDifficulty(a, b));
  }
  return {
    groups,
    coverage(group) {
      const covered = new Set(group.entries.flatMap(row => row.tags));
      return {
        candidates: candidates(group).length,
        covered: group.requested.filter(tag => covered.has(tag)),
        uncovered: group.requested.filter(tag => !covered.has(tag)),
        later: group.later.filter(tag => covered.has(tag))
      };
    },
    replace(group, index) {
      const previous = group.entries[index];
      if (!previous) return false;
      const replacement = choose(group, previous);
      if (!replacement) return false;
      group.entries[index] = replacement;
      return true;
    }
  };
}
