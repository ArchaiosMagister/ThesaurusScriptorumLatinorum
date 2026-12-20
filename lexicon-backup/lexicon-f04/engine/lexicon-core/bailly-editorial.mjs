// Bailly 4.8 StarDict editorial evidence. Raw fields remain the authority.
import {greekLookupKeys} from './lexicon-normalizers.mjs';
import {prefixKeys} from './core.mjs';
const SUP='⁰¹²³⁴⁵⁶⁷⁸⁹';
export function splitBaillyHead(value){
  const raw=String(value??'');
  const m=raw.match(/\s+([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/u);
  return {raw,base:m?raw.slice(0,m.index):raw,number:m?[...m[1]].map(c=>SUP.indexOf(c)).join(''):null};
}
export function buildBaillyLookup(entries,synonyms=[]){
  const maps={exact:new Map(),caseKey:new Map(),typographic:new Map(),relaxed:new Map(),editorial:new Map()};
  const byOrdinal=new Map();
  function add(head,ordinal){
    const h=splitBaillyHead(head);
    for(const text of new Set([h.raw,h.base])){
      for(const [kind,key] of Object.entries(greekLookupKeys(text))){
        if(!key)continue;
        if(!maps[kind].has(key))maps[kind].set(key,new Set());
        maps[kind].get(key).add(ordinal);
      }
    }
  }
  for(const entry of entries){
    if(!Number.isInteger(entry.ordinal)||byOrdinal.has(entry.ordinal)||typeof entry.head!=='string')throw Error('Invalid Bailly ordinal');
    byOrdinal.set(entry.ordinal,entry);add(entry.head,entry.ordinal);
  }
  for(const alias of synonyms){
    if(!byOrdinal.has(alias.ordinal)||typeof alias.head!=='string')throw Error('Invalid Bailly alias');
    add(alias.head,alias.ordinal);
  }
  let suggestionKeys;
  function search(query){
    const q=String(query??'').trim().replace(/\s+([0-9]+)$/u,(_,n)=>' '+[...n].map(c=>SUP[Number(c)]).join(''));
    for(const [kind,key] of Object.entries(greekLookupKeys(q))){
      const matches=maps[kind].get(key);
      if(matches?.size)return {kind,entries:[...matches].sort((a,b)=>a-b).map(n=>byOrdinal.get(n))};
    }
    return {kind:'none',entries:[]};
  }
  function suggest(queries,limit){
    const hits=new Map();
    const add=entry=>hits.set(entry.ordinal,{ordinal:entry.ordinal,head:entry.head});
    for(const query of queries)for(const entry of search(query).entries){
      add(entry);if(hits.size>=limit)return [...hits.values()];
    }
    suggestionKeys??=[...maps.editorial.keys()].sort();
    for(const query of queries){
      const parsed=splitBaillyHead(query.replace(/\s+([0-9]+)$/u,(_,n)=>' '+[...n].map(c=>SUP[Number(c)]).join('')));
      for(const match of prefixKeys(suggestionKeys,greekLookupKeys(parsed.base).editorial))for(const ordinal of maps.editorial.get(match)){
        const entry=byOrdinal.get(ordinal);
        if(parsed.number!==null&&splitBaillyHead(entry.head).number!==parsed.number)continue;
        add(entry);if(hits.size>=limit)return [...hits.values()];
      }
    }
    return [...hits.values()];
  }
  return {search,suggest};
}
const headerRoles=new Map([['<b style="color:red">','nominal-header'],['<font color="purple">','quantity'],['<font color="darkgreen">','inflection']]);
function readHeaderBlock(raw,start){
  const opener=[...headerRoles.keys()].find(tag=>raw.startsWith(tag,start));
  if(!opener)return null;
  const tag=opener.startsWith('<b ')?'b':'font';
  const scanner=new RegExp('</?'+tag+'\\b[^>]*>','gi');
  scanner.lastIndex=start+opener.length;
  let depth=1,m;
  while((m=scanner.exec(raw))){
    depth+=m[0][1]==='/'?-1:1;
    if(!depth)return {role:headerRoles.get(opener),start,end:scanner.lastIndex,contentStart:start+opener.length,contentEnd:m.index};
  }
  return null;
}
function headerBlocks(raw){
  const out=[];let cursor=0;
  while(cursor<raw.length){
    const sep=raw.slice(cursor).match(/^[\s,:;]*/u)[0];
    const next=cursor+sep.length;
    const block=readHeaderBlock(raw,next);
    if(!block)break;
    out.push(block);cursor=block.end;
  }
  return out;
}
const clean=s=>String(s).replace(/\s+/gu,' ').trim();
function plainHeader(s){return clean(s.replace(/<[^>]*>/gu,'').replace(/&#8209;/gu,'‑').replace(/&nbsp;/gu,' '));}
const ARTICLES=new Map([['ὁ','m.sg'],['ἡ','f.sg'],['τό','n.sg'],['τὸ','n.sg'],['οἱ','m.pl'],['αἱ','f.pl'],['τά','n.pl'],['τὰ','n.pl']]);
function nominalEvidence(raw,block,head){
  const text=plainHeader(raw.slice(block.contentStart,block.contentEnd));
  const m=text.match(/^(.*?)\s*\(([^()]*)\)\s*$/u);
  if(!m)return {text,articles:[],genitiveNotation:null,kind:'header-other',span:[block.start,block.end]};
  const articles=m[2].split(/\s*,\s*/u).map(s=>s.normalize('NFC'));
  if(!articles.length||!articles.every(s=>ARTICLES.has(s)))return {text,articles:[],genitiveNotation:null,kind:'header-other',span:[block.start,block.end]};
  const prefix=clean(m[1]);
  const comparable=s=>clean(s).replace(/[··]/gu,'').normalize('NFC');
  const parts=prefix.split(/\s*,\s*/u);
  // A repeated headword (including editorial compound dots) is not a genitive.
  const genitive=comparable(parts[0])===comparable(head)?parts.slice(1).join(', '):prefix;
  // Source notation may be an abbreviated ending, never a generated full form.
  const notation=/^[‑-]?[\p{Script=Greek}\p{M}]+(?:\s*,\s*[‑-]?[\p{Script=Greek}\p{M}]+)*$/u.test(genitive)?genitive:null;
  return {text,articles,genderNumber:articles.map(a=>ARTICLES.get(a)),genitiveNotation:notation,kind:notation?'nominal-evidence':'article-evidence',span:[block.start,block.end]};
}
const TENSES=new Map([['f.','future'],['fut.','future'],['ao.','aorist'],['ao.1','aorist'],['ao.2','aorist'],['pf.','perfect'],['pf.2','perfect'],['impf.','imperfect'],['pl.q.pf.','pluperfect']]);
const VOICES=new Map([['pass.','passive'],['moy.','middle'],['act.','active']]);
function classifyLabel(label,voice){
  if(VOICES.has(label))return {voice:VOICES.get(label),tense:null,variant:null};
  const words=label.split(' ');
  let tenseLabel=label;
  if(words.length===2&&VOICES.has(words[0])){voice=VOICES.get(words[0]);tenseLabel=words[1];}
  else if(words.length===2&&VOICES.has(words[1])){voice=VOICES.get(words[1]);tenseLabel=words[0];}
  if(!TENSES.has(tenseLabel))return null;
  return {voice,tense:TENSES.get(tenseLabel),variant:tenseLabel.match(/[12]$/u)?.[0]??null};
}
function directForms(segment,offset){
  // Quantity spans may follow a fully written form; never expand shortened forms.
  const masked=segment.replace(/<font color="purple">[^<]*<\/font>/gu,s=>' '.repeat(s.length));
  if(!/^\s*\(?\s*[\p{Script=Greek}\p{M}]+(?:\s*,\s*[\p{Script=Greek}\p{M}]+)*[\s,;:.)]*$/u.test(masked))return [];
  return [...masked.matchAll(/[\p{Script=Greek}\p{M}]+/gu)].map(m=>({value:segment.slice(m.index,m.index+m[0].length),start:offset+m.index,end:offset+m.index+m[0].length}));
}
function verbalEvidence(raw,block){
  const text=raw.slice(block.contentStart,block.contentEnd);
  const markers=[...text.matchAll(/<i>([^<]+)<\/i>/gu)];
  const labels=[],forms=[];let voice=null,last=null,recognized=0;
  for(let i=0;i<markers.length;i++){
    const m=markers[i],label=clean(m[1]).replace(/^\(+/u,'').replace(/\)+$/u,'');
    const start=block.contentStart+m.index+m[0].length;
    const end=block.contentStart+(markers[i+1]?.index??text.length);
    const source=raw.slice(start,end);
    let classification=classifyLabel(label,voice);
    let alternative=false;
    if((label==='ou'||label==='et')&&last){classification=last;alternative=true;}
    if(classification){
      voice=classification.voice;
      if(classification.tense){
        recognized++;
        const found=directForms(source,start);
        for(const f of found)forms.push({...f,tense:classification.tense,voice:classification.voice,variant:classification.variant,label,alternative});
        labels.push({label,tense:classification.tense,voice:classification.voice,variant:classification.variant,span:[start,end],direct:found.length,abbreviated:/&#8209;|‑|^\s*-/u.test(source)});
        last=found.length?classification:null;
      }else last=null;
    }else{
      // An unknown editorial qualifier invalidates the previous tense/voice context.
      // The exact label and its source interval remain available for manual review.
      labels.push({label,tense:null,voice:null,variant:null,span:[start,end],direct:0,abbreviated:false});
      last=null;voice=null;
    }
  }
  return {span:[block.start,block.end],recognized,labels,forms};
}
function sectionEvidence(raw){
  const sections=[];
  for(const m of raw.matchAll(/<b( style="color:white; background-color: black;")?>([^<>]{1,30})<\/b>/gu)){
    const label=m[2].trim();let level=null;
    if(m[1]&&/^[A-Z]$/u.test(label))level=1;
    else if(!m[1]&&/^\s/u.test(m[2])&&/[\s>]$/u.test(raw.slice(0,m.index))){
      if(/^[IVXLCDM]+$/u.test(label))level=2;
      else if(/^\d+$/u.test(label))level=3;
    }
    if(level)sections.push({level,label,start:m.index,end:m.index+m[0].length});
  }
  return sections;
}
function bibliographyKey(s){return String(s).normalize('NFC').toLowerCase().replace(/\.$/u,'');}
export function buildBibliographyIndex(entries){
  const index=new Map();
  for(const e of entries){
    const key=bibliographyKey(e.head);if(!index.has(key))index.set(key,[]);index.get(key).push(e.ordinal);
  }
  return index;
}
function citationEvidence(raw,bibliography){
  const out=[];
  for(const m of raw.matchAll(/(?<![\p{L}\p{M}])([\p{Lu}][\p{Lu}\p{M}.‑-]{0,20}\.)\s*<i>([^<]{1,140})<\/i>/gu)){
    if(!/^(?:[\p{L}][\p{L}.Ææ'’ -]{0,28}\s+)?\d/u.test(m[2].trim()))continue;
    const matches=bibliography?.get(bibliographyKey(m[1]))??[];
    out.push({author:m[1],reference:m[2],start:m.index,end:m.index+m[0].length,bibliographyOrdinals:[...matches]});
  }
  return out;
}
export function parseBaillyArticle(entry,{bibliography}={}){
  const raw=entry?.fields?.[0]?.text;
  if(entry?.fields?.[0]?.type!=='h'||typeof raw!=='string')throw Error('Expected Bailly HTML article');
  const headers=headerBlocks(raw);
  const nominal=headers.filter(b=>b.role==='nominal-header').map(b=>nominalEvidence(raw,b,splitBaillyHead(entry.head).base));
  const inflection=headers.filter(b=>b.role==='inflection').map(b=>verbalEvidence(raw,b));
  const forms=inflection.flatMap(b=>b.forms);
  return {ordinal:entry.ordinal,head:splitBaillyHead(entry.head),headers,nominal,inflection,forms,sections:sectionEvidence(raw),citations:citationEvidence(raw,bibliography),
    display:{sourceHead:splitBaillyHead(entry.head).base,expandedEvidence:forms}};
}
