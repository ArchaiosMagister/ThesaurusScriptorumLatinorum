// Compact citation evidence, not a reconstruction or a choice between homographs.
// Keep this module pure: greek-paradigms imports the classic Eulexis script
// that assigns GreekCore/GreekUtil on globalThis. Workers own that script.
export const CITATION_SLOTS=Object.freeze(['present','future','aorist','perfectActive','perfectMiddlePassive','aoristPassive']);
import {candidateKey,dictionaryKey} from './portable-identity.mjs';

const greekWord=/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u;
const uniqueForms=rows=>{
 const result=new Map();
 for(const row of rows??[]){
  const surface=typeof row?.surface==='string'?row.surface.normalize('NFC'):'';
  if(!greekWord.test(surface))continue;
  const item=result.get(surface)??{surface,evidence:[]};
  // Every original variant retains its source tags, dialects and location.
  const signature=JSON.stringify(row);
  if(!item.evidence.some(r=>JSON.stringify(r)===signature))item.evidence.push(row);
  result.set(surface,item);
 }
 return [...result.values()];
};
const slots=parts=>Object.fromEntries(CITATION_SLOTS.map(name=>[name,uniqueForms(parts?.[name])]));
export function greekCitationEvidence(candidate,{original,generated=null,dictionary=null}={}){
 if(candidate?.source!=='Eulexis')throw TypeError('An original Eulexis candidate is required');
 const identity=candidateKey(candidate),decomposed=candidate.lemmaStatus==='decomposed'||String(candidate.sourceId).includes('|');
 if(original?.sourceId!==undefined&&String(original.sourceId)!==String(candidate.sourceId))throw Error('Mismatched original identity');
 if(generated?.sourceId!==undefined&&String(generated.sourceId)!==String(candidate.sourceId))throw Error('Mismatched Morpheus query identity');
 if(dictionary&&(!candidate.dictionaryMatches?.some(d=>d.ordinal===dictionary.ordinal&&d.source==='Bailly 2020 4.8')||dictionary.authority!=='Bailly 2020 4.8'))
  throw Error('Explicit matching Bailly entry required');
 const parts=slots(original?.principalParts);
 const genitives=uniqueForms(original?.genitives);
 const filled=CITATION_SLOTS.filter(name=>parts[name].length);
 const missing=CITATION_SLOTS.filter(name=>!parts[name].length);
 const native={source:'Eulexis',sourceId:String(candidate.sourceId),sourceRevision:original?.sourceRevision??null,
   status:original?.status??'unavailable',error:original?.error??null,principalParts:parts,genitives,
   filledSlots:filled,missingSlots:missing,allSixPresent:missing.length===0,evidence:'engine-record'};
 // Morpheus groups are NEVER merged into Eulexis slots; a spelling match
 // is not proof of identity. Decompositions have no generated full lemma.
 const morpheus=generated&&!decomposed?{source:'Morpheus-Alpheios',status:generated.status,
   identityRelation:'eulexis-query-spelling-only',sourceRevision:generated.sourceRevision??null,
   query:generated.query??null,error:generated.error??null,groups:(generated.groups??[]).map(g=>({
     rawLemma:g.rawLemma,lemma:g.lemma,strictSpelling:g.strictSpelling,principalParts:slots(g.principalParts)
   })),skippedRecords:generated.skippedRecords??0,evidence:'engine-generated'}:null;
 const bailly=dictionary?{source:dictionary.authority,key:dictionaryKey(dictionary),ordinal:dictionary.ordinal,
   sourceHead:dictionary.sourceHead,homograph:dictionary.homograph??null,identityRelation:'explicit-dictionary-lookup-candidate',
   forms:dictionary.forms??[],nominal:dictionary.nominal??[],directGenitives:dictionary.directGenitives??[],
   candidates:dictionary.candidates??[],evidence:'source-evidence-and-unverified-rules'}:null;
 return {schema:'lexicon-greek-citation/1',identity,language:'grc',sourceId:String(candidate.sourceId),
   lemma:decomposed?null:candidate.lemma??null,baseLemma:candidate.baseLemma??null,prefixes:[...(candidate.prefixes??[])],
   homograph:candidate.homograph??null,lemmaStatus:decomposed?'decomposed':candidate.lemmaStatus,
   status:decomposed?'decomposed':filled.length||genitives.length?'candidate':native.status==='ok'?'incomplete':native.status,
   native,morpheus,bailly,selected:null,certified:false};
}
