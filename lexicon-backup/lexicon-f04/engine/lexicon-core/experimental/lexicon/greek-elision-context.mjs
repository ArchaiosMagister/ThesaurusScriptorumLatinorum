// Experimental Attic preposition elision. An expansion is a separate query,
// never a rewrite of the token, original analysis, candidate or source tag.
import {foldGreek,tokenizeGreek} from '../phraseology/greek-phraseology.mjs';
import {isWordGap} from '../phraseology/recognizer.mjs';
const definitions=[
 ['ἀπʼ','ἀπό','smooth'],['ἀφʼ','ἀπό','rough'],
 ['ἐπʼ','ἐπί','smooth'],['ἐφʼ','ἐπί','rough'],
 ['ὑπʼ','ὑπό','smooth'],['ὑφʼ','ὑπό','rough'],
 ['μετʼ','μετά','smooth'],['μεθʼ','μετά','rough'],
 ['κατʼ','κατά','smooth'],['καθʼ','κατά','rough'],
 ['ἀντʼ','ἀντί','smooth'],['ἀνθʼ','ἀντί','rough'],
 ['παρʼ','παρά','either'],['διʼ','διά','either']
];
// Explicit non-prepositions are queried only to measure negative controls;
// they can never enter a prepositional relation via this adapter.
const exclusions=[['δʼ','δέ'],['ἀλλʼ','ἀλλά'],['οὐδʼ','οὐδέ'],['μηδʼ','μηδέ'],['τʼ','τε']];
const profiles=new Map(definitions.map(([surface,query,breathing])=>[foldGreek(surface),{query,breathing,preposition:true}]));
for(const [surface,query] of exclusions)profiles.set(foldGreek(surface),{query,preposition:false});
const vowel=/^[αεηιουω]$/u;
const clusters=s=>[...s.normalize('NFD').toLowerCase().matchAll(/(\p{L})(\p{M}*)/gu)];
function breathingOf(word){
 const c=clusters(word);if(!c.length||!vowel.test(c[0][1]))return null;
 let marks=c[0][2];
 // Diphthongs carry the breathing on the second vowel. Do not treat
 // diaeresis as a diphthong. Missing breathings are out of scope.
 if(c[1]&&!/[\u0313\u0314]/u.test(marks)&&/^(αι|ει|οι|υι|αυ|ευ|ηυ|ου)$/u.test(c[0][1]+c[1][1])&&!c[1][2].includes('\u0308'))marks=c[1][2];
 return marks.includes('\u0314')?'rough':marks.includes('\u0313')?'smooth':null;
}
const overlap=(t,r)=>t.start<r.end&&r.start<t.end;
export function greekElisionProfile(surface){const key=foldGreek(surface);
 const p=profiles.get(key)??profiles.get(key.replace(/([πφτθρδλ])\u0313$/u,'$1’'));return p?{...p}:null;}
export function checkGreekElision(left,right,text){
 const p=greekElisionProfile(left.word);
 if(!p?.preposition||!isWordGap(text.slice(left.end,right.start)))return null;
 const breathing=breathingOf(right.word);
 // Smyth §124 D: Ionic retains smooth stops before rough breathing.
 // The only new admitted surface is independently attested in Hdt. 1.7.3.
 // This orthographic candidate still requires the exact native Ionic tag.
 if(breathing==='rough'&&p.breathing==='smooth'&&foldGreek(left.word)===foldGreek('ἀπʼ')&&foldGreek(right.word)===foldGreek('ὅτευ'))return {kind:'bounded-ionic-elision',original:left.word,query:p.query,following:right.word,breathing,dialect:'ionic'};
 if(!breathing||p.breathing!=='either'&&p.breathing!==breathing)return null;
 return {kind:'bounded-attic-elision',original:left.word,query:p.query,following:right.word,breathing};
}
export async function collectGreekElisionEvidence({core,text,protectedRanges=[]}={}){
 if(typeof text!=='string'||!Array.isArray(protectedRanges))throw TypeError('Expected Greek document');
 const eligible=tokenizeGreek(text).filter(t=>greekElisionProfile(t.word)&&!protectedRanges.some(r=>overlap(t,r)));
 const queries=[...new Set(eligible.map(t=>greekElisionProfile(t.word).query))],found=new Map();
 if(queries.length&&typeof core?.analyzeMany==='function'){
  try{
   const a=await core.analyzeMany(queries,{language:'grc',notation:'unicode',resolveDictionary:false});
   if(!Array.isArray(a)||a.length!==queries.length)throw Error('Invalid elision batch');
   queries.forEach((q,i)=>{
    const v=a[i];if(v?.language==='grc'&&v.input===q&&['ok','not-found','unavailable'].includes(v.status)&&Array.isArray(v.candidates)&&v.selected===null)found.set(q,structuredClone(v));
   });
  }catch{/* fail closed, do not manufacture a reading */}
 }
 return eligible.map(t=>{const profile=greekElisionProfile(t.word),analysis=found.get(profile.query)??null;return {start:t.start,end:t.end,exact:t.word,query:profile.query,status:analysis?.status??'unavailable',analysis:structuredClone(analysis)};});
}

// Ordinary identity lookup is a separate full-form query, not an attestation
// of the written elided form. Restrict to a known profile, a whole token,
// an immediately following vocalic word, and no protected ranges.
export function ordinaryGreekElision(span,text,protectedRanges=[]){
 const ts=tokenizeGreek(text),i=ts.findIndex(t=>t.start===span.start&&t.end===span.end&&t.word===span.exact),left=ts[i],right=ts[i+1];
 if(i<0||!left?.key||!right?.key||!isWordGap(text.slice(left.end,right.start))||protectedRanges.some(r=>left.start<r.end&&r.start<right.end))return null;
 const p=greekElisionProfile(left.word),breathing=breathingOf(right.word);
 if(!p||!breathing)return null;
 if(p.preposition){const v=checkGreekElision(left,right,text);if(v?.kind!=='bounded-attic-elision')return null;}
 // Do not assume that tau-apostrophe is always the particle te.
 else if(p.query==='τε')return null;
 return {kind:'ordinary-elision-expansion',original:left.word,query:p.query,following:right.word,breathing,preposition:p.preposition,scope:'identity-only',nativeReading:false,certified:false,selected:null};
}
