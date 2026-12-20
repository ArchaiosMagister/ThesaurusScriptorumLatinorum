import {SOURCE,parseGaffiotMarkup,plain,makeSections,splitEditorialBlocks,splitCitations} from './core.mjs';
import {candidateFrenchText} from './translation.mjs';

export const LIBRARY_KEY='magistergaffiot:library:'+SOURCE.sha;
const clean=s=>String(s??'').replace(/\s+/gu,' ').trim();
const trimPunctuation=s=>clean(s).replace(/[,;:]+\s*$/u,'').trim();
// Preserve actual editorial ligatures. Never replace unmarked ae/oe globally:
// in poēta, aër, coëmo etc. they are not necessarily diphthongs.
export function stripQuantity(s){
  return String(s??'').normalize('NFD').replace(/([aAeEiIoOuUyYæÆœŒ])[\u0304\u0306]+/gu,'$1').normalize('NFC');
}
export function normalizedHead(row,quantity=true){
  const text=clean(plain(parseGaffiotMarkup(row.latin)));
  return quantity?text:stripQuantity(text);
}
export function leadingGrammar(row){
  const tokens=parseGaffiotMarkup(row.french),des=[],genders=[],desConnectors=[];
  let i=0,connector=', ',previousName=null;
  // Only consecutive marked inflection/gender tokens, before etymologies,
  // alternative lemmata and definitions. Never borrow another lemma's ending.
  while(i<tokens.length){
    const t=tokens[i];
    if(t.type==='text'&&/^[\s,;]*$/u.test(t.value)){i++;continue;}
    if(t.type==='text'&&/^\s*(et|ou)\s*$/u.test(t.value)&&previousName==='des'&&tokens[i+1]?.type==='command'&&tokens[i+1].name==='des'){
      connector=' '+t.value.trim()+' ';i++;continue;
    }
    if(t.type==='command'&&['des','gen'].includes(t.name)){
      const value=trimPunctuation(plain(t.children));
      if(value){
        if(t.name==='des'){des.push(value);desConnectors.push(connector);connector=', ';}
        else genders.push(value);
      }
      previousName=t.name;i++;continue;
    }
    break;
  }
  return {des,genders,desConnectors};
}
function stripNumber(s){return clean(s).replace(/^\d+\s+/u,'');}
function verbForm(row,des){
  const head=stripNumber(stripQuantity(trimPunctuation(normalizedHead(row))));
  const raw=clean(row.latin_raw);
  const paradigm=des.map(v=>stripQuantity(v).replace(/\s*,\s*/gu,', ')).join(' | ');
  if(!/^[a-zæœ]+$/u.test(head))return null;
  // Exact source suffix triples, not an inferred perfect/supine.
  // The Gaffiot explicitly provides these endings and the infinitive.
  const patterns=[
    {ending:'o',suffix:'avi, atum, are',perfect:'avi',supine:'atum',conjugation:'1ª'},
    {ending:'eo',suffix:'ui, itum, ere',perfect:'ui',supine:'itum',conjugation:'2ª'},
    {ending:'io',suffix:'ivi, itum, ire',perfect:'ivi',supine:'itum',conjugation:'4ª'}
  ];
  for(const p of patterns){
    if(head.length>p.ending.length&&head.endsWith(p.ending)&&paradigm===p.suffix){
      // Distinguish long ēre from short ĕre before quantities are removed.
      if(p.conjugation==='2ª'&&!/ēre\s*$/u.test(des[0]))continue;
      if(p.conjugation==='4ª'&&!/īre\s*$/u.test(des[0]))continue;
      const stem=head.slice(0,-p.ending.length);
      return {latin:[head,stem+p.perfect,stem+p.supine].join(', '),meta:'('+p.conjugation+')',format:'teacher'};
    }
  }
  // Individually verified source signatures, including homograph number.
  const verified={
    '1 sum':{signature:'fui, esse',latin:'sum, fui –',meta:'(irr.)'},
    proficiscor:{signature:'fectus sum, i',latin:'proficiscor, profectus sum',meta:'(3ª)'},
    mitto:{signature:'misi, missum, ere',latin:'mitto, misi, missum',meta:'(3ª)'},
    audio:{signature:'ivi | ii, itum, ire',latin:'audio, audivi, auditum',meta:'(4ª)'},
    '1 capio':{signature:'cepi, captum, ere',latin:'capio, cepi, captum',meta:'(mx.)'},
    audeo:{signature:'ausus sum, audere',latin:'audeo, ausus sum',meta:'(2ª)'},
    possum:{signature:'potui, posse',latin:'possum, potui –',meta:'(irr.)'},
    timeo:{signature:'ui, ere',latin:'timeo, timui –',meta:'(2ª)'},
    fero:{signature:'tuli, latum, ferre',latin:'fero, tuli, latum',meta:'(irr.)'},
    fio:{signature:'factus sum, fieri',latin:'fio, factus sum',meta:'(irr.)'}
  };
  const entry=verified[raw];
  if(entry&&paradigm===entry.signature)return {latin:entry.latin,meta:entry.meta,format:'teacher'};
  return null;
}
// A bounded set of abbreviated nominal endings; preserve all other forms.
const nominalEndings=new Set(['æ','ae','i','ii','is','us','ei','es','orum','arum','uum','ium','um','onis','inis','oris','eris','atis','itis','utis','etis','idis','adis','icis','acis','gis','dis','tis']);
function nounForm(row,des,genders){
  if(des.length!==1||!genders.length||!genders.every(g=>/^[mfn]\.?$/u.test(g)))return null;
  const head=stripNumber(stripQuantity(trimPunctuation(normalizedHead(row))));
  const ending=stripQuantity(des[0]);
  if(!/^[\p{L}]+$/u.test(head)||head.length<=ending.length||!nominalEndings.has(ending.toLowerCase()))return null;
  return {latin:head+', –'+ending,meta:'('+genders.join(', ')+')',format:'teacher'};
}
export function makeEnunciation(row,{quantity=false,format='original'}={}){
  const {des,genders,desConnectors}=leadingGrammar(row);
  const head=trimPunctuation(normalizedHead(row,true));
  if(!head)throw Error('Enunciado vacío.');
  const latin=head+des.map((part,i)=>desConnectors[i]+part).join('');
  const original={latin:quantity?latin:stripQuantity(latin),meta:genders.length?'('+genders.join(', ')+')':'',format:'original'};
  const teacher=genders.length?nounForm(row,des,genders):verbForm(row,des);
  // Teacher paradigms are deliberately quantity-free. Do not invent marks.
  return {original,teacher,selected:format==='teacher'&&teacher?teacher:original,fallback:format==='teacher'&&!teacher};
}
export function lexicalUnits(text){
  return (stripNumber(text).match(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu)??[]).length;
}
function quoteMeaning(meaning,units){
  const s=clean(meaning);
  if(!s)return '';
  return units>1?'"'+s+'"':"'"+s+"'";
}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export function copyPayload(form,{meaning='',units=1,reference='',language='fr'}={}){
  if(!form||!clean(form.latin))throw Error('No hay enunciado.');
  const latin=clean(form.latin),meta=clean(form.meta),quoted=quoteMeaning(meaning,units),ref=clean(reference);
  const text=latin+(meta?' '+meta:'')+(quoted?': '+quoted:'')+(ref?' — '+ref:'');
  const meaningLang=['fr','es','ca','en'].includes(language)?' lang="'+language+'"':'';
  const html='<span lang="la" style="font-style:italic"><i>'+esc(latin)+'</i></span>'+
    (meta?' <span style="font-style:normal">'+esc(meta)+'</span>':'')+
    (quoted?': <span'+meaningLang+' style="font-style:normal">'+esc(quoted)+'</span>':'')+
    (ref?' — <span style="font-style:normal">'+esc(ref)+'</span>':'');
  return {text,html,parts:{latin,meta,quoted,reference:ref,language}};
}
function meaningCandidate(value){
  let s=clean(value).replace(/^[,;:]+\s*/u,'').replace(/^(?:(?:tr|intr|abs|fig|subst|adj|adv|interj|indécl|ind|prép|conj|pron|loc|plur|sing)\.\s*[,;]?\s*)+/iu,'').replace(/\s*[,;:]+\s*$/u,'');
  // Avoid isolated etymological notes and grammar fragments at the head.
  if(/^\s*\((?:rac|inch|cf|de|c)\b/iu.test(s)||/^\s*[\])]/u.test(s))return null;
  s=s.replace(/\s*[\[(]\s*$/u,'').trim();
  return candidateFrenchText(s);
}
export function meaningCandidates(row){
  const root=makeSections(parseGaffiotMarkup(row.french)),out=[],seen=new Set();
  function add(text,kind,path){
    const value=meaningCandidate(text);
    if(!value||out.length>=500)return;
    const label=path.join(' · '),id=kind+'\0'+label+'\0'+value;
    if(seen.has(id))return;seen.add(id);
    out.push({text:value,kind,label});
  }
  function visit(section,path){
    const own=section.heading?[...path,clean(plain(section.heading.children))]:path;
    for(const block of splitEditorialBlocks(section.tokens)){
      for(const run of splitCitations(block.tokens)){
        if(run.kind==='citation'){
          if(run.gloss.length)add(plain(run.gloss),'gloss',own);
          continue;
        }
        // Only unmarked top-level text. Never send explicit Latin or Greek
        // terms or reference commands into automatic French meaning extraction.
        for(const token of run.tokens)if(token.type==='text')add(token.value,'definition',own);
      }
    }
    for(const child of section.children)visit(child,own);
  }
  visit(root,[]);
  return out;
}
export function citationReference(head,index,ordinal,recordCount){
  const name=trimPunctuation(stripQuantity(head));
  const evidence=index?.pages?.length===recordCount&&Number.isInteger(ordinal)?index.evidence?.[ordinal]:null;
  const page=index?.pages?.length===recordCount&&Number.isInteger(ordinal)?index.pages[ordinal]:null;
  const base='Gaffiot, Dictionnaire latin-français, éd. Komarov (2016), s. v. '+name;
  if(!Number.isInteger(page))return base;
  return base+', p. PDF '+page+(evidence==='estimated'?' (aprox.)':' (coincidencia textual automática)');
}
const validOrdinal=n=>Number.isInteger(n)&&n>=0&&n<72163;
export function validateLibrary(value){
  function list(input,limit){
    const result=[],seen=new Set();
    if(!Array.isArray(input))return result;
    for(const item of input){
      if(!validOrdinal(item?.ordinal)||seen.has(item.ordinal)||typeof item.head!=='string'||!item.head.trim()||item.head.length>250)continue;
      result.push({ordinal:item.ordinal,head:item.head});seen.add(item.ordinal);
      if(result.length>=limit)break;
    }
    return result;
  }
  return {favorites:list(value?.favorites,500),recent:list(value?.recent,100)};
}
export function rememberEntry(library,item){
  return validateLibrary({...library,recent:[item,...(library.recent??[])]});
}
export function toggleFavorite(library,item){
  const favorites=library.favorites??[],exists=favorites.some(x=>x.ordinal===item.ordinal);
  return validateLibrary({...library,favorites:exists?favorites.filter(x=>x.ordinal!==item.ordinal):[item,...favorites]});
}
export function searchFold(value){
  return String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('æ','ae').replaceAll('œ','oe');
}
// Exact offset mapping for ligatures and combining marks, so highlighting
// never rewrites the source text or cuts an accented grapheme in half.
export function matchSpans(text,query){
  const needle=searchFold(query).trim();if(!needle)return [];
  let folded='',offset=0;const start=[],end=[];
  for(const m of String(text).matchAll(/\P{M}\p{M}*|\p{M}+/gu)){
    const part=m[0],normal=searchFold(part);
    for(let i=0;i<normal.length;i++){start.push(offset);end.push(offset+part.length);}
    folded+=normal;offset+=part.length;
  }
  const spans=[];let cursor=0;
  while(cursor<folded.length){
    const i=folded.indexOf(needle,cursor);if(i<0)break;
    const a=start[i],b=end[i+needle.length-1];
    if(a!==undefined&&b!==undefined&&(!spans.length||a>=spans.at(-1)[1]))spans.push([a,b]);
    cursor=i+needle.length;
  }
  return spans;
}
