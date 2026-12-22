// Las selecciones conservan la identidad y las alternativas del lector latino.
// Las sugerencias de Lexicon solo se cotejan en la misma posición del original.
const normal = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/æ/g,'ae').replace(/œ/g,'oe').replace(/j/g,'i').replace(/v/g,'u');
const lemma = c => normal(c?.lemma).split(',')[0].replace(/\d+$/u,'');
const chosen = t => t?.cands?.find(c => t.sel && c.lid === t.sel.lid);
const word = t => normal(t?.w);
const locked = t => t?.teacherEdited || t?.locked || t?.manual || t?.lexLocked;
const upper = t => /^\p{Lu}/u.test(t?.w || '');
const finite = m => / de (indicativo|subjuntivo|imperativo) /u.test(m);
const indicative = m => / de (indicativo|subjuntivo) /u.test(m);
const inf = 'infinitivo de presente activo';
const one = a => a.length === 1 ? a[0] : undefined;
const position = t => [t.s,t.e,t.w].join('|');
const governs = new Set(('possum debeo soleo coepi coepio incipio desino conor constituo instituo statuo decerno '+
  'uolo nolo malo cupio audeo paro iubeo cogo sino prohibeo ueto patior licet oportet decet iuuo libet '+
  'scio memini dico puto credo nego existimo arbitror uideor uideo audio spero polliceor impero '+
  'consuesco erubesco desisto gaudeo studeo disco doceo quaero opto postulo pergo festino contendo ualeo adsuesco assuesco desidero nescio fateor profiteor').split(' ').map(normal));
