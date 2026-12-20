// Experimental reusable lexical evidence normalizers. No app integration; never rewrite source.
function clean(value){return String(value??'').replace(/\s+/gu,' ').trim()}

function unquantified(value){return String(value??'').normalize('NFD').replace(/([aAeEiIoOuUyYæÆœŒ])[\u0304\u0306]+/gu,'$1').normalize('NFC')}

function latinHead(head){return clean(unquantified(head)).replace(/^\d+\s+/u,'').replace(/[,;:]+\s*$/u,'')}

function latinConjugation(head,infinitive){
  if(/(?:esse|posse|ferre|fier[iī])$/u.test(infinitive)&&/o$|um$/u.test(head))return 'irr.';
  if(/or$/u.test(head)){
    if(/ār[iī]$/u.test(infinitive))return '1ª';
    if(/ēr[iī]$/u.test(infinitive)&&/eor$/u.test(head))return '2ª';
    if(/īr[iī]$/u.test(infinitive)&&/ior$/u.test(head))return '4ª';
    if(infinitive==='ī')return /ior$/u.test(head)?'mx.':'3ª';
    return null;
  }
  if(!/o$/u.test(head))return null;
  if(/āre$/u.test(infinitive))return '1ª';
  if(/ēre$/u.test(infinitive)&&/eo$/u.test(head))return '2ª';
  if(/ĕre$/u.test(infinitive))return /io$/u.test(head)?'mx.':'3ª';
  if(/īre$/u.test(infinitive)&&/io$/u.test(head))return '4ª';
  return null;
}

function normalizeLatinEvidence({rawHead,head,des=[],genders=[],desConnectors=[]}){
  const lemma=latinHead(head);
  const number=clean(rawHead).match(/^(\d+)\s+/u)?.[1]??null;
  const grammar=des.map((value,i)=>({value,connector:desConnectors[i]??(i?', ':'')}));
  const result={language:'la',rawHead,sourceHead:head,lemma,homograph:number,grammar,genders:[...genders],category:'unclassified',conjugation:null,
    genitiveEvidence:[],forms:{present:[],perfect:[],supine:[]},status:'unresolved',teacherCandidates:[]};
  if(genders.length){
    result.category='nominal';
    // The source supplies grammar, not necessarily a fully written genitive.
    result.genitiveEvidence=grammar.map(g=>({...g,notation:'source-unexpanded'}));
    result.status=grammar.length?'nominal-evidence':'gender-only';
    return result;
  }
  const groups=des.map(g=>clean(g).split(/\s*,\s*/u).map(s=>s.trim()).filter(Boolean));
  const parts=groups.at(-1)??[];
  const inf=parts.at(-1)??'';
  // This is a conservative classification from an explicit marked infinitive.
  const possibleInf=/^(?:[\p{L}\p{M}]+)?(?:[āēĕī]re|[āēī]r[iī]|ī|esse|posse|ferre|fier[iī])$/u.test(inf);
  if(!possibleInf||!/(?:o|or|sum)$/u.test(lemma))return result;
  result.category='verb-evidence';
  result.infinitiveEvidence=inf;
  result.conjugation=latinConjugation(lemma,inf);
  result.forms.present=[lemma];
  result.status='verb-unresolved';
  if(!result.conjugation||!/^[a-zæœ]+$/u.test(lemma))return result;
  // Only tightly bounded, source-explicit suffix signatures. All other
  // paradigms remain unresolved, including compounds with stem changes.
  const rules={
    '1ª':{ending:'o',inf:'āre',perfect:['avi'],supine:'atum'},
    '2ª':{ending:'eo',inf:'ēre',perfect:['ui'],supine:'itum'},
    '4ª':{ending:'io',inf:'īre',perfect:['ivi','ii'],supine:'itum'}
  };
  const rule=rules[result.conjugation];
  if(!rule||inf!==rule.inf||!lemma.endsWith(rule.ending)||lemma.length<=rule.ending.length)return result;
  const stem=lemma.slice(0,-rule.ending.length);
  const final=parts.map(unquantified);
  let alternatives=[],supine=null;
  if(groups.length===1){
    if(final.length===3&&rule.perfect.includes(final[0])&&final[1]===rule.supine){
      alternatives=[final[0]];supine=final[1];
    }else if(final.length===2&&rule.perfect.includes(final[0])){
      alternatives=[final[0]];
    }
  }else if(groups.length===2&&groups[0].length===1&&/^\s*(et|ou)\s*$/u.test(desConnectors[1]??'')&&
    rule.perfect.includes(unquantified(groups[0][0]))&&rule.perfect.includes(final[0])&&final[1]===rule.supine&&final.length===3){
    alternatives=[unquantified(groups[0][0]),final[0]];
    supine=final[1];
  }
  if(!alternatives.length)return result;
  result.forms.perfect=[...new Set(alternatives.map(p=>stem+p))];
  if(supine)result.forms.supine=[stem+supine];
  result.status=supine?'verb-complete':'verb-partial';
  // A missing source part is not an attested absence. No dash is supplied.
  if(supine)result.teacherCandidates=result.forms.perfect.map(perfect=>({
    latin:[lemma,perfect,stem+supine].join(', '),meta:'('+result.conjugation+')'
  }));
  return result;
}

