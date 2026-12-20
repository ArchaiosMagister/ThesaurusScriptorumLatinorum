import {createHostIntegration} from './lexicon-f04/integration/host-factory.mjs';

import {ligateLatin} from './lexicon-f04/engine/citation.mjs';

// Una instancia por editor. Cada consumidor retiene los resultados de su
// propia consulta, sin registrar decisiones ni reutilizar tickets.
let integration,scope,queue=Promise.resolve(),revision=0,greek;
const doc=crypto.randomUUID();
const plain=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\d+$/u,'');
const greekBase=2**40;
async function analyze(text,locale){
 const masked=text.replace(/\[[^\]]*\]/g,s=>' '.repeat(s.length));
 // Delimitar únicamente los cambios de alfabeto. Cada segmento se entrega
 // al mismo servicio y se restituyen las posiciones UTF-16 del documento.
 const spans=[];
 for(const m of masked.matchAll(/\p{Script=Greek}|\p{Script=Latin}/gu)){
  const language=/\p{Script=Greek}/u.test(m[0])?'grc':'la';
  if(spans.at(-1)?.language!==language)spans.push({language,start:spans.length?m.index:0});
 }
 if(spans.length<2)return inspectPart(masked,spans[0]?.language||'la',locale);
 const tokens=[];
 let status,sent=0,end=0;
 for(const [i,{language,start}] of spans.entries()){
  const part=await inspectPart(masked.slice(start,spans[i+1]?.start),language,locale);
  status=part.status;
  for(const t of part.tokens){
   t.s+=start;t.e+=start;t.i=tokens.length;
   const gap=masked.slice(end,t.s);
   if(t.i&&/[.;:?!]/u.test(gap))sent++;
   t.sent=sent;t.pb=!t.i||/[.;:?!]/u.test(gap)?'.':gap.includes(',')?',':'';
   if(masked.slice(t.s,t.e)!==t.w)throw Error('Posición incompatible');
   tokens.push(t);end=t.e;
  }
 }
 // No proyectar anclas locales ni inferir sintagmas entre alfabetos.
 return {tokens,status,hits:[]};
}
async function inspectPart(masked,language,locale){
 scope={documentId:doc,fieldId:'consulta',revision:String(++revision),text:masked,language,locale,verbStyle:'full'};
 integration??=await createHostIntegration({host:'examinator',readScope:()=>scope,
  readRow:()=>({version:scope.revision,locked:false}),
  compareAndSetRow:()=>{throw Error('El documento se edita en Examinator')}});
 if(language==='grc'){
  greek??=integration.resources.prepare('grc').catch(async()=>{
   const response=await fetch(new URL('./lexicon-f04/engine/private/eulexis-local.json',import.meta.url));
   if(!response.ok)throw Error('Falta el paquete griego');
   await integration.resources.installGreek({file:new File([await response.blob()],'eulexis-local.json'),requested:true});
   await integration.resources.prepare('grc');
  }).catch(e=>{greek=null;throw e});
  await greek;
 }
 const {result,context,analyses}=await integration.inspect(scope);
 let sent=0,last=0;
 const tokens=result.rows.map((row,i)=>{
  const {start:s,end:e,exact:w}=row.span;
  const gap=masked.slice(last,s);last=e;
  const boundary=/[.;:?!]/u.test(gap);
  if(i&&boundary)sent++;
  const analysis=analyses[i];
  const cands=analysis.views.map(v=>{
   const c=v.candidate,id=Number(c.sourceId);
   if(!Number.isSafeInteger(id)||id<0||id>=greekBase||!c.key)throw Error('Identidad no representable');
   // El formato de archivo T29 exige enteros. Conservar también la clave nativa completa.
   const lid=language==='grc'?greekBase+id:id;
   const morphos=[...new Set(c.readings.map(r=>r.raw).filter(Boolean))];
   const pos=v.category==='numerals'||/\(num\.\)/u.test(v.entry)?'num':c.posRaw||({nouns:'n',verbs:'v',adjectives:'a',pronouns:'p'})[v.category]||'',cat=({nouns:'n',verbs:'v',adjectives:'a',pronouns:'p'})[v.category]||pos;
   return {lid,key:c.key,sourceId:c.sourceId,language,lemma:c.lemma,head:v.entry,trad:v.meaning||'',note:'',
    source:v.source,category:v.category,partial:v.partial,pos,cat,cats:[cat],morphos,im:c.indMorph||'',
    proper:language==='la'&&/^\p{Lu}/u.test(c.lemma),lig:language==='la'?ligateLatin(w,c.lemma):w};
  });
  const selected=analysis.status!=='alternatives'&&cands.find(c=>c.key===analysis.best?.candidate.key);
  const t={i,s,e,w,sent,pb:!i||boundary?'.':gap.includes(',')?',':'',cands,sel:null,lig:w,
   decision:analysis.status||analysis.reason,rows:[]};
  if(selected){
   Object.assign(t,info(selected));
   t.sel={lid:selected.lid,morpho:selected.morphos.includes(analysis.morphology)?analysis.morphology:selected.morphos.length===1?selected.morphos[0]:''};
  }
  return t;
 });
 return {tokens,status:result.journalStatus,hits:context.hits||[]};
}
function info(c){
 const lplain=plain(c.lemma);
 const rows=c.cat==='v'&&c.language==='la'?(globalThis.M?.lists?.preverbios||[]).flatMap((r,i)=>{
  const head=r.base.split(',')[0];
  return [head.replace(/\(.*?\)/g,'').trim(),head.match(/\((.*?)\)/)?.[1],...r.compuestos].some(x=>x&&plain(x)===lplain)?[i]:[];
 }):[];
 return {rows,lplain,sum:lplain==='sum',cat:c.cat,lig:c.lig,lemma:c.lemma,proper:c.proper,identity:c.key};
}
export function query(text,locale='es'){
 const pending=queue.then(()=>analyze(text,locale));
 queue=pending.catch(()=>{});return pending;
}
function entry(c,mode){
 const head=c.language==='grc'||mode==='ninguna'?c.head:ExaminaLatinGlossQuantity.format(c.head,{category:c.category,mode,evidence:ExaminaLatinGlossQuantityData});
 return {lid:c.lid,identity:c.key,head,trad:c.trad,note:c.note,proper:c.proper,pos:c.pos,source:c.source,atlAutomaticHead:true};
}
export async function call(method,args={}){
 const {fs,path}=window.EXMODULES;
 const names=['preverbios','evolucion','prefijos','latinismos'];
 const user=n=>path.join('/datos/listas',n+'.json');
 const read=n=>JSON.parse(fs.readFileSync(fs.existsSync(user(n))?user(n):'/app/data/listas/'+n+'.json','utf8'));
 if(method==='lists')return Object.fromEntries(names.map(n=>[n,read(n)]));
 if(['saveList','resetList'].includes(method)&&names.includes(args.name)){
  if(method==='saveList')fs.writeFileSync(user(args.name),JSON.stringify(args.data));
  else if(fs.existsSync(user(args.name)))fs.unlinkSync(user(args.name));
  return read(args.name);
 }
 if(method==='analyze')return (await query(args.text,args.locale==='va'?'va':'es')).tokens;
 if(method==='tokenInfo'){
  const c=args.candidate;
  if(!c?.key||c.lid!==args.lid)throw Error('Vuelve a analizar el texto con Lexicon');
  return info(c);
 }
 if(method==='vocabEntries'){
  const byId=new Map();
  for(const t of args.tokens)for(const c of t.cands||[])if(c.key&&c.lid===t.sel?.lid)byId.set(c.lid,c);
  return args.lids.flatMap(id=>byId.has(id)?[entry(byId.get(id),args.mode)]:[]);
 }
 if(method==='ligateTokens')return args.tokens.map(t=>t.cands?.find(c=>c.key&&c.lid===t.sel?.lid)?.lig||t.lig||t.w);
 if(method==='ligateText'){
  const {tokens}=await query(args.text);let s=args.text;
  for(const t of tokens.reverse())s=s.slice(0,t.s)+t.lig+s.slice(t.e);
  return s;
 }
 if(method==='lookup')return (await query(args.word)).tokens.flatMap(t=>t.cands);
 if(method==='vocabularyIdentities'){
  const matches=[];
  for(const key of new Set(args.lemmas)){
   const found=(await query(key)).tokens.flatMap(t=>t.cands).filter(c=>plain(c.lemma)===plain(key));
   if(found.length)matches.push([key,found.map(c=>entry(c,'modelo'))]);
  }
  return matches;
 }
 throw Error('Operación no disponible: '+method);
}
// Collatinus crea los numerales al analizar, sin asignarles un identificador
// de diccionario. Codificar la grafía en base 8 distingue IV de IIII y no
// comparte el espacio de los lemas griegos ni de los índices latinos.
function romanKey(word){
 if(typeof word!=='string'||!word.length||word.length>12||
    !/^M{0,4}(CM|CD|D?C{0,4})(XC|XL|L?X{0,4})(IX|IV|V?I{0,4})$/u.test(word))return null;
 let key=0;
 for(const ch of word)key=key*8+' IVXLCDM'.indexOf(ch);
 return 2**39+key;
}
export function identifyNumerals(tokens){
 return tokens.map(t=>{
  if(!t.sel||t.sel.lid!=null||!t.cands?.length)return t;
  const lid=romanKey(t.w),value=t.cands[0].trad;
  if(!lid||!/^\d+$/u.test(value)||!t.cands.every(c=>c.lid==null&&c.im==='num. romano'&&c.lemma===t.w&&c.trad===value))return t;
  return {...t,sel:{...t.sel,lid},cands:t.cands.map(c=>({...c,lid}))};
 });
}
function includeNumerals(entries,tokens,lids){
 const added=new Set(entries.map(e=>e.lid));
 const out=entries.slice();
 for(const t of tokens){
  const lid=t.sel?.lid;
  if(!lid||lid<2**39||lid>=greekBase||lid!==romanKey(t.w)||!lids.includes(lid)||added.has(lid))continue;
  const c=nativeCandidate(t);
  if(c?.im!=='num. romano'||c.lemma!==t.w||!/^\d+$/u.test(c.trad))continue;
  out.push({lid,head:t.w+' (num. romano)',trad:c.trad,note:'',pos:'num',proper:false,
    source:'Collatinus · numeral romano',atlAutomaticHead:true});
  added.add(lid);
 }
 return out;
}
// Cada consulta conserva su propio contexto. La clave de Lexicon nunca se
// deduce de la posición, ni se reutiliza el último texto de otra pestaña.
const proposals=new WeakMap();
const normLatin=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/æ/g,'ae').replace(/œ/g,'oe').replace(/j/g,'i').replace(/\d+$/u,'').split(',')[0].trim();
const empty=s=>!s?.trim()||/^(?:[-–—…]+|\[traducción pendiente\])$/iu.test(s.trim());
const bySpan=t=>t.s+':'+t.e+':'+t.w;
function nativeCandidate(t){return t?.cands?.find(c=>c.lid===t.sel?.lid)}
function joinReadings(tokens,alternatives,{includeGreek=false,allowNew=false}={}){
 const byPlace=new Map(alternatives.map(t=>[bySpan(t),t]));
 const combined=tokens.map(t=>{
  const alt=byPlace.get(bySpan(t));
  if(!alt)return t;
  if(!t.sel){
   // La falta de decisión de Collatinus no equivale a una lectura descartada.
   if(!allowNew||t.cands?.length||!alt.sel||!['ordinary-display','support-proposal'].includes(alt.decision))return t;
   const proposal=nativeCandidate(alt);
   if(!proposal||empty(proposal.trad)||proposal.partial||proposal.language!=='la'||proposal.proper)return t;
   proposals.set(alt,alt);
   return alt;
  }
  const native=nativeCandidate(t);
  const agree=alt.cands?.find(c=>c.lid===t.sel.lid&&normLatin(c.lemma)===normLatin(native?.lemma)&&c.language==='la');
  if(agree){
   // Las lecturas y los identificadores de Collatinus siguen siendo nativos.
   if(includeGreek){native.key=agree.key;t.identity=agree.key}
   if(alt.sel?.lid===agree.lid)proposals.set(t,alt);
  }
  return t;
 });
 if(includeGreek){
  const greek=alternatives.filter(t=>/\p{Script=Greek}/u.test(t.w)&&!tokens.some(n=>t.s<n.e&&n.s<t.e));
  for(const t of greek)proposals.set(t,t);
  if(greek.length)combined.push(...greek);
 }
 return combined.sort((a,b)=>a.s-b.s).map((token,i)=>{token.i=i;return token});
}
function safeGloss(token,c){
 if(!c||empty(c.trad)||c.trad.length>250||c.trad.includes('...')||c.trad.includes('…'))return false;
 // Una enclítica y un topónimo pueden coincidir con una forma del singular.
 if(c.language==='la'&&/(?:que|ve)$/iu.test(token.w)&&!normLatin(c.lemma).endsWith('que'))return false;
 return true;
}
function supplement(entries,lids,tokens,mode,notebook=false){
 const active=new Map(entries.map(e=>[e.lid,e]));
 for(const lid of lids){
  if(!Number.isSafeInteger(lid))continue;
  const old=active.get(lid);
  if(old?.preferred||old?.manual||old?.lexLocked||old?.eHead||old?.eTrad||old?.eNote)continue;
  const group=tokens.filter(t=>t.sel?.lid===lid);
  // Al reabrir, los tokens griegos mantienen su propia entrada serializada.
  const proposalFor=t=>{
   const c=nativeCandidate(t);
   if(c?.language==='grc'&&c.lid>=greekBase&&c.key===t.identity)return t;
   return proposals.get(t);
  };
  const proposed=group.map(t=>[t,proposalFor(t)]).filter(([,a])=>a&&a.sel?.lid===lid);
  if(!proposed.length)continue;
  const [token,alt]=proposed[0],c=nativeCandidate(alt);
  if(!c||!c.head||!c.key)continue;
  const greek=c.language==='grc';
  if(old&&!notebook){old.identity=c.key;old.source='Collatinus · Scrinium'}
  const missingHead=!old?.head?.trim();
  const missingMeaning=empty(old?.trad);
  if(!missingHead&&!missingMeaning)continue;
  const agreement=proposed.length===group.length&&proposed.every(([t,a])=>{
   const other=nativeCandidate(a);
   return other?.key===c.key&&other.trad===c.trad&&safeGloss(t,other);
  });
  const provisional=!!(token===alt);
  if(!greek&&(!agreement||c.partial&&!provisional))continue;
  const extra=notebook?{lid,head:c.head,trad:c.trad,note:'',pos:c.pos,proper:c.proper}:entry(c,mode);
  if(!old)active.set(lid,{...extra,source:'Lexicon · propuesta · '+c.source,lexiconProposal:true});
  else {
   if(missingHead)old.head=extra.head;
   if(missingMeaning)old.trad=extra.trad;
   old.source='Lexicon · propuesta · '+c.source;
   old.lexiconProposal=true;
  }
 }
 return [...active.values()];
}
export async function notebookEntries({text,tokens,entries,lids,mode}){
 // Nunca modificar el análisis ni los objetos almacenados por Cuadernos.
 entries=includeNumerals(entries,tokens,lids);
 if(!lids.some(id=>!entries.some(e=>e.lid===id&&!empty(e.trad)&&e.head)))return entries;
 const {tokens:extra}=await query(text).catch(()=>({tokens:[]}));
 const copies=tokens.map(t=>({...t}));
 joinReadings(copies,extra);
 return supplement(entries.map(e=>({...e})),lids,copies,mode,true);
}
export async function hybrid(method,args={},native){
 if(args.lexiconOnly)return call(method,args);
 if(method==='analyze'){
  const primary=identifyNumerals(await native(method,args));
  try{
   const {tokens:alt}=await query(args.text,args.locale==='va'?'va':'es');
   return joinReadings(primary,alt,{includeGreek:true,allowNew:true});
  }catch(e){console.warn('Se conserva el análisis de Scrinium.',e.message);return primary}
 }
 if(method==='vocabEntries'){
  const entries=await native(method,{...args,lids:args.lids.filter(l=>l<greekBase)});
  return supplement(includeNumerals(entries,args.tokens||[],args.lids),args.lids,args.tokens||[],args.mode);
 }
 if(method==='tokenInfo'){
  if(args.lid!=null&&args.lid===romanKey(args.word))return {cat:'num',rows:[],sum:false,proper:false,lemma:args.word,lplain:args.word.toLowerCase(),lig:args.word};
  if(args.lid>=greekBase||args.candidate?.language)return call(method,args);
  const result=await native(method,args);
  return {...result,identity:args.candidate?.key};
 }
 if(method==='lookup'&&/\p{Script=Greek}/u.test(args.word))return call(method,args);
 if(method==='ligateTokens'){
  const words=await native(method,args);
  return words.map((w,i)=>args.tokens[i]?.sel?.lid>=greekBase?args.tokens[i].w:w);
 }
 return native(method,args);
}

window.addEventListener('pagehide',e=>{if(!e.persisted)integration?.close()});
