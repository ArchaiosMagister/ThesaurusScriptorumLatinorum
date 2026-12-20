// Experimental positive grammatical evidence, not a parser, a sense selector,
// a correction, or a filtering/ranking step. No source entry is rewritten.
import {candidateKey} from '../../portable-identity.mjs';
import {fold,tokenize,isWordGap} from '../phraseology/recognizer.mjs';
import {foldGreek,tokenizeGreek} from '../phraseology/greek-phraseology.mjs';
import {checkGreekElision} from './greek-elision-context.mjs';

export const CONTEXT_REVIEW_SCHEMA='lexicon-context-review/1';
const profiles={
 la:[
  ['ab','a ab','ablative'],['ex','e ex','ablative'],['de','de','ablative'],
  ['sine','sine','ablative'],['cum','cum','ablative'],['ad','ad','accusative'],
  ['per','per','accusative'],['apud','apud','accusative'],['contra','contra','accusative']
 ],
 grc:[
  ['ἐκ','ἐκ ἐξ','genitive'],['ἀπό','ἀπό','genitive'],['ἄνευ','ἄνευ','genitive'],
  ['πρό','πρό','genitive'],['ἐν','ἐν','dative'],['σύν','σύν','dative'],
  ['εἰς','εἰς ἐς','accusative']
 ]
};
// Restricted additional profiles, only when explicitly requested. Multiple
// allowed cases remain alternatives, not motion/location or sense decisions.
const extraProfiles={
 la:[
  ['a','abs',['ablative']],['ante','ante',['accusative']],['post','post',['accusative']],
  ['inter','inter',['accusative']],['propter','propter',['accusative']],
  ['trans','trans',['accusative']],['extra','extra',['accusative']],
  ['intra','intra',['accusative']],['ob','ob',['accusative']],
  ['iuxta','iuxta',['accusative']],['praeter','praeter',['accusative']],['pro','pro',['ablative']],['prae','prae',['ablative']],
  ['in','in',['accusative','ablative']],['sub','sub',['accusative','ablative']],
  ['super','super',['accusative','ablative']]
 ],
 grc:[
  ['ἀντί','ἀντί',['genitive']],['χωρίς','χωρίς',['genitive']],
  ['διά','διά',['genitive','accusative']],['κατά','κατά',['genitive','accusative']],
  ['μετά','μετά',['genitive','accusative']],['ὑπέρ','ὑπέρ',['genitive','accusative']],
  ['ἐπί','ἐπί',['genitive','dative','accusative']],['παρά','παρά',['genitive','dative','accusative']],
  ['περί','περί',['genitive','dative','accusative']],['πρός','πρός',['genitive','dative','accusative']],
  ['ὑπό','ὑπό',['genitive','dative','accusative']]
 ]
};
const articleForms=new Set('ὁ ἡ τό τοῦ τῆς τῷ τῇ τόν τήν οἱ αἱ τά τῶν τοῖς ταῖς τούς τάς τώ τοῖν'.split(' ').map(foldGreek));
const singleton=(r,k)=>Array.isArray(r[k])&&r[k].length===1?r[k][0]:null;
const includes=(r,k,v)=>Array.isArray(r[k])&&r[k].includes(v);
const common=(r,s,k)=>Array.isArray(r[k])&&Array.isArray(s[k])?[...new Set(r[k].filter(v=>s[k].includes(v)))]:[];
function readingRows(analysis,token,key,language){
 const rows=[];
 analysis.candidates.forEach((c,ci)=>{
  const identity=directKey(c,language);if(!identity)return;
  c.readings.forEach((r,ri)=>{
   if(alignedReading(r,token,key,language))rows.push({c,r,reference:ref(c,ci,r,ri,identity)});
  });
 });
 return rows;
}
function agreement(r,s,{article=false,leftGender=null,rightGender=null}={}){
 const number=singleton(r,'numbers');
 if(!number||number!==singleton(s,'numbers'))return [];
 const genders=common({genders:r.genders?.length?r.genders:leftGender?.genders},{genders:s.genders?.length?s.genders:rightGender?.genders},'genders');
 const cases=common(r,s,'grammaticalCases').filter(c=>!article||c!=='vocative');
 if(!cases.length)return [];
 return genders.map(gender=>({gender,number,cases:[...cases],
  ...(leftGender?{leftGenderEvidence:leftGender.provenance}:{}),...(rightGender?{rightGenderEvidence:rightGender.provenance}:{})}));
}
function nominal(r){
 return (!r.moods?.length||r.moods.every(m=>m==='participle'))&&!r.persons?.length&&
  !r.partsOfSpeech?.some(p=>['preposition','conjunction','adverb','particle','interjection','letter'].includes(p));
}
const accentedProcliticArticles=new Set(['ὅ','ἥ','οἵ','αἵ'].map(foldGreek));
function article(row,t,allowAccentedProclitic=false){
 return foldGreek(row.c.lemma)===foldGreek('ὁ')&&nominal(row.r)&&(articleForms.has(foldGreek(t.word))||
  (allowAccentedProclitic&&row.c.sourceId==='65371'&&row.r.exact===true&&accentedProcliticArticles.has(foldGreek(t.word))));
}
const possessiveAdjectives=new Set(['meus','tuus','suus','noster','uester','vester'].map(fold));
function latinNominalRole(row){
 if(row.c.posRaw==='n'&&nominal(row.r)&&!row.r.moods?.length)return 'noun';
 if((row.c.posRaw==='a'||row.c.posRaw==='ap'&&possessiveAdjectives.has(fold(row.c.lemma)))&&nominal(row.r)&&!row.r.moods?.length)return 'adjective';
 if(row.c.posRaw==='v'&&singleton(row.r,'moods')==='participle'&&nominal(row.r))return 'participle';
 return null;
}
const latinDemonstratives=new Set(['hic','ille','iste'].map(fold));
const latinIndefiniteDeterminers=new Set(['quidam'].map(fold));
// Exact native homographs verified against original readings. The two
// short-i genitives coexist with plural long-i readings and (regis) a verb.
const latinQuantityGenitives=new Map([
 ['regis',{id:'19239',lemma:'rex',competitors:new Map([['18931','regia'],['18944','regius'],['18950','rego']])}],
 ['patris',{id:'15877',lemma:'pater',competitors:new Map([['15892','patria'],['15899','patrius']])}]
]);
// A&G §§383–385: a restricted set of native adjective identities whose
// dative complement is attested grammar, not a decision about attachment.
const latinDativeAdjectives=new Map([['10210','idoneus'],['23151','utilis'],['20510','similis'],['9524','gratus'],['15320','opportunus']]);
function dativeAdjective(row){return latinNominalRole(row)==='adjective'&&latinDativeAdjectives.has(row.c.sourceId)&&fold(row.c.lemma)===fold(latinDativeAdjectives.get(row.c.sourceId));}
function latinDeterminer(row,allow){
 return ['p','ap','a'].includes(row.c.posRaw)&&allow.has(fold(row.c.lemma))&&nominal(row.r)&&!row.r.moods?.length&&row.r.genders?.length&&row.r.numbers?.length&&row.r.grammaticalCases?.length;
}
const deponentModels=new Set(['imitor','uereor','sequor','patior','morior','potior']);
function nativeDeponentModel(c){
 const g=c.gloss;
 return g&&String(g.sourceId)===String(c.sourceId)&&deponentModels.has(g.model)?g.model:null;
}
function perfectPair(part,aux,key){
 if(part.c.posRaw!=='v'||aux.c.posRaw!=='v'||key(aux.c.lemma)!==key('sum'))return null;
 const p=part.r,a=aux.r,voice=singleton(p,'voices'),model=nativeDeponentModel(part.c);
 if(singleton(p,'moods')!=='participle'||singleton(p,'tenses')!=='perfect'||
  !(['passive','deponent'].includes(voice)||voice==='active'&&model)||!includes(p,'grammaticalCases','nominative'))return null;
 const number=singleton(p,'numbers'),person=singleton(a,'persons'),mood=singleton(a,'moods'),tense=singleton(a,'tenses');
 if(!number||number!==singleton(a,'numbers')||![1,2,3].includes(person)||singleton(a,'voices')!=='active')return null;
 const possible=mood==='indicative'?{present:'perfect',imperfect:'pluperfect',future:'future-perfect'}:
  mood==='subjunctive'?{present:'perfect',imperfect:'pluperfect'}:{};
 if(!Object.hasOwn(possible,tense))return null;
 // Voice/meaning of the complete construction and deponent status are not
 // inferred from a morphological passive tag. Predicative uses remain possible.
 return {number,person,mood,possibleTense:possible[tense],participleVoice:voice,...(voice==='active'&&model?{nativeDeponentModel:model}:{})};
}
function pairRelations(g,d,ga,da,key,language,latinGrammar,{gap=null,modifierRows=null,nominalGap=null,genitiveGap=null,clauseWitness=null,greekBridge=null}={}){
 const left=readingRows(ga,g,key,language),right=readingRows(da,d,key,language),relations=new Map();
 function add(rule,l,r,traits,note){
  let h=relations.get(rule);
  if(!h){h={rule,left:{start:g.start,end:g.end,exact:g.word},right:{start:d.start,end:d.end,exact:d.word},
   pairs:[],note,selected:null,requiresConfirmation:true};relations.set(rule,h);}
  h.pairs.push({left:l.reference,right:r.reference,traits});
 }
 for(const l of left)for(const r of right){
  if(language==='grc'){
   const encliticTe=gap?.length===1&&foldGreek(gap[0].exact)===foldGreek('τε')&&gap[0].readings.some(v=>v.source==='Eulexis'&&v.sourceId==='89994'&&v.sourceTagId===8278&&v.sourceTag==='enclitic indeclform (particle)');
   if(article(l,g,encliticTe)&&!article(r,d)&&nominal(r.r)){
    for(const traits of agreement(l.r,r.r,{article:true})){
     if(greekBridge){
      if(r.r.moods?.length)continue;
      if(greekBridge.kind==='embedded-preposition-np'){
       const cases=traits.cases.filter(c=>!greekBridge.blocked.some(b=>b.case===c&&(!b.gender||b.gender===traits.gender&&b.number===traits.number)));
       if(cases.length)add('gapped-greek-article-agreement',l,r,{...traits,cases,gap:greekBridge.gap,gapKind:greekBridge.kind,embedded:greekBridge.embedded,...(greekBridge.orthography?{embeddedElision:greekBridge.orthography}:{})},'Posible concordancia externa con sintagma preposicional interpuesto, acreditado por las lecturas originales; no se determina la dependencia ni el valor del sintagma.');
      }else if(greekBridge.kind==='greek-long-coordinated-attributive'){
       const cases=traits.cases.filter(c=>c==='accusative'&&!greekBridge.blocked.some(b=>b.case===c&&(!b.gender||b.gender===traits.gender&&b.number===traits.number)));
       if(cases.length)add('gapped-greek-article-agreement',l,r,{...traits,cases,gap:greekBridge.gap,gapKind:greekBridge.kind,longElision:greekBridge.orthography},'Posible concordancia externa a través de dos grupos preposicionales coordinados, una relativa indefinida y un verbo finito; cada testigo es independiente. No constituye un análisis de dependencias ni determina el valor de los sintagmas.');
      }else if(greekBridge.kind==='particle-nominal-chain'){
       for(const c of traits.cases){
        const supporting=greekBridge.modifiers.filter(m=>includes(m.r,'grammaticalCases',c)&&includes(m.r,'genders',traits.gender)&&includes(m.r,'numbers',traits.number));
        for(const m of supporting)for(const pr of greekBridge.particle.readings)add('gapped-greek-article-agreement',l,r,{...traits,cases:[c],gap:[{...greekBridge.particle,readings:[pr]},{...greekBridge.anchor,readings:[m.reference]}],gapKind:greekBridge.kind},'Cadena nominal compatible tras partícula pospositiva; las etiquetas no garantizan la distinción sustantivo/adjetivo ni el núcleo.');
       }
      }
     }else if(genitiveGap){
      let cases=['bare-genitive','embedded-genitive-dative'].includes(genitiveGap.kind)?traits.cases.filter(c=>c!=='genitive'):traits.cases;
      if(genitiveGap.kind==='embedded-genitive-dative'&&r.r.moods?.length)continue;
      if(genitiveGap.kind==='disjoint-genitive'){
       // Both exterior and interior readings can be genitive, but none
       // of the aligned internal genitives may agree in gender/number
       // with this exterior pair. Do not equate POS or select a head.
       if(genitiveGap.competitors.some(m=>includes(m.r,'genders',traits.gender)&&includes(m.r,'numbers',traits.number)))continue;
       cases=traits.cases.filter(c=>c==='genitive');
      }
      if(cases.length)add('gapped-greek-article-agreement',l,r,{...traits,cases,gap:genitiveGap.gap,gapKind:genitiveGap.kind,...(genitiveGap.embedded?{embedded:genitiveGap.embedded}:{}),...(genitiveGap.competingCategory?{competingCategory:true}:{})},'Posible concordancia externa con genitivo interpuesto documentado; no determina la dependencia de ese genitivo ni excluye otras lecturas.');
     }else if(modifierRows){
      // Three-way compatibility is not a dependency parse. Retain the exact
      // intervening readings supporting each individual case.
      for(const c of traits.cases){
       const supporting=modifierRows.rows.filter(m=>includes(m.r,'grammaticalCases',c)&&includes(m.r,'genders',traits.gender)&&includes(m.r,'numbers',traits.number));
       if(supporting.length)add('gapped-greek-article-agreement',l,r,{...traits,cases:[c],gap:[{...modifierRows.anchor,readings:supporting.map(m=>m.reference)}]},'Cadena nominal compatible; no determina cuál es el núcleo ni excluye un uso pronominal.');
      }
     }else add(gap?'gapped-greek-article-agreement':'adjacent-greek-article-agreement',l,r,{...traits,...(gap?{gap}:{}),...(clauseWitness?{contextWitness:clauseWitness}: {})},clauseWitness?'Posible concordancia a través de partícula pospositiva con evidencia verbal próxima; no determina si el artículo tiene uso pronominal.':gap?'Concordancia a través de una partícula documentada; no demuestra función sintáctica.':'Concordancia compatible con un artículo; no demuestra la función ni distingue sustantivo, adjetivo sustantivado o participio.');
    }
   }
  }else{
   const a=latinNominalRole(l)??(nominalGap?.kind==='personal-pronoun'&&latinDeterminer(l,latinDemonstratives)?'demonstrative':null),b=latinNominalRole(r);
   if((!gap||nominalGap)&&((a==='noun'&&['adjective','participle'].includes(b))||(b==='noun'&&['adjective','participle','demonstrative'].includes(a)))){
    const leftGender=a==='noun'&&!l.r.genders?.length?latinGrammar?.genderFor(l.c,l.r):null,
     rightGender=b==='noun'&&!r.r.genders?.length?latinGrammar?.genderFor(r.c,r.r):null;
    for(const traits of agreement(l.r,r.r,{leftGender,rightGender})){
     if(nominalGap?.kind==='preposition'&&a==='noun')continue;
     if(nominalGap?.kind==='personal-pronoun'&&(!['adjective','demonstrative'].includes(a)||b!=='noun'))continue;
     if(nominalGap?.kind==='genitive-nominal-competition'&&(a!=='adjective'||b!=='noun'))continue;
     if(nominalGap?.kind==='adjective-dative-complement'&&!((a==='noun'&&dativeAdjective(r))||(b==='noun'&&dativeAdjective(l))))continue;
     if(nominalGap?.kind==='indefinite-determiner'&&(a!=='adjective'||b!=='noun'||!includes(nominalGap.modifier.r,'genders',traits.gender)||!includes(nominalGap.modifier.r,'numbers',traits.number)))continue;
     let cases=nominalGap?.cases?traits.cases.filter(c=>nominalGap.cases.includes(c)):traits.cases;
     if(nominalGap?.kind==='coordinated-genitive-nouns'&&(!['adjective','participle'].includes(a)||b!=='noun'))continue;
     if(nominalGap?.kind==='interposed-comparative-adverb'){
      if(a!=='adjective'||b!=='noun')continue;
      cases=cases.filter(c=>!nominalGap.competitors.some(m=>includes(m.r,'grammaticalCases',c)&&includes(m.r,'numbers',traits.number)&&(!m.r.genders?.length||includes(m.r,'genders',traits.gender))));
     }
     if(nominalGap?.kind==='personal-pronoun'&&nominalGap.contextWitness?.contrast&&(traits.gender!=='neuter'||traits.number!=='singular'||a!=='adjective'||b!=='noun'))continue;
     if(nominalGap?.kind==='latin-interposed-cum-np'&&(a!=='participle'||b!=='noun'||l.reference.identity!==nominalGap.leftReading.identity||l.reference.readingIndex!==nominalGap.leftReading.readingIndex||l.r.sourceTag!=='participle perfect passive '+traits.gender+' accusative '+traits.number))continue;
     if(nominalGap?.kind==='coordinated-gerundive'){
      const m=nominalGap.modifier;
      if(a!=='participle'||b!=='noun'||l.reference.identity!==m.reference.identity||l.reference.identity!==nominalGap.leftReading.identity||l.reference.readingIndex!==nominalGap.leftReading.readingIndex||singleton(l.r,'tenses')!=='perfect'||singleton(l.r,'voices')!=='passive'||!includes(m.r,'genders',traits.gender)||!includes(m.r,'numbers',traits.number))continue;
      cases=cases.filter(c=>includes(m.r,'grammaticalCases',c));
     }
     if(['disjoint-participle','disjoint-participle-homograph'].includes(nominalGap?.kind)){
      if(a!=='adjective'||b!=='noun'||l.reference.identity!==nominalGap.leftReading.identity||l.reference.readingIndex!==nominalGap.leftReading.readingIndex)continue;
      cases=cases.filter(c=>!nominalGap.competitors.some(m=>includes(m.r,'grammaticalCases',c)&&includes(m.r,'numbers',traits.number)&&(!m.r.genders?.length||includes(m.r,'genders',traits.gender))));
     }
     if(cases.length)add(nominalGap?'gapped-latin-nominal-agreement':'adjacent-latin-nominal-agreement',l,r,{...traits,cases,leftRole:a,rightRole:b,...(nominalGap?{gap:nominalGap.gap,gapKind:nominalGap.kind,...(nominalGap.embedded?{embedded:nominalGap.embedded}:{}),...(nominalGap.gapCase?{gapCase:nominalGap.gapCase,contextWitness:nominalGap.contextWitness}:{}),...(nominalGap.precedingGovernor?{precedingGovernor:nominalGap.precedingGovernor}:{})}:{})},nominalGap?'Concordancia discontinua compatible con lecturas verificadas; no demuestra la dependencia ni excluye otras construcciones.':'Concordancia morfológica posible; no prueba dependencia, aposición ni función sintáctica.');
    }
   }
   for(const [p,s,order] of [[l,r,'participle-auxiliary'],[r,l,'auxiliary-participle']]){
    const traits=perfectPair(p,s,key);
    if(traits&&!nominalGap)add(gap?'gapped-latin-perfect-construction':'adjacent-latin-perfect-construction',l,r,{...traits,order,...(gap?{gap}:{})},gap?'Posible perfecto perifrástico con adverbio intercalado; no inferir alcance de la negación, voz semántica ni dependencia.':'Posible perfecto perifrástico; conservar también la lectura predicativa y no inferir voz semántica.');
   }
  }
 }
 return [...relations.values()];
}