const boundary = /^(quod|quia|sed|autem|tamen|cum|si|nisi|ne|dum|ubi|ut|qui|quae|quam|quem|cui|quo|quibus|quoniam|itaque|ergo)$/u;
const second = /^(tu|uos|tibi|uobis|tuus|uestra)$/u;
const title = /^(consul|praetor|proconsul|quaestor|dux|rex|imperator|legatus|tribunus|dictator|pontifex|censor)$/u;
const praenomen = /^(A|Ap|C|Cn|D|K|L|M|Mam|N|P|Q|Ser|Sex|Sp|T|Ti)$/u;
const regimes = new Map([
 ...'ad ante apud inter per post propter contra trans ob circa extra intra praeter supra'.split(' ').map(x=>[x,'acusativo']),
 ...'a ab abs e ex de cum sine pro'.split(' ').map(x=>[x,'ablativo'])
]);
const grammaticalCase = m => m?.match(/\b(nominativo|genitivo|dativo|acusativo|ablativo|vocativo)\b/u)?.[1];
const number = m => m?.match(/\b(singular|plural)\b/u)?.[1];
function agrees(m,t){
 const other=t?.sel?.morpho, cas=grammaticalCase(other);
 if (!cas || cas!==grammaticalCase(m) || !number(m) || number(other)!==number(m)) return false;
 const g=chosen(t)?.im?.match(/, ([mfn])\./u)?.[1];
 return !g || m.includes(({m:'masculino',f:'femenino',n:'neutro'})[g]);
}
function supportsInfinitive(ts,i,text){
 // No se convierte toda terminación -re. Exigir un regente o un infinitivo
 // coordinado. El perfecto sincopado de tercera plural también termina en -ere.
 const here=ts[i];
 if (second.test(word(ts[i-1])) || second.test(word(ts[i+1]))) return;
 // Elipsis con dos sujetos contrapuestos y un único regente de hábito.
 // Se exigen un infinitivo paralelo y un cambio explícito de sujeto.
 const prior=ts.slice(Math.max(0,i-12),i).filter(u=>u.sent===here.sent);
 // «Satis habeo» puede regir el infinitivo después de una enumeración
 // de complementos en el mismo caso, incluso con una coma interior.
 const satis=prior.findLastIndex((u,k)=>k>0 && word(prior[k-1])==='satis' &&
   lemma(chosen(u))==='habeo' && indicative(u.sel?.morpho||''));
 if(satis>0 && !prior.slice(satis-1).some(locked)){
  const tail=prior.slice(satis+1);
  const items=tail.slice(-3), cas=grammaticalCase(items[0]?.sel?.morpho);
  if(items.length===3 && cas && /que$/u.test(word(items[2])) &&
     items.every(x=>chosen(x)?.pos==='n' && grammaticalCase(x.sel?.morpho)===cas) &&
     tail.every(x=>!finite(x.sel?.morpho||'') && !boundary.test(word(x)) && !second.test(word(x))) &&
     /^[\p{L}\p{M}\s,]+$/u.test(text.slice(prior[satis-1].s,here.s)))return prior[satis];
 }
 const contrast=prior.findLastIndex(u=>/^(tu|ego|nos|uos)$/u.test(word(u)));
 if(contrast>1 && !prior.some(locked) &&
    /^,\s*$/u.test(text.slice(prior[contrast-1].e,prior[contrast].s)) &&
    prior.slice(contrast+1).every(u=>!finite(u.sel?.morpho||'')&&!boundary.test(word(u)))){
  const verb=prior.slice(0,contrast).findLastIndex(u=>indicative(u.sel?.morpho||''));
  if(verb>0 && /^(soleo|adsuesco|assuesco)$/u.test(lemma(chosen(prior[verb]))) &&
     prior.slice(0,verb).some(u=>u.sel?.morpho?.startsWith('infinitivo')))return prior[verb];
 }
 for (const dir of [-1,1]){
  let link=false, commas=0, disjunction=false;
  for(let j=i+dir; j>=0 && j<ts.length && Math.abs(j-i)<=12; j+=dir){
   const t=ts[j], w=word(t), gap=text.slice(ts[Math.min(j,j-dir)].e,ts[Math.max(j,j-dir)].s);
   if(t.sent!==here.sent || locked(t) || !/^[\s,]+$/u.test(gap) || second.test(w)) break;
   if(gap.includes(',') && ++commas>2) break;
   const near=Math.abs(j-i)===1;
   if(boundary.test(w) && !(w==='cum' && chosen(t)?.pos?.includes('r'))){
    // Infinitivo anticipado delante de ut + negación + verbo modal.
    if(near && dir===1 && w==='ut' && word(ts[j+1])==='non' && lemma(chosen(ts[j+2]))==='possum')continue;
    break;
   }
   const c=chosen(t), m=t.sel?.morpho || '';
   if(link && m.startsWith('infinitivo') && !commas) return t;
   // Una disyunción puede comenzar tras la coma que separa dos miembros.
   if(dir===-1 && commas===1 && gap.includes(',') && /^(aut|uel)$/u.test(word(ts[j+1])))disjunction=true;
   if(disjunction && commas===1 && m.startsWith('infinitivo'))return t;
   if(!commas && (/^(et|ac|atque|aut|uel|neque)$/u.test(w) || /que$/u.test(w) && !/^(quoque|itaque|ubique|atque|quisque|utroque)$/u.test(w))) link=true;
   const gov=governs.has(lemma(c));
   const prep=ts[j-1];
   const phrase=(lemma(c)==='habeo' && word(prep)==='satis' && prep.sent===t.sent) ||
    (t.sum && dir===-1 && (word(ts[j+1])==='in' && word(ts[j+2])==='animo' ||
     ts[j+1]?.sel?.morpho?.startsWith('genitivo') && chosen(ts[j+1])?.pos==='n' && i-j<=4));
   if((gov && (indicative(m)||m.startsWith('infinitivo')||m.startsWith('participio')) || phrase && indicative(m))){
    if(phrase && !commas)return t;
    const vocative=commas===2 && Math.abs(j-i)===2 &&
     ts[i+dir].cands?.some(x=>x.morphos.includes('vocativo singular'));
    if(vocative && !link)return t;
    if(commas && !(commas===2 && !link && /^(memini|dico|puto|credo|audio|uideo)$/u.test(lemma(c)))) break;
    // Infinitivos a ambos lados de un mismo regente, con -que en el
    // primer complemento del segundo miembro.
    if(dir===-1 && !commas && link && gov && indicative(m) && prep?.sent===here.sent &&
       prep.sel?.morpho?.startsWith('infinitivo') && /^\s+$/u.test(text.slice(prep.e,t.s)))return t;
    if(link && !/^(iuuo|licet|oportet|possum|soleo|debeo|coepio|uolo|nolo|malo)$/u.test(lemma(c))) break;
    return t;
   }
   if(finite(m) || (link && commas && !(disjunction && commas===1))) break;
  }
 }
}
function select(t,c,m,reason){
 if(!c || c.lid==null || !c.morphos.includes(m))return t;
 if(c.lid===t.sel?.lid && t.sel.morpho===m)return t;
 return {...t,sel:{...t.sel,lid:c.lid,morpho:m},lemma:c.lemma,proper:c.proper,
  cat:c.cats?.[0] || c.pos,lplain:lemma(c),sum:lemma(c)==='sum',rows:c.lid===t.sel?.lid?t.rows:[],
  latinEvidence:{reason,certified:false}};
}
function pick(ts,i,text,alt){
 const t=ts[i], c=chosen(t), m=t.sel?.morpho || '';
 if(!c || c.lid==null || locked(t) || t.aux || t.language==='grc')return t;
 const prev=ts[i-1],next=ts[i+1];
 const before=prev && text.slice(prev.e,t.s),after=next && text.slice(t.e,next.s);
 const left=/^\s+$/u.test(before)?prev:null,right=/^\s+$/u.test(after)?next:null;
 const lc=chosen(alt), match=lc && t.cands.find(x=>x.lid===lc.lid && lemma(x)===lemma(lc));
 const suggestion=match?.morphos.includes(alt?.sel?.morpho) && alt.sel.morpho;
 const w=word(t);
 // A title with a personal genitive after the copula (BC 1.8).
 if(w==='legatus' && i>=3 && !ts.slice(i-3,i).some(locked) &&
    /^pater\s+caesaris\s+erat\s+legatus$/u.test(normal(text.slice(ts[i-3].s,t.e)))){
  const noun=one(t.cands.filter(x=>lemma(x)==='legatus'&&x.pos==='n'));
  const nom=one(noun?.morphos.filter(x=>/^nominativo.*singular$/u.test(x))??[]);
  if(nom)return select(t,noun,nom,'cargo con genitivo de persona');
 }
 // Abreviaturas y secuencias de nombres. Una mayúscula aislada no basta.
 const prefix=praenomen.test(prev?.w) && /^\.\s*$/u.test(before);
 if(praenomen.test(t.w) && /^\.\s*$/u.test(after) && upper(next)){
  const cas=regimes.get(word(left)) || grammaticalCase(next.sel?.morpho);
  const form=one(c.morphos.filter(x=>x.startsWith(cas+' ')));
  if(form)return select(t,c,form,'abreviatura');
 }
 if(upper(t)){
  const names=t.cands.filter(x=>x.proper && x.pos==='n');
  const apposition=[left,right].find(n=>title.test(lemma(chosen(n))));
  const inName=prefix || apposition || [left,right].some(n=>upper(n) && chosen(n)?.proper && chosen(n)?.pos==='n');
  const name=one(names);
  // Evitar que la ciudad de destino se convierta en el segundo nombre
  // del sujeto, o que el gentilicio de un cargo se trate como cognomen.
  const neighbor=[left,right].find(n=>upper(n) && chosen(n)?.proper);
  const mismatch=neighbor && grammaticalCase(neighbor.sel?.morpho) &&
    !name?.morphos.some(f=>grammaticalCase(f)===grammaticalCase(neighbor.sel.morpho));
  const ethnic=c.pos==='a' && /^(romanus|graecus|gallus|poenus|latinus|africanus|hispanus|carthaginiensis)$/u.test(lemma(c));
  if(name && inName && (prefix || !mismatch && !(ethnic && apposition)) && !/^(primum|primo|paulum|postea|antea|olim|magis|interim|inde|tum|cum|post|ante|ubi|dum|ita|hic|haec|quod|quae|sed|iam|nunc|deinde|subito)$/u.test(w)){
   const cas=regimes.get(word(left)) || (prefix && regimes.get(word(ts[i-2]))) || grammaticalCase(apposition?.sel?.morpho)
    || (chosen(left)?.proper && grammaticalCase(left.sel?.morpho));
   if(c===name && m.startsWith('genitivo') && !prefix && !regimes.has(word(left)))return t;
   const form=one(name.morphos.filter(x=>x.startsWith(cas+' ') &&
    (!apposition || number(x)===number(apposition.sel?.morpho)))) || (c===name?m:one(name.morphos));
   if(form)return select(t,name,form,'nombre en contexto');
  }
  if(c.proper && c.pos==='n')return t;
  if(c.proper && (!prev || prev.sent!==t.sent) && /^(inde|tum|ubi|iam|nunc|deinde|subito)$/u.test(w)){
   const adv=one(t.cands.filter(x=>x.pos==='d'&&!x.proper));
   if(adv)return select(t,adv,adv.morphos[0],'adverbio inicial');
  }
 }
 if(t.group && !m.startsWith('participio'))return t;
 // Régimen verbal. Conservar una lectura personal explícita si hay sujeto
 // de segunda persona o si solo se dispone de una terminación ambigua.
 if(c.morphos.includes(inf) && /pasivo, 2ª pers\. singular/u.test(m)){
  const gov=supportsInfinitive(ts,i,text);
  if(gov){
   // La caída de un astro corresponde al compuesto de cado.
   const sunset=lemma(c)==='occido' && /^(sol|luna|sidus|stella)$/u.test(lemma(chosen(left))) &&
    left.sel.morpho.startsWith('nominativo') && one(t.cands.filter(x=>lemma(x)==='occido' &&
      x.morphos.includes(inf) && /occasum/u.test(normal(x.im))));
   return {...select(t,sunset||c,inf,'régimen verbal'),infinitiveEvidence:{governor:gov.w,start:gov.s,certified:false}};
  }
  // Adjetivo neutro con genitivo interpuesto en una frase nominal.
  const head=ts[i+2];
  if((!prev || prev.sent!==t.sent) && right?.sel?.morpho?.startsWith('genitivo') &&
     chosen(head)?.pos==='n' && /, n\./u.test(chosen(head).im) && head.sent===t.sent &&
     head.sel?.morpho?.startsWith('nominativo') && /^\s+$/u.test(text.slice(right.e,head.s)) &&
     (ts[i+3]?.sent!==t.sent || word(ts[i+3])==='sed')){
   const pair=one(t.cands.flatMap(x=>x.pos==='a'?x.morphos.filter(y=>agrees(y,head)).map(y=>[x,y]):[]));
   if(pair)return select(t,...pair,'adjetivo con genitivo interpuesto');
  }
 }
 if(!m.startsWith('infinitivo') && /^(esse|posse|ferre|ire|dare|uelle|nolle|malle|fieri)$/u.test(w) &&
    !c.proper && !t.group && !locked(t)){
  const verb=one(t.cands.filter(x=>x.pos==='v' && x.morphos.includes(inf)));
  if(verb && supportsInfinitive(ts,i,text))return select(t,verb,inf,'infinitivo irregular con regente');
 }
 // Collatinus consigna fieri en el enunciado de fio, pero en algunas
 // versiones solo devuelve para la forma el imperativo de segunda persona.
 if(w==='fieri' && lemma(c)==='fio' && /\bfieri\b/u.test(normal(c.im)) && supportsInfinitive(ts,i,text)){
  const form='infinitivo de presente pasivo';
  const restored={...c,morphos:[...new Set([...c.morphos,form])]};
  return select({...t,cands:t.cands.map(x=>x===c?restored:x)},restored,form,'infinitivo documentado de fio');
 }
 // Un nombre en plural al comienzo de oración puede coincidir con una
 // segunda persona. Comprobar el infinitivo y el modal en tercera plural.
 if(m.includes('2ª pers. singular') && (!prev || prev.sent!==t.sent) && chosen(right)?.morphos.includes(inf)){
  const clause=ts.slice(i+1,i+7).filter(u=>u.sent===t.sent);
  const predicate=clause.find(u=>indicative(u.sel?.morpho||'') && !chosen(u)?.morphos.includes(inf));
  const noun=one(t.cands.filter(x=>x.pos==='n' && !x.proper && x.morphos.includes('nominativo plural')));
  if(noun && predicate?.sel.morpho.includes('3ª pers. plural') && governs.has(lemma(chosen(predicate))))
   return select(t,noun,'nominativo plural','sujeto plural del modal');
 }
 // Serie de formas volitivas, p. ej. infinitivo + subjuntivo seguido
 // de un objeto coordinado y un segundo subjuntivo de la misma persona.
 if(/^(uelis|malis)$/u.test(w)){
  const verb=one(t.cands.filter(x=>/^(uolo|malo)$/u.test(lemma(x)) &&
    x.morphos.some(f=>f.startsWith('presente de subjuntivo activo, 2ª pers. singular'))));
  const first=left?.sel?.morpho?.startsWith('infinitivo') && /que$/u.test(word(right)) &&
    ts[i+2]?.sent===t.sent && /^(uelis|malis)$/u.test(word(ts[i+2]));
  const secondMember=/que$/u.test(word(left)) && ts[i-2]?.sent===t.sent &&
    ts[i-2]?.latinEvidence?.reason==='subjuntivos coordinados';
  if(verb && (first || secondMember))return select(t,verb,one(verb.morphos),'subjuntivos coordinados');
 }
 if(w==='uelis' && word(left)==='si' && ts.slice(i+1,i+5).some(u=>u.sent===t.sent && chosen(u)?.morphos.includes(inf))){
  const verb=one(t.cands.filter(x=>lemma(x)==='uolo'));
  if(verb)return select(t,verb,one(verb.morphos),'modal en condicional');
 }
 if(w==='quod' && lemma(match)==='qui' && c.pos==='c' && suggestion && !left &&
    ts.slice(Math.max(0,i-2),i).some(u=>u.sent===t.sent && /,\s*$/u.test(text.slice(u.e,t.s)) &&
      /, n\./u.test(chosen(u)?.im||'')))return select(t,match,suggestion,'antecedente neutro');
 if(w==='quam' && word(right)==='cum' && (!prev || t.sent!==prev.sent)){
  const rel=one(t.cands.filter(x=>lemma(x)==='qui'));
  if(rel)return select(t,rel,one(rel.morphos),'relativo de enlace');
 }
 // No sustituir el adverbio por un adjetivo en vocativo ni el nombre
 // personal por un gentilicio solo por la frecuencia del corpus.
 if(c.pos==='d')return t;
 const aux=[left,right].find(u=>u?.sum && finite(u.sel?.morpho||''));
 if(aux && !aux.group && !t.group && !/^(tam|quam|ita|adeo)$/u.test(word(left)) && c.pos==='n'){
  // En «erat» + sustantivo neutro predicativo, la mera coincidencia
  // con un participio no demuestra una pasiva perifrástica.
  if(aux===left && /, n\./u.test(c.im) && m.startsWith('nominativo'))return t;
  const parts=t.cands.flatMap(x=>x.morphos.filter(y=>y.startsWith('participio de perfecto') &&
   y.includes('nominativo') && number(y)===number(aux.sel.morpho)).map(y=>[x,y]));
  const pair=one(parts.filter(([x])=>x===match)) ||
    (w==='uictus' && chosen(left)?.proper && one(parts.filter(([x])=>lemma(x)==='uinco')));
  if(pair)return select(t,...pair,'participio con auxiliar');
 }
 if(word(left)==='tam' && c.pos==='n' && word(right)==='quam'){
  const adj=one(t.cands.filter(x=>x.pos==='a'&&!x.proper));
  if(adj && one(adj.morphos))return select(t,adj,adj.morphos[0],'comparación de igualdad');
 }
 const prep=regimes.get(word(left));
 if(prep && (word(left)!=='cum' || chosen(left)?.pos?.includes('r')) && chosen(left)?.pos!=='v' && grammaticalCase(m) && !m.includes(prep)){
  const readings=t.cands.flatMap(x=>x.morphos.filter(y=>y.startsWith(prep+' ')).map(y=>[x,y]));
  const pair=one(readings.filter(([x])=>x===c)) || one(readings.filter(([x])=>x===match));
  if(pair)return select(t,...pair,'régimen preposicional');
 }
 const adjacent=[left,right].filter(u=>chosen(u)?.pos==='n' && !chosen(u)?.proper);
 if(match && match!==c && match.pos==='a' && c.pos==='n' && !match.proper){
  const adj=one(match.morphos.filter(y=>adjacent.some(n=>agrees(y,n))));
  if(adj)return select(t,match,adj,'concordancia nominal');
 }
 if(c.pos==='v' && m.includes('2ª pers.') && !second.test(word(left)) && chosen(left)?.pos==='n' && chosen(right)?.pos==='a'){
  const pair=one(t.cands.flatMap(x=>x.pos==='a'?x.morphos.filter(y=>agrees(y,left)).map(y=>[x,y]):[]));
  if(pair)return select(t,...pair,'serie de adjetivos');
 }
 if(match!==c || !suggestion || suggestion===m)return t;
 if(suggestion.startsWith('participio') && adjacent.some(n=>agrees(suggestion,n)) && !(m.includes('nominativo') && finite(right?.sel?.morpho||'') && !aux) ||
    suggestion.startsWith('participio') && aux && suggestion.includes('nominativo') && number(suggestion)===number(aux.sel.morpho) ||
    suggestion.startsWith('perfecto de') && /[āēīōū]/iu.test(t.w) && m.startsWith('presente de') ||
    suggestion.includes('masculino') && m.includes('neutro') && w==='se' && ts.slice(Math.max(i-6,0),i).some(n=>chosen(n)?.proper && /, m\./u.test(chosen(n).im)) ||
    // La discrepancia con el verbo solo prueba algo si no se ha cambiado
    // el número del sustantivo al proponer otro caso.
    suggestion.startsWith('acusativo') && m.startsWith('nominativo') && number(m)===number(suggestion) &&
    [left,right].some(n=>finite(n?.sel?.morpho||'') && /activo, 3ª/.test(n.sel.morpho) && number(suggestion)!==number(n.sel.morpho))){
  return select(t,c,suggestion,'lectura contextual compatible');
 }
 return t;
}

