import {glossNote} from './gloss-notes.mjs';
import {combineLatin, recoverNames, markPraenomina} from './contexto-latino.mjs';
// Propuestas sobre un análisis recién generado. No aplicar a lecturas guardadas.
// Solo se eligen combinaciones de lema y morfología ya propuestas por el lector.
export function infinitivosLatinos(tokens,text){
 const inf='infinitivo de presente activo';
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\d+$/u,'');
 const governors=new Set(['instituo','constituo','statuo','decerno','coepi','coepio','incipio','paro','conor','cupio','uolo','volo','possum','debeo','soleo']);
 const forms=c=>c?.morphos||[];
 const readings=t=>(t.cands||[]).filter(c=>t.sel?.lid==null||t.sel.lid===c.lid);
 const finite=m=>/ de (indicativo|subjuntivo|imperativo) /u.test(m);
 const result=tokens.slice();
 for(let g=1;g<tokens.length;g++){
  const gov=tokens[g],heads=readings(gov);
  if(heads.length!==1||!governors.has(norm(heads[0].lemma))||
     !forms(heads[0]).some(m=>finite(m)&&/3ª pers\./u.test(m)))continue;
  const chain=[];
  let object=false,link=false;
  for(let i=g-1;i>=0&&g-i<=32;i--){
   const t=tokens[i],right=tokens[i+1],word=norm(t.w);
   if(t.sent!==gov.sent||!/^\s+$/u.test(text.slice(t.e,right.s))||
      !/^[a-z]+$/u.test(word)||/^(tu|vos|te|tibi|si|ut|ne|cum|quod|sed|autem|tamen|qui|quae|ubi|dum)$/u.test(word))break;
   const cs=readings(t),options=cs.filter(c=>forms(c).includes(inf));
   if(!cs.length||t.locked||t.manual||t.lexLocked||t.teacherEdited)break;
   if(options.length){
    if(chain.length&&(!object||!link)||options.length!==1||!chain.length&&i!==g-1)break;
    const c=options[0];
    if(forms(c).some(m=>finite(m)&&!m.includes('2ª pers. singular')))break;
    chain.push({i,c});
    object=false;link=false;
   }else{
    if(!chain.length||cs.every(c=>forms(c).some(finite)))break;
    if(/^(et|ac|atque)$/u.test(word)||/que$/u.test(word)&&!['itaque','quoque','neque','atque','ubique','quisque'].includes(word))link=true;
    if(cs.some(c=>forms(c).some(m=>/^acusativo\b/u.test(m))))object=true;
   }
   if(!object)continue;
   for(const {i:index,c} of chain){
    const original=tokens[index];
    result[index]={...original,sel:{...original.sel,lid:c.lid,morpho:inf},
     infinitiveEvidence:{governor:gov.w,start:gov.s,coordinated:chain.length>1,certified:false}};
   }
  }
 }
 return result;
}

