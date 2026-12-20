import {leadingGrammar,makeEnunciation,normalizedHead,stripQuantity} from './reading-tools.mjs';
import {normalizeLatinEvidence} from './lexicon-normalizers.mjs';
import {latinFamilyCandidates} from './latin-family-candidates.mjs';

const unique = values => [...new Set(values.filter(Boolean))];
const latinWord = /^[\p{Script=Latin}\p{M}]+$/u;
const orthography = value => stripQuantity(value).toLowerCase().replaceAll('æ','ae').replaceAll('œ','oe').replaceAll('u','v').replaceAll('j','i');

export function latinEngineParts(paradigm) {
  const slots = {present:[],perfect:[],supine:[],participle:[],infinitive:[]};
  for (const reading of paradigm.readings??[]) {
    const tag=reading.sourceTag??'';
    if (/^present indicative (?:active|passive) 1st singular$/u.test(tag)) slots.present.push(reading);
    if (tag==='perfect indicative active 1st singular'||reading.effectiveSlot==='perfect'&&reading.editorialCorrection?.kind==='supplement-printed-principal-part') slots.perfect.push(reading);
    if (tag==='supine in -um'||reading.effectiveSlot==='supine'&&reading.editorialCorrection?.kind==='supplement-printed-principal-part') slots.supine.push(reading);
    if (/^participle perfect (?:active|passive) masculine nominative singular$/u.test(tag)) slots.participle.push(reading);
    if (/^present infinitive (?:active|passive)$/u.test(tag)) slots.infinitive.push(reading);
  }
  return slots;
}

function parseSignature(groups, connectors) {
  const tail=groups.at(-1)??[];
  const infinitive=tail.at(-1)??'';
  if (!/^[\p{Script=Latin}\p{M}]*(?:[āăēĕī]re|[āēī]r[iī]|ī)$/u.test(infinitive)&&
      !/^[\p{Script=Latin}]*(?:esse|posse|ferre|fieri|velle|nolle|malle)$/u.test(stripQuantity(infinitive))) return null;
  const parts=tail.slice(0,-1).map(stripQuantity);
  const supine=parts.at(-1)?.match(/^[\p{Script=Latin}\p{M}]*um$/u)?.[0]??null;
  // The Gaffiot prints a future participle after the perfect of some compounds of sum.
  const end=supine||parts.at(-1)?.endsWith('turus')?parts.length-2:parts.length-1;
  const perfect=parts[end]??'';
  const alternatives=groups.slice(0,-1).flatMap((group,index)=>group.length===1&&/^\s*(?:ou|et)\s*$/u.test(connectors[index+1])?group.map(stripQuantity):[]);
  return {infinitive,supine,perfect:unique([...alternatives,perfect]).filter(value=>/i$| sum$/u.test(value))};
}

function periphrasis(value) {
  const match=value.match(/^([\p{Script=Latin}\p{M}]+)(?: \(([\p{Script=Latin}\p{M}]+)\))? sum$/u);
  return match?unique(match.slice(1)):[];
}

function sourceParts(input,signature,verb,conjugation) {
  const {lemma}=verb;
  const perfect=[...verb.forms.perfect],supine=[...verb.forms.supine];
  for(const candidate of latinFamilyCandidates(input)){
    if(candidate.conjugation!==conjugation)continue;
    perfect.push(candidate.perfect);
    if(candidate.supine)supine.push(candidate.supine);
  }
  // Recognizable full forms start with the source head's two letters. The
  // checked regular suffixes and families above cover shortened notation.
  const startsLikeHead = value => value.length>3&&value.startsWith(lemma.slice(0,2));
  for(const value of signature.perfect){
    if(latinWord.test(value)&&startsLikeHead(value))perfect.push(value);
    const participles=periphrasis(value);
    if(participles.length&&startsLikeHead(participles[0])) perfect.push(...participles.map(part=>part+' sum'));
    else if(conjugation==='1ª'&&value==='atus sum'&&lemma.endsWith('or')) perfect.push(lemma.slice(0,-2)+'atus sum');
    else if(conjugation==='2ª'&&value==='itus sum'&&lemma.endsWith('eo')) perfect.push(lemma.slice(0,-2)+'itus sum');
    else if(value==='fisus sum'&&/^(?:con|dif)fido$/u.test(lemma))perfect.push(lemma.slice(0,-4)+value);
    else if((lemma==='sum'&&value==='fui')||(lemma==='absum'&&value==='afui'))perfect.push(value);
  }
  if(signature.supine&&startsLikeHead(signature.supine))supine.push(signature.supine);
  return {perfect:unique(perfect),supine:unique(supine)};
}