export function combineLatin(tokens,extra,text){
 const indexed=new Map(extra.map(t=>[position(t),t]));
 const out=tokens.slice();
 for(let i=0;i<out.length;i++){
  const t=out[i];
  out[i]=pick(out,i,text,indexed.get(position(t)));
  if(out[i].latinEvidence?.reason==='participio con auxiliar'){
   const j=[i-1,i+1].find(j=>out[j]?.sum && !out[j].group && !locked(out[j]) &&
    /^\s+$/u.test(text.slice(out[Math.min(i,j)].e,out[Math.max(i,j)].s)));
   if(j===undefined){out[i]=t;continue}
   const group=[Math.min(i,j),Math.max(i,j)];
   out[i].group=group;
   out[j]={...out[j],aux:true,group};
  }
 }
 // Una serie nominal que designa al destinatario de una orden va en dativo.
 for(let i=0;i<out.length;i++){
  if(out[i].latinEvidence?.reason!=='serie de adjetivos')continue;
  const group=out.slice(i-1,i+2);
  if(group.some(locked) || !out.slice(i+2,i+6).some(u=>u.sent===out[i].sent && lemma(chosen(u))==='impero' && indicative(u.sel?.morpho||'')))continue;
  const noun=one(chosen(group[0]).morphos.filter(y=>y.startsWith('dativo')&&number(y)===number(group[0].sel.morpho)));
  if(!noun)continue;
  const head=select(group[0],chosen(group[0]),noun,'destinatario de la orden');
  const forms=group.slice(1).map(u=>one(chosen(u).morphos.filter(y=>agrees(y,head))));
  if(forms.every(Boolean)){
   out[i-1]=head;
   for(let j=0;j<2;j++)out[i+j]=select(group[j+1],chosen(group[j+1]),forms[j],'destinatario de la orden');
  }
 }
 // Un infinitivo recién decidido puede justificar el otro miembro coordinado.
 for(let i=out.length-1;i>=0;i--){
  if(out[i]===tokens[i] && chosen(out[i])?.morphos.includes(inf))out[i]=pick(out,i,text,indexed.get(position(out[i])));
 }
 return out;
}

