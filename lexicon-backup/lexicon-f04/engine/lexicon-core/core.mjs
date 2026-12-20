// The original dictionary is never rewritten. Ordinal, not ID, identifies a record.
export const SOURCE=Object.freeze({
  url:'https://raw.githubusercontent.com/Gaffiot/digital-gaffiot-json/f88dc7480d44e6f3713e46770ef2c473fee77694/gaffiot.json',
  bytes:26712708, sha:'3d83c5cb082d1d3ee64c32a939857f784461d336'
});
export function fold(value){
  return String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replaceAll('æ','ae').replaceAll('œ','oe').replaceAll('j','i').replaceAll('v','u')
    .trim().replace(/\s+/gu,' ');
}
export function key(value){
  return fold(String(value??'').trim().replace(/^\d+\s+/u,'').replace(/^[?*]+\s*/u,'')
    .replace(/\s*[!?*.,;:]+$/u,'').replace(/\d+$/u,''));
}
export function inspect(rows){
  if(!Array.isArray(rows)||!rows.length)throw Error('Formato del Gaffiot no reconocido.');
  for(const row of rows){
    if(!row||!Number.isInteger(row.id)||typeof row.latin_raw!=='string'||typeof row.latin!=='string'||typeof row.french!=='string')
      throw Error('Registro del Gaffiot inválido.');
  }
  return rows.length;
}
export async function gitHash(bytes){
  const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\0');
  const data=new Uint8Array(prefix.length+bytes.byteLength);
  data.set(prefix);data.set(new Uint8Array(bytes),prefix.length);
  const digest=await crypto.subtle.digest('SHA-1',data);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export function* prefixKeys(keys,prefix){
  if(!prefix)return;
  let lo=0,hi=keys.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(keys[mid]<prefix)lo=mid+1;else hi=mid;}
  for(let i=lo;i<keys.length&&keys[i].startsWith(prefix);i++)yield keys[i];
}
export function buildIndex(rows){
  inspect(rows);
  const exact=new Map();
  for(let i=0;i<rows.length;i++){
    const k=key(rows[i].latin_raw);if(!k)continue;
    if(!exact.has(k))exact.set(k,[]);
    exact.get(k).push(i);
  }
  const keys=[...exact.keys()].sort();
  const describe=(ordinal,kind,readings=[])=>({ordinal,head:rows[ordinal].latin_raw,kind,readings});
  function search(query,candidates=[],limit=70,{exactOnly=false}={}){
    const q=key(query), hits=new Map(),unmatched=[];
    if(!q)return {hits:[],unmatched:[],exactCount:0,truncated:false};
    const requestedNumber=exactOnly?String(query).trim().match(/^(\d+)\s+(?=\p{L})/u)?.[1]:null;
    for(const i of exact.get(q)??[]){
      if(requestedNumber&&rows[i].latin_raw.trim().match(/^(\d+)\s+/u)?.[1]!==requestedNumber)continue;
      hits.set(i,describe(i,'lema'));
    }
    for(const candidate of exactOnly?[]:candidates){
      if(typeof candidate?.lemma!=='string')continue;
      const lemma=key(candidate.lemma.split(/[,;(]/u)[0]);
      const ids=exact.get(lemma)??[];
      if(!ids.length)unmatched.push(candidate);
      for(const i of ids){
        if(!hits.has(i))hits.set(i,describe(i,'forma'));
        hits.get(i).readings.push(candidate);
      }
    }
    const exactCount=hits.size;
    let truncated=false;
    if(!exactCount&&!exactOnly){
      // Binary search first matching prefix, without scanning the whole lexicon.
      outer:for(const prefix of prefixKeys(keys,q)){
        for(const i of exact.get(prefix)){
          if(hits.size>=limit){truncated=true;break outer;}
          hits.set(i,describe(i,'prefijo'));
        }
      }
    }
    return {hits:[...hits.values()],unmatched,exactCount,truncated};
  }
  function suggest(queries,limit){
    const hits=new Map();
    for(const query of queries){
      const number=query.trim().match(/^(\d+)\s+(?=\p{L})/u)?.[1];
      for(const match of prefixKeys(keys,key(query)))for(const ordinal of exact.get(match)){
        const head=rows[ordinal].latin_raw;
        if(number&&head.trim().match(/^(\d+)\s+/u)?.[1]!==number)continue;
        hits.set(ordinal,{ordinal,head});
        if(hits.size>=limit)return [...hits.values()];
      }
    }
    return [...hits.values()];
  }
  return {search,suggest,entry(ordinal){if(!Number.isInteger(ordinal)||ordinal<0||ordinal>=rows.length)throw Error('Entrada no válida.');return rows[ordinal];}};
}
// Parser from the user's Scrinium project, same pinned source as morphology.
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

const levels=Object.freeze({rub:1,pp:2,qq:3,kkz:4});
export function makeSections(tokens){
  const root={tokens:[],children:[]}, stack=[root];
  for(const token of tokens){
    const level=token.type==='command'&&Object.hasOwn(levels,token.name)?levels[token.name]:0;
    if(level){
      while(stack.length>1&&stack.at(-1).level>=level)stack.pop();
      const section={level,heading:token,tokens:[],children:[]};
      stack.at(-1).children.push(section);stack.push(section);
    }else stack.at(-1).tokens.push(token);
  }
  return root;
}
export function flattenSections(section){
  return [...(section.heading?[section.heading]:[]),...section.tokens,...section.children.flatMap(flattenSections)];
}
export function plain(tokens){
  return tokens.map(t=>t.type==='text'?t.value:t.type==='command'?plain(t.children):t.type==='marker'?t.value:t.type==='separator'?' ‖ ':'\n').join('');
}

// Only explicit top-level editorial boundaries are split; no translations are inferred.
export function splitEditorialBlocks(tokens){
  const blocks=[{boundary:null,tokens:[]}];
  for(const token of tokens){
    if(token.type==='separator'||token.type==='break')blocks.push({boundary:token,tokens:[]});
    else blocks.at(-1).tokens.push(token);
  }
  return blocks;
}

// \cl explicitly marks a classical quotation. Separate a French continuation only
// after a numbered reference ending in a comma and at an unambiguous token boundary.
const citationRefs=new Set(['aut','autz','autp','oeuv','refch','refchp','pc','pca']);
const isRef=t=>t?.type==='command'&&citationRefs.has(t.name);
const isQuote=t=>t?.type==='command'&&t.name==='cl';
const isSpace=t=>t?.type==='text'&&!t.value.trim();
const isBoundary=t=>!t||isQuote(t)||t.type==='separator'||t.type==='break';
const hasFrenchContinuation=t=>{
  if(t?.type!=='text'||!/^\s+/u.test(t.value))return false;
  const s=t.value.trim();
  return /^[\p{L}«“"('’]/u.test(s)&&!/(?:^|[\s,;])(?:cf|v|comp|voy|etc|souv)\./iu.test(s)
    && !/[,:]\s*$/u.test(s);
};
export function splitCitations(tokens){
  const runs=[];
  let inline=[];
  const flush=()=>{if(inline.length){runs.push({kind:'inline',tokens:inline});inline=[];}};
  for(let i=0;i<tokens.length;){
    const t=tokens[i];
    if(!isQuote(t)){inline.push(t);i++;continue;}
    let end=i+1,lastRef=null;
    while(end<tokens.length){
      let j=end;
      while(isSpace(tokens[j]))j++;
      if(!isRef(tokens[j]))break;
      lastRef=tokens[j];end=j+1;
    }
    const next=tokens[end];
    const hasGloss=lastRef&&['refch','refchp'].includes(lastRef.name)&&plain(lastRef.children).trimEnd().endsWith(',')
      &&hasFrenchContinuation(next)&&isBoundary(tokens[end+1]);
    const noGloss=lastRef&&(isBoundary(next)||(isSpace(next)&&isBoundary(tokens[end+1])));
    if(!hasGloss&&!noGloss){inline.push(t);i++;continue;}
    flush();
    const stop=hasGloss?end+1:end;
    runs.push({kind:'citation',tokens:tokens.slice(i,stop),quote:[t],refs:tokens.slice(i+1,end),gloss:hasGloss?[next]:[]});
    i=stop;
  }
  flush();return runs;
}

// External lookup in the historical edition, not a page number in the 2016 PDF.
export function scan1934Url(head){
  const q=String(head??'').normalize('NFD').replace(/\p{M}/gu,'')
    .replaceAll('æ','ae').replaceAll('Æ','Ae').replaceAll('œ','oe').replaceAll('Œ','Oe')
    .replace(/^\s*\d+\s+/u,'').replace(/^[?*\s]+/u,'').replace(/[\s!?*.,;:]+$/u,'');
  if(!q||!/\p{L}/u.test(q))return null;
  const url=new URL('https://www.lexilogos.com/document/gaffiot.htm');
  url.searchParams.set('q',q);return url.href;
}

// Only links from the explicit \latv cross-reference macro. A final homograph
// number is moved to the dictionary's leading-number syntax; complex references stay literal.
export function crossReferenceTarget(token){
  if(token?.type!=='command'||token.name!=='latv'||token.children.some(t=>t.type!=='text'))return null;
  const target=plain(token.children).trim().replace(/[,.:;]\s*$/u,'').trim();
  const numbered=target.match(/^(\p{L}[\p{L}\p{M}]*)\s+([1-9]\d*)$/u);
  if(numbered)return numbered[2]+' '+numbered[1];
  return /^\p{L}[\p{L}\p{M}]*$/u.test(target)?target:null;
}

// Presentation is separated from the source markup. Unknown macros retain their children.
const latinCommands=new Set(['lat','latv','latc','latpf','latdim','latp','latpl','latgen','freq','cl','des','desv','el','es','etyml']);
const greekCommands=new Set(['grec','etymgr']);
const referenceCommands=new Set(['aut','autz','autp','pca','pc','oeuv','refch','refchp','comm','refgaf']);
const boldCommands=new Set(['gras','rub','pp','qq','kkz','es']);
export function tokenPresentation(name){
  const latin=latinCommands.has(name),greek=greekCommands.has(name),reference=referenceCommands.has(name);
  const classes=[];
  if(latin)classes.push('example');
  if(greek)classes.push('greek');
  if(reference)classes.push('reference');
  if(name==='gen'||name==='romain'||greek)classes.push('roman');
  if(name==='overline')classes.push('overline');
  return {tag:name==='up'?'sup':boldCommands.has(name)?'strong':(latin||['ital','italp','oeuv'].includes(name))?'i':'span',lang:latin?'la':greek?'el':null,className:classes.join(' ')};
}
