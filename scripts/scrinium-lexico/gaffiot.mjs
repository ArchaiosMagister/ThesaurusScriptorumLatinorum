/** Voluntary Gaffiot lookup. The licensed original records stay unchanged. */
import {fold,tokenize,isWordGap} from './recognizer.mjs';
// Search keys are derived only for lookup. Never rewrite the licensed records.
// The original includes numbered homographs, doubtful headwords (?/*), and interjections (!).
const stripEditorial = s=>String(s??'').trim().replace(/^\d+\s+/u,'').replace(/^[?*]+\s*/u,'').replace(/\s*[!?*.,;:]+$/u,'').replace(/\d+$/u,'').trim().replace(/\s+/gu,' ');
const key = s=>fold(stripEditorial(s));
const metadata = raw=>({homograph:raw.trim().match(/^(\d+)\s+/u)?.[1]??null,editorialMarker:raw.trim().replace(/^\d+\s+/u,'').match(/^[?*]+/u)?.[0]??null,trailingMarker:raw.trim().match(/[!?*]+$/u)?.[0]??null});
// Closed orthographic equivalences, not arbitrary whitespace removal or guessed lemmas.
const joined = new Map([['res publica','respublica'],['senatus consultum','senatusconsultum'],['pater familias','paterfamilias'],['ius iurandum','iusiurandum']].map(([a,b])=>[key(a),key(b)]));
const morphKey = s=>key(String(s??'').trim().replace(/^\d+\s+/u,'').split(/[,;(]/u)[0]);
export const attribution=Object.freeze({
  source:'Gaffiot/digital-gaffiot-json, gaffiot.json',
  sourceUrl:'https://github.com/Gaffiot/digital-gaffiot-json',
  edition:'komarov-1.1, 2016-05-02; source retrieved 2017-10-23',
  latestSource:'http://gerardgreco.free.fr/spip.php?article47',
  authors:Object.freeze(['Gérard Gréco','Mark De Wilde','Bernard Maréchal','Katsuhiko Ôkubo']),
  license:'CC BY-NC-ND 4.0',licenseUrl:'https://creativecommons.org/licenses/by-nc-nd/4.0/'
});
// The original audited Git blob, fetched directly from its publisher only on request.
export const originalGaffiot=Object.freeze({
  url:'https://raw.githubusercontent.com/Gaffiot/digital-gaffiot-json/f88dc7480d44e6f3713e46770ef2c473fee77694/gaffiot.json',
  bytes:26712708,
  blobSha:'3d83c5cb082d1d3ee64c32a939857f784461d336'
});

/** Download without changing the original bytes or writing anything on failure.
 * The existing local worker performs the import and atomic IndexedDB replacement.
 */
export async function downloadOriginalGaffiot({requested=false,fetcher=globalThis.fetch,source=originalGaffiot}={}){
  if(requested!==true)throw Error('La descarga requiere acción expresa.');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),120000);
  let file;
  try{
    const response=await fetcher(source.url,{
      mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal
    });
    if(!response.ok)throw Error('HTTP '+response.status);
    file=await response.blob();
  }catch{
    throw Error('No se pudo descargar Gaffiot. Compruebe la conexión o use Importar JSON.');
  }finally{clearTimeout(timeout);}
  if(file.size!==source.bytes)throw Error('La descarga de Gaffiot está incompleta o no corresponde a la edición original.');
  const gitBlob=new Blob(['blob '+file.size+'\0',file]);
  const digest=await globalThis.crypto.subtle.digest('SHA-1',await gitBlob.arrayBuffer());
  const sha=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(sha!==source.blobSha)throw Error('La huella del archivo Gaffiot no coincide con la edición original.');
  return file;
}
export function inspectGaffiot(records){
  if(!Array.isArray(records)||!records.length)throw Error('Se espera el JSON original del Gaffiot.');
  const ids=new Set(),duplicateIds=new Set();
  for(const row of records){
    if(!row||!Number.isInteger(row.id)||typeof row.latin_raw!=='string'||typeof row.latin!=='string'||typeof row.french!=='string')throw Error('Registro Gaffiot inválido.');
    // The real source has id 72213 twice. The ordinal is an internal lookup identity, not a change to the original.
    if(ids.has(row.id))duplicateIds.add(row.id);
    ids.add(row.id);
  }
  return {size:records.length,duplicateIds:[...duplicateIds]};
}
export function indexGaffiot(records){
  const {size,duplicateIds}=inspectGaffiot(records),index=new Map();
  for(const [ordinal,row] of records.entries()){
    const k=key(row.latin_raw);if(!k)continue;
    const list=index.get(k)??[];list.push({ordinal,record:structuredClone(row)});index.set(k,list);
  }
  return {lookup(lemma){return (index.get(key(lemma))??[]).map(x=>structuredClone(x.record));},lookupMatches(lemma){return (index.get(key(lemma))??[]).map(x=>structuredClone(x));},size,duplicateIds:Object.freeze(duplicateIds),attribution};
}
// Keep every supplied reading, even when it yields no dictionary entry. A missing
// entry cannot settle morphological ambiguity, and a surface match is not a lemma.
function normalizeCandidates(candidates){
  if(!Array.isArray(candidates))throw Error('Candidatos morfológicos inválidos.');
  return candidates.map(c=>{
    const lemma=typeof c==='string'?c:c?.lemma;
    if(typeof lemma!=='string'||!morphKey(lemma))throw Error('Candidato morfológico sin lema válido.');
    return {candidate:structuredClone(c),lemma:morphKey(lemma)};
  });
}
const entryOf=(match,lemma)=>({matchedLemma:lemma,ordinal:match.ordinal,record:match.record,...metadata(match.record.latin_raw)});
/** Loading is lazy and initiated only by an explicit context-menu action.
 * loader: function returning the original parsed JSON (e.g. from IndexedDB or a File).
 * We never store the dictionary in the workspace or synthesize Spanish translations.
 */
