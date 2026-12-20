// Presentation corrections bounded to existing original identity and slots.
// This is not a new philological ratification; preserve native citation.
import {plainLatin} from './citation.mjs';
const clean=x=>plainLatin(x).toLowerCase().replace(/æ/gu,'ae').replace(/œ/gu,'oe');
const unique=(p,tag,word)=>{const a=p?.readings?.filter(r=>r.sourceTagId===tag&&clean(r.surface)===word)??[];return a.length===1?a[0]:null;};
const exact=(c,n,id,head,key,model)=>c.sourceId===id&&n.sourceId===id&&c.rawLemma===head&&n.rawLemma===head&&n.sourceKey===key&&n.model===model;
export const needsSpecial=(c,n)=>['22598','7176','14420','11174'].includes(String(c.sourceId))||n?.model==='inv'&&/\bnum\./u.test(n.rawGrammar??'')&&c.posRaw?.includes('m');
export function latinSpecial(c,school,p){
 if(school.referenceOnly||!p||p.status!=='ok')return school;
 const override=(entry,category,extra={})=>({...school,entry,category,status:'proposal',reason:null,editorialPresentation:'F02: enunciación escolar; lecturas originales conservadas',selected:null,certified:false,...extra});
 if(exact(c,p,'22598','trēs','tres','fortis')){
  const evidence=[unique(p,19,'tres'),unique(p,31,'tres'),unique(p,43,'tria')];
  if(evidence.every(Boolean))return override('tres, tria (num.)','numeral',{pluralOnly:true,numeralEndings:2,schoolWitnesses:evidence});
 }
 if(exact(c,p,'7176','dŭŏ','duo','duo')){
  const evidence=[unique(p,19,'duo'),unique(p,31,'duae'),unique(p,43,'duo')];
  if(evidence.every(Boolean))return override('duo, duae, duo (num.)','numeral',{pluralOnly:true,numeralEndings:3,schoolWitnesses:evidence});
 }
 if(exact(c,p,'14420','nēmō̆','nemo','nemo')&&/pron\./u.test(p.rawGrammar))return override('nemo (pron.)','pronoun',{convention:'head-only; genitive alternatives in paradigm'});
 if(exact(c,p,'11174','īnquăm','inquam','inv')&&p.rawGrammar==='v.')return {...school,category:'verb'};
 if(p.model==='inv'&&/\bnum\./u.test(p.rawGrammar??'')&&c.posRaw?.includes('m')&&p.sourceId===c.sourceId&&p.rawLemma===c.rawLemma&&/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(c.rawLemma))return override(plainLatin(c.rawLemma)+' (num.)','numeral',{convention:'invariable'});
 return school;
}