function greekLookupKeys(head){
  const exact=String(head??'').normalize('NFC').trim();
  const caseKey=exact.toLowerCase().normalize('NFC');
  const relaxed=caseKey.normalize('NFD').replace(/[\u0300\u0301\u0342\u0313\u0314]/gu,'').replaceAll('ς','σ').normalize('NFC');
  const typographic=caseKey.replaceAll('ϐ','β').replaceAll('ϲ','σ').replaceAll('ς','σ');
  const editorial=typographic.normalize('NFD').replace(/[\u0300\u0301\u0304\u0306\u0342\u0313\u0314]/gu,'').normalize('NFC');
  return {exact,caseKey,typographic,relaxed,editorial};
}

function buildGreekLookup(entries,synonyms=[]){
  const maps={exact:new Map(),caseKey:new Map(),typographic:new Map(),relaxed:new Map(),editorial:new Map()};
  const byOrdinal=new Map();
  function add(head,ordinal){
    const keys=greekLookupKeys(head);
    for(const [kind,key] of Object.entries(keys)){
      if(!key)continue;
      if(!maps[kind].has(key))maps[kind].set(key,new Set());
      maps[kind].get(key).add(ordinal);
    }
  }
  for(const entry of entries){
    if(!Number.isInteger(entry.ordinal)||byOrdinal.has(entry.ordinal)||typeof entry.head!=='string')throw Error('Invalid Greek entry identity');
    byOrdinal.set(entry.ordinal,entry);add(entry.head,entry.ordinal);
  }
  for(const alias of synonyms){
    if(!byOrdinal.has(alias.ordinal)||typeof alias.head!=='string')throw Error('Invalid Greek synonym target');
    add(alias.head,alias.ordinal);
  }
  return {search(query){
    const keys=greekLookupKeys(query);
    for(const kind of ['exact','caseKey','typographic','relaxed','editorial']){
      const matches=maps[kind].get(keys[kind]);
      if(matches?.size)return {kind,entries:[...matches].sort((a,b)=>a-b).map(n=>byOrdinal.get(n))};
    }
    return {kind:'none',entries:[]};
  }};
}

function normalizeGreekEvidence(entry,evidence=[]){
  if(typeof entry?.head!=='string'||!Number.isInteger(entry.ordinal)||!Array.isArray(entry.fields))throw Error('Invalid StarDict entry');
  const parts=['present','future','aorist','perfectActive','perfectMiddlePassive','aoristPassive'];
  const allowed=new Set(['pos','gender','genitive',...parts]);
  const result={language:'grc',ordinal:entry.ordinal,sourceHead:entry.head,lookup:greekLookupKeys(entry.head),evidence:[],pos:[],genders:[],genitives:[],
    forms:Object.fromEntries(parts.map(k=>[k,[]])),status:'unreviewed',display:{present:[entry.head],presentIsSourceHead:true,expanded:[]}};
  for(const item of evidence){
    const {kind,field,start,end}=item??{};
    if(!allowed.has(kind)||!Number.isInteger(field)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start)throw Error('Invalid Greek evidence coordinates');
    const text=entry.fields[field]?.text;
    if(typeof text!=='string'||end>text.length)throw Error('Greek evidence out of bounds');
    const raw=text.slice(start,end);
    if(raw!==item.value||!raw.trim()||(/<[^>]*>/u.test(raw)))throw Error('Greek evidence is not an exact plain source span');
    if(kind!=='pos'&&!/\p{Script=Greek}/u.test(raw))throw Error('Expected Greek source form');
    result.evidence.push({kind,field,start,end,value:raw});
    const target=kind==='pos'?result.pos:kind==='gender'?result.genders:kind==='genitive'?result.genitives:result.forms[kind];
    if(!target.includes(raw))target.push(raw);
  }
  const verbParts=parts.filter(k=>result.forms[k].length);
  result.status=verbParts.length===parts.length?'verb-complete':verbParts.length?'verb-partial':result.evidence.length?'grammar-evidence':'unreviewed';
  if(result.forms.present.length){result.display.present=[...result.forms.present];result.display.presentIsSourceHead=false;}
  result.display.expanded=parts.filter(k=>result.forms[k].length).map(k=>({part:k,forms:[...result.forms[k]]}));
  return result;
}
export {normalizeLatinEvidence,greekLookupKeys,buildGreekLookup,normalizeGreekEvidence};
