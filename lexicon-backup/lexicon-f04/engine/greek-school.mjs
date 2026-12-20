// Native original Eulexis readings only. No generated principal parts.
const one=(a,x)=>a?.length===1&&a[0]===x;
const uniq=a=>[...new Set(a)];
const normalize=s=>String(s??'').normalize('NFC');
const unmarked=r=>!r.dialects?.some(d=>!['attic','prose'].includes(d))&&!r.degrees?.length&&!r.tagFlags?.some(f=>['contr','adverbial','irreg_comp','irreg_superl'].includes(f));
const genderArticle={masculine:'ὁ',feminine:'ἡ',neuter:'τό'};
const strip=s=>normalize(s).normalize('NFD').replace(/[\u0300\u0301\u0342\u0313\u0314]/gu,'').normalize('NFC');
const word=s=>/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u.test(s);
const classical=r=>(!r.dialects?.length||r.dialects.includes('attic')||r.dialects.includes('prose'))&&!r.degrees?.length&&!r.tagFlags?.some(f=>['adverbial','irreg_comp','irreg_superl'].includes(f))&&word(normalize(r.surface));
const genderOrder=['masculine','feminine','neuter'];
const article=(g,number='singular')=>number==='plural'?{masculine:'οἱ',feminine:'αἱ',neuter:'τά'}[g]:genderArticle[g];
const notes={adverb:'(adv.)',conjunction:'(conj.)',preposition:'(prep.)',particle:'(part.)',interjection:'(interj.)',numeral:'(num.)'};
export function greekSchool(c,p){
 const base={head:c.lemma,rawHead:c.rawLemma,native:p,selected:null,certified:false};
 const out=(category,entry,reason=null,extra={})=>({...base,category,status:entry?'proposal':'pending',entry,reason,...extra});
 if(c.lemmaStatus!=='engine-attested'||!c.lemma)return out('other',null,'Descomposición: identidad no establecida');
 if(p.status!=='ok'||p.sourceId!==String(c.sourceId)||p.nextOffset!==null)return out('other',null,'Paradigma nativo incompleto');
 const rows=p.readings.filter(unmarked),head=normalize(c.lemma);
 const eligible=p.readings.filter(classical),slot=(number,gramCase,g)=>eligible.filter(r=>!r.moods.length&&r.grammaticalCases.includes(gramCase)&&one(r.numbers,number)&&(!g||r.genders.includes(g)));
 const evidence=(forms,number,gramCase,g)=>slot(number,gramCase,g).filter(r=>forms.includes(normalize(r.surface)));
 const headNoms=slot('singular','nominative').filter(r=>normalize(r.surface)===head);
 // Editorial category of the definite article, anchored to the pinned native identity.
 // Do not turn the relative pronoun or a near-accent candidate into an article.
 const articleFormsAttic=new Set('ὁ ἡ τό τοῦ τῆς τῷ τῇ τόν τήν οἱ αἱ τά τῶν τοῖς ταῖς τούς τάς τώ τοῖν'.split(' '));
 const articleSpelling=s=>normalize(s).normalize('NFD').replace(/\u0300/gu,'\u0301').normalize('NFC');
 if(c.source==='Eulexis'&&String(c.sourceId)==='65371'&&head==='ὁ'&&c.readings.some(r=>r.exact===true&&articleFormsAttic.has(articleSpelling(r.surface)))){
  const articleForms=[['masculine','ὁ'],['feminine','ἡ'],['neuter','τό']];
  const witnesses=articleForms.map(([g,f])=>evidence([f],'singular','nominative',g));
  if(witnesses.every(w=>w.length))return out('article','ὁ, ἡ, τό (art.)',null,{schoolWitnesses:witnesses.flat(),convention:'documented-definite-article'});
 }
 const parts=uniq(rows.flatMap(r=>r.partsOfSpeech??[]));
 const verbal=rows.some(r=>r.moods?.some(m=>m!=='participle'));
 const nom=rows.filter(r=>!r.moods.length&&r.grammaticalCases.includes('nominative')&&one(r.numbers,'singular'));
 if(verbal){if(nom.length)return out('other',null,'Lecturas verbales y nominales bajo una identidad; revisar');return out('verb',head,null,{convention:'present-lemma-only'});}
 if(parts.length===1&&notes[parts[0]]&&!nom.length)return out(parts[0],head+' '+notes[parts[0]]);
 if(parts.length>1&&!nom.length)return out('invariable',head,null,{categories:parts});
 const genders=uniq(nom.flatMap(r=>r.genders));
 // Elementary -ος/-ου nouns and first-class adjectives. Do not generate any
 // surface: restrict existing native records to an explicit shared stem.
 const plainHead=strip(head),stem=plainHead.endsWith('ος')?plainHead.slice(0,-2):null;
 if(stem&&headNoms.some(r=>r.genders.includes('masculine'))){
  const target=(g,endings)=>uniq(slot('singular','nominative',g).filter(r=>endings.some(end=>strip(r.surface)===stem+end)).map(r=>normalize(r.surface)));
  const m=target('masculine',['ος']),f=target('feminine',['ος','α','η']),n=target('neuter',['ον']);
  if(m.length===1&&m[0]===head&&f.length===1&&n.length===1){
   const suffix=(x,end)=>{const letters=normalize(x).normalize('NFD').match(/[^\p{M}]\p{M}*/gu)??[];return '–'+letters.slice(-end).join('').normalize('NFC');};
   const shared=f[0]===m[0],entry=shared?head+', '+suffix(n[0],2):head+', '+suffix(f[0],1)+', '+suffix(n[0],2);
   return out('nominal-multiple-genders',entry,null,{endings:shared?2:3,categoryPending:true,schoolWitnesses:[...evidence(m,'singular','nominative','masculine'),...evidence(f,'singular','nominative','feminine'),...evidence(n,'singular','nominative','neuter')],otherNominals:nom.filter(r=>![...m,...f,...n].includes(normalize(r.surface)))});
  }
  // If the source has feminine/neuter forms, don't recast it as a noun.
  const headG=uniq(headNoms.flatMap(r=>r.genders));
  if(genders.length===1&&headG.length===1&&!f.length&&!n.length){
   const gen=uniq(slot('singular','genitive',headG[0]).filter(r=>strip(r.surface)===stem+'ου').map(r=>normalize(r.surface)));
   if(gen.length===1)return out('noun',head+', '+gen[0]+' ('+article(headG[0])+')',null,{gender:headG[0],schoolWitnesses:evidence(gen,'singular','genitive',headG[0]),genitiveAlternatives:uniq(slot('singular','genitive',headG[0]).map(r=>normalize(r.surface)))});
  }
 }
 // Two-gender nominal with identical original nominative and genitive in
 // both genders. Keep the category provisional where the engine has no POS.
 const headG=uniq(headNoms.flatMap(r=>r.genders));
 if(genders.length===2&&headG.length===2&&headG.includes('masculine')&&headG.includes('feminine')){
  const g=uniq(rows.filter(r=>!r.moods.length&&r.grammaticalCases.includes('genitive')&&one(r.numbers,'singular')&&r.genders.includes('masculine')&&r.genders.includes('feminine')).map(r=>normalize(r.surface)));
  if(g.length===1)return out('nominal-multiple-genders',head+', '+g[0]+' (ὁ o ἡ)',null,{genders:headG,categoryPending:true,schoolWitnesses:evidence(g,'singular','genitive','masculine')});
 }
 // A lemma explicitly attested in the nominative plural, with no exact
 // singular head: preserve plural number, not a reconstructed singular.
 if(!headNoms.length){const pl=slot('plural','nominative').filter(r=>normalize(r.surface)===head),g=uniq(pl.flatMap(r=>r.genders));
  if(g.length===1){const gen=uniq(rows.filter(r=>!r.moods.length&&r.grammaticalCases.includes('genitive')&&one(r.numbers,'plural')&&r.genders.includes(g[0])).map(r=>normalize(r.surface)));
   if(gen.length===1)return out('nominal',head+', '+gen[0]+' ('+article(g[0],'plural')+'; pl.)',null,{gender:g[0],number:'plural',categoryPending:true,schoolWitnesses:[...pl,...evidence(gen,'plural','genitive',g[0])]});
  }
 }
 if(genders.length===1&&nom.some(r=>normalize(r.surface)===head)){
  const g=genders[0];const gen=uniq(rows.filter(r=>!r.moods.length&&r.grammaticalCases.includes('genitive')&&one(r.numbers,'singular')&&r.genders.includes(g)).map(r=>normalize(r.surface)));
  if(gen.length===1)return out('noun',head+', '+gen[0]+' ('+genderArticle[g]+')',null,{gender:g});
  return out('nominal',null,'Genitivos originales múltiples o ausentes',{genitives:gen});
 }
 if(genders.length===3){
  const forms=Object.fromEntries(['masculine','feminine','neuter'].map(g=>[g,uniq(nom.filter(r=>r.genders.includes(g)).map(r=>normalize(r.surface)))]));
  const [m,f,n]=Object.values(forms);
  if(m.length===1&&f.length===1&&n.length===1&&m[0]===head){
   if(m[0]===f[0]&&m[0]===n[0]){const gen=uniq(rows.filter(r=>!r.moods.length&&r.grammaticalCases.includes('genitive')&&one(r.numbers,'singular')).map(r=>normalize(r.surface)));if(gen.length===1)return out('nominal-multiple-genders',head+', '+gen[0],null,{endings:1,categoryPending:true});}
   else return out('nominal-multiple-genders',m[0]===f[0]?m[0]+', '+n[0]:[m[0],f[0],n[0]].join(', '),null,{endings:m[0]===f[0]?2:3,categoryPending:true});
  }
  return out('nominal-multiple-genders',null,'Variantes nominales múltiples; no escoger por orden',{forms});
 }
 return out('other',null,'Enunciado griego no determinado por evidencia inequívoca');
}
