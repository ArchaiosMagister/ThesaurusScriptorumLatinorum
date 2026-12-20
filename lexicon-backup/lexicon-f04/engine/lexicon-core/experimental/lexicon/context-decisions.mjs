// Document-scoped explicit confirmations; never a lexical correction or
// automatic filtering of morphology. Snapshot is separate from shared journals.
import {checkGreekElision} from './greek-elision-context.mjs';
import {parseNativeNounGenders} from './latin-context-grammar.mjs';
import {fold} from '../phraseology/recognizer.mjs';
import {foldGreek} from '../phraseology/greek-phraseology.mjs';
import {decodeGreekTag} from '../../lexicon-greek-tags.mjs';
export const CONTEXT_DECISION_SCHEMA='lexicon-context-decisions/1';
const copy=structuredClone;
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const anchor=t=>({start:t.start,end:t.end,exact:t.exact});
// A local consistency check, not a complete syntactic solver. Keep every
// proposal; never discard a previous teacher choice implicitly.
function endpoints(p){
 const t=p.traits,prep=p.rule.endsWith('-preposition-case'),perfect=p.rule.endsWith('-latin-perfect-construction');
 const constraint=(side)=>prep?(side==='right'?{cases:[t.case]}:{}):perfect?{number:t.number,...((t.order==='participle-auxiliary'&&side==='left'||t.order==='auxiliary-participle'&&side==='right')?{cases:['nominative']}:{})}:{cases:t.cases,gender:t.gender,number:t.number};
 const result=['left','right'].map(side=>({anchor:p[side],reading:p[side+'Reading'],...constraint(side)}));
 // The two embedded genitive witnesses are bound to one exact compatible
 // pair. Unlike a generic multiple-reading bridge, their case/gender/number
 // are explicit parts of this review proposal.
 if(t.gapKind==='embedded-genitive-np'&&t.embedded)for(const g of t.gap)result.push({anchor:g,reading:g.readings[0],cases:['genitive'],gender:t.embedded.gender,number:t.embedded.number});
 if(t.gapKind==='greek-long-coordinated-attributive')for(const [i,g] of t.gap.entries())result.push({anchor:g,reading:g.readings[0],...([2,4,8].includes(i)?{cases:['accusative']}:i===5?{cases:['genitive'],number:'singular'}:i===11?{cases:['nominative'],number:'singular'}:{})});
 if(t.gapKind==='coordinated-genitive-nouns')for(const g of t.gap)result.push({anchor:g,reading:g.readings[0],cases:['genitive'],number:'singular'});
 if(t.gapKind==='interposed-comparative-adverb')for(const g of t.gap)result.push({anchor:g,reading:g.readings[0]});
 if(t.contextWitness?.contrast){const x=t.contextWitness.contrast;result.push({anchor:x.negative,reading:x.negative.readings[0]},{anchor:x.conjunction,reading:x.conjunction.readings[0]});for(const g of x.nominal)result.push({anchor:g,reading:g.readings[0],cases:['ablative'],gender:x.gender,number:x.number});}
 if(t.gapKind==='embedded-genitive-dative'){for(const g of t.gap.slice(0,2))result.push({anchor:g,reading:g.readings[0],cases:['genitive'],gender:t.embedded.gender,number:t.embedded.number});result.push({anchor:t.gap[2],reading:t.gap[2].readings[0],cases:['dative'],number:'plural'});}
 if(t.gapKind==='latin-interposed-cum-np'){result.push({anchor:t.gap[0],reading:t.gap[0].readings[0]});for(const g of t.gap.slice(1))result.push({anchor:g,reading:g.readings[0],cases:['ablative'],number:'singular'});result.push({anchor:t.precedingGovernor,reading:t.precedingGovernor.readings[0]});}
 if(t.gapKind==='latin-genitive-quantity-homograph-dependent')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:['genitive'],number:'singular'});
 if(t.gapKind==='coordinated-gerundive'){result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:t.cases,gender:t.gender,number:t.number});result.push({anchor:t.precedingGovernor,reading:t.precedingGovernor.readings[0]});}
 if(['disjoint-participle','disjoint-participle-homograph'].includes(t.gapKind)){result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:[t.embedded.case],gender:t.embedded.gender,number:t.embedded.number});result.push({anchor:t.precedingGovernor,reading:t.precedingGovernor.readings[0]});}
 if(t.gapKind==='latin-genitive-homograph-dependent')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:['genitive'],number:'singular'});
 if(t.gapKind==='personal-pronoun')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:[t.gapCase]});
 if(t.gapKind==='embedded-preposition-np'){
  result.push({anchor:t.gap[0],reading:t.gap[0].readings[0]});
  for(const g of t.gap.slice(1))result.push({anchor:g,reading:g.readings[0],cases:[t.embedded.case],gender:t.embedded.gender,number:t.embedded.number});
 }
 if(t.gapKind==='particle-nominal-chain'){
  result.push({anchor:t.gap[0],reading:t.gap[0].readings[0]});
  result.push({anchor:t.gap[1],reading:t.gap[1].readings[0],cases:t.cases,gender:t.gender,number:t.number});
 }
 if(t.gapKind==='disjoint-genitive')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:['genitive'],gender:t.embedded.gender,number:t.embedded.number});
 if(t.gapKind==='adjective-dative-complement')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:['dative'],number:t.embedded.number});
 if(t.gapKind==='genitive-nominal-competition')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:['genitive'],number:'plural'});
 if(t.gapKind==='indefinite-determiner')result.push({anchor:t.gap[0],reading:t.gap[0].readings[0],cases:t.cases,gender:t.gender,number:t.number});
 return result;
}
function conflict(a,b){
 if(a.scope===b.scope)return null; // existing explicit scope replacement
 if(a.rule.endsWith('-preposition-case')&&b.rule.endsWith('-preposition-case')&&a.left.start===b.left.start&&a.left.end===b.left.end&&a.right.start!==b.right.start&&(['genitive-dependent','latin-genitive-quantity-homograph-dependent'].includes(a.traits.gapKind)||['genitive-dependent','latin-genitive-quantity-homograph-dependent'].includes(b.traits.gapKind)))return 'competing-governed-head';
 for(const x of endpoints(a))for(const y of endpoints(b)){
  if(x.anchor.start!==y.anchor.start||x.anchor.end!==y.anchor.end)continue;
  if(x.reading.identity!==y.reading.identity||x.reading.sourceTagId!==y.reading.sourceTagId)return 'different-source-reading';
  if(x.cases?.length&&y.cases?.length&&!x.cases.some(c=>y.cases.includes(c)))return 'incompatible-case';
  if(x.gender&&y.gender&&x.gender!==y.gender)return 'incompatible-gender';
  if(x.number&&y.number&&x.number!==y.number)return 'incompatible-number';
 }
 return null;
}
export function createContextDecisionSession({language,documentId,revision,text,review}={}){
 if(!['la','grc'].includes(language)||!nonempty(documentId)||!nonempty(revision)||typeof text!=='string'||
  review?.language!==language||review.selected!==null||!Array.isArray(review.hints))throw TypeError('Expected exact document and advisory review');
 const proposals=new Map(),scopes=new Map();let choices=new Map(),closed=false;
 const alive=()=>{if(closed)throw Error('Closed context decision session');};
 function valid(t){return Number.isInteger(t?.start)&&Number.isInteger(t?.end)&&t.start>=0&&t.end>t.start&&t.end<=text.length&&text.slice(t.start,t.end)===t.exact;}
 function add(h,l,r,a,b,traits){
  if(!valid(l)||!valid(r)||l.end>r.start||!nonempty(a?.identity)||!nonempty(b?.identity)||
   !Number.isInteger(a.sourceTagId)||!Number.isInteger(b.sourceTagId))throw Error('Invalid contextual reading anchor');
  if(traits.gap!==undefined){
   if(!Array.isArray(traits.gap)||traits.gap.length<1||traits.gap.length>(traits.gapKind==='greek-long-coordinated-attributive'?15:['embedded-preposition-np','embedded-genitive-dative','latin-interposed-cum-np'].includes(traits.gapKind)?3:2)||traits.gap.some((t,i)=>!valid(t)||t.start<(i?traits.gap[i-1].end:l.end)||t.end>r.start||!Array.isArray(t.readings)||!t.readings.length||t.readings.some(v=>!nonempty(v.identity)||!Number.isInteger(v.sourceTagId))))throw Error('Invalid contextual gap evidence');
  }
  if(traits.gapKind==='embedded-genitive-np'&&(!traits.embedded||traits.embedded.case!=='genitive'||!['masculine','feminine','neuter'].includes(traits.embedded.gender)||!['singular','plural','dual'].includes(traits.embedded.number)||traits.gap?.length!==2||traits.gap.some(g=>g.readings.length!==1)))throw Error('Invalid embedded genitive proof');
  if(traits.gapKind==='personal-pronoun'&&(h.rule!=='gapped-latin-nominal-agreement'||!['accusative','dative'].includes(traits.gapCase)||!traits.contextWitness||traits.gap?.length!==1||traits.gap[0].readings.length!==1||!Array.isArray(traits.cases)||traits.cases.includes(traits.gapCase)||!['adjective','demonstrative'].includes(traits.leftRole)||traits.rightRole!=='noun'))throw Error('Invalid personal pronoun proof');
  const exactGap=n=>traits.gap?.length===n&&traits.gap.every(g=>g.readings.length===1);
  const nominalTraits=t=>t&&['masculine','feminine','neuter'].includes(t.gender)&&['singular','plural','dual'].includes(t.number);
  if(traits.gapKind==='greek-long-coordinated-attributive'){
   const gs=traits.gap??[],rs=gs.map(x=>x.readings?.[0]),o=traits.longElision;
   const fail=()=>{throw Error('Invalid long Greek attributive proof');};
   if(language!=='grc'||h.rule!=='gapped-greek-article-agreement'||!exactGap(15)||!nominalTraits(traits)||traits.cases?.length!==1||traits.cases[0]!=='accusative'||rs.some(x=>x.source!=='Eulexis')||[l,...gs].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[...gs,r][i].start))))fail();
   if(![[0,'δʼ'],[1,'ἐπʼ'],[3,'καί'],[5,'αὐτοῦ'],[6,'καί'],[7,'πρός'],[9,'καί'],[10,'ὅποι'],[11,'τις'],[12,'ἄν'],[14,'παραλείπω']].every(([i,w])=>foldGreek(gs[i].exact)===foldGreek(w)))fail();
   const is=(i,id,tag,raw)=>rs[i].sourceId===id&&rs[i].sourceTagId===tag&&rs[i].sourceTag===raw;
   if(!is(0,'27403',3976,'indeclform (particle)')||rs[0].query!=='δέ'||foldGreek(rs[0].sourceSurface)!==foldGreek('δέ')||![3,6,9].every(i=>is(i,'50463',321,'indeclform (conj)'))||!is(7,'76688',112,'indeclform (prep)')||!is(10,'65399',11,'indeclform (adverb)')||!is(11,'90978',84,'masc/fem nom sg')||!is(12,'11444',3976,'indeclform (particle)')||!is(14,'70563',126,'pres ind act 1st sg'))fail();
   const v=checkGreekElision({...gs[1],word:gs[1].exact},{...gs[2],word:gs[2].exact},text);
   if(!v||v.kind!=='bounded-attic-elision'||['kind','original','query','following','breathing'].some(k=>o?.[k]!==v[k])||rs[1].query!==v.query||foldGreek(rs[1].sourceSurface)!==foldGreek(v.query)||rs[1].sourceTag!=='indeclform (prep)')fail();
   for(const i of [2,4,8]){const m=decodeGreekTag(rs[i].sourceTag);if(m.moods.length||!m.grammaticalCases.includes('accusative')||!m.genders.length||!m.numbers.length||m.genders.includes(traits.gender)&&m.numbers.includes(traits.number))fail();}
   const poss=decodeGreekTag(rs[5].sourceTag),opt=decodeGreekTag(rs[13].sourceTag);
   if(rs[5].sourceId!=='24704'||![3,96].includes(rs[5].sourceTagId)||!poss.grammaticalCases.includes('genitive')||!poss.numbers.includes('singular')||!opt.moods.includes('optative')||!opt.voices.includes('active')||!opt.persons.includes(3)||!opt.numbers.includes('singular'))fail();
  }
  if(traits.orthography?.kind==='bounded-ionic-elision'){
   const v=checkGreekElision({...l,word:l.exact},{...r,word:r.exact},text),o=traits.orthography;
   if(language!=='grc'||h.rule!=='elided-preposition-case'||traits.case!=='genitive'||!v||['kind','original','query','following','breathing','dialect'].some(k=>o[k]!==v[k])||a.source!=='Eulexis'||a.query!==v.query||typeof a.sourceSurface!=='string'||b.source!=='Eulexis'||b.sourceId!=='65430'||b.sourceTagId!==1260||b.sourceTag!=='masc/neut gen sg (epic ionic)')throw Error('Invalid Ionic elision witness');
  }
  if(traits.gapKind==='coordinated-genitive-nouns'){
   const [x,y]=traits.gap??[],f=x?.readings?.[0],g=y?.readings?.[0],e=g?.encliticEvidence;
   if(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(2)||!['adjective','participle'].includes(traits.leftRole)||traits.rightRole!=='noun'||!nominalTraits(traits)||!traits.cases?.length||traits.cases.includes('genitive')||[f,g].some(v=>v.source!=='Collatinus'||v.sourceTagId!==4||v.sourceTag!=='genitive singular')||!e||typeof e.surface!=='string'||typeof e.base!=='string'||typeof e.enclitic!=='string'||fold(e.enclitic)!==fold('que')||e.surface.split('·').length!==2||e.surface.split('·')[0]!==e.base||fold(e.surface.split('·')[1])!==fold(e.enclitic)||fold(e.base+e.enclitic)!==fold(y.exact)||[l,x,y].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[x,y,r][i].start))))throw Error('Invalid coordinated genitives proof');
  }
  if(traits.gapKind==='interposed-comparative-adverb'){
   const [x,y]=traits.gap??[],p=x?.readings?.[0],m=y?.readings?.[0];
   if(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(2)||!nominalTraits(traits)||traits.leftRole!=='adjective'||traits.rightRole!=='noun'||traits.cases?.length!==1||traits.cases[0]!=='ablative'||fold(x.exact)!==fold('magis')||p.source!=='Collatinus'||p.sourceId!=='13037'||p.sourceTagId!==416||p.sourceTag!=='inv.'||m.source!=='Collatinus'||!/^(masculine|feminine|neuter) (nominative|vocative|accusative|genitive|dative|ablative) (singular|plural)$/u.test(m.sourceTag)||m.sourceTag===traits.gender+' ablative '+traits.number||[l,x,y].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[x,y,r][i].start))))throw Error('Invalid comparative adverb proof');
  }
  if(traits.contextWitness?.contrast){
   const x=traits.contextWitness.contrast,w=traits.contextWitness,neg=x.negative,con=x.conjunction,n=x.nominal;
   const anchored=v=>valid(v)&&v.readings?.length===1&&v.readings.every(r=>r.source==='Collatinus'&&nonempty(r.identity)&&Number.isInteger(r.sourceTagId));
   if(language!=='la'||traits.gapKind!=='personal-pronoun'||!exactGap(1)||traits.gapCase!=='accusative'||traits.gap[0].readings[0].sourceId!=='7362'||fold(traits.gap[0].exact)!==fold('me')||traits.gender!=='neuter'||traits.number!=='singular'||traits.cases?.length!==1||traits.cases[0]!=='ablative'||!anchored(neg)||fold(neg.exact)!==fold('non')||!anchored(con)||fold(con.exact)!==fold('sed')||con.readings[0].sourceTagId!==416||!Array.isArray(n)||n.length!==2||!n.every(anchored)||!nominalTraits(x)||!/^\s*,\s+$/u.test(text.slice(r.end,con.start))||[neg,l,traits.gap[0],con,n[0],n[1]].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[l,traits.gap[0],r,n[0],n[1],w][i].start)))||w.readings.some(v=>!/^.*indicative active 1st singular$/u.test(v.sourceTag)))throw Error('Invalid personal pronoun contrast proof');
  }
  if(traits.gapKind==='embedded-genitive-dative'){
   const [x,y,z]=traits.gap??[],inner=traits.embedded;
   if(language!=='grc'||h.rule!=='gapped-greek-article-agreement'||!exactGap(3)||!nominalTraits(inner)||inner.case!=='genitive'||inner.number!=='singular'||!['masculine','neuter'].includes(inner.gender)||!traits.cases?.length||traits.cases.includes('genitive')||x.readings[0].source!=='Eulexis'||x.readings[0].sourceId!=='65371'||x.readings[0].sourceTagId!==256||y.readings[0].source!=='Eulexis'||y.readings[0].sourceId!=='87159'||y.readings[0].sourceTagId!==358||y.readings[0].sourceTag!=='pres part act masc/neut gen sg'||z.readings[0].source!=='Eulexis'||z.readings[0].sourceId!=='86276'||z.readings[0].sourceTagId!==10004||z.readings[0].sourceTag!=='dat 2nd pl'||[l,x,y,z].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[x,y,z,r][i].start))))throw Error('Invalid embedded genitive dative proof');
  }
  if(traits.gapKind==='latin-interposed-cum-np'){
   const p=traits.precedingGovernor,g=traits.gap??[],prep=g[0]?.readings?.[0],n=g[1]?.readings?.[0],v=g[2]?.readings?.[0];
   if(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!(exactGap(2)||exactGap(3))||!nominalTraits(traits)||traits.leftRole!=='participle'||traits.rightRole!=='noun'||traits.cases?.length!==1||traits.cases[0]!=='accusative'||traits.embedded?.case!=='ablative'||traits.embedded?.number!=='singular'||a.source!=='Collatinus'||a.sourceTag!=='participle perfect passive '+traits.gender+' accusative '+traits.number||b.source!=='Collatinus'||fold(g[0].exact)!==fold('cum')||prep.source!=='Collatinus'||prep.sourceId!=='5754'||prep.sourceTagId!==416||prep.sourceTag!=='inv.'||n.source!=='Collatinus'||n.sourceTagId!==6||n.sourceTag!=='ablative singular'||g.length===3&&(n.sourceId!=='18613'||fold(g[1].exact)!==fold('Quintilio')||v.source!=='Collatinus'||v.sourceId!=='23290'||v.sourceTagId!==6||v.sourceTag!=='ablative singular'||fold(g[2].exact)!==fold('Varo'))||!valid(p)||p.end>l.start||fold(p.exact)!==fold('ob')||p.expectedCase!=='accusative'||p.readings?.length!==1||p.readings[0].source!=='Collatinus'||!nonempty(p.readings[0].identity)||!Number.isInteger(p.readings[0].sourceTagId)||[p,l,...g].some((v,i)=>!/^\s+$/u.test(text.slice(v.end,[l,...g,r][i].start))))throw Error('Invalid Latin interposed cum proof');
  }
  if(traits.gapKind==='embedded-preposition-np'&&(language!=='grc'||h.rule!=='gapped-greek-article-agreement'||!(exactGap(2)||exactGap(3))||!nominalTraits(traits.embedded)||!['genitive','dative','accusative'].includes(traits.embedded.case)))throw Error('Invalid embedded preposition proof');
  if(traits.embeddedElision!==undefined){
   if(language!=='grc'||traits.gapKind!=='embedded-preposition-np'||!exactGap(2))throw Error('Invalid embedded elision proof');
   const [prep,obj]=traits.gap,reading=prep.readings[0],verified=checkGreekElision({...prep,word:prep.exact},{...obj,word:obj.exact},text);
   const proof=traits.embeddedElision;
   if(!verified||['kind','original','query','following','breathing'].some(k=>proof?.[k]!==verified[k])||
    reading.query!==verified.query||typeof reading.sourceSurface!=='string'||reading.source!=='Eulexis')throw Error('Invalid embedded elision witness');
  }
  if(traits.gapKind==='latin-genitive-quantity-homograph-dependent'){
   const witness=traits.gap?.[0],gen=witness?.readings?.[0],others=witness?.competingReadings;
   const exact={'regis':['19239','18931','18944','18950'],'patris':['15877','15892','15899']}[witness?.exact.toLowerCase()];
   if(language!=='la'||h.rule!=='gapped-preposition-case'||!exactGap(1)||!exact||gen?.source!=='Collatinus'||gen.sourceId!==exact[0]||gen.sourceTagId!==4||gen.sourceTag!=='genitive singular'||!['accusative','ablative'].includes(traits.case)||!Array.isArray(others)||!others.length||others.some(v=>!nonempty(v.identity)||v.source!=='Collatinus'||!exact.slice(1).includes(v.sourceId)||!Number.isInteger(v.sourceTagId)||!(/^(?:(?:masculine|feminine|neuter) )?(?:ablative|dative) plural$/u.test(v.sourceTag)||v.sourceTagId===122&&v.sourceTag==='present indicative active 2nd singular')))throw Error('Invalid Latin quantity homograph proof');
  }
  if(traits.gapKind==='coordinated-gerundive'){
   const t=traits.gap?.[0],m=t?.readings?.[0],e=m?.encliticEvidence,p=traits.precedingGovernor;
   const letters=s=>typeof s==='string'&&/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(s);
   if(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(1)||!nominalTraits(traits)||traits.leftRole!=='participle'||traits.rightRole!=='noun'||traits.cases?.length!==1||traits.cases[0]!=='accusative'||m?.source!=='Collatinus'||m.identity!==a.identity||m.sourceId!==a.sourceId||m.sourceTag!=='gerundive '+traits.gender+' accusative '+traits.number||a.source!=='Collatinus'||a.sourceTag!=='participle perfect passive '+traits.gender+' accusative '+traits.number||!e||!letters(e.base)||!letters(e.enclitic)||fold(e.enclitic)!==fold('ve')||typeof e.surface!=='string'||e.surface.split('·').length!==2||e.surface.split('·')[0]!==e.base||fold(e.surface.split('·')[1])!==fold(e.enclitic)||fold(e.base+e.enclitic)!==fold(t.exact)||!valid(p)||p.end>l.start||!/^\s+$/u.test(text.slice(p.end,l.start))||p.expectedCase!=='accusative'||!Array.isArray(p.readings)||p.readings.length!==1||p.readings[0].source!=='Collatinus'||!nonempty(p.readings[0].identity)||!Number.isInteger(p.readings[0].sourceTagId)||!/^\s+$/u.test(text.slice(l.end,t.start))||!/^\s+$/u.test(text.slice(t.end,r.start)))throw Error('Invalid coordinated gerundive proof');
  }
  if(['disjoint-participle','disjoint-participle-homograph'].includes(traits.gapKind)){
   const p=traits.precedingGovernor,m=traits.gap?.[0]?.readings?.[0],e=traits.embedded;
   if(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(1)||!nominalTraits(e)||!nominalTraits(traits)||traits.leftRole!=='adjective'||traits.rightRole!=='noun'||!Array.isArray(traits.cases)||traits.cases.length!==1||!['accusative','ablative'].includes(traits.cases[0])||!valid(p)||p.end>l.start||!/^[\s]+$/u.test(text.slice(p.end,l.start))||p.expectedCase!==traits.cases[0]||!Array.isArray(p.readings)||p.readings.length!==1||p.readings[0].source!=='Collatinus'||!nonempty(p.readings[0].identity)||!Number.isInteger(p.readings[0].sourceTagId)||m?.source!=='Collatinus'||!new RegExp('^participle perfect (?:active|passive|deponent) '+e.gender+' '+e.case+' '+e.number+'$','u').test(m.sourceTag)||e.gender===traits.gender&&e.number===traits.number&&e.case===traits.cases[0])throw Error('Invalid disjoint participle proof');
  }
  if(traits.gapKind==='disjoint-participle-homograph'){
   const t=traits.gap[0],p=t.readings[0],v=t.competingReadings,outerCase=traits.cases[0];
   const profiles={
    uersatus:{participle:['23539','23540'],noun:[],adjective:['23534']},
    profectus:{participle:['17904','17903'],noun:['17897'],adjective:[]},
    progressus:{participle:['17929'],noun:['17931'],adjective:['17932']}
   };
   const allowed=Object.hasOwn(profiles,fold(t.exact))?profiles[fold(t.exact)]:null;
   const tagParts={303:'participle perfect passive masculine nominative singular',375:'participle perfect active masculine nominative singular'},nounTags={1:['nominative','singular'],2:['vocative','singular'],4:['genitive','singular'],7:['nominative','plural'],8:['vocative','plural'],9:['accusative','plural']};
   const one=(a,x)=>Array.isArray(a)&&a.length===1&&a[0]===x;
   if(!allowed||!allowed.participle.includes(p.sourceId)||!Object.hasOwn(tagParts,p.sourceTagId)||tagParts[p.sourceTagId]!==p.sourceTag||!Array.isArray(v)||!v.length||!v.some(w=>w.sourceRole!=='participle'))throw Error('Invalid participial homograph proof');
   for(const w of v){
    if(w.source!=='Collatinus'||!nonempty(w.identity)||!allowed[w.sourceRole]?.includes(w.sourceId)||!Array.isArray(w.genders))throw Error('Invalid participial homograph competitor');
    if(w.sourceRole==='noun'){
     const n=nounTags[w.sourceTagId],g=w.genderEvidence;
     if(!n||w.sourceTag!==n.join(' ')||!one(w.cases,n[0])||!one(w.numbers,n[1]))throw Error('Invalid participial homograph noun');
     if(w.genders.length){
      const genders=parseNativeNounGenders(g?.rawGrammar);
      if(g?.type!=='native-noun-grammar'||g.identity!==w.identity||g.sourceId!==w.sourceId||genders.length!==w.genders.length||w.genders.some(x=>!genders.includes(x)))throw Error('Invalid participial homograph gender evidence');
     }
    }else if(!one(w.genders,'masculine')||!one(w.numbers,'singular')||!one(w.cases,'nominative')||(w.sourceRole==='adjective'?(w.sourceTagId!==13||w.sourceTag!=='masculine nominative singular'):tagParts[w.sourceTagId]!==w.sourceTag))throw Error('Invalid participial homograph features');
    if(w.cases.includes(outerCase)&&w.numbers.includes(traits.number)&&(!w.genders.length||w.genders.includes(traits.gender)))throw Error('Compatible intervening nominal reading');
   }
  }
  if(traits.gapKind==='latin-genitive-homograph-dependent'){
   const witness=traits.gap?.[0],gen=witness?.readings?.[0],verbs=witness?.competingReadings;
   if(language!=='la'||h.rule!=='gapped-preposition-case'||!exactGap(1)||gen?.source!=='Collatinus'||gen.sourceTagId!==4||gen.sourceTag!=='genitive singular'||!['accusative','ablative'].includes(traits.case)||!Array.isArray(verbs)||!verbs.length||verbs.some(v=>!nonempty(v.identity)||v.source!=='Collatinus'||v.sourceTagId!==122||v.sourceTag!=='present indicative active 2nd singular'||v.identity===gen.identity))throw Error('Invalid Latin genitive homograph proof');
  }
  if(traits.gapKind==='particle-nominal-chain'&&(language!=='grc'||h.rule!=='gapped-greek-article-agreement'||!exactGap(2)||!nominalTraits(traits)||!Array.isArray(traits.cases)||traits.cases.length!==1))throw Error('Invalid particle chain proof');
  if(traits.gapKind==='genitive-nominal-competition'&&(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(1)||traits.embedded?.case!=='genitive'||traits.embedded?.number!=='plural'||!['noun','participle'].includes(traits.embedded?.sourceRole)||!Array.isArray(traits.cases)||!traits.cases.length||traits.cases.some(c=>!['nominative','accusative','ablative','dative'].includes(c))||traits.leftRole!=='adjective'||traits.rightRole!=='noun'))throw Error('Invalid genitive competition proof');
  if(traits.gapKind==='disjoint-genitive'&&(language!=='grc'||h.rule!=='gapped-greek-article-agreement'||!exactGap(1)||!nominalTraits(traits.embedded)||!nominalTraits(traits)||traits.embedded.case!=='genitive'||!Array.isArray(traits.cases)||traits.cases.length!==1||traits.cases[0]!=='genitive'||traits.embedded.gender===traits.gender&&traits.embedded.number===traits.number))throw Error('Invalid disjoint genitive proof');
  if(traits.gapKind==='adjective-dative-complement'&&(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(1)||traits.embedded?.case!=='dative'||!['singular','plural'].includes(traits.embedded?.number)||traits.embedded?.sourceRole!=='noun'||!nominalTraits(traits)||!Array.isArray(traits.cases)||!traits.cases.length||traits.cases.some(c=>!['nominative','accusative','ablative'].includes(c))||![traits.leftRole,traits.rightRole].includes('noun')||![traits.leftRole,traits.rightRole].includes('adjective')))throw Error('Invalid adjective dative proof');
  if(traits.gapKind==='indefinite-determiner'&&(language!=='la'||h.rule!=='gapped-latin-nominal-agreement'||!exactGap(1)||!nominalTraits(traits)||!Array.isArray(traits.cases)||!traits.cases.length||traits.leftRole!=='adjective'||traits.rightRole!=='noun'))throw Error('Invalid indefinite determiner proof');
  if(traits.contextWitness!==undefined){const t=traits.contextWitness;if(!(h.rule==='gapped-greek-article-agreement'||h.rule==='gapped-latin-nominal-agreement'&&traits.gapKind==='personal-pronoun')||!valid(t)||t.start<r.end||!Array.isArray(t.readings)||!t.readings.length||t.readings.some(v=>!nonempty(v.identity)||!Number.isInteger(v.sourceTagId)))throw Error('Invalid contextual clause witness');}
  const scope=JSON.stringify([h.rule,l.start,l.end,r.start,r.end]);
  // The full original reading refs and traits are part of the key, so a
  // changed tag, order, native identity or provenance cannot silently rebind.
  const proposalId=JSON.stringify([scope,a,b,traits]);
  const p={proposalId,scope,rule:h.rule,left:anchor(l),right:anchor(r),leftReading:copy(a),rightReading:copy(b),traits:copy(traits),
   note:h.note,...(h.risks?{risks:copy(h.risks)}:{}),requiresConfirmation:true,scopeType:'document-occurrence'};
  proposals.set(proposalId,p);
  if(!scopes.has(scope))scopes.set(scope,new Set());scopes.get(scope).add(proposalId);
 }
 for(const h of review.hints){
  if(h.selected!==null||h.requiresConfirmation!==true)throw Error('Unconfirmed review required');
  if(h.rule.endsWith('-preposition-case')){
   for(const a of h.governor.readings)for(const b of h.dependent.readings)add(h,h.governor,h.dependent,a,b,{case:h.expectedCase,allowedCases:h.allowedCases??[h.expectedCase],...(h.gap?{gap:h.gap}:{}),...(h.gapKind?{gapKind:h.gapKind}:{}),...(h.orthography?{orthography:h.orthography}:{})});
  }else if(Array.isArray(h.pairs)){
   for(const p of h.pairs)add(h,h.left,h.right,p.left,p.right,p.traits);
  }
 }
 function at(p,offset){return offset===undefined||[p.left,p.right].some(t=>t.start<=offset&&offset<t.end);}
 function conflictsFor(p,selected=choices){
  return [...selected.values()].filter(id=>id!==p.proposalId).flatMap(id=>{
   const other=proposals.get(id),reason=conflict(p,other);
   return reason?[{proposalId:id,reason,rule:other.rule,left:anchor(other.left),right:anchor(other.right)}]:[];
  });
 }
 function list(offset){
  alive();if(offset!==undefined&&(!Number.isInteger(offset)||offset<0||offset>=text.length))throw RangeError('Invalid occurrence offset');
  return [...proposals.values()].filter(p=>at(p,offset)).map(p=>({...copy(p),confirmed:choices.get(p.scope)===p.proposalId,conflictsWithConfirmed:conflictsFor(p)}));
 }
 function confirmed(offset){return list(offset).filter(p=>p.confirmed);}
 function confirm({proposalId,confirmed:explicit,replace=false}={}){
  alive();if(explicit!==true||typeof replace!=='boolean')throw Error('Explicit teacher confirmation required');
  const p=proposals.get(proposalId);if(!p)throw Error('Context proposal unavailable');
  const old=choices.get(p.scope);if(old&&old!==proposalId&&!replace)throw Error('Explicit replacement of confirmed relation required');
  if(conflictsFor(p).length)throw Error('Retire primero las confirmaciones incompatibles de esta aparición.');
  choices.set(p.scope,proposalId);return {...copy(p),confirmed:true,conflictsWithConfirmed:[]};
 }
 function revoke({proposalId,confirmed:explicit}={}){
  alive();if(explicit!==true)throw Error('Explicit teacher revocation required');
  const p=proposals.get(proposalId);if(!p||choices.get(p.scope)!==proposalId)throw Error('Confirmed contextual relation unavailable');
  return choices.delete(p.scope);
 }
 function snapshot(){alive();return {schema:CONTEXT_DECISION_SCHEMA,language,documentId,revision,text,proposalIds:[...choices.values()]};}
 function restore(saved){
  alive();if(saved?.schema!==CONTEXT_DECISION_SCHEMA||saved.language!==language||saved.documentId!==documentId||saved.revision!==revision||saved.text!==text||!Array.isArray(saved.proposalIds))throw Error('Context snapshot belongs to another document revision');
  const next=new Map();
  for(const id of saved.proposalIds){const p=proposals.get(id);if(!p||next.has(p.scope)||conflictsFor(p,next).length)throw Error('Context snapshot has stale or conflicting reading identities');next.set(p.scope,id);}
  choices=next;return snapshot();
 }
 return Object.freeze({list,confirmed,confirm,revoke,snapshot,restore,close(){closed=true;}});
}
