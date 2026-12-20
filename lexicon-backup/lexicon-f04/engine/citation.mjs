import {formatMeaning} from './lexicon-core/experimental/phraseology/vocabulary-format.mjs';
const notes={d:'(adv.)',c:'(conj.)',r:'(prep.)',i:'(interj.)'};
// Exact, source-bound school exceptions. No new forms: only notation of the absent supine.
const noSupine={
 '6804':{head:'dīsco',entry:'disco, didici (3ª)' },
 '22287':{head:'tĭmĕo',entry:'timeo, timui (2ª)'},
 '13116':{head:'mālo',entry:'malo, malui (irr.)'},
 '14603':{head:'nōlo',entry:'nolo, nolui (irr.)'}
};
const latinCategory={n:'noun',a:'adjective',v:'verb',p:'pronoun',d:'adverb',c:'conjunction',r:'preposition',i:'interjection',m:'numeral'};
export const plainLatin=s=>String(s??'').normalize('NFD').replace(/[\u0304\u0306]/gu,'').normalize('NFC');
// Explicit hiatus protection; do not modify native evidence or keys. No broad quantities inferred.
export function ligateLatin(s,head=''){
 const key=plainLatin(head).toLowerCase().replace(/æ/g,'ae').replace(/œ/g,'oe');
 const aeHiatus=/^aer/u.test(key),oeDiphthong=/[œŒ]/u.test(head)||/^(?:proel|poen|foed|coep|coet|amoen|moen|croes|phoeb|oedip)/u.test(key);
 const ligature=(match,lower,upper)=>match[0]===match[0].toUpperCase()?upper:lower;
 let out=aeHiatus?String(s):String(s).replace(/ae/giu,m=>ligature(m,'æ','Æ'));
 if(oeDiphthong)out=out.replace(/oe/giu,m=>ligature(m,'œ','Œ'));
 return out;
}
export function latinSchool(candidate,native,rules,{quantities=false,ligatures=true,verbStyle='full'}={}){
 const key=candidate.key;// La ficha escolar de et se enuncia como conjunción. Conservamos
 // el valor mixto cd de Collatinus para la lectura y la revisión.
 const pos=candidate.posRaw==='cd'&&candidate.lemma==='et'&&String(candidate.sourceId)==='7792'?'c':candidate.posRaw;
 const category=latinCategory[pos]??'other';
 const sensitive=!!(rules.targets[key]||rules.projections[key]||rules.recommendations[key]?.length);
 const original=native?.citation??null;
 let entry=null,status='pending',reason=null;
 if(sensitive){reason='T29: enunciado completo reservado; consultar fuentes y expediente por identidad';}
 else if(native?.status==='candidate'&&original?.complete||(!sensitive&&noSupine[candidate.sourceId]?.head===candidate.rawLemma&&noSupine[candidate.sourceId]?.entry===original?.entry)){ 
  if(verbStyle==='short'&&category==='verb')entry=original.shortComplete?original.short:null;
  else entry=original.entry;
  if(verbStyle==='full'&&entry&&noSupine[candidate.sourceId]?.head===candidate.rawLemma&&noSupine[candidate.sourceId]?.entry===entry)entry=entry.replace(/ (?=\()/u,', – ');
  if(entry){
   entry=entry.replace(/(?<![,\s])\s+–(?=\s+\()/u,', –').replace(/,(?!\s)/gu,', ');
   if(notes[pos]&&!entry.includes(notes[pos]))entry+=' '+notes[pos];
   status='proposal';
  }
 }else reason='Enunciado nativo incompleto o no disponible';
 // A quantified request must not silently return stripped principal parts.
 // Exact native raw head is available separately, not extrapolated to all slots.
 if(quantities&&entry){entry=null;status='pending';reason='Cantidades de todos los miembros aún no verificadas en la interfaz común';}
 const head=quantities?candidate.rawLemma:plainLatin(candidate.lemma??candidate.rawLemma);
 const display=x=>{const value=ligatures&&!quantities?ligateLatin(x,head):x;return quantities?value:value.replace(/\([^()]*\)|[jJ]/gu,m=>m==='j'?'i':m==='J'?'I':m);};
 return {category,status,entry:entry?display(entry):null,head:display(head),rawHead:candidate.rawLemma,
  native:sensitive?null:original,...(sensitive?{auditCitation:original}:{}),adjectiveEndings:original?.adjectiveEndings??null,reason,referenceOnly:sensitive,selected:null,certified:false};
}
export function renderEntry({language,kind='word',entry,meaning}){
 if(!['la','grc'].includes(language)||typeof entry!=='string'||!entry.trim()||typeof meaning!=='string'||!meaning.trim())throw TypeError('Complete explicit entry and gloss required');
 const runs=entry.split(/(\([^()]*\))/gu).filter(Boolean).map(text=>({text,italic:language==='la'&&!text.startsWith('(')}));
 const quotedMeaning=formatMeaning(meaning,kind);
 return {text:entry+': '+quotedMeaning,runs:[...runs,{text:': ',italic:false},{text:quotedMeaning,italic:false}],selected:null,certified:false};
}

// Native quantity notation is retained in witnesses. Contract a diphthong only
// if there is no separate quantity mark on the second vowel. Preserve hiatus.
export function ligateQuantifiedLatin(s,head=''){
 const key=plainLatin(head).toLowerCase().replace(/æ/g,'ae').replace(/œ/g,'oe');
 const norm=String(s).normalize('NFD');
 const collapse=(m,first,marks)=>((first===first.toUpperCase())?(first.toLowerCase()==='a'?'Æ':'Œ'):(first==='a'?'æ':'œ'))+marks;
 let out=/^aer/u.test(key)?norm:norm.replace(/([aA])([\u0304\u0306]*)[eE](?!\p{M})/gu,collapse);
 if(/^(?:proel|poen|foed|coep|coet|amoen|moen|croes|phoeb|oedip)/u.test(key))out=out.replace(/([oO])([\u0304\u0306]*)[eE](?!\p{M})/gu,collapse);
 return out.normalize('NFC');
}
