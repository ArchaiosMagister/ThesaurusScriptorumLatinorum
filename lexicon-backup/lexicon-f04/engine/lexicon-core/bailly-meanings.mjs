import {parseBaillyArticle} from './bailly-editorial.mjs';

const decode = value => value.replace(/&#8209;|&(?:lt|gt|nbsp|amp);/gu, entity => ({
  '&#8209;':'‑', '&lt;':'<', '&gt;':'>', '&nbsp;':' ', '&amp;':'&'
})[entity]);
const clean = value => decode(value).replace(/\s+/gu,' ').trim();
const greek = /\p{Script=Greek}/u;
const refs = /(?:^|[\s,(])(?:[\p{Lu}]{2,}(?:[.‑-][\p{Lu}]+)*\.|NT\.|SPT\.)(?=\s|$)/u;
const shortMeaning = /^(?:à|au|aux|avec|de|du|des|en|et|ni|ou|si|sous|sur|par|non|oui)$/iu;

function meaning(raw) {
  // The initial italic notes are labels, e.g. “p. ext.” or “au pass.”.
  // Quoted examples, editorial colours and bibliographic markers delimit glosses.
  const qualifier = [];
  const trimLead = value => value.replace(/^[\s,:;]*/u,'');
  let rest = trimLead(raw);
  // Some abbreviations and variant head forms precede the French gloss.
  // Strip only editorial spans whose non-italic content is Greek notation.
  const inflectionNote = /^\((<i>(?:seul\.|seulem\.|inus\.|avec|att\.|ion\.)[^<>]*<\/i>(?:<i>[^<>]*<\/i>|[\p{Script=Greek}\p{M}\d\s,.'’·‑-])*)\)/iu;
  const variant = /^<b(?: style="color:red")?>[\p{Script=Greek}\p{M}\s,;().’'·‑-]+<\/b>/u;
  for (;;) {
    const noteBlock=rest.match(inflectionNote);
    if(noteBlock){qualifier.push(clean(noteBlock[1].replace(/<\/?i>/gu,'')));rest=trimLead(rest.slice(noteBlock[0].length));continue;}
    const form=rest.match(variant);
    if(form){rest=trimLead(rest.slice(form[0].length));continue;}
    if(!rest.startsWith('<i>'))break;
    const note = rest.match(/^<i>([^<>]*)<\/i>/u);
    if (!note || /\d/u.test(note[1])) return null;
    qualifier.push(clean(note[1]));
    rest = rest.slice(note[0].length).replace(/^[\s,]*/u,'');
  }
  if (qualifier.some(note => /^(?:v\.|voy\.|cf\.|comp\.)/iu.test(note))) return null;
  let text = clean(rest.split(/[:;<]/u,1)[0]);
  // Some senses start with a Greek construction followed by its French gloss.
  // Recover the gloss only if a comma separates it from the construction.
  if (greek.test(text)) {
    const separator = text.match(/^([\p{Script=Greek}\p{M}\s’'·.‑-]+),\s*/u);
    if (!separator) return null;
    text = text.slice(separator[0].length);
  }
  const citation = text.match(refs);
  if (citation) text = text.slice(0,citation.index);
  text = text.replace(/[\s,.;:–—]+$/u,'');
  if (!text || text.length>4000 || greek.test(text) || !/\p{Ll}/u.test(text)) return null;
  if (/^(?:v\.|voy\.|cf\.|comp\.|sous-ent\.|lire\b|Construction\b)/iu.test(text)) return null;
  if (!/[\p{L}]{3}/u.test(text) && !shortMeaning.test(text)) return null;
  return {text,qualifier:qualifier.join(' · ')};
}

export function extractBaillyMeanings(entry, parsed = parseBaillyArticle(entry)) {
  const raw = entry.fields[0].text;
  const first = parsed.headers.at(-1)?.end ?? 0;
  const path = [];
  const senses = [];
  let start = first;
  // Editorial rows may have two markers (e.g. A I) on the same line.
  const markers = /^(<b style="color:white; background-color: black;">([A-Z])<\/b>|<b>\s*([IVXLCDM]+|\d+)(?=\s|<\/b>)(?:\s*<i>([^<>]+)<\/i>)?\s*<\/b>)\s*/u;
  function add(end) {
    let slice = raw.slice(start,end).trimStart();
    let m;
    while ((m = slice.match(markers))) {
      const label = m[2] ?? m[3];
      const level = m[2] ? 0 : /^\d/u.test(label) ? 2 : 1;
      path.length = level;
      path[level] = label;
      slice = slice.slice(m[0].length);
      if (m[4]) slice = '<i>'+m[4]+'</i>'+slice;
    }
    const gloss = meaning(slice);
    if (gloss) senses.push({id:entry.ordinal+':'+start,path:path.filter(Boolean),span:[start,end],...gloss});
  }
  for (const boundary of raw.matchAll(/<br\s*\/?>|<p\b[^>]*>|<\/p\s*>/giu)) {
    if (boundary.index < first) continue;
    add(boundary.index);
    start = boundary.index+boundary[0].length;
  }
  add(raw.length);
  return senses;
}
