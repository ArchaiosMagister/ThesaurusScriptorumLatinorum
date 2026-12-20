// Rule-based candidates from an explicit Bailly notation, never certified paradigms.
import {parseBaillyArticle,splitBaillyHead} from './bailly-editorial.mjs';
const ACC=/[\u0300\u0301\u0342]/gu, HAS_ACC=/[\u0300\u0301\u0342]/u;
const graphemes=s=>String(s).normalize('NFD').match(/\P{M}\p{M}*/gu)??[];
const base=s=>String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ϐ','β').replaceAll('ς','σ');
const word=/^[\p{Script=Greek}\p{M}]+$/u;
const vowel=/^[αεηιουω]$/u;
const diphthong=new Set(['αι','ει','οι','υι','αυ','ευ','ου','ηυ']);
function nuclei(gs){
  const out=[];
  for(let i=0;i<gs.length;i++){
    const b=base(gs[i]);if(!vowel.test(b))continue;
    if(i+1<gs.length&&diphthong.has(b+base(gs[i+1]))&&!/\u0308|\u0345/u.test(gs[i]+gs[i+1])){out.push([i,i+1]);i++;}
    else out.push([i]);
  }
  return out;
}
function substitute(head,oldEnding,newEnding,{long=false,metathesis=false}={}){
  const gs=graphemes(head),n=graphemes(oldEnding).length;
  if(gs.length<=n||!base(head).endsWith(base(oldEnding)))return null;
  const prefix=gs.slice(0,-n),suffix=graphemes(newEnding);
  if(!word.test(newEnding)||suffix.some(g=>/\u0313|\u0314/u.test(g)))return null;
  let accentRule='retained';
  if(suffix.some(g=>HAS_ACC.test(g))){
    for(let i=0;i<prefix.length;i++)prefix[i]=prefix[i].replace(ACC,'');
    accentRule='source-ending';
  }
  const result=[...prefix,...suffix];
  const accented=result.map((g,i)=>HAS_ACC.test(g)?i:-1).filter(i=>i>=0);
  if(accented.length!==1)return null;
  const syllables=nuclei(result),at=syllables.findIndex(n=>n.includes(accented[0]));
  if(at<0)return null;
  const distance=syllables.length-at;
  if(accentRule==='retained'){
    let target=at;
    if(distance>3||long&&distance>2&&!metathesis)target=syllables.length-(long?2:3);
    if(target!==at){
      if(target<0)return null;
      result[accented[0]]=result[accented[0]].replace(ACC,'');
      const idx=syllables[target].at(-1);result[idx]+='\u0301';accentRule='limitation-shift';
    }else if(/\u0342/u.test(result[accented[0]])&&(distance>2||long&&distance===2)){
      result[accented[0]]=result[accented[0]].replace(/\u0342/u,'\u0301');accentRule='circumflex-to-acute';
    }else if(metathesis&&long&&distance===3)accentRule='quantitative-metathesis';
  }
  return {value:result.join('').normalize('NFC'),accentRule};
}
// All substitutions require the explicit source ending and compatible article.
// Greek endings are compared without accent/quantity; the source ending is copied with its marks.
const nominalRules=[
  ['οσ','ου','sg',true],['ον','ου','n.sg',true],['ασ','ου','m.sg',true],['ησ','ου','m.sg',true],
  ['ασ','α','m.sg',true],['ησ','η','m.sg',true],['α','ασ','f.sg',true],['α','ησ','f.sg',true],['η','ησ','f.sg',true],
  ['ισ','εωσ','sg',true,true],['ευσ','εωσ','sg',true],['ισ','ιδοσ','sg'],['ισ','ιοσ','sg'],['ισ','ιτοσ','sg'],
  ['μα','ματοσ','n.sg'],['ασ','ατοσ','sg'],['ασ','αδοσ','sg'],['ασ','αντοσ','sg'],
  ['ησ','ητοσ','sg'],['ησ','ουσ','sg',true],['ησ','εουσ','sg',true],['εσ','ουσ','n.sg',true],['οσ','ουσ','n.sg',true],
  ['ων','ωνοσ','sg'],['ων','ονοσ','sg'],['ων','οντοσ','sg'],['ηρ','ηροσ','sg'],['ωρ','οροσ','sg'],['ωρ','ωροσ','sg'],
  ['αξ','ακοσ','sg'],['ιξ','ικοσ','sg'],['υξ','υκοσ','sg'],['ωσ','ωτοσ','sg'],['υσ','υοσ','sg'],['ω','ουσ','f.sg',true],
  ['αι','ων','pl',true],['οι','ων','pl',true],['α','ων','pl',true],['εσ','ων','pl',true],['εισ','εων','pl',true],['εσ','εων','pl',true]
];
function matchesGender(genders,g){return genders.length&&genders.every(x=>g==='sg'||g==='pl'?x.endsWith('.'+g):x===g);}
const articleCodes=new Map([['ὁ','m.sg'],['ἡ','f.sg'],['τό','n.sg'],['τὸ','n.sg'],['οἱ','m.pl'],['αἱ','f.pl'],['τά','n.pl'],['τὰ','n.pl']]);
// Recover only bounded source layouts missed by the first red-block reader.
// A dialectal alternate remains attached to its own head, not the primary head.
export function recoverNominalEvidence(entry,parsed=parseBaillyArticle(entry)){
  const raw=entry.fields[0].text,head=splitBaillyHead(entry.head).base.normalize('NFC');
  const recovered=[],direct=[];
  const articles=s=>s.split(/\s*(?:,|et|ou)\s*/u).map(x=>x.normalize('NFC'));
  const add=(notation,list,span,variantHead=null,qualifier=null)=>{
    const genderNumber=list.map(a=>articleCodes.get(a));
    if(!list.length||genderNumber.some(x=>!x)||!word.test(notation))return;
    recovered.push({genitiveNotation:notation,articles:list,genderNumber,span,kind:'nominal-evidence',variantHead,qualifier});
  };
  if(!parsed.nominal.some(n=>n.genitiveNotation)){
    let m=raw.match(/^<b style="color:red">([\p{Script=Greek}\p{M}]+)<\/b>\s*\(([^()<>]{1,20})\)/u);
    if(m)add(m[1],articles(m[2]),[0,m[0].length]);
    m=raw.match(/^<b style="color:red">([\p{Script=Greek}\p{M}]+)\s*\(([^()<>]{1,8})<\/b>\s*<i>(et|ou)<\/i>\s*<b>([^()<>]{1,8})\)<\/b>/u);
    if(m)add(m[1],articles(m[2]+' '+m[3]+' '+m[4]),[0,m[0].length]);
    m=raw.match(/^<i>(att\.|ion\.|dor\.|éol\.)<\/i>\s*<b style="color:red">([\p{Script=Greek}\p{M}]+),\s*([\p{Script=Greek}\p{M}]+)\s*\(([^()<>]{1,20})\)<\/b>/u);
    if(m)add(m[3],articles(m[4]),[0,m[0].length],m[2].normalize('NFC'),m[1]);
  }
  // Only an explicit initial genitive label can establish a fully written form.
  const lead=raw.match(/^(?:<i>voc\.<\/i>\s*<b>[\p{Script=Greek}\p{M}]+<\/b>\s*;\s*)?<i>gén\.<\/i>\s*/u);
  function explicitAt(start,qualifier=null){
    const m=raw.slice(start).match(/^<b(?: style="color:red")?>([\p{Script=Greek}\p{M}]+)(?:\s*\(([^()<>]{1,20})\))?<\/b>/u);
    if(!m)return null;
    const pos=start+m[0].indexOf('>')+1;
    const codes=m[2]?articles(m[2]).map(a=>articleCodes.get(a)).filter(Boolean):[];
    direct.push({kind:'genitive',value:m[1],span:[pos,pos+m[1].length],qualifier,genderNumber:codes,status:'source-explicit-notation',authority:'Bailly explicit gén. label'});
    return start+m[0].length;
  }
  if(lead){
    const end=explicitAt(lead[0].length);
    if(end!==null){
      const variant=raw.slice(end).match(/^\s*,\s*<i>(att\. et poét\.|att\.|ion\.|dor\.|poét\.|éol\.)<\/i>\s*/u);
      if(variant)explicitAt(end+variant[0].length,variant[1]);
    }
  }
  // A parenthesized initial flexion list following the article/quantity marks.
  if(parsed.nominal.some(n=>n.genderNumber?.length)&&parsed.headers.length){
    const end=parsed.headers.at(-1).end;
    const m=raw.slice(end).match(/^\s*\(<i>voc\.<\/i>\s*[\p{Script=Greek}\p{M}]+,\s*<i>gén\. etc\.<\/i>\s*([\p{Script=Greek}\p{M}]+)\s*,/u);
    if(m){const pos=end+m[0].lastIndexOf(m[1]);direct.push({kind:'genitive',value:m[1],span:[pos,pos+m[1].length],qualifier:'gén. etc.',genderNumber:parsed.nominal.flatMap(n=>n.genderNumber??[]),status:'source-explicit-notation',authority:'Bailly explicit gén. label'});}
  }
  return {recovered,direct};
}
export function nominalCandidates(entry,parsed=parseBaillyArticle(entry)){
  const head=splitBaillyHead(entry.head).base.normalize('NFC');
  const out=[];
  if(!word.test(head))return out;
  for(const n of [...parsed.nominal,...recoverNominalEvidence(entry,parsed).recovered]){
    const target=n.variantHead??head;
    if(!n.genitiveNotation||!n.genderNumber?.length)continue;
    for(const notation of n.genitiveNotation.split(/\s*,\s*/u)){
      const ending=notation.replace(/^[‑-]/u,'');
      if(!word.test(ending))continue;
      const matches=nominalRules.filter(([old,replacement,gender])=>base(target).endsWith(old)&&base(ending)===replacement&&matchesGender(n.genderNumber,gender));
      for(const [old,replacement,gender,long=false,metathesis=false] of matches){
        // -ma is retained: the editorial notation is -atos, not -matos.
        const candidate=substitute(target,old,ending,{long,metathesis});
        if(!candidate)continue;
        out.push({...candidate,kind:'genitive',head:target,qualifier:n.qualifier??null,notation,genderNumber:n.genderNumber,span:n.span,rule:old+'→'+replacement,authority:'Bailly source notation + rule',status:'candidate-needs-check'});
      }
      if(base(target).endsWith('μα')&&base(ending)==='ατοσ'&&matchesGender(n.genderNumber,'n.sg')){
        const candidate=substitute(target,'α',ending);
        if(candidate)out.push({...candidate,kind:'genitive',head:target,qualifier:n.qualifier??null,notation,genderNumber:n.genderNumber,span:n.span,rule:'μα→ματος',authority:'Bailly source notation + rule',status:'candidate-needs-check'});
      }
    }
  }
  return out.filter((c,i)=>!out.slice(0,i).some(x=>x.value===c.value&&x.notation===c.notation&&x.span[0]===c.span[0]));
}
const futureRules=[
  ['αω','ησω'],['εω','ησω'],['αομαι','ησομαι'],['εομαι','ησομαι'],['αω','ησομαι'],['εω','ησομαι'],
  ['οω','ωσω'],['οομαι','ωσομαι'],['οω','ωσομαι'],
  ['αω','ασω'],['αζω','ασω'],['αω','ασομαι'],['αομαι','ασομαι'],['αζω','ασομαι'],['αζομαι','ασομαι'],
  ['ιζω','ισω'],['ιζω','ιω'],['ιζομαι','ισομαι'],['ιζω','ισομαι'],['ιω','ισω'],
  ['υζω','υσω'],['υω','υσω'],['υομαι','υσομαι'],['ευω','ευσω'],['ευομαι','ευσομαι'],['ευω','ευσομαι'],
  ['εω','εσω'],['εω','εσομαι'],['εομαι','εσομαι'],
  ['βαλλω','βαλω'],['βαινω','βησομαι'],['λαμβανω','ληψομαι'],['λεγω','λεξω'],['τεμνω','τεμω'],['ελαυνω','ελασω'],['πλεω','πλευσομαι'],['δεω','δησω']
];
export function abbreviatedFutureCandidates(entry,parsed=parseBaillyArticle(entry)){
  const head=splitBaillyHead(entry.head).base.normalize('NFC'),raw=entry.fields[0].text,out=[];
  if(!word.test(head))return out;
  for(const block of parsed.inflection)for(const l of block.labels){
    if(l.tense!=='future'||!l.abbreviated)continue;
    const m=raw.slice(...l.span).match(/^\s*(?:&#8209;|‑|-)([\p{Script=Greek}\p{M}]+)[\s,;.)]*$/u);
    if(!m)continue;
    for(const [old,replacement] of futureRules){
      if(base(m[1])!==replacement||!base(head).endsWith(old))continue;
      const candidate=substitute(head,old,m[1],{long:true});
      if(candidate)out.push({...candidate,kind:'future',voiceContext:l.voice,notation:m[1],span:l.span,rule:old+'→'+replacement,authority:'Bailly source notation + rule',status:'candidate-needs-check'});
    }
  }
  return out.filter((c,i)=>!out.slice(0,i).some(x=>x.value===c.value&&x.span[0]===c.span[0]));
}

// A same-article token is a textual witness, not proof of its grammatical role.
// Compare only canonical accents, grave/acute context and editorial letter forms.
function witnessKey(value){return String(value).normalize('NFD').replace(/\u0300/gu,'\u0301').replaceAll('ϐ','β').replaceAll('ϲ','σ').replaceAll('ς','σ').normalize('NFC');}
export function attachSourceWitnesses(entry,candidates){
  const raw=entry.fields[0].text,keys=new Map();
  for(const candidate of candidates){const key=witnessKey(candidate.value);if(!keys.has(key))keys.set(key,[]);keys.get(key).push(candidate);}
  const witnesses=new Map(candidates.map(c=>[c,[]]));
  if(keys.size)for(const m of raw.matchAll(/<[^>]*>|[\p{Script=Greek}\p{M}]+/gu)){
    if(m[0].startsWith('<'))continue;
    for(const c of keys.get(witnessKey(m[0]))??[]){
      const list=witnesses.get(c);
      if(m.index>=c.span[1]&&list.length<3)list.push({value:m[0],start:m.index,end:m.index+m[0].length,kind:'same-article-token'});
    }
  }
  return candidates.map(c=>({...c,witnesses:witnesses.get(c)}));
}