function corroborated(parts,signature,lemma,paradigms) {
  const compatible=paradigms.map(latinEngineParts).filter(slots=>slots.present.some(row=>orthography(row.surface)===orthography(lemma))&&
    slots.infinitive.some(row=>orthography(row.surface).endsWith(orthography(signature.infinitive))));
  if(!compatible.length)return parts;
  function resolve(values,slot){
    return values.flatMap(value=>{
      const observed=unique(compatible.flatMap(slots=>slots[slot]).map(row=>stripQuantity(row.surface)));
      const full=observed.filter(form=>orthography(form)===orthography(value));
      if(full.length)return [value];
      const extended=observed.filter(form=>orthography(form).endsWith(orthography(value)));
      if(extended.length===1)return [extended[0].slice(0,-value.length)+value];
      return [];
    });
  }
  const simple=signature.perfect.filter(value=>latinWord.test(value));
  const participles=signature.perfect.flatMap(periphrasis);
  return {perfect:unique([...parts.perfect,...resolve(simple,'perfect'),...resolve(participles,'participle').map(part=>part+' sum')]),
    supine:unique([...parts.supine,...resolve(signature.supine?[signature.supine]:[],'supine')])};
}

export function latinEnunciation(row,{quantity=false,format='teacher',paradigms=[]}={}) {
  const basic=makeEnunciation(row,{quantity,format});
  const input={rawHead:row.latin_raw,head:normalizedHead(row),...leadingGrammar(row)};
  const verb=normalizeLatinEvidence(input),head=verb.lemma;
  const groups=input.des.map(group=>group.split(/\s*,\s*/u));
  const signature=parseSignature(groups,input.desConnectors);
  if(input.genders.length||!signature||!latinWord.test(head))return basic;
  const infinitive=stripQuantity(signature.infinitive);
  const irregular=/^(?:dare|velle|nolle|malle|ire|[a-z]+esse)$/u.test(infinitive);
  const deponentThird=head.endsWith('or')&&signature.infinitive.endsWith('ī')&&!/[āēī]rī$/u.test(signature.infinitive);
  const conjugation=verb.conjugation??(irregular?'irr.':deponentThird?(head.endsWith('ior')?'mx.':'3ª'):null);
  if(!conjugation)return basic;
  const source=sourceParts(input,signature,verb,conjugation);
  const {perfect,supine}=corroborated(source,signature,head,paradigms);
  const requiredPerfect=signature.perfect.reduce((n,value)=>n+Math.max(1,periphrasis(value).length),0);
  if((!perfect.length&&!supine.length)||perfect.length<requiredPerfect||(signature.supine&&!supine.length)){
    return {...basic,verb:true,needsWitness:true};
  }
  const type=perfect.some(value=>value.endsWith(' sum'))?(head.endsWith('or')?'dep.':head==='fio'?'':'semidep.'):(head.endsWith('or')?'dep.':'');
  const teacher={latin:[head,perfect.join(' / '),supine.join(' / ')].filter(Boolean).join(', '),meta:'('+[conjugation,type].filter(Boolean).join(', ')+')',format:'teacher'};
  return {...basic,teacher,selected:format==='teacher'?teacher:basic.original,fallback:false,verb:true,needsWitness:false,
    evidence:perfect.length>source.perfect.length||supine.length>source.supine.length?'source-corroborated':'source-notation'};
}
