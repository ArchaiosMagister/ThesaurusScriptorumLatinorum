/** New vocabulary only. Keep the lexical gloss separate from presentation.
 * Do not apply retroactively to saved or manually formatted vocabulary.
 */
const quotes=Object.freeze({word:['\u2018','\u2019'],phrase:['"','"'],name:['"','"']});
const knownOuterPairs=[['\u2018','\u2019'],['\u201c','\u201d'],['"','"'],["'","'"],['\u00ab','\u00bb']];

function unquote(meaning){
  if(typeof meaning!=='string'||!meaning.trim())throw Error('Se requiere una glosa castellana.');
  const value=meaning.trim();
  for(const [open,close] of knownOuterPairs){
    if(value.length>2&&value.startsWith(open)&&value.endsWith(close)){
      const inside=value.slice(open.length,-close.length);
      // Do not mistake separately quoted alternatives for a single wrapper.
      if(inside.trim()&&!inside.includes(open)&&!inside.includes(close))return inside.trim();
    }
  }
  return value;
}

/** Kind is lexical identity, not number of words in the gloss or headword.
 * 'word' includes a single verbal lemma with a periphrastic inflected form.
 * 'phrase' and 'name' are units made of two or more Latin terms.
 */
export function formatMeaning(meaning,kind){
  if(!Object.hasOwn(quotes,kind))throw Error('Tipo de unidad léxica desconocido.');
  const [open,close]=quotes[kind];
  const gloss=unquote(meaning);
  // In the displayed gloss only, nest paired straight double quotations
  // inside guillemets to avoid indistinguishable adjacent double delimiters.
  const nested=kind==='word'?gloss:gloss.replace(/"([^"\n]+)"/gu,'«$1»');
  return quoteGlossParts(nested,open,close);
}

/** Plain text and renderer-neutral runs; no HTML, no dictionary lookup.
 * Latin stays italic; punctuation separating the entry and gloss stay roman.
 */
export function formatVocabularyEntry({kind,headword,meaning,headwordRuns}={}){
  if(typeof headword!=='string'||!headword.trim())throw Error('Se requiere un enunciado latino.');
  const latin=headword.trim(),quotedMeaning=formatMeaning(meaning,kind);
  // Single-word entries can carry gender, conjugation, and other existing
  // roman annotations. Leave their headword styling to the existing renderer
  // unless it provides its already formatted runs explicitly.
  if(headwordRuns!==undefined&&(!Array.isArray(headwordRuns)||headwordRuns.some(r=>!r||typeof r.text!=='string'||typeof r.italic!=='boolean')||headwordRuns.map(r=>r.text).join('')!==latin))throw Error('Tramos del enunciado incompatibles.');
  const latinRuns=headwordRuns?.map(r=>({...r}))??(kind==='word'?null:[{text:latin,italic:true}]);
  return {
    kind,quoteStyle:kind==='word'?'single':'double',quotedMeaning,
    text:latin+': '+quotedMeaning,
    runs:latinRuns?[...latinRuns,{text:': ',italic:false},{text:quotedMeaning,italic:false}]:null
  };
}

// Se usa exclusivamente al componer la salida. No modifica la glosa editable.
function quoteGlossParts(value, open = '‘', close = '’') {
  const pairs = [['‘','’'], ['“','”'], ['«','»'], ["'","'"], ['"','"'], ['‹','›']];
  function wrapper(s) {
    return pairs.find(([a,b]) => s.length > 2 && s.startsWith(a) && s.endsWith(b)
        && !s.slice(1,-1).includes(a) && !s.slice(1,-1).includes(b));
  }
  let s = value.trim();
  const outer = wrapper(s);
  if (outer) {
    [open,close] = outer;
    s = s.slice(1,-1).trim();
  }
  const quote = t => !t || wrapper(t) ? t : open + t + close;
  // Solo extraemos grupos equilibrados. Se conservan las notas anidadas.
  let start = 0, depth = 0, pos = 0, result = '';
  function part(t) {
    if (!result) return quote(t.trim());
    const [, separator, body] = t.match(/^([\s,;:.!?…·/|–—-]*)([\s\S]*)$/u);
    return separator + (body && !separator.endsWith(' ') ? ' ' : '') + quote(body.trim());
  }
  for (let i=0; i<s.length; i++) {
    if (s[i] === '(' && depth++ === 0) pos = i;
    if (s[i] !== ')' || depth === 0 || --depth !== 0) continue;
    result += part(s.slice(start,pos).trimEnd());
    result += (result ? ' ' : '') + s.slice(pos,i+1);
    start = i+1;
  }
  return result + part(s.slice(start));
}
