// Optional original Collatinus noun grammar from the native catalogue.
// Exact native identity/fingerprint, never spelling lookup or guessed gender.
import {candidateKey} from '../../portable-identity.mjs';
const names={m:'masculine',f:'feminine',n:'neuter'};
export function parseNativeNounGenders(rawGrammar){
 if(typeof rawGrammar!=='string')return [];
 // The pinned school-citation adapter reads gender after the genitive field.
 // Only an explicit m/f/n field is evidence, not endings or gloss language.
 const fields=rawGrammar.trim().split(',').map(x=>x.trim());
 const field=fields.slice(1).join(', ');
 const m=field.match(/^([mfn])\.?(?:\s+(?:y|o|et|ou)\s+([mfn])\.?)?(?=$|[\s,;()])/u);
 return m?[...new Set(m.slice(1).filter(Boolean).map(x=>names[x]))]:[];
}
export function createLatinContextGrammar(rows){
 if(!Array.isArray(rows))throw TypeError('Expected native catalogue rows');
 const byId=new Map();
 for(const row of rows){
  if(row?.partOfSpeech!=='n')continue;
  const id=candidateKey({source:'Collatinus',sourceId:row.sourceId,lemmaStatus:'engine-attested'});
  if(byId.has(id))throw Error('Duplicate native noun identity');
  if(typeof row.rawGrammar!=='string'||typeof row.rawLemma!=='string'||typeof row.model!=='string'||typeof row.sourceKey!=='string')throw TypeError('Invalid native noun metadata');
  const genders=parseNativeNounGenders(row.rawGrammar);
  // Exact native neuter plural variant of locus; the source points to
  // locus but omits the gender. A&G §106.b explicitly gives loca (n.).
  const locusPlural=row.sourceId==='12687'&&row.rawLemma==='lŏcŭm'&&row.sourceKey==='locum'&&row.model==='templum'&&row.rawGrammar==='cf. locus';
  if(genders.length||locusPlural)byId.set(id,{...row,genders,locusPlural});
 }
 return Object.freeze({genderFor(candidate,reading=null){
  if(candidate?.source!=='Collatinus'||candidate.posRaw!=='n'||candidate.lemmaStatus!=='engine-attested')return null;
  let id;try{id=candidateKey(candidate);}catch{return null;}
  const row=byId.get(id),g=candidate.gloss;
  if(!row||!g||String(g.sourceId)!==String(row.sourceId)||g.sourceKey!==row.sourceKey||g.model!==row.model||g.head!==row.rawLemma)return null;
  if(row.locusPlural){
   if(!reading||reading.numbers?.length!==1||reading.numbers[0]!=='plural'||reading.moods?.length||![7,8,9,10,11,12].includes(reading.sourceTagId))return null;
   return {genders:['neuter'],provenance:{type:'documented-native-plural-gender',id:'LC-LA-0005',identity:id,sourceId:row.sourceId,sourceKey:row.sourceKey,rawGrammar:row.rawGrammar,model:row.model,number:'plural',authority:'Allen & Greenough §106.b',reference:'https://grammars.alpheios.net/allen-greenough/noun-declensions.htm'}};
  }
  return {genders:[...row.genders],provenance:{type:'native-noun-grammar',identity:id,sourceId:row.sourceId,sourceKey:row.sourceKey,rawGrammar:row.rawGrammar}};
 }});
}