export function createGaffiotLookup(loader){
  let cached;
  return {invalidate(){cached=undefined;},async consult({requested=false,surface='',candidates=[]}={}){
    if(requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');
    const normalized=normalizeCandidates(candidates);
    if(typeof surface!=='string'||(!key(surface)&&!normalized.length))throw Error('Indique una forma o lema latino.');
    if(!cached){const pending=Promise.resolve().then(loader).then(indexGaffiot).catch(e=>{if(cached===pending)cached=undefined;throw e;});cached=pending;}
    const index=await cached;
    const lemmas=[...new Set(normalized.map(c=>c.lemma))];
    const entries=[],seen=new Set(),matchesByLemma=new Map();
    for(const lemma of lemmas){
      const matches=index.lookupMatches(lemma);matchesByLemma.set(lemma,matches.map(m=>m.ordinal));
      for(const match of matches){if(seen.has(match.ordinal))continue;seen.add(match.ordinal);entries.push(entryOf(match,lemma));}
    }
    const readings=normalized.map(c=>({...c,matchedOrdinals:matchesByLemma.get(c.lemma)}));
    const surfaceKey=key(surface);
    const surfaceEntries=surfaceKey?index.lookupMatches(surfaceKey).map(m=>entryOf(m,surfaceKey)):[];
    // Surface results remain separately identifiable even when no morphological
    // candidate is in the dictionary. Never discard unresolved alternatives.
    const usedSurface=entries.length===0&&surfaceEntries.length>0;
    const resultEntries=usedSurface?surfaceEntries:entries;
    const status=!resultEntries.length?'not-found':usedSurface?'surface-only':lemmas.length>1||entries.length>1?'ambiguous':'dictionary-match';
    return {surface,entries:resultEntries,status,readings,morphologyAmbiguous:normalized.length>1,surfaceEntries,usedSurface,attribution,duplicateIds:[...index.duplicateIds],requiresConfirmation:true};
  }};
}

/** Explicit selection action, with optional existing Collatinus resolver.
 * Exact group headwords and explicit canonical group lemmas are queried first;
 * components use supplied morphological readings or the resolver. No guessed lemma.
 * The result is a consultation, not a Spanish vocabulary entry.
 */
export function createContextualGaffiot(lookup,{resolve}={}){
  if(typeof lookup?.consult!=='function')throw Error('Falta el adaptador del Gaffiot.');
  return {async consultAt({requested=false,latin,members,candidatesByStart={},groupLemma}={}){
    if(requested!==true)throw Error('La consulta al Gaffiot requiere acción expresa.');
    if(typeof latin!=='string'||!Array.isArray(members)||!members.length)throw Error('Selección no válida.');
    let last=-1;
    for(const m of members){
      if(!Number.isInteger(m.start)||!Number.isInteger(m.end)||m.start<0||m.start<last||m.end<=m.start||m.end>latin.length||latin.slice(m.start,m.end)!==m.exact)throw Error('Anclaje de consulta obsoleto.');
      last=m.end;
    }
    const tokens=tokenize(latin),byStart=new Map(tokens.map(t=>[t.start,t]));
    if(members.some(m=>{const t=byStart.get(m.start);return !t||t.end!==m.end||t.word!==m.exact;}))throw Error('La consulta debe anclarse a términos completos.');
    // An explicit selection may itself be an actual dictionary headword.
    // Search the exact contiguous spelling and, when supplied, a plain canonical
    // lemma from the recognised group. Do not construct a lemma from inflections,
    // strip arbitrary spaces, or treat a phrase in a definition as a headword.
    if(!candidatesByStart||typeof candidatesByStart!=='object'||Array.isArray(candidatesByStart))throw Error('Candidatos morfológicos inválidos.');
    const memberStarts=new Set(members.map(m=>String(m.start)));
    for(const [start,candidates] of Object.entries(candidatesByStart)){if(!memberStarts.has(start))throw Error('Candidatos de otra selección.');normalizeCandidates(candidates);}
    let group=null;
    if(groupLemma!==undefined&&(typeof groupLemma!=='string'||!/^\p{L}[\p{L}\p{M}]*(?:\s+\p{L}[\p{L}\p{M}]*)+$/u.test(groupLemma.trim())||members.length<2))throw Error('Lema de agrupación no válido; use el lema sin enunciados ni signos.');
    if(members.length>1){
      const contiguous=members.slice(1).every((m,i)=>isWordGap(latin.slice(members[i].end,m.start)));
      if(groupLemma!==undefined){
        const covered=tokens.filter(t=>t.start>=members[0].start&&t.end<=members.at(-1).end);
        if(covered.slice(1).some((t,i)=>!isWordGap(latin.slice(covered[i].end,t.start))))throw Error('El lema de agrupación no puede cruzar puntuación ni límites de párrafo.');
      }
      const surface=latin.slice(members[0].start,members.at(-1).end);
      const queries=[],seenKeys=new Set();
      const addQuery=(term,reason)=>{const k=key(term);if(k&&!seenKeys.has(k)){seenKeys.add(k);queries.push({term,reason});}};
      if(contiguous)addQuery(surface,'surface');
      if(groupLemma!==undefined)addQuery(groupLemma.trim(),'group-lemma');
      for(const q of [...queries]){const alias=joined.get(key(q.term));if(alias)addQuery(alias,'joined-headword');}
      const entries=[],byOrdinal=new Map();
      for(const q of queries){
        const result=await lookup.consult({requested:true,surface:q.term,candidates:[]});
        for(const entry of result.entries){
          const existing=byOrdinal.get(entry.ordinal);
          if(existing)existing.matches.push(q);
          else{const match={...entry,matches:[q]};entries.push(match);byOrdinal.set(entry.ordinal,match);}
        }
      }
      group={surface,queries,entries,status:!queries.length?'no-group-query':!entries.length?'not-found':entries.length>1?'ambiguous':'dictionary-match',requiresConfirmation:true};
    }
    const components=[];
    for(const member of members){
      const surface=member.exact;
      if(byStart.get(member.start).abbreviation){
        components.push({member:structuredClone(member),surface,status:'abbreviation',entries:[],readings:[],surfaceEntries:[],requiresConfirmation:true});continue;
      }
      let candidates=candidatesByStart[member.start],morphologyUnavailable=false;
      if(candidates===undefined&&resolve){
        try{candidates=await resolve({latin,member:structuredClone(member)});}catch(error){morphologyUnavailable=true;candidates=[];}
      }
      if(candidates!==undefined&&!Array.isArray(candidates))throw Error('Candidatos morfológicos inválidos.');
      const result=await lookup.consult({requested:true,surface,candidates:candidates??[]});
      components.push({member:structuredClone(member),...result,...(morphologyUnavailable?{morphologyUnavailable:true}:{})});
    }
    return {members:structuredClone(members),components,...(group?{group}:{}),attribution,requiresConfirmation:true};
  }};
}


// The published JSON keeps TeX commands from the printed dictionary.
// Interpret only presentation markup, never run TeX or treat the source as HTML.
// The original JSON, search keys and worker replies remain byte-for-byte unchanged.
const gaffiotPresentation = Object.freeze({
  lat: ['i','la'], latv: ['i','la'], latc: ['i','la'], latpf: ['i','la'],
  latdim: ['i','la'], latp: ['i','la'], latpl: ['i','la'], freq: ['i','la'],
  cl: ['i','la'], des: ['i','la'], desv: ['i','la'],
  el: ['i','la'], es: ['strong','la'], etyml: ['i','la'],
  grec: ['span','el'], etymgr: ['span',''], gen: ['span',''],
  aut: ['span',''], autz: ['span',''], autp: ['span',''],
  pca: ['span',''], pc: ['span',''], oeuv: ['i',''], refch: ['span',''],
  refchp: ['span',''], comm: ['span',''],
  ital: ['i',''], gras: ['strong',''], up: ['sup',''],
  rub: ['strong',''], pp: ['strong',''], qq: ['strong',''], kkz: ['strong',''],
  romain: ['span',''], S: ['span','']
});

/** Read balanced arguments, including nested commands. Unrecognized bare
 * commands and incomplete arguments are preserved literally rather than lost.
 * Depth is bounded for malformed or untrusted locally imported dictionaries.
 */
export function parseGaffiotMarkup(value) {
  const source = String(value ?? '');
  let cursor = 0;
  const command = /\\([A-Za-z]+)(\*)?/y;
  function scan(nested, depth) {
    const tokens = [];
    let plain = '';
    function flush() {
      if (plain) tokens.push({ type: 'text', value: plain });
      plain = '';
    }
    while (cursor < source.length) {
      const char = source[cursor];
      if (nested && char === '}') {
        cursor++;
        flush();
        return { tokens, closed: true };
      }
      if (char === '\\') {
        const start = cursor;
        command.lastIndex = cursor;
        const match = command.exec(source);
        if (!match) {
          const escaped = source[cursor + 1];
          if (escaped === '\\') {
            flush();
            tokens.push({ type: 'break' });
            cursor += 2;
          } else if (escaped && '{}%$#&_ '.includes(escaped)) {
            plain += escaped === ' ' ? '\u00a0' : escaped;
            cursor += 2;
          } else {
            plain += char;
            cursor++;
          }
          continue;
        }
        const name = match[1];
        cursor += match[0].length;
        if (source[cursor] === '{') {
          if (depth >= 24) {
            plain += source.slice(start);
            cursor = source.length;
            break;
          }
          cursor++;
          const arg = scan(true, depth + 1);
          if (!arg.closed) {
            plain += source.slice(start, cursor);
            break;
          }
          flush();
          tokens.push({ type: 'command', name, children: arg.tokens });
        } else if (name === 'par' || name === 'break' || name === 'newline') {
          flush();
          tokens.push({ type: 'break' });
        } else if (name === 'F') {
          // Original editorial marker; retain the F without a TeX backslash.
          flush();
          tokens.push({ type: 'marker', value: 'F' });
        } else if (name === 'S') {
          plain += '§';
        } else if (['endtriplecolumns','vfill','eject','begintriplecolumns','douzerm'].includes(name)) {
          // Page layout and font-size switches have no textual content.
        } else if (name === 'quad' || name === 'qquad') {
          plain += '\u00a0';
        } else {
          plain += match[0];
        }
        continue;
      }
      if (char === '{' && nested) {
        if (depth >= 24) {
          plain += source.slice(cursor);
          cursor = source.length;
          break;
        }
        // Preserve literal nested groups without mistaking their close for
        // the end of the command argument.
        cursor++;
        const group = scan(true, depth + 1);
        flush();
        tokens.push({ type: 'text', value: '{' });
        tokens.push(...group.tokens);
        if (group.closed) tokens.push({ type: 'text', value: '}' });
        else break;
        continue;
      }
      if (char === '|' && source[cursor + 1] === '|') {
        flush();
        tokens.push({ type: 'separator' });
        cursor += 2;
        continue;
      }
      plain += char === '~' ? '\u00a0' : char;
      cursor++;
    }
    flush();
    return { tokens, closed: !nested };
  }
  return scan(false, 0).tokens;
}

/** Render safe DOM nodes. Unknown argument-bearing macros show their content
 * neutrally with the original command in the tooltip. No innerHTML is used. */
export function appendGaffiotMarkup(parent, value) {
  const doc = parent.ownerDocument;
  function line(container) {
    let previous = container.lastChild;
    while (previous?.nodeType === 3 && !previous.textContent.trim()) {
      const whitespace = previous;
      previous = whitespace.previousSibling;
      whitespace.remove();
    }
    if (previous && previous.nodeName !== 'BR') container.append(doc.createElement('br'));
  }
  function append(container, tokens) {
    for (const token of tokens) {
      if (token.type === 'text') {
        container.append(doc.createTextNode(token.value));
      } else if (token.type === 'break') {
        line(container);
      } else if (token.type === 'separator') {
        const separator = doc.createElement('span');
        separator.className = 'scrinium-gaffiot-separator';
        separator.textContent = ' ‖ ';
        container.append(separator);
      } else if (token.type === 'marker') {
        line(container);
        const marker = doc.createElement('span');
        marker.className = 'scrinium-gaffiot-marker';
        marker.title = 'Marca editorial del original';
        marker.textContent = token.value;
        container.append(marker);
      } else {
        const known = Object.hasOwn(gaffiotPresentation, token.name);
        const [tag, lang] = known ? gaffiotPresentation[token.name] : ['span',''];
        if (['rub','pp','qq','kkz'].includes(token.name)) line(container);
        const node = doc.createElement(tag);
        node.className = known ? 'scrinium-gaffiot-' + token.name : 'scrinium-gaffiot-editorial';
        if (lang) node.lang = lang;
        if (!known) node.title = 'Marca editorial: \\' + token.name;
        if (token.name === 'S') node.append(doc.createTextNode('§'));
        append(node, token.children);
        container.append(node);
      }
    }
  }
  append(parent, parseGaffiotMarkup(value));
}