// Bounded discontinuities. The allowlists specify syntactically plausible
// transparent tokens, but each must still have aligned native lexical evidence.
// Never skip an arbitrary word or cross punctuation/protected text.
const greekPrepParticles=new Set(['δέ','μέν','γάρ','οὖν','γε','δή','τε','γοῦν'].map(foldGreek));
const greekArticleParticles=new Set(['τε','γοῦν'].map(foldGreek));
const greekPostpositiveArticleParticles=new Set(['δέ','μέν'].map(foldGreek));
const latinPerfectAdverbs=new Set(['non','iam','tum','etiam','quoque'].map(fold));
const latinNominalAdverbs=new Set(['non','iam','tum','etiam','quoque','statim','interdum','magis'].map(fold));
const latinPersonalPronouns=new Set(['ego','tu','nos','uos','vos'].map(fold));
function anchorOf(t){return {start:t.start,end:t.end,exact:t.word};}
function transparent(t,a,key,language,allow){
 if(!a||!allow.has(key(t.word)))return null;
 const matches=readingRows(a,t,key,language).filter(({c,r})=>key(c.lemma)===key(t.word)&&
  !r.grammaticalCases?.length&&!r.moods?.length&&!r.persons?.length&&
  (language==='la'?c.posRaw==='d':r.partsOfSpeech?.some(p=>['particle','conjunction','adverb'].includes(p))));
 return matches.length?{...anchorOf(t),readings:matches.map(m=>m.reference)}:null;
}
function appendContextRisks(hints,rows,language){
 // Expose competition, not a heuristic replacement of the original readings.
 // An apparent local relation can coexist with a different lexical category.
 for(const h of hints){
  const risks=[];
  if(h.governor){
   const all=rows.get(h.governor.start)??[];
   if(language==='la'&&all.some(({c})=>['d','c','rd','cr'].includes(c.posRaw)))risks.push('governor-category-ambiguous');
   if(h.allowedCases?.length>1)risks.push('multiple-regimes');
   if(h.orthography?.kind==='bounded-ionic-elision')risks.push('ionic-psilosis-hypothesis');
   if(hints.some(o=>o!==h&&o.governor?.start===h.governor.start&&o.dependent?.start!==h.dependent.start&&(['genitive-dependent','latin-genitive-quantity-homograph-dependent'].includes(o.gapKind)||['genitive-dependent','latin-genitive-quantity-homograph-dependent'].includes(h.gapKind))))risks.push('competing-governed-head');
  }
  if(h.rule==='gapped-latin-nominal-agreement')risks.push('gapped-nominal-attachment-unresolved');
  if(['latin-genitive-dependent','latin-genitive-homograph-dependent','latin-genitive-quantity-homograph-dependent'].includes(h.gapKind)||h.pairs?.some(p=>['embedded-genitive-np','bare-genitive','disjoint-genitive'].includes(p.traits.gapKind)))risks.push('embedded-genitive-attachment-unresolved');
  if(h.rule==='gapped-greek-article-agreement'&&h.pairs?.some(p=>p.traits.contextWitness))risks.push('postpositive-article-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='personal-pronoun'))risks.push('personal-pronoun-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.leftRole==='demonstrative'))risks.push('demonstrative-pronominal-use-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='indefinite-determiner'))risks.push('indefinite-determiner-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='genitive-nominal-competition'))risks.push('genitive-nominal-role-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='adjective-dative-complement'))risks.push('adjective-dative-attachment-unresolved');
  if(['latin-genitive-homograph-dependent','latin-genitive-quantity-homograph-dependent'].includes(h.gapKind)||h.pairs?.some(p=>p.traits.gapKind==='disjoint-participle-homograph'||p.traits.gapKind==='disjoint-genitive'&&p.traits.competingCategory))risks.push('interposed-category-ambiguous');
  if(h.gapKind==='latin-genitive-quantity-homograph-dependent')risks.push('quantity-homograph-unresolved');
  if(h.pairs?.some(p=>['disjoint-participle','disjoint-participle-homograph'].includes(p.traits.gapKind)))risks.push('interposed-participle-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='coordinated-genitive-nouns'))risks.push('coordinated-genitive-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='interposed-comparative-adverb'))risks.push('comparative-adverb-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='coordinated-gerundive'))risks.push('coordinated-gerundive-attachment-unresolved');
  if(h.pairs?.some(p=>['embedded-preposition-np','latin-interposed-cum-np'].includes(p.traits.gapKind)))risks.push('embedded-preposition-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='embedded-genitive-dative'))risks.push('embedded-genitive-dative-attachment-unresolved');
  if(h.pairs?.some(p=>p.traits.embeddedElision))risks.push('embedded-elision-expansion');
  if(h.pairs?.some(p=>p.traits.gapKind==='particle-nominal-chain'))risks.push('postpositive-nominal-head-unresolved');
  if(h.pairs?.some(p=>p.traits.gapKind==='greek-long-coordinated-attributive'))risks.push('long-coordinated-attributive-attachment-unresolved');
  if(h.rule.endsWith('-latin-nominal-agreement')){
   const modifier=h.pairs.flatMap(p=>p.traits.leftRole==='adjective'||p.traits.leftRole==='participle'||p.traits.leftRole==='demonstrative'?[h.left.start]:p.traits.rightRole==='adjective'||p.traits.rightRole==='participle'?[h.right.start]:[]);
   if(hints.some(o=>o!==h&&o.rule.endsWith('-latin-nominal-agreement')&&(o.left.start!==h.left.start||o.right.start!==h.right.start)&&[o.left.start,o.right.start].some(n=>modifier.includes(n))))risks.push('competing-nominal-neighbour');
  }
  const references=[...(h.governor?.readings??[]),...(h.dependent?.readings??[]),...(h.gap??[]).flatMap(g=>g.readings??[]),...(h.pairs??[]).flatMap(p=>[p.left,p.right,...(p.traits.gap??[]).flatMap(g=>g.readings??[]),...(p.traits.contextWitness?.readings??[])])];
  if(references.some(r=>r?.editorialCorrection)||h.pairs?.some(p=>[p.traits.leftGenderEvidence,p.traits.rightGenderEvidence].some(g=>g?.type==='documented-native-plural-gender')))risks.push('editorial-morphology-evidence');
  if(risks.length)h.risks=risks;
 }
}