// Variantes ortográficas. Exigir un candidato propio del diccionario y
// conservar posiciones y grafía del documento incluso en una enclítica.
function spellings(w){
 const options=new Set();
 if(/que$/iu.test(w) && w.length>5)options.add(w.slice(0,-3));
 for(const base of [w,...options]){
  // Monoptongación. Probar una sola vocal por vez y verificar el resultado
  // en el diccionario, sin alterar el texto que escribió el docente.
  if(base.length>=6 && base.length<=30){
   for(const m of base.matchAll(/(?<=[bcdfghlmnprst])e(?=[bcdfghlmnprst])/gu)){
    options.add(base.slice(0,m.index)+'ae'+base.slice(m.index+1));
   }
  }
  for(const [re,to] of [[/^Britan(?!n)/u,'Britann'],[/^Britann/u,'Britan'],[/^Carth/u,'Cart'],
    [/^Cartag/u,'Carthag'],[/^Karth/u,'Carth'],[/^Gnaeu/u,'Cnaeu'],[/^Cnaeu/u,'Gnaeu'],
    [/^Phyrr/u,'Pyrrh'],[/^Hann/u,'Ann'],[/^Annib/u,'Hannib'],[/^V(?=[bcdfghlmnpqrstv])/u,'U']]){
   const form=base.replace(re,to);
   if(form!==base)options.add(form);
  }
 }
 const variants=[...options].map(form=>({form}));
 for(const base of [w,...options]){
  for(const [suffix,other,required] of [['ium','um','genitivo plural'],['im','em','acusativo singular'],['ada','adem','acusativo singular']]){
   if(base.length>5 && base.endsWith(suffix))variants.push({form:base.slice(0,-suffix.length)+other,required});
  }
 }
 return variants;
}
export async function recoverNames(tokens,native){
 const pending=tokens.flatMap((t,i)=>!t.sel && !locked(t) && upper(t) && !t.cands?.length
  ?spellings(t.w).map(option=>({...option,i})):[]);
 if(!pending.length)return tokens;
 const words=[...new Set(pending.map(x=>x.form))];
 const hits=await native('analyze',{text:words.join('. ')});
 if(hits.length!==words.length||hits.some((t,i)=>t.w!==words[i]))return tokens;
 const byWord=new Map(hits.map(t=>[t.w,t]));
 const out=tokens.slice();
 const disputed=new Set();
 for(const {form,i,required} of pending){
  if(disputed.has(i))continue;
  const original=tokens[i],hit=byWord.get(form);
  const names=hit.cands.filter(c=>c.proper && c.pos==='n' && c.lid!=null);
  const prep=regimes.get(word(tokens[i-1]));
  const plural=prep && names.length>1 && names.every(x=>x.morphos.includes(prep+' plural')) &&
    one(names.filter(x=>/ii$/u.test(lemma(x)) && names.every(y=>x===y||lemma(y)===lemma(x).slice(0,-1)+'us')));
  const c=one(names) || plural;
  if(!c || !c.trad || !c.morphos.length || (required && !c.morphos.includes(required)))continue;
  const old=out[i];
  if(old!==original && old.sel?.lid!==c.lid){disputed.add(i);out[i]=original;continue}
  const choice=required || (plural && prep+' plural') || (hit.sel?.lid===c.lid?hit.sel.morpho:one(c.morphos));
  if(!choice)continue;
  out[i]={...original,cands:required?[{...c,morphos:[required]}]:hit.cands,sel:{lid:c.lid,morpho:choice},cat:'n',proper:true,lemma:c.lemma,
   lplain:lemma(c),sum:false,rows:[],lig:original.w,latinEvidence:{reason:'variante documentada',form,certified:false}};
 }
 return out;
}

const roman=new Map(Object.entries({
 A:'Aulo',Ap:'Apio',C:'Cayo',Cn:'Gneo',D:'Décimo',K:'Cesón',L:'Lucio',M:'Marco',Mam:'Mamerco',
 N:'Numerio',P:'Publio',Q:'Quinto',Ser:'Servio',Sex:'Sexto',Sp:'Espurio',T:'Tito',Ti:'Tiberio'
}));
export function markPraenomina(tokens,text){
 return tokens.map((t,i)=>{
  const next=tokens[i+1];
  if(!roman.has(t.w) || !t.sel || locked(t) || !upper(next) || !chosen(next)?.proper ||
     !/^\.\s*$/u.test(text.slice(t.e,next.s)))return t;
  return {...t,praenomenGloss:roman.get(t.w)};
 });
}
