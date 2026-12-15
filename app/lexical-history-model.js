// Portable lexical evidence: only exercises actually registered as used.
export const lexicalKinds = Object.freeze({preverb:'Modificación preverbial',phonetics:'Evolución fonética',prefix:'Prefijos',latinism:'Latinismos'});
export const normalizeLexical = value => String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').replace(/æ/g,'ae').replace(/œ/g,'oe').trim().replace(/\s+/g,' ');
const values = a => Array.isArray(a) ? a : [];
const nonempty = s => typeof s === 'string' && s.trim().length > 0;
const used = s => ['held','delivered','archived'].includes(s);
// In vernacular prefix exercises, the accent and ñ can distinguish words.
const orthography=(value,kind)=>kind==='prefix'?String(value??'').normalize('NFC').toLocaleLowerCase('es').trim().replace(/\s+/g,' '):normalizeLexical(value);
const allowedPosition = p => ['Común','Texto A','Texto B','Léxico'].includes(p) || Number.isInteger(p)&&p>=1&&p<=100000;
export function lexicalEntry(kind,value,position='Léxico',lemma='') {
  if(!Object.hasOwn(lexicalKinds,kind)||!nonempty(value)||!allowedPosition(position))return null;
  const entry={kind,value:value.trim(),position};
  if(kind==='preverb'&&nonempty(lemma))entry.lemma=lemma.trim();
  return entry;
}
export function validateLexicalUses(entries) {
  return Array.isArray(entries)&&entries.length<=100000&&entries.every(e=>e&&typeof e==='object'&&!Array.isArray(e)&&
    Object.hasOwn(lexicalKinds,e.kind)&&nonempty(e.value)&&e.value.length<=1000&&allowedPosition(e.position)&&
    (e.lemma===undefined||e.kind==='preverb'&&nonempty(e.lemma)&&e.lemma.length<=500)&&
    Object.keys(e).every(k=>['kind','value','position','lemma'].includes(k)));
}
// An unrepresentable lexical index must not prevent registration of the
// original document. Never truncate a prompt or claim it was not used.
export const portableLexicalUses = entries => validateLexicalUses(entries) ? entries : undefined;
export const lexicalKey = e => JSON.stringify([e.kind,orthography(e.lemma||e.value,e.kind)]);
function unique(entries) {
  const seen=new Set();
  return entries.filter(e=>{
    if(!e)return false;
    const k=JSON.stringify([lexicalKey(e),orthography(e.value,e.kind),e.position]);
    if(seen.has(k))return false;
    seen.add(k);return true;
  });
}
export function sameLexicalEntry(a,b) {
  if(a.kind!==b.kind)return false;
  if(a.kind==='preverb'&&a.lemma&&b.lemma)return normalizeLexical(a.lemma)===normalizeLexical(b.lemma);
  return orthography(a.value,a.kind)===orthography(b.value,b.kind);
}
export function examLexicalEntry(passage,kind,index,position='Léxico') {
  const item=values(passage?.[kind])[index];
  if(kind==='prev') {
    // A lemmatization from an older text is not part of the current printed question.
    if(!item||item.lplain&&typeof passage.textAnalyzed==='string'&&passage.textAnalyzed!==passage.texto)return null;
    return lexicalEntry('preverb',item.txt,position,item.lplain);
  }
  if(kind==='evol')return lexicalEntry('phonetics',item?.w,position);
  if(kind==='pref')return lexicalEntry('prefix',item,position);
  if(kind==='latin') {
    const raw=typeof item==='string'?item:typeof item?.termino==='string'?item.termino:undefined;
    const label=passage.atlPauLexical?raw:raw?.split(/\s*\/\s*|\s+[ou]\s+/)[0].replace(/\s*\(.*?\)\s*/g,' ').trim();
    return lexicalEntry('latinism',label,position);
  }
  return null;
}
function examEntries(passage,position) {
  return ['prev','evol','pref','latin'].flatMap(kind=>{
    const entries=values(passage?.[kind]).map((_,i)=>examLexicalEntry(passage,kind,i,position)).filter(Boolean);
    return kind==='prev'&&!passage.atlNationalPau?entries.slice(0,2):entries;
  });
}
export function extractExamLexicalUses(exam,passages) {
  if(!exam)return [];
  const selected=Array.isArray(passages)?passages.filter(p=>p.position!=='Literatura'):null;
  if(selected&&!selected.length)return [];
  const a=examEntries(exam,'Texto A'), b=exam.textoB?.atlPauLexical?examEntries(exam.textoB,'Texto B'):null;
  const signature=entries=>JSON.stringify(entries.map(e=>[lexicalKey(e),orthography(e.value,e.kind)]).map(e=>JSON.stringify(e)).sort());
  const distinct=b&&!(exam.textoB.atlNationalPau&&!b.length)&&signature(a)!==signature(b);
  if(!exam.textoB)return unique(a.map(e=>({...e,position:'Léxico'})));
  if(!distinct)return unique(a.map(e=>({...e,position:'Común'})));
  const wantA=!selected||selected.some(p=>!p.position||p.position==='Texto A');
  const wantB=!selected||selected.some(p=>p.position==='Texto B');
  return unique([...(wantA?a:[]),...(wantB?b:[])]);
}
export function notebookOptionEntries(option,position='Léxico') {
  if(!option?.enabled||!Object.hasOwn(lexicalKinds,option.kind))return [];
  if(option.kind==='preverb') {
    // Record the two prompts, not the derived verbs stored as answer candidates.
    const statement=String(option.statement?.value??'');
    const prompts=[...statement.matchAll(/\*([^*]+)\*\s*\(\d+\)/g)];
    // The national PAU importer writes this exact locked, comma-delimited
    // form. Do not try to extract verbs from arbitrary explanatory prose.
    if(!prompts.length&&option.statement?.origin==='manual'&&option.statement.locked){
      const imported=/^Modificación preverbial:\s*([\p{L}\p{M}]+(?:\s*,\s*[\p{L}\p{M}]+)*)\s*\.?$/u.exec(statement);
      if(imported)return unique(imported[1].split(/\s*,\s*/u).map(word=>lexicalEntry('preverb',word,position)));
    }
    return unique(prompts.map((m,i)=>{
      const context=values(option.contextBases).find(b=>b.index===i);
      if(context?.anchor?.reviewRequired)return null;
      const lemma=option.statement?.origin==='generated'?values(option.preverbBaseIds)[i]:'';
      return lexicalEntry('preverb',m[1],position,lemma);
    }));
  }
  return unique(values(option.slots).filter(s=>!s.sourceAnchor?.reviewRequired).map(s=>lexicalEntry(option.kind,s.value,position)));
}
export function extractNotebookLexicalUses(edition) {
  return unique(values(edition?.placements).flatMap((placement,i)=>placement.text?.latin?.trim()?
    values(placement.questions).filter(q=>q.enabled&&q.kind==='choice').flatMap(q=>values(q.options).flatMap(o=>notebookOptionEntries(o,i+1))):[]));
}
export function lexicalDocumentType(key,record) {
  if(key.startsWith('atl-v1:docente:exam:'))return 'exam';
  if(key.startsWith('atl-v1:docente:notebook:'))return record.editor==='examinator'||record.purpose==='repaso'?'review':'notebook';
  return '';
}
export function buildLexicalIndex(records,recovered=new Map()) {
  const rows=[],missing=[];
  for(const [key,record] of records) {
    const type=lexicalDocumentType(key,record);
    if(!type||!used(record.status))continue;
    const entries=record.lexicalUses??recovered.get(key);
    if(!validateLexicalUses(entries)){missing.push({key,record,type});continue;}
    const grouped=new Map(), verifiedSurfaces=new Map();
    for(const e of entries)if(e.kind==='preverb'&&e.lemma){
      const surface=orthography(e.value,e.kind);
      if(!verifiedSurfaces.has(surface))verifiedSurfaces.set(surface,new Map());
      verifiedSurfaces.get(surface).set(lexicalKey(e),e);
    }
    for(const entry of entries){
      const verified=entry.kind==='preverb'&&!entry.lemma?verifiedSurfaces.get(orthography(entry.value,entry.kind)):null;
      const canonical=verified?.size===1?verified.values().next().value:entry;
      const k=lexicalKey(canonical);
      if(!grouped.has(k))grouped.set(k,{key,record,type,entry:canonical,positions:[],forms:[]});
      const row=grouped.get(k);
      if(!row.positions.includes(entry.position))row.positions.push(entry.position);
      if(!row.forms.includes(entry.value))row.forms.push(entry.value);
    }
    rows.push(...grouped.values());
  }
  const byLemma=new Map(),bySurface=new Map();
  const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row);};
  for(const row of rows){
    add(byLemma,lexicalKey(row.entry),row);
    for(const word of new Set(row.forms.map(f=>orthography(f,row.entry.kind))))add(bySurface,JSON.stringify([row.entry.kind,word]),row);
  }
  return {rows,missing,byLemma,bySurface};
}
export function lexicalMatches(index,entry,scope={}) {
  if(!entry)return [];
  const candidates=new Set([...(index.byLemma.get(lexicalKey(entry))??[]),...(index.bySurface.get(JSON.stringify([entry.kind,orthography(entry.value,entry.kind)]))??[])]);
  return [...candidates].filter(row=>
    (sameLexicalEntry(row.entry,entry)||row.entry.kind===entry.kind&&(!row.entry.lemma||!entry.lemma)&&row.forms.some(f=>orthography(f,entry.kind)===orthography(entry.value,entry.kind)))&&
    (!scope.year||row.record.year===scope.year)&&(!scope.level||row.record.level===scope.level)&&
    (!scope.evaluation||String(row.record.evaluation)===String(scope.evaluation)));
}
export function lexicalRisk(index,entry,scope) {
  // A missing class/year is not evidence that these learners have seen a word.
  if(!scope?.year||!scope?.level)return 0;
  const matches=lexicalMatches(index,entry,{year:scope.year,level:scope.level});
  return matches.some(r=>r.type==='exam')?2:matches.length?1:0;
}
export function rankLexicalCandidates(index,candidates,toEntry,scope,mode='all') {
  if(mode==='off')return candidates.slice();
  return candidates.map((candidate,i)=>{
    const risk=lexicalRisk(index,toEntry(candidate),scope);
    return {candidate,i,rank:mode==='exams'?Number(risk===2):risk};
  }).sort((a,b)=>a.rank-b.rank||a.i-b.i).map(r=>r.candidate);
}