// El verbo regente también puede preceder a su complemento. En este orden
// exigimos un acusativo y no atravesamos preposiciones ni otros verbos.
export function infinitivosPosteriores(tokens,text){
 const out=tokens.slice(),inf='infinitivo de presente activo';
 const norm=w=>String(w||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const forms=c=>c?.morphos||[];
 const visible=t=>(t.cands||[]).filter(c=>t.sel?.lid==null||t.sel.lid===c.lid);
 for(let g=0;g<tokens.length-2;g++){
  const gov=tokens[g],heads=visible(gov);
  if(heads.length!==1||!['instituo','constituo','statuo','decerno','coepio','coepi','incipio','paro','conor','cupio','uolo','volo','possum','debeo','soleo'].includes(norm(heads[0].lemma))||
    !forms(heads[0]).some(m=>/de (?:indicativo|subjuntivo).*3ª pers\./u.test(m)))continue;
  let acc=false;
  for(let i=g+1;i<Math.min(g+9,tokens.length);i++){
   const t=tokens[i],cs=visible(t);
   if(t.locked||t.manual||t.lexLocked||t.teacherEdited||t.sent!==gov.sent||!/^\s+$/u.test(text.slice(tokens[i-1].e,t.s))||!cs.length||
     /^(tu|vos|te|tibi|cum|ab?|ex?|de|ad|in|per|post|ante|propter|apud|si|ut|ne|quod|et|aut|qui|quae|sed)$/u.test(norm(t.w)))break;
   const opts=cs.filter(c=>forms(c).includes(inf));
   if(opts.length){
    if(acc&&opts.length===1&&!out[i].infinitiveEvidence)
     out[i]={...t,sel:{...t.sel,lid:opts[0].lid,morpho:inf},
       infinitiveEvidence:{governor:gov.w,start:gov.s,coordinated:false,certified:false}};
    break;
   }
   if(cs.every(c=>forms(c).some(m=>/ de (?:indicativo|subjuntivo|imperativo) /u.test(m))))break;
   if(cs.some(c=>forms(c).some(m=>m.startsWith('acusativo '))))acc=true;
  }
 }
 return out;
}

// Concordancia inmediata y régimen inequívoco. Nunca fabricar una lectura
// más precisa que la de Eulexis ni eliminar interpretaciones alternativas.
export function contextoGriego(tokens,text){
 const out=tokens.slice();
 const greek=w=>w.toLowerCase().normalize('NFD').replace(/\u0300/gu,'\u0301').normalize('NFC');
 const regimen=new Map([['ἐν','dativo'],['σύν','dativo'],['εἰς','acusativo'],['ἐκ','genitivo'],['ἐξ','genitivo'],['ἀπό','genitivo'],['ἄνευ','genitivo']]);
 const cases=new Map([['τόν','acusativo'],['τήν','acusativo'],['τούς','acusativo'],['τάς','acusativo'],['τοῦ','genitivo'],['τῆς','genitivo'],['τῶν','genitivo'],['τῷ','dativo'],['τῇ','dativo'],['τοῖς','dativo'],['ταῖς','dativo'],['ὁ','nominativo'],['ἡ','nominativo'],['οἱ','nominativo'],['αἱ','nominativo']]);
 for(let i=1;i<tokens.length;i++){
  const prev=tokens[i-1],t=tokens[i],w=greek(prev.w);
  if(prev.sent!==t.sent||!/^\s+$/u.test(text.slice(prev.e,t.s))||t.teacherEdited||t.locked)continue;
  const article=prev.cands?.find(c=>c.lid===prev.sel?.lid&&c.lemma==='ὁ');
  const cas=article?cases.get(w):regimen.get(w);
  if(!cas)continue;
  const tags=article?.morphos.filter(m=>m.includes(cas))||[];
  const fits=m=>m.includes(cas)&&(!article||tags.some(a=>['singular','plural','dual'].some(n=>a.includes(n)&&m.includes(n))&&
    ['masculino','femenino','neutro'].some(g=>a.includes(g)&&m.includes(g))));
  let pairs=(t.cands||[]).flatMap(c=>c.morphos.filter(fits).map(m=>({c,m})));
  if(t.sel&&pairs.some(p=>p.c.lid===t.sel.lid))pairs=pairs.filter(p=>p.c.lid===t.sel.lid);
  if(pairs.length!==1||t.sel&&pairs[0].c.lid!==t.sel.lid)continue;
  const {c,m}=pairs[0];
  if(t.sel?.morpho===m||c.proper&&/^\p{Ll}/u.test(t.w))continue;
  out[i]={...t,sel:{...t.sel,lid:c.lid,morpho:m},caseEvidence:{governor:prev.w,case:cas,certified:false}};
 }
 return out;
}

import {createHostIntegration} from './lexicon-f04/integration/host-factory.mjs';

import {ligateLatin} from './lexicon-f04/engine/citation.mjs';

// Una instancia por editor. Cada consumidor retiene los resultados de su
// propia consulta, sin registrar decisiones ni reutilizar tickets.
let integration,opening,scope,queue=Promise.resolve(),revision=0,greek;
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
   if(t.infinitiveEvidence)t.infinitiveEvidence.start+=start;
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
function openReader(){
 return opening??=createHostIntegration({host:'examinator',readScope:()=>scope,
  readRow:()=>({version:scope.revision,locked:false}),
  compareAndSetRow:()=>{throw Error('El documento se edita en Examinator')}})
  .then(reader=>integration=reader).catch(error=>{opening=null;throw error});
}
let warming;
export function prepareLatin(){
 return warming??=openReader().then(reader=>reader.resources.prepareLatin())
  .catch(error=>{warming=null;throw error});
}
async function inspectPart(masked,language,locale){
 scope={documentId:doc,fieldId:'consulta',revision:String(++revision),text:masked,language,locale,verbStyle:'full'};
 await openReader();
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
   return {lid,key:c.key,sourceId:c.sourceId,language,lemma:c.lemma,head:v.entry,...glossNote(v.meaning||'',v.note),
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
 {
   const resolved=language==='la'?sharedInfinitives(tokens,masked):sharedRule(contextoGriego,tokens,masked);
   resolved.forEach((t,i)=>{
    if(t===tokens[i])return;
    if(!tokens[i].sel)Object.assign(t,info(t.cands.find(c=>c.lid===t.sel.lid)));
    tokens[i]=t;
   });
  }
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
 const pending=queue.then(async()=>{
   await withLexiconSchool(null,api=>api);
   const original=await analyze(text,locale);
   if(locale!=='es')return original;
   return withLexiconSchool(original,api=>api.complete(original,text,locale));
 });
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
const empty=s=>!s?.trim()||/^(?:adj|pron|tr|intr|ac|1|\+ (?:ind|Acc))$/iu.test(s.trim())||/^(?:[-–—…]+|\[traducción pendiente\])$/iu.test(s.trim());
const bySpan=t=>t.s+':'+t.e+':'+t.w;
function nativeCandidate(t){return t?.cands?.find(c=>c.lid===t.sel?.lid)}
function joinReadings(tokens,alternatives,{includeGreek=false,allowNew=false}={}){
 const byPlace=new Map(alternatives.map(t=>[bySpan(t),t]));
 const combined=tokens.map(t=>{
  const alt=byPlace.get(bySpan(t));
  if(!alt||t.locked||t.teacherEdited||t.manual||t.lexLocked)return t;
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
function fixed(e){
 return e?.preferred||e?.manual||e?.lexLocked||e?.eHead||e?.eTrad||e?.eNote;
}
// Solo para residuos de marcas editoriales. Las traducciones completas
// y las preferencias de usuario tienen prioridad sobre estas glosas.
const elementary=new Map([
 ['suus','su, suyo'],['ut','como, cuando, para que, que'],['dum','mientras, hasta que'],
 ['effugio','escapar, evitar'],['aliquis','alguien, algo'],['mitto','enviar'],
 ['credo','creer, confiar'],['trans','al otro lado de, a través de']
]);
function schoolGlosses(entries,tokens){
 return entries.map(e=>{
  if(fixed(e))return e;
  const group=tokens.filter(t=>t.sel?.lid===e.lid);
  if(!group.length || group.some(t=>t.teacherEdited||t.locked||t.manual||t.lexLocked))return e;
  const first=group[0];
  if(first.praenomenGloss && group.every(t=>t.praenomenGloss===first.praenomenGloss &&
    t.w===first.w && t.cands?.some(c=>c.lid===e.lid&&c.proper))){
   return {...e,head:first.w+'.',trad:first.praenomenGloss,note:'prenombre romano',proper:true};
  }
  const key=normLatin(nativeCandidate(first)?.lemma);
  if(empty(e.trad) && elementary.has(key) && group.every(t=>!nativeCandidate(t)?.proper && normLatin(nativeCandidate(t)?.lemma)===key))
   return {...e,trad:elementary.get(key),source:'Lexicon · glosa escolar'};
  if(empty(e.trad) && group.every(t=>/^quam$/iu.test(t.w)&&nativeCandidate(t)?.pos==='d')){
   return {...e,trad:'que, como, cuán',source:'Lexicon · adverbio'};
  }
  return e;
 });
}
function supplement(entries,lids,tokens,mode,notebook=false){
 const active=new Map(entries.map(e=>[e.lid,e]));
 // Un identificador numérico no debe unir identidades léxicas distintas.
 const identities=new Map();
 try{
  for(const item of schoolApi?.buildVocabulary?.({tokens})?.entries??[]){
   for(const {choice} of item.occurrences){
    if(!identities.has(choice.lid))identities.set(choice.lid,new Set());
    identities.get(choice.lid).add(item);
   }
  }
 }catch{identities.clear();}
 for(const lid of lids){
  if(!Number.isSafeInteger(lid))continue;
  const old=active.get(lid);
  if(fixed(old)||identities.get(lid)?.size>1)continue;
  const group=tokens.filter(t=>t.sel?.lid===lid);
  if(group.some(t=>t.teacherEdited||t.locked||t.manual||t.lexLocked))continue;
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
  const extra=notebook?{lid,head:c.head,trad:c.trad,note:c.note,pos:c.pos,proper:c.proper}:entry(c,mode);
  if(!old)active.set(lid,{...extra,source:'Lexicon · propuesta · '+c.source,lexiconProposal:true});
  else {
   if(missingHead)old.head=extra.head;
   if(missingMeaning){old.trad=extra.trad; if(!old.note)old.note=extra.note;}
   old.source='Lexicon · propuesta · '+c.source;
   old.lexiconProposal=true;
  }
 }
 return [...active.values()];
}
export async function notebookEntries({text,tokens,entries,lids,mode}){
 // Nunca modificar el análisis ni los objetos almacenados por Cuadernos.
 entries=sharedRule(schoolGlosses,includeNumerals(entries,tokens,lids),tokens);
 if(!lids.some(id=>!entries.some(e=>e.lid===id&&!empty(e.trad)&&e.head)))return entries;
 if(tokens.every(t=>!t.sel || proposals.has(t)))return supplement(entries.map(e=>({...e})),lids,tokens,mode,true);
 const {tokens:extra}=await query(text).catch(()=>({tokens:[]}));
 const copies=tokens.map(t=>({...t}));
 joinReadings(copies,extra);
 return supplement(entries.map(e=>({...e})),lids,copies,mode,true);
}
// Las dos aplicaciones usan este camino solo al generar lecturas nuevas.
// Al reabrir una ficha se conservan las decisiones guardadas en el documento.
export async function latinSuggestions(text,locale='es'){
 try{
  return (await query(text,locale==='va'?'va':'es')).tokens;
 }catch(error){
  console.warn('Lexicon no está disponible.',error.message);
  return [];
 }
}
export async function analyzeCombined(raw,text,native,exam=false,locale='es',suggestions){
 await withLexiconSchool(null,api=>api);
 const primary=sharedInfinitives(sharedRule(identifyNumerals,raw),text);
 const [extra,recovered]=await Promise.all([
  suggestions??latinSuggestions(text,locale),(schoolApi?.contextRules?.recoverNames||recoverNames)(primary,native).catch(()=>recoverNames(primary,native).catch(()=>primary))
 ]);
 const resolved=sharedRule(markPraenomina,sharedRule(combineLatin,recovered,extra,text),text);
 for(let i=0;i<resolved.length;i++){
  const t=resolved[i], old=primary[i];
  if(t.sel?.lid===old.sel?.lid)continue;
  // El índice de compuestos y las ligaduras pertenecen al lema elegido.
  try{
   const info=await native('tokenInfo',{...t.sel,word:t.w});
   if(info)Object.assign(t,info);
  }catch{t.lig=t.w}
 }
 const combined=joinReadings(resolved,extra,{includeGreek:exam,allowNew:exam});
 if(!exam)schoolProjection?.rememberSchoolTokens?.(text,combined);
 return combined;
}

export async function hybrid(method,args={},native){
 if(args.lexiconOnly)return call(method,args);
 if(method==='analyze'){
  const [raw,extra]=await Promise.all([native(method,args),latinSuggestions(args.text,args.locale)]);
  return analyzeCombined(raw,args.text,native,true,args.locale,extra);
 }
 if(method==='vocabEntries'){
  const entries=await native(method,{...args,lids:args.lids.filter(l=>l<greekBase)});
  return supplement(sharedRule(schoolGlosses,includeNumerals(entries,args.tokens||[],args.lids),args.tokens||[]),args.lids,args.tokens||[],args.mode);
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

// Adaptador de Lexicon Classicum. Solo admite el motor del mismo origen.
// Una revisión por sesión, incluso si se publica otra con un examen abierto.
let lexiconSession,schoolProjection,schoolApi;
function sharedRule(local,...args){
 try{
  const rule=schoolApi?.contextRules?.[local.name];
  if(typeof rule==='function')return rule(...args);
 }catch{/* El lector instalado sigue disponible. */}
 return local(...args);
}
function sharedInfinitives(tokens,text){
 return sharedRule(infinitivosPosteriores,sharedRule(infinitivosLatinos,tokens,text),text);
}
async function lexiconSchool(){
  if(!globalThis.location||!/^https?:$/u.test(location.protocol)||navigator.onLine===false)return null;
  if(!lexiconSession){
    lexiconSession=(async()=>{
      const base=new URL('/LexiconClassicum/',location.origin);
      const response=await fetch(new URL('engine-v1.json',base),{
        cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(2500)
      });
      if(!response.ok)throw Error('Lexicon no disponible');
      const {schema,revision}=await response.json();
      if(schema!=='lexicon-school/1'||!/^[a-f0-9]{64}$/u.test(revision))throw Error('Revisión de Lexicon incompatible');
      const api=await import(new URL('engine-v1/'+revision+'/school-engine.mjs',base).href);
      if(api.schema!==schema)throw Error('Contrato de Lexicon incompatible');
      schoolApi=api;
      if(typeof api.identifyUnits==='function'){
        schoolProjection=await import('../../shared/scrinium-lexico/vocabulary-projection.mjs').catch(()=>null);
        schoolProjection?.registerSchoolUnits?.(api.identifyUnits);
      }
      return api;
    })().catch(()=>null);
  }
  return lexiconSession;
}
async function withLexiconSchool(fallback,operation){
  let timer;
  try{
    return await Promise.race([
      lexiconSchool().then(api=>api?operation(api):fallback),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),8000);})
    ]);
  }catch{return fallback;}
  finally{clearTimeout(timer);}
}