const copy=v=>structuredClone(v);
const intersects=(a,b)=>a.start<b.end&&b.start<a.end;
const sourceOf=language=>language==='la'?'Collatinus':'Eulexis';
const nonempty=v=>typeof v==='string'&&v.length>0;
const validWord=(word,language)=>language==='la'?/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(word):/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u.test(word);
function directKey(c,language){
 if(c?.source!==sourceOf(language)||c.lemmaStatus!=='engine-attested'||!nonempty(c.lemma)||!Array.isArray(c.readings)||c.prefixes?.length)return null;
 try{return candidateKey(c);}catch{return null;}
}
function alignedReading(r,t,key,language){
 return r&&typeof r.surface==='string'&&validWord(r.surface,language)&&key(r.surface)===key(t.word)&&
  Number.isInteger(r.sourceTagId)&&r.sourceTagId>=0&&nonempty(r.sourceTag)&&
  (language==='la'?!r.enclitic:r.exact===true);
}
function ref(c,ci,r,ri,identity){
 return {candidateIndex:ci,readingIndex:ri,identity,source:c.source,sourceId:c.sourceId,
  lemma:c.lemma,sourceTagId:r.sourceTagId,sourceTag:r.sourceTag,...(r.editorialCorrection?{editorialCorrection:structuredClone(r.editorialCorrection),effectiveMorphology:r.effectiveMorphology}:{}),...(r.sourceOrthography?{sourceOrthography:structuredClone(r.sourceOrthography)}:{})};
}
function checkedRanges(text,ranges){
 if(!Array.isArray(ranges)||ranges.some(r=>!r||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.end<=r.start||r.end>text.length))throw TypeError('Invalid protected ranges');
 return ranges;
}
// The caller may pass evidence() from either experimental phraseology document.
// Verify exact offsets, input and language independently. Stale or duplicated
// evidence is unusable, and gaps/punctuation/protected spans block a pair.
export function reviewGrammaticalContext({text,language,evidence=[],protectedRanges=[],extended=false,discontinuous=false,latinGrammar=null,elisionEvidence=[]}={}){
 if(typeof text!=='string'||!['la','grc'].includes(language)||!Array.isArray(evidence)||!Array.isArray(elisionEvidence)||typeof extended!=='boolean'||typeof discontinuous!=='boolean'||latinGrammar!==null&&typeof latinGrammar?.genderFor!=='function')throw TypeError('Exact document, language and evidence required');
 const ranges=checkedRanges(text,protectedRanges);
 const key=language==='la'?fold:foldGreek,tokens=(language==='la'?tokenize:tokenizeGreek)(text),byStart=new Map();
 for(const ev of evidence){
  if(!ev||!Number.isInteger(ev.start))continue;
  if(byStart.has(ev.start))byStart.set(ev.start,null);else byStart.set(ev.start,ev);
 }
 function aligned(t){
  if(t.abbreviation||!validWord(t.word,language)||ranges.some(r=>intersects(t,r)))return null;
  const ev=byStart.get(t.start),a=ev?.analysis;
  return ev?.end===t.end&&ev.exact===t.word&&ev.status==='ok'&&a?.status==='ok'&&a.language===language&&a.input===t.word.normalize('NFC')&&Array.isArray(a.candidates)?a:null;
 }
 const hints=[],activeProfiles=extended?[...profiles[language],...extraProfiles[language]]:profiles[language];
 function prepositionHints(g,d,ga,da,gap=null,orthography=null,gapKind=null){
  const queryToken=orthography?{...g,word:orthography.query}:g;
  for(const [lemma,surfaces,regime] of activeProfiles){
   if(!surfaces.split(' ').map(key).includes(key(queryToken.word)))continue;
   const governors=[],allowedCases=Array.isArray(regime)?regime:[regime];
   ga.candidates.forEach((c,ci)=>{
    const identity=directKey(c,language);
    // Latin r is the pinned motor's preposition POS; Greek uses the exact
    // decoded source tag. The numeral or conjunction is never a governor.
    if(!identity||![lemma,...surfaces.split(' ')].map(key).includes(key(c.lemma)))return;
    if(language==='la'&&lemma==='cum'&&c.posRaw==='rd'&&!mixedCumAllowed(g,d,ga,da))return;
    c.readings.forEach((r,ri)=>{
     if(!alignedReading(r,queryToken,key,language))return;
     if(language==='la'?(c.posRaw==='r'||extended&&(((lemma==='post'||lemma==='cum')&&c.posRaw==='rd')||(lemma==='praeter'&&c.posRaw==='cr'))):Array.isArray(r.partsOfSpeech)&&r.partsOfSpeech.includes('preposition'))
      governors.push({...ref(c,ci,r,ri,identity),...(orthography?{query:orthography.query,sourceSurface:r.surface}:{})});
    });
   });
   if(!governors.length)continue;
   for(const expectedCase of allowedCases){
   if(gapKind==='genitive-dependent'&&expectedCase==='genitive')continue;
   const dependents=[];
   da.candidates.forEach((c,ci)=>{
    const identity=directKey(c,language);if(!identity)return;
    c.readings.forEach((r,ri)=>{
     if((orthography?.kind!=='bounded-ionic-elision'||c.sourceId==='65430'&&key(c.lemma)===key('ὅστις')&&r.sourceTagId===1260&&r.sourceTag==='masc/neut gen sg (epic ionic)')&&alignedReading(r,d,key,language)&&Array.isArray(r.grammaticalCases)&&r.grammaticalCases.includes(expectedCase)&&(!gapKind||nominal(r)&&r.numbers?.length&&(language==='la'?c.posRaw==='n'&&!r.moods?.length:r.genders?.length))&&(gapKind!=='latin-genitive-quantity-homograph-dependent'||singleton(r,'numbers')==='singular'))
      dependents.push(ref(c,ci,r,ri,identity));
    });
   });
   if(!dependents.length)continue;
   hints.push({rule:orthography?'elided-preposition-case':gap?'gapped-preposition-case':'adjacent-preposition-case',expectedCase,...(orthography?{orthography}:{}),...(gap?{gap}:{}),...(gapKind?{gapKind}:{}),...(allowedCases.length>1?{allowedCases:[...allowedCases]}:{}),
    governor:{start:g.start,end:g.end,exact:g.word,readings:governors},
    dependent:{start:d.start,end:d.end,exact:d.word,readings:dependents},
    note:orthography?'Consulta separada de la preposición plena compatible con esta elisión; no es una lectura directa de la forma escrita.':gapKind==='latin-genitive-quantity-homograph-dependent'?'Posible genitivo singular interpuesto entre la preposición y un sustantivo singular. Las lecturas plurales de distinta cantidad y las verbales se conservan; puede existir otro régimen inmediato.':gapKind==='latin-genitive-homograph-dependent'?'Posible núcleo nominal regido a través de un genitivo singular documentado. Se conserva además la lectura verbal homógrafa de segunda persona; no se decide la dependencia.':gapKind==='latin-genitive-dependent'?'Posible núcleo nominal regido a través de un genitivo documentado, que no admite el régimen inmediato de esta preposición.':gapKind==='genitive-dependent'?'Posible régimen de un núcleo posterior con genitivo interpuesto. Compite con el régimen directo del genitivo; requiere revisión sintáctica.':gap?'Régimen compatible a través de partículas documentadas; no se determina la dependencia ni se descartan otras lecturas.':extended&&language==='la'&&lemma==='praeter'?'Posible uso preposicional de praeter; conservar la alternativa conjuntiva.':extended&&language==='la'&&lemma==='post'?'Posible uso preposicional de post; conservar la lectura adverbial.':allowedCases.length>1?'Régimen múltiple: caso compatible, no selección de caso, sentido ni valor espacial.':'La lectura es compatible con el régimen de esta preposición si ambas formas están vinculadas sintácticamente. La proximidad no demuestra esa relación.',
    selected:null,requiresConfirmation:true});
   }
  }
 }
 const rows=new Map();
 const elisions=new Map();for(const e of elisionEvidence){if(!e||!Number.isInteger(e.start))continue;elisions.set(e.start,elisions.has(e.start)?null:e);}
 function evidenceFor(t){const a=aligned(t);if(a&& !rows.has(t.start))rows.set(t.start,readingRows(a,t,key,language));return a;}
 function safeSpan(i,j){
  const span={start:tokens[i].start,end:tokens[j].end};
  if(ranges.some(r=>intersects(span,r)))return false;
  for(let k=i;k<j;k++)if(!isWordGap(text.slice(tokens[k].end,tokens[k+1].start)))return false;
  return true;
 }
 function mixedCumAllowed(g,d,ga,da){
  // The added rd reading for cum is category-ambiguous. A nearby finite
  // subjunctive is a reason to abstain, NOT proof of a subordinate clause.
  // An independently compatible adjective before cum can support the
  // prepositional analysis, including with a following subjunctive.
  const i=tokens.findIndex(t=>t.start===g.start);
  if(i<0||tokens[i+1]?.start!==d.start)return false;
  if(i>0&&safeSpan(i-1,i+1)){
   const prev=tokens[i-1],pa=evidenceFor(prev),prep=readingRows(ga,g,key,language).filter(m=>key(m.c.lemma)===key('cum')&&['r','rd'].includes(m.c.posRaw));
   if(pa&&prep.length){
    const gap=[{...anchorOf(g),readings:prep.map(m=>m.reference)}];
    const compatible=pairRelations(prev,d,pa,da,key,language,latinGrammar,{gap,nominalGap:{kind:'preposition',gap,cases:['ablative']}});
    if(compatible.some(h=>h.rule==='gapped-latin-nominal-agreement'))return true;
   }
  }
  for(let j=i+2;j<tokens.length&&j<=i+6&&safeSpan(i,j);j++){
   const t=tokens[j];evidenceFor(t);
   if((rows.get(t.start)??[]).some(m=>m.c.posRaw==='v'&&includes(m.r,'moods','subjunctive')&&m.r.persons?.length))return false;
  }
  return true;
 }
 for(let i=0;i<tokens.length-1;i++){
  const g=tokens[i],d=tokens[i+1],ga=evidenceFor(g),da=evidenceFor(d);
  if(!da||!safeSpan(i,i+1))continue;
  if(extended&&language==='grc'){
   const orthography=checkGreekElision(g,d,text),ev=elisions.get(g.start),a=ev?.analysis;
   if(orthography&&ev?.end===g.end&&ev.exact===g.word&&ev.query===orthography.query&&ev.status==='ok'&&a?.status==='ok'&&a.language==='grc'&&a.input===orthography.query&&a.selected===null&&Array.isArray(a.candidates))prepositionHints(g,d,a,da,null,orthography);
  }
  if(!ga)continue;
  prepositionHints(g,d,ga,da);
  if(extended)hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar));
 }
 if(extended&&discontinuous)for(let i=0;i<tokens.length-2;i++){
  const g=tokens[i],mid=tokens[i+1],ga=evidenceFor(g),ma=evidenceFor(mid);
  if(!ga||!ma||!safeSpan(i,i+2))continue;
  const d=tokens[i+2],da=evidenceFor(d);if(!da)continue;
  if(language==='la'){
   const proof=transparent(mid,ma,key,language,latinPerfectAdverbs);
   if(proof)hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap:[proof]}));
   // One explicitly verified bridge, never arbitrary hyperbaton.
   const middle=rows.get(mid.start)??[];
   const refs=rs=>({...anchorOf(mid),readings:rs.map(m=>m.reference)});
   const adv=transparent(mid,ma,key,language,latinNominalAdverbs);
   let nominalGap=adv?{kind:'adverb',gap:[adv]}:null;
   if(!nominalGap&&middle.length&&middle.every(m=>m.c.posRaw==='n'&&nominal(m.r))){
    const genitive=middle.filter(m=>includes(m.r,'grammaticalCases','genitive'));
    const competition=hints.some(h=>h.rule==='adjacent-latin-nominal-agreement'&&((h.left.start===g.start&&h.right.start===mid.start)||(h.left.start===mid.start&&h.right.start===d.start)));
    if(genitive.length&&!competition)nominalGap={kind:'genitive',gap:[refs(genitive)]};
   }
   if(!nominalGap&&middle.length&&middle.every(m=>m.c.posRaw==='v'&&['indicative','subjunctive','imperative'].includes(singleton(m.r,'moods'))&&singleton(m.r,'persons')!==null))nominalGap={kind:'finite-verb',gap:[refs(middle)]};
   if(!nominalGap&&key(mid.word)===key('namque')){
    const particle=middle.filter(m=>m.c.posRaw==='c'&&key(m.c.lemma)===key('namque')&&!m.r.grammaticalCases?.length&&!m.r.moods?.length);
    if(particle.length===middle.length&&particle.length)nominalGap={kind:'documented-particle',gap:[refs(particle)]};
   }
   if(!nominalGap)for(const [lemma,surfaces,regime] of activeProfiles){
    if(!surfaces.split(' ').map(key).includes(key(mid.word)))continue;
    const prep=middle.filter(m=>[lemma,...surfaces.split(' ')].map(key).includes(key(m.c.lemma))&&(m.c.posRaw==='r'||lemma==='cum'&&m.c.posRaw==='rd'||lemma==='post'&&m.c.posRaw==='rd'));
    if(prep.length){nominalGap={kind:'preposition',gap:[refs(prep)],cases:Array.isArray(regime)?regime:[regime]};break;}
   }
   if(nominalGap)hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap:nominalGap.gap,nominalGap}));
   // Wholly genitive-plural bridge: a perfect participle or native
   // noun/adjective lexical pair of the same head may be substantival.
   // Outer agreement must use a distinct non-genitive case.
   if(!nominalGap&&middle.length&&middle.every(m=>{
    const role=latinNominalRole(m);
    return singleton(m.r,'grammaticalCases')==='genitive'&&singleton(m.r,'numbers')==='plural'&&
     (['noun','adjective'].includes(role)||role==='participle'&&singleton(m.r,'tenses')==='perfect'&&singleton(m.r,'voices')==='passive');
   })){
    const nouns=middle.filter(m=>latinNominalRole(m)==='noun'),parts=middle.filter(m=>latinNominalRole(m)==='participle'),adjs=middle.filter(m=>latinNominalRole(m)==='adjective');
    const sameHead=nouns.some(n=>adjs.some(a=>key(n.c.lemma)===key(a.c.lemma)));
    if(parts.length||sameHead)for(const m of [...nouns,...parts]){
     const gap=[refs([m])],embedded={case:'genitive',number:'plural',sourceRole:latinNominalRole(m)};
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'genitive-nominal-competition',gap,embedded,cases:['nominative','accusative','ablative','dative']}}));
    }
   }
   // A single interposed dative nominal may be an adjective complement.
   // Preserve noun/adjective homographs and ablative readings; a finite
   // verb or other non-nominal bridge cannot be skipped by this rule.
   if(!nominalGap&&middle.length&&middle.every(m=>['noun','adjective'].includes(latinNominalRole(m)))){
    for(const m of middle.filter(m=>latinNominalRole(m)==='noun'&&singleton(m.r,'grammaticalCases')==='dative'&&singleton(m.r,'numbers')!==null)){
     const gap=[refs([m])],embedded={case:'dative',number:singleton(m.r,'numbers'),sourceRole:'noun'};
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'adjective-dative-complement',gap,embedded,cases:['nominative','accusative','ablative']}}));
    }
   }
   // One first/second-person pronoun with a non-shared accusative or
   // dative reading, adjective before noun, and a nearby finite verb.
   // Keep the exact pronoun reading and case; never select its function.
   if(!nominalGap&&middle.length&&middle.every(m=>m.c.posRaw==='p'&&latinPersonalPronouns.has(key(m.c.lemma))&&nominal(m.r))){
    let contextWitness=null;
    for(let j=i+3;j<tokens.length&&j<=i+5&&safeSpan(i,j);j++){
     const t=tokens[j];evidenceFor(t);
     const verbal=(rows.get(t.start)??[]).filter(m=>m.c.posRaw==='v'&&['indicative','subjunctive','imperative'].includes(singleton(m.r,'moods'))&&singleton(m.r,'persons')!==null);
     if(verbal.length){contextWitness={...anchorOf(t),readings:verbal.map(m=>m.reference)};break;}
    }
    if(!contextWitness&&i>0&&key(tokens[i-1].word)===key('non')&&tokens[i+6]&&key(tokens[i+3].word)===key('sed')&&safeSpan(i-1,i+2)&&safeSpan(i+3,i+6)&&/^\s*,\s+$/u.test(text.slice(d.end,tokens[i+3].start))&&!ranges.some(r=>intersects({start:tokens[i-1].start,end:tokens[i+6].end},r))){
     const neg=tokens[i-1],con=tokens[i+3],x=tokens[i+4],y=tokens[i+5],v=tokens[i+6];
     const na=evidenceFor(neg),ca=evidenceFor(con),xa=evidenceFor(x),ya=evidenceFor(y),va=evidenceFor(v);
     const negative=transparent(neg,na,key,language,latinNominalAdverbs);
     const conjunction=(rows.get(con.start)??[]).find(m=>m.c.posRaw==='c'&&key(m.c.lemma)===key('sed')&&m.r.sourceTagId===416);
     const verbal=(rows.get(v.start)??[]).filter(m=>m.c.posRaw==='v'&&singleton(m.r,'moods')==='indicative'&&singleton(m.r,'persons')===1&&singleton(m.r,'numbers')==='singular');
     if(negative&&ca&&conjunction&&xa&&ya&&va&&verbal.length){
      const witness=pairRelations(x,y,xa,ya,key,language,latinGrammar).flatMap(h=>h.pairs).find(p=>p.traits.leftRole==='adjective'&&p.traits.rightRole==='noun'&&p.traits.cases.includes('ablative'));
      if(witness)contextWitness={...anchorOf(v),readings:verbal.map(m=>m.reference),contrast:{negative,conjunction:{...anchorOf(con),readings:[conjunction.reference]},nominal:[{...anchorOf(x),readings:[witness.left]},{...anchorOf(y),readings:[witness.right]}],gender:witness.traits.gender,number:witness.traits.number}};
     }
    }
    if(contextWitness)for(const m of middle)for(const gapCase of ['accusative','dative']){
     if(!includes(m.r,'grammaticalCases',gapCase)||contextWitness.contrast&&(gapCase!=='accusative'||key(mid.word)!==key('me')||m.c.sourceId!=='7362'))continue;
     const gap=[refs([m])],cases=contextWitness.contrast?['ablative']:['nominative','accusative','ablative','dative'].filter(c=>c!==gapCase);
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'personal-pronoun',gap,gapCase,contextWitness,cases}}));
    }
   }
   // An explicitly identified indefinite determiner is a three-way
    // agreement witness, not a decision about adjectival/pronominal use.
    if(!nominalGap)for(const m of middle.filter(m=>latinDeterminer(m,latinIndefiniteDeterminers))){
     const gap=[refs([m])];
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'indefinite-determiner',gap,modifier:m,cases:m.r.grammaticalCases}}));
    }
    // A nominal genitive may intervene before the governed noun only if
   // none of its readings has any case admitted by that preposition.
   const regime=activeProfiles.find(([,surfaces])=>surfaces.split(' ').map(key).includes(key(g.word)))?.[2];
   if(regime&&middle.length&&middle.every(m=>m.c.posRaw==='n'&&nominal(m.r))){
    const allowed=Array.isArray(regime)?regime:[regime],gen=middle.filter(m=>includes(m.r,'grammaticalCases','genitive'));
    if(gen.length&&!middle.some(m=>allowed.some(c=>includes(m.r,'grammaticalCases',c))))prepositionHints(g,d,ga,da,[refs(gen)],null,'latin-genitive-dependent');
   }
   // A narrow separate bridge for an original genitive-singular noun
   // homographic with a second-person active present verb (regis, ducis,
   // legis). No other category or immediately governable noun is skipped.
   // Preserve the competing native reading, without selecting either POS.
   if(regime&&middle.length){
    const nouns=middle.filter(m=>latinNominalRole(m)==='noun');
    const finite=middle.filter(m=>m.c.posRaw==='v'&&m.r.sourceTagId===122&&m.r.sourceTag==='present indicative active 2nd singular'&&singleton(m.r,'moods')==='indicative'&&singleton(m.r,'tenses')==='present'&&singleton(m.r,'voices')==='active'&&singleton(m.r,'persons')===2&&singleton(m.r,'numbers')==='singular');
    const allowed=Array.isArray(regime)?regime:[regime];
    if(nouns.length&&finite.length&&nouns.length+finite.length===middle.length&&!nouns.some(m=>allowed.some(k=>includes(m.r,'grammaticalCases',k)))){
     for(const m of nouns.filter(m=>m.r.sourceTagId===4&&m.r.sourceTag==='genitive singular'&&singleton(m.r,'grammaticalCases')==='genitive'&&singleton(m.r,'numbers')==='singular')){
      const gap=[{...anchorOf(mid),readings:[m.reference],competingReadings:finite.map(v=>v.reference)}];
      prepositionHints(g,d,ga,da,gap,null,'latin-genitive-homograph-dependent');
     }
    }
   }
   // Distinct exact quantity homographs: the competing plural noun/
   // adjective reading may itself be governed. Show both alternatives,
   // with a singular exterior head and no automatic category choice.
   const quantity=latinQuantityGenitives.get(key(mid.word));
   if(regime&&quantity&&middle.length&&!/\p{M}/u.test(mid.word.normalize('NFD'))){
    const gen=middle.filter(m=>m.c.sourceId===quantity.id&&key(m.c.lemma)===key(quantity.lemma)&&latinNominalRole(m)==='noun'&&m.r.sourceTagId===4&&m.r.sourceTag==='genitive singular'&&singleton(m.r,'grammaticalCases')==='genitive'&&singleton(m.r,'numbers')==='singular');
    const others=middle.filter(m=>!gen.includes(m));
    if(gen.length&&others.length&&others.every(m=>{
     if(key(m.c.lemma)!==key(quantity.competitors.get(m.c.sourceId)??''))return false;
     const role=latinNominalRole(m);
     return ['noun','adjective'].includes(role)&&singleton(m.r,'numbers')==='plural'&&['dative','ablative'].includes(singleton(m.r,'grammaticalCases'))||
      m.c.posRaw==='v'&&m.r.sourceTagId===122&&m.r.sourceTag==='present indicative active 2nd singular'&&singleton(m.r,'persons')===2;
    })){
     for(const m of gen)prepositionHints(g,d,ga,da,[{...anchorOf(mid),readings:[m.reference],competingReadings:others.map(v=>v.reference)}],null,'latin-genitive-quantity-homograph-dependent');
    }
   }
   // Adjective immediately preceded by a verified governor, an exact
   // intervening perfect participle, and a compatible external noun.
   // Require every middle reading to be participial with full features;
   // never skip an agreeing participle or use this as a parse.
   if(i>0&&safeSpan(i-1,i+2)&&middle.length&&middle.every(m=>latinNominalRole(m)==='participle'&&singleton(m.r,'tenses')==='perfect'&&singleton(m.r,'grammaticalCases')&&singleton(m.r,'numbers')&&singleton(m.r,'genders'))){
    const prev=tokens[i-1];
    const governed=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.governor.start===prev.start&&h.governor.end===prev.end&&h.dependent.start===g.start&&h.dependent.end===g.end);
    for(const h of governed)for(const lr of h.dependent.readings)for(const pr of h.governor.readings)for(const m of middle){
     const gap=[{...anchorOf(mid),readings:[m.reference]}],embedded={case:singleton(m.r,'grammaticalCases'),gender:singleton(m.r,'genders'),number:singleton(m.r,'numbers')};
     const precedingGovernor={...anchorOf(prev),readings:[pr],expectedCase:h.expectedCase};
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'disjoint-participle',gap,embedded,cases:[h.expectedCase],precedingGovernor,leftReading:lr,competitors:middle}}));
    }
   }
   // Exact nominal homographs of independently observed nominative
   // singular participles. Preserve every competing native reading, and
   // block ANY compatible inner reading, even an unknown-gender noun.
   // The lexical identities are deliberately bounded to the frozen audit.
   const participialHomographs={
    uersatus:{verbs:{'23539':'versor','23540':'verso'},nouns:{},adjectives:{'23534':'versatus'}},
    profectus:{verbs:{'17904':'proficiscor','17903':'proficio'},nouns:{'17897':'profectus'},adjectives:{}},
    progressus:{verbs:{'17929':'progredior'},nouns:{'17931':'progressus'},adjectives:{'17932':'progressus'}}
   };
   const ph=Object.hasOwn(participialHomographs,key(mid.word))?participialHomographs[key(mid.word)]:null;
   if(i>0&&ph&&safeSpan(i-1,i+2)&&middle.length){
    const proven=[];
    for(const m of middle){
     const role=latinNominalRole(m),r=m.r,id=m.c.sourceId;
     const bucket=role==='participle'?'verbs':role==='noun'?'nouns':role==='adjective'?'adjectives':null;
     if(!bucket||!Object.hasOwn(ph[bucket],id)||key(m.c.lemma)!==key(ph[bucket][id]))continue;
     if(role==='participle'&&!(singleton(r,'tenses')==='perfect'&&[303,375].includes(r.sourceTagId)&&singleton(r,'grammaticalCases')==='nominative'&&singleton(r,'numbers')==='singular'&&singleton(r,'genders')==='masculine'))continue;
     if(role==='adjective'&&!(r.sourceTagId===13&&singleton(r,'grammaticalCases')==='nominative'&&singleton(r,'numbers')==='singular'&&singleton(r,'genders')==='masculine'))continue;
     if(role==='noun'&&(![1,2,4,7,8,9].includes(r.sourceTagId)||!singleton(r,'numbers')||!singleton(r,'grammaticalCases')))continue;
     const ng=role==='noun'&&!r.genders?.length?latinGrammar?.genderFor(m.c,r):null;
     const genders=r.genders?.length?r.genders:ng?.genders??[];
     const proof={...m.reference,sourceRole:role,cases:[...r.grammaticalCases],numbers:[...r.numbers],genders:[...genders],...(ng?{genderEvidence:ng.provenance}:{})};
     proven.push({...m,r:{...r,genders},proof});
    }
    const parts=proven.filter(m=>m.proof.sourceRole==='participle');
    if(proven.length===middle.length&&parts.length&&parts.length<proven.length){
     const prev=tokens[i-1];
     const governed=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.governor.start===prev.start&&h.governor.end===prev.end&&h.dependent.start===g.start&&h.dependent.end===g.end);
     for(const h of governed)for(const lr of h.dependent.readings)for(const pr of h.governor.readings)for(const m of parts){
      const gap=[{...anchorOf(mid),readings:[m.reference],competingReadings:proven.filter(v=>v!==m).map(v=>v.proof)}];
      const embedded={case:'nominative',gender:'masculine',number:'singular'};
      const precedingGovernor={...anchorOf(prev),readings:[pr],expectedCase:h.expectedCase};
      hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'disjoint-participle-homograph',gap,embedded,cases:[h.expectedCase],precedingGovernor,leftReading:lr,competitors:proven}}));
     }
    }
   }
   // A separately verified enclitic reading, never a global split.
   // Same verb identity, exact passive perfect participle and gerundive
   // in the exterior accusative phrase, anchored by the preceding prep.
   if(i>0&&safeSpan(i-1,i+2)&&!middle.length){
    const prev=tokens[i-1];
    const governed=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.expectedCase==='accusative'&&h.governor.start===prev.start&&h.governor.end===prev.end&&h.dependent.start===g.start&&h.dependent.end===g.end);
    const modifiers=[];
    for(const [ci,c] of ma.candidates.entries()){
     const identity=directKey(c,'la');if(!identity||c.posRaw!=='v')continue;
     for(const [ri,r] of c.readings.entries()){
      if(typeof r.surface!=='string'||typeof r.enclitic!=='string'||key(r.enclitic)!==key('ve')||r.editorialCorrection||!Number.isInteger(r.sourceTagId)||singleton(r,'moods')!=='gerundive'||singleton(r,'grammaticalCases')!=='accusative'||!singleton(r,'genders')||!singleton(r,'numbers'))continue;
      if(r.sourceTag!=='gerundive '+singleton(r,'genders')+' accusative '+singleton(r,'numbers'))continue;
      const parts=r.surface.split('·');
      if(parts.length!==2||!parts.every(s=>validWord(s,'la'))||key(parts[1])!==key(r.enclitic)||key(parts.join(''))!==key(mid.word))continue;
      modifiers.push({c,r,reference:{...ref(c,ci,r,ri,identity),encliticEvidence:{surface:r.surface,base:parts[0],enclitic:r.enclitic}}});
     }
    }
    for(const h of governed)for(const lr of h.dependent.readings)for(const pr of h.governor.readings)for(const m of modifiers){
     if(lr.identity!==m.reference.identity)continue;
     const gap=[{...anchorOf(mid),readings:[m.reference]}],precedingGovernor={...anchorOf(prev),readings:[pr],expectedCase:'accusative'};
     hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,nominalGap:{kind:'coordinated-gerundive',gap,cases:['accusative'],modifier:m,precedingGovernor,leftReading:lr}}));
    }
   }
   // A passive perfect participle governed by ob, followed by cum + one
   // singular ablative noun or the independently witnessed Roman name pair.
   // Every intervening reading is anchored; never skip an arbitrary word.
   if(i>0&&key(tokens[i-1].word)===key('ob')&&key(mid.word)===key('cum')){
    const prev=tokens[i-1],outer=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.governor.start===prev.start&&h.dependent.start===g.start&&h.expectedCase==='accusative');
    const inner=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.governor.start===mid.start&&h.dependent.start===d.start&&h.expectedCase==='ablative');
    const nouns=(rows.get(d.start)??[]).filter(m=>latinNominalRole(m)==='noun'&&m.r.sourceTagId===6&&m.r.sourceTag==='ablative singular');
    const same=(a,b)=>a.identity===b.identity&&a.readingIndex===b.readingIndex;
    for(const h of outer)for(const k of inner)for(const pr of k.governor.readings.filter(r=>r.sourceId==='5754'&&r.sourceTagId===416&&r.sourceTag==='inv.'))for(const n of nouns.filter(n=>k.dependent.readings.some(r=>same(r,n.reference)))){
     const gap=[{...anchorOf(mid),readings:[pr]},{...anchorOf(d),readings:[n.reference]}];
     const spans=[{end:i+3,gap}];
     // Exact Quintilius Varus witnesses from Tac. Ann. 1.3, retaining
     // the alternative adjective varus in the original evidence.
     if(n.reference.sourceId==='18613'&&key(d.word)===key('Quintilio')&&tokens[i+4]&&key(tokens[i+3].word)===key('Varo')){
      const name=tokens[i+3];evidenceFor(name);
      for(const v of (rows.get(name.start)??[]).filter(m=>latinNominalRole(m)==='noun'&&m.reference.sourceId==='23290'&&m.r.sourceTagId===6&&m.r.sourceTag==='ablative singular'))spans.push({end:i+4,gap:[...gap,{...anchorOf(name),readings:[v.reference]}]});
     }
     for(const span of spans){if(!tokens[span.end]||!safeSpan(i-1,span.end))continue;const end=tokens[span.end],ea=evidenceFor(end);if(!ea)continue;
      for(const lr of h.dependent.readings)for(const or of h.governor.readings){const precedingGovernor={...anchorOf(prev),readings:[or],expectedCase:'accusative'};
       hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap:span.gap,nominalGap:{kind:'latin-interposed-cum-np',gap:span.gap,embedded:{case:'ablative',number:'singular'},cases:['accusative'],precedingGovernor,leftReading:lr}}));
      }
     }
    }
   }
   // Two independent genitives, second with explicitly tagged -que.
   if(tokens[i+3]&&safeSpan(i,i+3)){
    const end=tokens[i+3],ea=evidenceFor(end);
    if(ea){
     for(const m of middle.filter(m=>latinNominalRole(m)==='noun'&&m.r.sourceTagId===4&&m.r.sourceTag==='genitive singular'))for(const [ci,c] of da.candidates.entries()){
      const identity=directKey(c,'la');if(!identity||c.posRaw!=='n')continue;
      for(const [ri,r] of c.readings.entries()){
       if(r.sourceTagId!==4||r.sourceTag!=='genitive singular'||r.editorialCorrection||typeof r.enclitic!=='string'||key(r.enclitic)!==key('que')||typeof r.surface!=='string')continue;
       const parts=r.surface.split('·');
       if(parts.length!==2||!parts.every(s=>validWord(s,'la'))||key(parts[1])!==key(r.enclitic)||key(parts.join(''))!==key(d.word))continue;
       const proof={...ref(c,ci,r,ri,identity),encliticEvidence:{surface:r.surface,base:parts[0],enclitic:r.enclitic}};
       const gap=[{...anchorOf(mid),readings:[m.reference]},{...anchorOf(d),readings:[proof]}];
       hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,nominalGap:{kind:'coordinated-genitive-nouns',gap,embedded:{case:'genitive',number:'singular'},cases:['nominative','accusative','ablative','dative']}}));
      }
     }
     // Comparative magis + independently attested adjective, with no
     // intervening nominal reading compatible with the exterior pair.
     if(key(mid.word)===key('magis')){
      const adv=middle.filter(m=>m.c.sourceId==='13037'&&m.c.posRaw==='d'&&m.r.sourceTagId===416&&m.r.sourceTag==='inv.');
      const second=rows.get(d.start)??[];
      const competitors=second.filter(m=>latinNominalRole(m)).map(m=>{const ng=latinNominalRole(m)==='noun'&&!m.r.genders?.length?latinGrammar?.genderFor(m.c,m.r):null;return {...m,r:{...m.r,genders:m.r.genders?.length?m.r.genders:ng?.genders??[]}};});
      for(const a of adv)for(const b of second.filter(m=>latinNominalRole(m)==='adjective'&&m.r.genders?.length&&m.r.numbers?.length&&m.r.grammaticalCases?.length)){
       const gap=[{...anchorOf(mid),readings:[a.reference]},{...anchorOf(d),readings:[b.reference]}];
       hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,nominalGap:{kind:'interposed-comparative-adverb',gap,competitors,cases:['ablative']}}));
      }
     }
    }
   }
   // Exactly one embedded noun-adjective genitive pair, supported by
   // original readings and native gender metadata, not arbitrary skipping.
   if(tokens[i+3]&&safeSpan(i,i+3)){
    const end=tokens[i+3],ea=evidenceFor(end);
    if(ea)for(const h of pairRelations(mid,d,ma,da,key,language,latinGrammar)){
     if(h.rule!=='adjacent-latin-nominal-agreement')continue;
     for(const p of h.pairs){
      const t=p.traits;if(!t.cases.includes('genitive')||![t.leftRole,t.rightRole].includes('noun')||![t.leftRole,t.rightRole].includes('adjective'))continue;
      const gap=[{...anchorOf(mid),readings:[p.left]},{...anchorOf(d),readings:[p.right]}],embedded={case:'genitive',gender:t.gender,number:t.number};
      hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,nominalGap:{kind:'embedded-genitive-np',gap,embedded,cases:['nominative','accusative','ablative','dative']}}));
     }
    }
   }
   if(key(mid.word)===key('etiam')&&key(d.word)===key('tum')&&tokens[i+3]&&safeSpan(i,i+3)){
    const first=transparent(mid,ma,key,language,latinNominalAdverbs),second=transparent(d,da,key,language,latinNominalAdverbs),end=tokens[i+3],ea=evidenceFor(end);
    if(first&&second&&ea){const gap=[first,second];hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,nominalGap:{kind:'documented-adverbs',gap}}));}
   }
  }else{
   const proof=transparent(mid,ma,key,language,greekPrepParticles);
   if(proof){
    prepositionHints(g,d,ga,da,[proof]);
    if(greekArticleParticles.has(key(mid.word)))hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap:[proof]}));
    else if(greekPostpositiveArticleParticles.has(key(mid.word))){
     // A bare three-word fragment remains insufficient. Require a nearby
     // finite verb or participle in the same punctuation-free span. This
     // gate supplies context, not a dependency decision.
     for(let j=i+3;j<tokens.length&&j<=i+5&&safeSpan(i,j);j++){
      const t=tokens[j];evidenceFor(t);
      const verbal=(rows.get(t.start)??[]).filter(m=>m.r.tenses?.length&&m.r.moods?.some(v=>v==='participle'||['indicative','subjunctive','optative','imperative'].includes(v)&&m.r.persons?.length));
      if(verbal.length){const clauseWitness={...anchorOf(t),readings:verbal.map(m=>m.reference)};hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap:[proof],clauseWitness}));break;}
     }
    }
    // Only the explicit two-particle sequence μὲν οὖν may span two words.
    if(key(mid.word)===key('μέν')&&key(d.word)===key('οὖν')&&tokens[i+3]&&safeSpan(i,i+3)){
     const second=transparent(d,da,key,language,greekPrepParticles),end=tokens[i+3],ea=evidenceFor(end);
     if(second&&ea)prepositionHints(g,end,ga,ea,[proof,second]);
    }
    // Exactly one documented postpositive particle plus one nominal
     // modifier. Eulexis does not reliably distinguish nominal roles.
     if(['δέ','μέν','γάρ'].map(key).includes(key(mid.word))&&tokens[i+3]&&safeSpan(i,i+3)){
      const end=tokens[i+3],ea=evidenceFor(end);
      const modifiers=(rows.get(d.start)??[]).filter(m=>nominal(m.r)&&!article(m,d)&&!m.r.moods?.length&&m.r.genders?.length&&m.r.numbers?.length&&m.r.grammaticalCases?.length);
      if(ea&&modifiers.length)hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{greekBridge:{kind:'particle-nominal-chain',particle:proof,anchor:anchorOf(d),modifiers}}));
     }
    }else if(!greekPrepParticles.has(key(mid.word))){
    const ms=(rows.get(mid.start)??[]).filter(m=>nominal(m.r)&&!article(m,mid)&&m.r.genders?.length&&m.r.grammaticalCases?.length&&m.r.numbers?.length);
    if(ms.length)hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{modifierRows:{anchor:anchorOf(mid),rows:ms}}));
    // A verified adjacent genitive regime may compete with a later governed
    // nominal head. The genitive is not declared to depend on that head.
    // Retain BOTH hypotheses, and never cross an article or punctuation.
    const middle=rows.get(mid.start)??[];
    // A bare genitive with original number/gender may intervene between
    // an article and a non-genitive nominal. Preserve all compatible cases.
    if(middle.length&&!middle.some(m=>article(m,mid))){
     const gen=middle.filter(m=>nominal(m.r)&&includes(m.r,'grammaticalCases','genitive')&&m.r.genders?.length&&m.r.numbers?.length);
     if(gen.length){const gap=[{...anchorOf(mid),readings:gen.map(m=>m.reference)}];hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,genitiveGap:{kind:'bare-genitive',gap}}));}
     // Outer genitive article + genitive dependent with disjoint features.
     // Keep any verb homograph visible as a competing category. Every
     // case-bearing nonverbal analysis must have explicit features.
     const nominalCases=middle.filter(m=>nominal(m.r)&&m.r.grammaticalCases?.length);
     if(nominalCases.length&&nominalCases.every(m=>m.r.genders?.length&&m.r.numbers?.length)&&gen.every(m=>!m.r.moods?.length)){
      for(const m of gen)for(const gender of m.r.genders)for(const number of m.r.numbers){
       const gap=[{...anchorOf(mid),readings:[m.reference]}],embedded={case:'genitive',gender,number};
       hints.push(...pairRelations(g,d,ga,da,key,language,latinGrammar,{gap,genitiveGap:{kind:'disjoint-genitive',gap,embedded,competitors:gen,competingCategory:middle.some(m=>!nominal(m.r))}}));
      }
     }
    }
    // An inner genitive article and nominal must themselves agree; record
    // exact supporting pairs, not a Cartesian product of unrelated tags.
    if(tokens[i+3]&&safeSpan(i,i+3)){
     const end=tokens[i+3],ea=evidenceFor(end),inner=rows.get(d.start)??[];
     if(ea)for(const a of middle.filter(m=>article(m,mid)))for(const b of inner.filter(m=>nominal(m.r)&&!article(m,d)))for(const t of agreement(a.r,b.r,{article:true})){
      if(!t.cases.includes('genitive'))continue;
      const gap=[{...anchorOf(mid),readings:[a.reference]},{...anchorOf(d),readings:[b.reference]}],embedded={case:'genitive',gender:t.gender,number:t.number};
      hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,genitiveGap:{kind:'embedded-genitive-np',gap,embedded}}));
     }
    }
    // Dem. Ol. 1: a substantivized genitive participle followed by its
    // possible personal dative complement. Restrict to exact native
    // συμφέρω and σύ witnesses; no general skip across arbitrary clauses.
    if(tokens[i+4]&&safeSpan(i,i+4)){
     const pron=tokens[i+3],end=tokens[i+4],pa=evidenceFor(pron),ea=evidenceFor(end);
     if(pa&&ea)for(const a of middle.filter(m=>article(m,mid)&&m.reference.sourceId==='65371'&&m.r.sourceTagId===256))for(const b of (rows.get(d.start)??[]).filter(m=>m.reference.sourceId==='87159'&&m.r.sourceTagId===358&&m.r.sourceTag==='pres part act masc/neut gen sg'&&singleton(m.r,'moods')==='participle'))for(const p of (rows.get(pron.start)??[]).filter(m=>m.reference.sourceId==='86276'&&m.r.sourceTagId===10004&&m.r.sourceTag==='dat 2nd pl'&&includes(m.r,'grammaticalCases','dative')))for(const t of agreement(a.r,b.r,{article:true})){
      if(!t.cases.includes('genitive'))continue;
      const gap=[{...anchorOf(mid),readings:[a.reference]},{...anchorOf(d),readings:[b.reference]},{...anchorOf(pron),readings:[p.reference]}],embedded={case:'genitive',gender:t.gender,number:t.number};
      hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{gap,genitiveGap:{kind:'embedded-genitive-dative',gap,embedded}}));
     }
    }
    if(middle.length&&!middle.some(m=>article(m,mid))&&hints.some(h=>h.governor?.start===g.start&&h.dependent?.start===mid.start&&h.expectedCase==='genitive')){
     const gen=middle.filter(m=>nominal(m.r)&&includes(m.r,'grammaticalCases','genitive')&&m.r.genders?.length&&m.r.numbers?.length);
     if(gen.length)prepositionHints(g,d,ga,da,[{...anchorOf(mid),readings:gen.map(m=>m.reference)}],null,'genitive-dependent');
    }
   }
    // Article + exactly one directly attested preposition + a nominal
    // (optionally with its own agreeing article) + external nominal.
    // No elision, nested PP, coordination, or arbitrary gap. In the bare
    // case abstain when the inner nominal can itself carry the outer case.
    const outer=rows.get(g.start)??[],prepRows=rows.get(mid.start)??[],inner=rows.get(d.start)??[];
    if(outer.some(m=>article(m,g)))for(const [lemma,surfaces,regime] of activeProfiles){
     const surfaceKeys=surfaces.split(' ').map(key);
     if(!surfaceKeys.includes(key(mid.word)))continue;
     const prep=prepRows.filter(m=>[key(lemma),...surfaceKeys].includes(key(m.c.lemma))&&includes(m.r,'partsOfSpeech','preposition'));
     if(!prep.length)continue;
     const allowed=Array.isArray(regime)?regime:[regime],prepAnchor={...anchorOf(mid),readings:prep.map(m=>m.reference)};
     const isInnerNominal=(m,t)=>nominal(m.r)&&!article(m,t)&&!m.r.moods?.length&&m.r.genders?.length&&m.r.numbers?.length&&m.r.grammaticalCases?.length;
     if(inner.some(m=>article(m,d))){
      if(!tokens[i+4]||!safeSpan(i,i+4))continue;
      const obj=tokens[i+3],end=tokens[i+4],oa=evidenceFor(obj),ea=evidenceFor(end);
      if(!oa||!ea)continue;
      const objectRows=(rows.get(obj.start)??[]).filter(m=>isInnerNominal(m,obj));
      const witnesses=[];
      for(const a of inner.filter(m=>article(m,d)))for(const b of objectRows)for(const t of agreement(a.r,b.r,{article:true}))for(const c of t.cases){
       if(allowed.includes(c))witnesses.push({a,b,traits:{case:c,gender:t.gender,number:t.number}});
      }
      const blocked=witnesses.map(w=>w.traits);
      for(const w of witnesses)for(const pr of prepAnchor.readings){
       const gap=[{...prepAnchor,readings:[pr]},{...anchorOf(d),readings:[w.a.reference]},{...anchorOf(obj),readings:[w.b.reference]}];
       hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{greekBridge:{kind:'embedded-preposition-np',gap,embedded:w.traits,blocked}}));
      }
     }else{
      if(!tokens[i+3]||!safeSpan(i,i+3))continue;
      const end=tokens[i+3],ea=evidenceFor(end);
      if(!ea)continue;
      const objectRows=inner.filter(m=>isInnerNominal(m,d));
      const blocked=objectRows.flatMap(m=>m.r.grammaticalCases.flatMap(c=>allowed.includes(c)?[{case:c}]:m.r.genders.flatMap(gender=>m.r.numbers.map(number=>({case:c,gender,number})))));
      for(const m of objectRows)for(const c of allowed){
       if(!includes(m.r,'grammaticalCases',c))continue;
       for(const pr of prepAnchor.readings){
       const gap=[{...prepAnchor,readings:[pr]},{...anchorOf(d),readings:[m.reference]}];
       for(const gender of m.r.genders)for(const number of m.r.numbers)hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{greekBridge:{kind:'embedded-preposition-np',gap,embedded:{case:c,gender,number},blocked}}));
       }
      }
     }
    }
  }
 }
 // A separate pass is essential: the elided token deliberately has no
 // direct aligned analysis. Reuse ONLY independently verified immediate
 // elision hypotheses from the first pass, without substituting the token.
 if(extended&&discontinuous&&language==='grc'){
  const prepHints=hints.filter(h=>h.rule==='elided-preposition-case'&&h.orthography?.kind==='bounded-attic-elision');
  for(let i=0;i+3<tokens.length;i++){
   if(!safeSpan(i,i+3))continue;
   const g=tokens[i],p=tokens[i+1],d=tokens[i+2],end=tokens[i+3];
   const ga=evidenceFor(g),da=evidenceFor(d),ea=evidenceFor(end);
   if(!ga||!da||!ea||!(rows.get(g.start)??[]).some(m=>article(m,g)))continue;
   const inner=rows.get(d.start)??[];
   // A bare nominal object only. Do not skip a second article, participle,
   // finite verb, or nested phrase. Preserve nonnominal competitors.
   if(inner.some(m=>article(m,d)))continue;
   const nominalRows=inner.filter(m=>nominal(m.r)&&m.r.grammaticalCases?.length);
   const objectRows=nominalRows.filter(m=>!m.r.moods?.length&&m.r.genders?.length&&m.r.numbers?.length);
   if(!objectRows.length)continue;
   // Block an exterior proposal if ANY original inner nominal reading can
   // itself carry the same case, gender and number. Unknown features block
   // by case. Same-case but demonstrably distinct features are permitted.
   const blocked=nominalRows.flatMap(m=>m.r.grammaticalCases.flatMap(c=>
    m.r.genders?.length&&m.r.numbers?.length?m.r.genders.flatMap(gender=>m.r.numbers.map(number=>({case:c,gender,number}))):[{case:c}]));
   for(const h of prepHints.filter(h=>h.governor.start===p.start&&h.governor.end===p.end&&h.dependent.start===d.start&&h.dependent.end===d.end)){
    const c=h.expectedCase;
    const witnesses=objectRows.filter(m=>includes(m.r,'grammaticalCases',c)&&h.dependent.readings.some(r=>r.identity===m.reference.identity&&r.readingIndex===m.reference.readingIndex&&r.sourceTagId===m.reference.sourceTagId));
    for(const m of witnesses)for(const pr of h.governor.readings){
     const gap=[{...anchorOf(p),readings:[pr]},{...anchorOf(d),readings:[m.reference]}];
     for(const gender of m.r.genders)for(const number of m.r.numbers)
      hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{greekBridge:{kind:'embedded-preposition-np',gap,embedded:{case:c,gender,number},blocked,orthography:h.orthography}}));
    }
   }
  }
 }
 // A separate, deliberately bounded 17-token construction. The two
 // prepositions must already have independently verified government.
 // Every intervening token has an exact native reading or a separately
 // queried elision witness. The exterior article may not also agree
 // with an internal object. No open-ended search across clauses.
 if(extended&&discontinuous&&language==='grc'){
  for(let i=0;i+16<tokens.length;i++){
   if(!safeSpan(i,i+16))continue;
   const ts=tokens.slice(i,i+17),[g,particle,prep,obj1,and1,obj2,poss,and2,prep2,obj3,and3,relative,indef,modal,optative,finite,end]=ts;
   if(![[particle,'δʼ'],[prep,'ἐπʼ'],[and1,'καί'],[poss,'αὐτοῦ'],[and2,'καί'],[prep2,'πρός'],[and3,'καί'],[relative,'ὅποι'],[indef,'τις'],[modal,'ἄν'],[finite,'παραλείπω']].every(([t,w])=>key(t.word)===key(w)))continue;
   const ga=evidenceFor(g),ea=evidenceFor(end);
   if(!ga||!ea||!(rows.get(g.start)??[]).some(m=>article(m,g)))continue;
   const pa=elisions.get(particle.start),px=pa?.analysis;
   if(pa?.exact!==particle.word||pa.end!==particle.end||pa.query!=='δέ'||pa.status!=='ok'||px?.input!=='δέ'||px.status!=='ok'||px.language!=='grc'||px.selected!==null||!Array.isArray(px.candidates))continue;
   const ps=readingRows(px,{...particle,word:'δέ'},key,language).filter(m=>m.c.sourceId==='27403'&&m.r.sourceTagId===3976&&m.r.sourceTag==='indeclform (particle)').map(m=>({...m.reference,query:'δέ',sourceSurface:m.r.surface}));
   const first=hints.filter(h=>h.rule==='elided-preposition-case'&&h.orthography?.kind==='bounded-attic-elision'&&h.expectedCase==='accusative'&&h.governor.start===prep.start&&h.governor.end===prep.end&&h.dependent.start===obj1.start&&h.dependent.end===obj1.end);
   const second=hints.filter(h=>h.rule==='adjacent-preposition-case'&&h.expectedCase==='accusative'&&h.governor.start===prep2.start&&h.governor.end===prep2.end&&h.dependent.start===obj3.start&&h.dependent.end===obj3.end);
   const at=(t,fn)=>{evidenceFor(t);return (rows.get(t.start)??[]).filter(fn);};
   const acc=(m,t)=>nominal(m.r)&&!article(m,t)&&!m.r.moods?.length&&includes(m.r,'grammaticalCases','accusative')&&m.r.genders?.length&&m.r.numbers?.length;
   const rs1=at(obj1,m=>acc(m,obj1)),rs2=at(obj2,m=>acc(m,obj2)),rs3=at(obj3,m=>acc(m,obj3));
   const conjunction=t=>at(t,m=>m.c.sourceId==='50463'&&m.r.sourceTagId===321&&m.r.sourceTag==='indeclform (conj)').map(m=>m.reference);
   const exact=(t,id,tag,raw)=>at(t,m=>m.c.sourceId===id&&m.r.sourceTagId===tag&&m.r.sourceTag===raw).map(m=>m.reference);
   const pron=at(poss,m=>m.c.sourceId==='24704'&&[3,96].includes(m.r.sourceTagId)&&includes(m.r,'grammaticalCases','genitive')&&singleton(m.r,'numbers')==='singular').map(m=>m.reference);
   const opt=at(optative,m=>singleton(m.r,'moods')==='optative'&&singleton(m.r,'voices')==='active'&&singleton(m.r,'persons')===3&&singleton(m.r,'numbers')==='singular').map(m=>m.reference);
   const others=[conjunction(and1),rs2.map(m=>m.reference),pron,conjunction(and2),conjunction(and3),exact(relative,'65399',11,'indeclform (adverb)'),exact(indef,'90978',84,'masc/fem nom sg'),exact(modal,'11444',3976,'indeclform (particle)'),opt,exact(finite,'70563',126,'pres ind act 1st sg')];
   if(!ps.length||!first.length||!second.length||others.some(a=>!a.length))continue;
   const blocked=[obj1,obj2,obj3].flatMap(t=>(rows.get(t.start)??[]).filter(m=>nominal(m.r)&&m.r.grammaticalCases?.length).flatMap(m=>m.r.grammaticalCases.flatMap(c=>m.r.genders?.length&&m.r.numbers?.length?m.r.genders.flatMap(gender=>m.r.numbers.map(number=>({case:c,gender,number}))):[{case:c}])));
   const same=(a,b)=>a.identity===b.identity&&a.readingIndex===b.readingIndex&&a.sourceTagId===b.sourceTagId;
   for(const a of first)for(const b of second){
    const choices=[ps,a.governor.readings.filter(r=>r.sourceTag==='indeclform (prep)'),a.dependent.readings.filter(r=>rs1.some(m=>same(r,m.reference))),...others.slice(0,4),b.governor.readings.filter(r=>r.sourceId==='76688'&&r.sourceTagId===112&&r.sourceTag==='indeclform (prep)'),b.dependent.readings.filter(r=>rs3.some(m=>same(r,m.reference))),...others.slice(4)];
    if(choices.some(x=>!x.length)||choices.reduce((n,x)=>n*x.length,1)>128)continue;
    let combinations=[[]];for(const c of choices)combinations=combinations.flatMap(x=>c.map(r=>[...x,r]));
    for(const c of combinations){
     const gap=ts.slice(1,16).map((t,j)=>({...anchorOf(t),readings:[c[j]]}));
     hints.push(...pairRelations(g,end,ga,ea,key,language,latinGrammar,{greekBridge:{kind:'greek-long-coordinated-attributive',gap,blocked,orthography:a.orthography}}));
    }
   }
  }
 }
 if(extended)appendContextRisks(hints,rows,language);
 return {schema:CONTEXT_REVIEW_SCHEMA,language,selected:null,requiresConfirmation:true,hints:copy(hints)};
}
