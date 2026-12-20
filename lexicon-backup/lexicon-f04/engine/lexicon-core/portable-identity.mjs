// Persistent reference keys: no spelling-based equivalences or host storage.
import {SOURCE} from './core.mjs';
import {BAILLY_PIN} from './bailly-install.mjs';
import {EULEXIS_PACK_PIN} from './eulexis-pack-pin.mjs';

export const IDENTITY_SCHEMA='lexicon-identity/1';
// Original blobs used by the native Collatinus worker. Keep this identity
// namespace independent of the facade version. A different original data
// or motor pin requires an explicit migration, never silent reassignment.
const LATIN_REVISION='git:377828e406db28d3defd9a578a74aaec49c5c0dc:911518ebdc1a3a236bdb6a548d497e5a9a4048c7:7985143ca8cc5480ebac752db6ab1df9aa1e85ea';
const revisions=Object.freeze({
 Collatinus:LATIN_REVISION,Eulexis:'sha256:'+EULEXIS_PACK_PIN.sha256,
 'Gaffiot 2016':'git:'+SOURCE.sha,'Bailly 2020 4.8':'sha256:'+BAILLY_PIN.sha256
});
const key=(kind,source,id,...rest)=>JSON.stringify([IDENTITY_SCHEMA,kind,source,revisions[source],id,...rest]);
function idString(value){if(typeof value!=='string'&&typeof value!=='number')throw TypeError('Original source identity required');return String(value);}
export function candidateKey(candidate){
 const source=candidate?.source,id=idString(candidate?.sourceId);
 if(source==='Collatinus'){
  if(!/^[1-9]\d*$/u.test(id)||!Number.isSafeInteger(Number(id))||candidate.lemmaStatus==='decomposed')throw TypeError('Invalid Collatinus identity');
 }else if(source==='Eulexis'){
  const m=id.match(/^(0|[1-9]\d*)(?:\|([^\s|]+))?$/u);
  if(!m||!Number.isSafeInteger(Number(m[1]))||m[2]?.length>200||
   (candidate.lemmaStatus==='decomposed'&&!m[2])||(candidate.lemmaStatus==='engine-attested'&&m[2]))
   throw TypeError('Invalid Eulexis identity');
 }else throw TypeError('Unsupported original source');
 return key('candidate',source,id);
}
function dictionaryId(entry){
 const source=entry?.authority??entry?.source,ordinal=entry?.ordinal;
 const language=source==='Gaffiot 2016'?'la':source==='Bailly 2020 4.8'?'grc':null;
 const limit=language==='la'?72163:BAILLY_PIN.entries;
 if(!language||(entry.language!==undefined&&entry.language!==language)||!Number.isInteger(ordinal)||ordinal<0||ordinal>=limit)throw TypeError('Invalid dictionary identity');
 return {source,ordinal};
}
export function dictionaryKey(entry){const {source,ordinal}=dictionaryId(entry);return key('entry',source,ordinal);}
// A correction to an extracted sense is also anchored to its exact French
// text and location. Changed extraction is a review case, not an automatic migration.
export function glossKey(record){
 const {source,ordinal}=dictionaryId(record);
 if(!Number.isInteger(record.index)||record.index<0||typeof record.source!=='string'||!record.source.trim()||record.source.length>6000)
  throw TypeError('Invalid gloss identity');
 return key('gloss',source,ordinal,record.index,record.senseId??null,record.kind??null,
   record.source.normalize('NFC'),record.label??'',record.qualifier??'',record.path??[],record.span??null);
}
