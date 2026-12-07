/** Scrinium lexical prototype. Pure functions; no network, persistence or text edits. */
export const fold = value => String(value??'').normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replaceAll('æ','ae').replaceAll('œ','oe').replaceAll('j','i').replaceAll('v','u');
const PRAENOMINA = new Set(['A.','Ap.','C.','Cn.','D.','L.','M.','Mam.','Man.','N.','P.','Q.','Ser.','Sex.','Sp.','T.','Ti.','Tib.','V.'].map(fold));
const PRAENOMEN_WORDS = new Set(['Aulus','Appius','Gaius','Gnaeus','Decimus','Lucius','Marcus','Manius','Mamercus','Numerius','Publius','Quintus','Servius','Sextus','Spurius','Titus','Tiberius','Vibius'].map(fold));
const BARE_PRAENOMINA = new Set([...PRAENOMINA].map(x=>x.slice(0,-1)));
// Do not split words globally: enclitics are only proposed against an existing pattern.
const encliticOf=t=>{
  const m=t?.word.match(/(que|[uv]e|ne)$/iu);
  if(!m||m.index<2||t.abbreviation)return null;
  return {key:fold(t.word.slice(0,m.index)),start:t.start+m.index,end:t.end,exact:m[0],lemma:fold(m[0])==='ue'?'-ve':'-'+fold(m[0])};
};
const ADVERBS = new Set(['statim','iam','tum','tunc','saepe','semper','subito','iterum','primum','tandem','celeriter','diligenter','quoque'].map(fold));
// Ordinary line wrapping is allowed; a blank line or paragraph separator is not.
export const isWordGap = value => /^\s+$/u.test(value)&&!/[\u2029]/u.test(value)&&!/[\r\n\u2028][^\S\r\n\u2028\u2029]*[\r\n\u2028]/u.test(value.replace(/\r\n/gu,'\n'));
const upper = /^\p{Lu}/u;
const anchored = (latin,tokens,a,b) => b===a+1 && isWordGap(latin.slice(tokens[a].end,tokens[b].start));
export function tokenize(latin){
  const tokens=[];
  for(const match of latin.matchAll(/[\p{L}\p{M}]+\.?/gu)){
    let word=match[0];
    const abbreviation=word.endsWith('.')&&upper.test(word)&&PRAENOMINA.has(fold(word));
    if(word.endsWith('.')&&!abbreviation) word=word.slice(0,-1);
    tokens.push({index:tokens.length,word,key:fold(word),start:match.index,end:match.index+word.length,abbreviation});
  }
  return tokens;
}
const lemmaWord = v=>fold(String(v??'').trim().replace(/^\d+\s*/u,'').split(/[,\s(]/u)[0]).replace(/\d+$/u,'');
const verbLemmasRaw={
  tradere:'trado',conicere:'conicio',sustinere:'sustineo',agere:'ago',facere:'facio',ponere:'pono',movere:'moveo',capere:'capio',inire:'ineo',habere:'habeo',dare:'do',servare:'servo',vertere:'verto',instruere:'instruo',committere:'committo',gerere:'gero',inferre:'infero',petere:'peto',ferre:'fero',venire:'venio',conserere:'consero',fieri:'fio',tenere:'teneo',aestimare:'aestimo',deportare:'deporto',ducere:'duco',obire:'obeo',sumere:'sumo',ire:'eo'
};
const verbLemmas=Object.fromEntries(Object.entries(verbLemmasRaw).map(([k,v])=>[fold(k),fold(v)]));
function documentedMorphology(raw,tokens,latin){
  const result=new Map();
  const byStart=new Map(tokens.map(t=>[t.start,t]));
  for(const t of raw??[]){
    const word=byStart.get(t.s);
    if(!word||word.end!==t.e||word.word!==t.w||latin.slice(t.s,t.e)!==t.w)continue;
    const cands=Array.isArray(t.cands)?t.cands:[];
    let cand;
    if(t.manualReading===true&&t.sel)cand=cands.find(c=>c.lid===t.sel.lid);
    else if(cands.length===1)cand=cands[0];
    if(cand?.lemma)result.set(word.index,lemmaWord(cand.lemma));
  }
  return result;
}
function formsFor(component){
  return component.forms.map((forms,i)=>{
    const alternatives=Array.isArray(forms)?forms:[forms];
    if(!alternatives.length||alternatives.some(form=>typeof form!=='string'||!form.trim()))
      throw Error('Forma onomástica inválida: '+component.nominative);
    const keys=new Set(alternatives.map(fold));
    // Classical contracted genitive in -i for names in -ius. No case mixing.
    if(i===1)for(const key of [...keys])if(key.endsWith('ii'))keys.add(key.slice(0,-1));
    return keys;
  });
}
export function makeRecognizer(phraseData,nameData){
  const phrases=Array.isArray(phraseData)?phraseData:phraseData?.entries,names=Array.isArray(nameData)?nameData:nameData?.entries;
  if(!Array.isArray(phrases)||!Array.isArray(names))throw Error('Repertorio léxico no válido.');
  const praenomenForms=new Set(PRAENOMEN_WORDS);
  const ids=new Set(), phraseIndex=new Map(), nameIndex=new Map(), morphIndex=new Map(), contextIndex=new Map();
  const append=(map,key,value)=>{const a=map.get(key)??[];a.push(value);map.set(key,a);};
  const rejectedNameContexts=new Map();
  const rejected=nameData?.rejectedNameContexts??[];
  if(!Array.isArray(rejected))throw Error('Exclusiones onomásticas inválidas.');
  for(const {candidate,continuation} of rejected){
    if(typeof candidate!=='string'||typeof continuation!=='string')
      throw Error('Contexto onomástico excluido inválido.');
    const prefix=tokenize(candidate).map(t=>t.key), suffix=tokenize(continuation).map(t=>t.key);
    if(prefix.length<2||!suffix.length)throw Error('Falta el nombre o su contexto de exclusión.');
    append(rejectedNameContexts,prefix.join(' '),suffix);
  }
  function validate(entry,prefix){
    if(typeof entry.id!=='string'||!entry.id.startsWith(prefix)||ids.has(entry.id)||typeof entry.lemma!=='string'||typeof entry.meaning!=='string'||!entry.meaning.trim())throw Error('Entrada léxica inválida o repetida: '+entry.id);
    ids.add(entry.id);
  }
  for(const entry of phrases){
    validate(entry,'phrase:');
    if(!['auto','suggest'].includes(entry.mode)||!Array.isArray(entry.patterns)||typeof entry.headword!=='string')throw Error('Patrón fraseológico inválido: '+entry.id);
    if(entry.context!==undefined){
      const c=entry.context;
      const permitted=new Set(['blockFollowing','blockBetween','requireFollowing','orBetween']);
      const one=/^\p{L}+$/u,two=/^\p{L}+ \p{L}+$/u;
      if(!c||typeof c!=='object'||Array.isArray(c)||!Object.keys(c).length||c.orBetween&&!c.requireFollowing)
        throw Error('Regla contextual no válida: '+entry.id);
      for(const [key,values] of Object.entries(c)){
        const pattern=key==='orBetween'||key==='blockBetween'?two:one;
        if(!permitted.has(key)||!Array.isArray(values)||!values.length||values.some(value=>typeof value!=='string'||!pattern.test(fold(value))))
          throw Error('Regla contextual no válida: '+entry.id);
      }
      contextIndex.set(entry.id,Object.fromEntries(Object.entries(c).map(([k,v])=>[k,new Set(v.map(fold))])));
    }
    const unique=new Set();
    for(const pattern of entry.patterns){
      const keys=pattern.trim().split(/\s+/u).map(fold);
      if(keys.length<2||keys.some(k=>!/^\p{L}+$/u.test(k)))throw Error('Patrón no válido: '+pattern);
      const key=keys.join(' ');if(unique.has(key))continue;unique.add(key);
      append(phraseIndex,keys[0],{entry,keys});
    }
    if(entry.category==='verbal'){
      // Inverse order only as a contextual suggestion; explicit editorial patterns retain priority.
      for(const pattern of entry.patterns){
        const keys=pattern.trim().split(/\s+/u).map(fold);
        if(keys.length!==2)continue;
        const reverse=[keys[1],keys[0]],key=reverse.join(' ');
        if(unique.has(key))continue;unique.add(key);
        append(phraseIndex,reverse[0],{entry,keys:reverse,inverted:true});
      }
      const words=entry.lemma.split(/\s+/u).map(fold);
      const verb=verbLemmas[words.at(-1)];
      if(verb)append(morphIndex,words[0],{entry,fixed:words.slice(0,-1),verb:fold(verb)});
    }
  }
  for(const entry of names){
    validate(entry,'name:');
    if(!Array.isArray(entry.components)||entry.components.length<2)throw Error('Nombre inválido: '+entry.id);
    const forms=entry.components.map(c=>{
      if(!Array.isArray(c.forms)||c.forms.length!==6||!c.headword||!c.nominative)throw Error('Paradigma inválido: '+entry.id);
      const forms=formsFor(c);
      if(c.abbr)for(const set of forms)for(const key of set)praenomenForms.add(key);
      return forms;
    });
    const orders=entry.orders??[entry.components.map((_,i)=>i)];
    for(const order of orders){
      if(order.length!==forms.length||new Set(order).size!==forms.length||order.some(i=>!Number.isInteger(i)||i<0||i>=forms.length))throw Error('Orden onomástico inválido: '+entry.id);
      const orderedForms=order.map(i=>forms[i]),components=order.map(i=>entry.components[i]);
      const starts=new Set(orderedForms[0].flatMap(a=>[...a]));
      if(components[0].abbr){starts.add(fold(components[0].abbr));starts.add(fold(components[0].abbr).replace(/\.$/u,''));}
      for(const start of starts)append(nameIndex,start,{entry,forms:orderedForms,components});
    }
  }
  function detect(latin,options={}){
    if(typeof latin!=='string')throw Error('Se requiere texto latino.');
    const automaticPolicy=options.automaticPolicy??'experimental';
    if(!['experimental','suggest-only'].includes(automaticPolicy))throw Error('Política de agrupación no válida.');
    const tokens=tokenize(latin),morph=documentedMorphology(options.morphology,tokens,latin),hits=new Map();
    const protectedRanges=options.protectedRanges??[];
    const knownNameOccurrences=[];
    const exclusions=new Set(options.excludedOccurrences??[]);
    const separatedRanges=options.separatedRanges??[];
    const isSeparated=members=>members.some(t=>separatedRanges.some(r=>t.start<r.end&&r.start<t.end));
    function add(entry,indices,mode,reason,headword=entry.headword??entry.lemma,extra={}){
      const members=indices.map(i=>tokens[i]);const start=members[0].start,end=members.at(-1).end;
      if(isSeparated(members)||members.some(t=>protectedRanges.some(p=>t.start<p.end&&p.start<t.end)))return;
      const context=contextIndex.get(entry.id);
      if(context){
        const last=indices.at(-1),next=tokens[last+1];
        const following=next&&anchored(latin,tokens,last,last+1)?next.key:null;
        const first=indices[0],prev=tokens[first-1];
        const preceding=prev&&anchored(latin,tokens,first-1,first)?prev.key:null;
        const between=`${preceding} ${following}`;
        if(context.blockFollowing?.has(following)||context.blockBetween?.has(between))return;
        if(context.requireFollowing&&!context.requireFollowing.has(following)&&!context.orBetween?.has(between))return;
      }
      const occurrenceId=entry.id+'@'+members.map(t=>`${t.start}-${t.end}`).join(',');
      if(entry.id.startsWith('name:'))knownNameOccurrences.push(members.map(t=>t.index));
      if(exclusions.has(occurrenceId))return;
      const h={id:entry.id,occurrenceId,kind:entry.id.split(':')[0],lemma:entry.lemma,headword,meaning:entry.meaning,mode,reason,start,end,exact:latin.slice(start,end),members:members.map(t=>({index:t.index,start:t.start,end:t.end,exact:t.word})),review:entry.review,...extra};
      const old=hits.get(occurrenceId);if(!old||old.mode==='suggest'&&mode==='auto')hits.set(occurrenceId,h);
    }
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i];
      if(options.phrases!==false){
        const suffix=encliticOf(token);
        const patterns=[...(phraseIndex.get(token.key)??[]),...(suffix?phraseIndex.get(suffix.key)??[]:[])];
        for(const {entry,keys,inverted=false} of patterns){
          let j=i,ok=true;const indices=[i],enclitics=[];
          if(token.key!==keys[0]){if(suffix?.key!==keys[0])continue;enclitics.push(suffix);}
          for(let k=1;k<keys.length;k++){
            if(!tokens[j+1]||!anchored(latin,tokens,j,j+1)){ok=false;break;}
            if(tokens[j+1].key!==keys[k]){const e=encliticOf(tokens[j+1]);if(enclitics.length||e?.key!==keys[k]){ok=false;break;}enclitics.push(e);}
            indices.push(++j);
          }
          if(ok){
            // post/ante may be prepositions with an accusative, rather than adverbs.
            const temporalAdverb=['phrase:paulo-post','phrase:paulo-ante','phrase:non-multo-post','phrase:non-multo-ante'].includes(entry.id);
            const next=tokens[j+1];
            if(enclitics.length){add(entry,indices,'suggest','posible enclítica; conservarla por separado',undefined,{enclitics});}
            else if(temporalAdverb&&next&&anchored(latin,tokens,j,j+1)){
              add(entry,indices,'suggest','comprobar si post/ante introduce un acusativo; si es así, glosa con «de»');
            }else add(entry,indices,inverted?'suggest':entry.mode,inverted?'orden inverso; comprobar colocación':'patrón contiguo');
          }
          // Only a single allowlisted intervening adverb, for verbal units.
          if(entry.category==='verbal'&&keys.length>=2&&token.key===keys[0]){
            j=i;ok=true;let gap=false;const parts=[i];
            for(let k=1;k<keys.length;k++){
              if(!tokens[j+1]||!anchored(latin,tokens,j,j+1)){ok=false;break;}
              if(tokens[j+1].key!==keys[k]){
                if(gap||!ADVERBS.has(tokens[j+1].key)||!tokens[j+2]||!anchored(latin,tokens,j+1,j+2)||tokens[j+2].key!==keys[k]){ok=false;break;}
                gap=true;j++;
              }
              parts.push(++j);
            }
            if(ok&&gap)add(entry,parts,'suggest','variante discontinua; comprobar contexto');
          }
        }
        // Explicitly attested in the PAU bank: magnis diurnis nocturnisque itineribus.
        // Intermediate modifiers must remain individually selectable.
        if(token.key==='magnis'){
          const parts=tokens.slice(i,i+4);
          if(parts.map(t=>t.key).join(' ')==='magnis diurnis nocturnisque itineribus'&&parts.slice(1).every((t,k)=>anchored(latin,tokens,parts[k].index,t.index))){
            const entry=(phraseIndex.get('magnis')??[]).find(x=>x.entry.id==='phrase:magnis-itineribus')?.entry;
            if(entry)add(entry,[i,i+3],'suggest','expresión con modificadores intercalados; comprobar glosa');
          }
        }
        for(const {entry,fixed,verb} of morphIndex.get(token.key)??[]){
          const indices=[i];let j=i,ok=true;
          for(let k=1;k<fixed.length;k++){
            if(!tokens[j+1]||!anchored(latin,tokens,j,j+1)||tokens[j+1].key!==fixed[k]){ok=false;break;}
            indices.push(++j);
          }
          if(ok&&tokens[j+1]&&anchored(latin,tokens,j,j+1)&&morph.get(j+1)===verb)add(entry,[...indices,j+1],'suggest','forma verbal documentada; comprobar colocación');
        }
      }
      if(options.names!==false&&upper.test(token.word)){
        for(const {entry,forms,components} of nameIndex.get(token.key)??[]){
          let cases=[0,1,2,3,4,5],ok=true,bare=false;const indices=[],enclitics=[];
          for(let k=0;k<forms.length;k++){
            const t=tokens[i+k],c=components[k];
            if(!t||!upper.test(t.word)||(k>0&&!anchored(latin,tokens,i+k-1,i+k))){ok=false;break;}
            const abbr=k===0&&t.abbreviation&&c.abbr&&fold(c.abbr)===t.key;
            const bareAbbr=k===0&&c.abbr&&!t.abbreviation&&fold(c.abbr).replace(/\.$/u,'')===t.key;
            if(bareAbbr)bare=true;
            if(!abbr&&!bareAbbr){
              const exactCases=cases.filter(x=>forms[k][x].has(t.key));
              const e=k===forms.length-1&&!enclitics.length?encliticOf(t):null;
              if(exactCases.length)cases=exactCases;
              else if(e&&cases.some(x=>forms[k][x].has(e.key))){cases=cases.filter(x=>forms[k][x].has(e.key));enclitics.push(e);}
              else cases=[];
            }
            if(!cases.length){ok=false;break;}
            indices.push(i+k);
          }
          if(ok){
            const head=components.map((c,k)=>k===0&&(token.abbreviation||bare)?(bare?c.abbr:token.word):c.headword).join(' ');
            const next=tokens[i+indices.length];
            // Avoid automatic truncation if a capitalized continuation could belong to the name.
            const possibleContinuation=next&&anchored(latin,tokens,indices.at(-1),next.index)&&upper.test(next.word)&&!next.abbreviation;
            const uncertain=possibleContinuation||bare||enclitics.length>0;
            const reason=possibleContinuation?'posible nombre más largo; comprobar':bare?'abreviatura sin punto; comprobar':enclitics.length?'posible enclítica; conservarla por separado':'nombre registrado con casos compatibles';
            add(entry,indices,uncertain?'suggest':'auto',reason,head,enclitics.length?{enclitics}:{});
          }
        }
      }
    }
    const all=[...hits.values()];
    // Ambiguous same-range analyses cannot be automatically chosen, regardless of entry order.
    const byMembers=new Map();
    for(const h of all)append(byMembers,h.members.map(t=>t.index).join(','),h);
    for(const bucket of byMembers.values())if(new Set(bucket.map(h=>h.id)).size>1){
      for(const h of bucket){h.mode='suggest';h.reason='identidad léxica ambigua';}
    }
    all.sort((a,b)=>b.members.length-a.members.length||(b.end-b.start)-(a.end-a.start)||a.start-b.start||a.id.localeCompare(b.id));
    const order=(a,b)=>a.start-b.start||b.members.length-a.members.length||a.id.localeCompare(b.id);
    // Unregistered proper names are detection candidates only: no invented lemma, translation or ID.
    const unresolvedNames=[];
    if(options.names!==false)for(let i=0;i<tokens.length-1;i++){
      const first=tokens[i],next=tokens[i+1];
      if(!upper.test(first.word)||(!first.abbreviation&&!praenomenForms.has(first.key)&&!BARE_PRAENOMINA.has(first.key))||!upper.test(next.word)||next.abbreviation||!anchored(latin,tokens,i,i+1))continue;
      const members=[first,next];
      for(let j=i+2;j<Math.min(tokens.length,i+4);j++){
        const t=tokens[j];if(t.abbreviation||!upper.test(t.word)||!anchored(latin,tokens,j-1,j))break;members.push(t);
      }
      if(isSeparated(members)||members.some(t=>protectedRanges.some(p=>t.start<p.end&&p.start<t.end)))continue;
      if(knownNameOccurrences.some(indices=>indices.length===members.length&&indices.every((n,k)=>n===members[k].index)))continue;
      const contextBlocks=rejectedNameContexts.get(members.map(t=>t.key).join(' '));
      const firstAfter=i+members.length;
      if(contextBlocks?.some(words=>words.every((word,k)=>{
        const index=firstAfter+k;
        return tokens[index]?.key===word&&anchored(latin,tokens,index-1,index);
      })))continue;
      // A suffix match must not be mistaken for recognition of the full unknown name.
      const occurrenceId='unresolved-name@'+members.map(t=>`${t.start}-${t.end}`).join(',');
      if(exclusions.has(occurrenceId))continue;
      unresolvedNames.push({occurrenceId,kind:'name',status:'unresolved',start:first.start,end:members.at(-1).end,exact:latin.slice(first.start,members.at(-1).end),members:members.map(t=>({index:t.index,start:t.start,end:t.end,exact:t.word})),reason:'posible nombre compuesto; requiere enunciado y significado del profesor'});
    }
    const containsAll=(a,b)=>b.members.every(t=>a.members.some(u=>u.index===t.index));
    // Two crossing automatic readings cannot be decided by length or entry order.
    const autoCandidates=all.filter(h=>h.mode==='auto');
    const crossing=new Set();
    const byToken=new Map();
    for(const h of autoCandidates)for(const m of h.members)append(byToken,m.index,h);
    for(const bucket of byToken.values())for(let i=0;i<bucket.length;i++)for(let j=i+1;j<bucket.length;j++){
      const a=bucket[i],b=bucket[j];
      if(!containsAll(a,b)&&!containsAll(b,a)){crossing.add(a);crossing.add(b);}
    }
    for(const h of crossing){h.mode='suggest';h.reason='agrupaciones parcialmente solapadas; elegir lectura';}
    // Never automatically accept a partial name inside a longer unresolved name.
    for(const h of all)if(h.kind==='name'&&unresolvedNames.some(u=>containsAll(u,h))){h.mode='suggest';h.reason='parte de un posible nombre más largo';}
    // If a known full name was expressly separated, do not resurrect a shorter alias.
    const separated=[...exclusions].filter(id=>id.startsWith('name:')).map(id=>id.split('@')[1]?.split(',')??[]);
    for(const h of all)if(h.kind==='name'&&separated.some(parts=>h.members.every(t=>parts.includes(`${t.start}-${t.end}`)))){h.mode='suggest';h.reason='nombre previamente separado';}
    if(automaticPolicy==='suggest-only')for(const h of all)if(h.mode==='auto'){h.mode='suggest';h.reason='repertorio pendiente de revisión; '+h.reason;h.experimentalMode='auto';}
    const occupied=new Set(),automatic=[];
    for(const h of all)if(h.mode==='auto'&&!h.members.some(t=>occupied.has(t.index))){automatic.push(h);h.members.forEach(t=>occupied.add(t.index));}
    const suggestions=all.filter(h=>h.mode==='suggest'&&h.reason!=='nombre previamente separado'&&!automatic.some(a=>a.members.length>h.members.length&&containsAll(a,h)));
    return {tokens,automatic:automatic.sort(order),suggestions:suggestions.sort(order),unresolvedNames};
  }
  return {detect,stats:{phrases:phrases.length,names:names.length,patterns:[...phraseIndex.values()].reduce((a,v)=>a+v.length,0)}};
}
/** Propose grouping for the actual token tapped. Never mutate the text or existing vocabulary. */
export function selectionAt(result,offset){
  const token=result.tokens.find(t=>t.start<=offset&&offset<t.end);
  if(!token)return {token:null,automatic:null,suggestions:[],unresolvedNames:[]};
  const contains=h=>h.members.some(m=>m.index===token.index);
  return {token,automatic:result.automatic.find(contains)??null,suggestions:result.suggestions.filter(contains),unresolvedNames:(result.unresolvedNames??[]).filter(contains)};
}
/** In 'all' mode only suppress the component occurrences actually grouped. In 'choose' mode only act on explicit taps. */
export function vocabularyPlan(result,{mode='choose',selectedOffsets=[]}={}){
  if(!['choose','all'].includes(mode))throw Error('Modo de vocabulario desconocido.');
  const chosen=mode==='all'?result.tokens:result.tokens.filter(t=>selectedOffsets.some(x=>t.start<=x&&x<t.end));
  const wanted=new Set(chosen.map(t=>t.index));
  const groups=result.automatic.filter(h=>h.members.some(t=>wanted.has(t.index)));
  const grouped=new Set(groups.flatMap(h=>h.members.map(t=>t.index)));
  return {groups,enclitics:groups.flatMap(h=>h.enclitics??[]),individuals:chosen.filter(t=>!grouped.has(t.index)),suggestions:result.suggestions.filter(h=>h.members.some(t=>wanted.has(t.index))),unresolvedNames:(result.unresolvedNames??[]).filter(h=>h.members.some(t=>wanted.has(t.index)))};
}
