// Portable, deterministic and credential-free correction envelope.
import {normalizeJournal,mergeJournals,schemaForEvents,TYPED_CORRECTIONS_SCHEMA} from './journal.mjs';
export const ENVELOPE_SCHEMA='lexicon-corrections-envelope-pilot/1';
export const TYPED_ENVELOPE_SCHEMA='lexicon-corrections-envelope-pilot/2';
export const MAX_ENVELOPE_BYTES=32*1024*1024;
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const hex=/^[0-9a-f]{64}$/u;
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const orderedIds=journal=>journal.events.map(e=>e.id);
export function validDatasetId(id){return typeof id==='string'&&uuid.test(id);}
export function validEnvelopeHash(hash){return typeof hash==='string'&&hex.test(hash);}
export function validExactShape(o,keys){return Boolean(shape(o,keys));}
export function eventIds(journal){return orderedIds(normalizeJournal(journal));}
export function containsJournal(superset,subset){
 const a=normalizeJournal(superset),b=normalizeJournal(subset);
 return JSON.stringify(mergeJournals(a,b))===JSON.stringify(a);
}
export function journalForIds(journal,ids){
 const normalized=normalizeJournal(journal);
 assert(Array.isArray(ids)&&ids.every(validDatasetId)&&new Set(ids).size===ids.length&&ids.every((id,i)=>i===0||ids[i-1]<id),'Invalid event ID list');
 const wanted=new Set(ids),events=normalized.events.filter(e=>wanted.has(e.id));
 assert(events.length===ids.length,'Missing historical events');
 return normalizeJournal({schema:schemaForEvents(events),events});
}
export async function makeEnvelope(datasetId,journal,{cryptoImpl=globalThis.crypto}={}){
 assert(validDatasetId(datasetId),'Invalid correction dataset identity');
 const normalized=normalizeJournal(journal);
 const body={schema:normalized.schema===TYPED_CORRECTIONS_SCHEMA?TYPED_ENVELOPE_SCHEMA:ENVELOPE_SCHEMA,datasetId,journal:normalized};
 const bytes=encoder.encode(JSON.stringify(body));
 assert(bytes.byteLength<=MAX_ENVELOPE_BYTES-256,'Correction envelope exceeds safe size limit');
 assert(cryptoImpl?.subtle?.digest,'SHA-256 unavailable');
 const hash=[...new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 return {...body,hash};
}
export async function verifyEnvelope(raw,options={}){
 assert(shape(raw,['schema','datasetId','journal','hash'])&&[ENVELOPE_SCHEMA,TYPED_ENVELOPE_SCHEMA].includes(raw.schema)&&validEnvelopeHash(raw.hash),'Unsupported correction envelope');
 const verified=await makeEnvelope(raw.datasetId,raw.journal,options);
 assert(raw.schema===verified.schema&&raw.hash===verified.hash,'Correction envelope integrity mismatch');
 return verified;
}
export async function parseEnvelope(input,options={}){
 assert(typeof input==='string'&&input.length<=MAX_ENVELOPE_BYTES,'Invalid correction file size');
 assert(encoder.encode(input).byteLength<=MAX_ENVELOPE_BYTES,'Correction file exceeds safe size limit');
 let raw;try{raw=JSON.parse(input);}catch{throw Error('Malformed correction JSON');}
 return verifyEnvelope(raw,options);
}
export function serializeEnvelope(envelope){return JSON.stringify(envelope);}
