// Public code for a private, independently hashed local generation package.
import './vendor/eulexis/greek-tagged.js';
import {principalSlot,PRINCIPAL_SLOTS} from './greek-paradigms.mjs';
export const MORPHEUS_SCHEMA='lexicon-morpheus-generated/1';
export const MORPHEUS_PACK_PIN=Object.freeze({
 bytes:15683517,headerBytes:278495,headerSha256:'03089d828ec5cd092434fcda743c3aa4f7634501e6298f7be1c072e62fe0e595',
 blocks:256,queries:20919,identities:20988,readings:1615771,skippedRecords:726,
 sourceLedgerSha256:'49e391d78db29808a3d02b24ec0c4e58158940bb57a5b876e6db8cf7c414adc3',
 eulexisSha256:'df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9',
 sourceRevision:'4632415fe93c85e9fdca47a0c5a13f31385f0023',
 generationIndexSha256:'8ba328ca8429c657aeb53a47a92045ac4bd64cdeab726af01e8afbcfd67d8fc2',nativeVersion:'0.6.0'
});
const decoder=new TextDecoder('utf-8',{fatal:true}),assert=(ok,message)=>{if(!ok)throw Error(message);};
const idPattern=/^(0|[1-9]\d*)$/u,hex=/^[a-f0-9]{64}$/u;
export async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validateHeader(h,pin=MORPHEUS_PACK_PIN){
 assert(h?.schema===MORPHEUS_SCHEMA,'Formato de Morpheus incorrecto.');
 for(const k of ['sourceLedgerSha256','eulexisSha256','sourceRevision','generationIndexSha256','nativeVersion','queries','identities','readings','skippedRecords'])assert(h[k]===pin[k],'Paquete Morpheus distinto: '+k);
 assert(Array.isArray(h.blocks)&&h.blocks.length===pin.blocks,'Bloques incorrectos.');
 let offset=0,rows=0;
 for(const b of h.blocks){
  assert(b.offset===offset&&integer(b.bytes,1,1_000_000)&&integer(b.rawBytes,0,8_000_000)&&integer(b.rows,0,1000)&&hex.test(b.sha256),'Bloque inválido.');
  offset+=b.bytes;rows+=b.rows;
 }
 assert(offset+12+pin.headerBytes===pin.bytes&&rows===pin.queries,'Longitud de bloques incorrecta.');
 assert(h.index&&Object.keys(h.index).length===pin.identities,'Índice incompleto.');
 for(const [id,b] of Object.entries(h.index))assert(idPattern.test(id)&&Number.isSafeInteger(Number(id))&&integer(b,0,h.blocks.length-1),'Identidad inválida.');
 return h;
}
export async function readPackageHeader(file,pin=MORPHEUS_PACK_PIN){
 assert(file instanceof Blob&&file.size===pin.bytes,'Selecciona el paquete .lcmorph verificado.');
 const prefix=await file.slice(0,12).arrayBuffer();
 assert(decoder.decode(prefix.slice(0,8))==='LCMORPH1'&&new DataView(prefix).getUint32(8)===pin.headerBytes,'Cabecera incorrecta.');
 const bytes=await file.slice(12,12+pin.headerBytes).arrayBuffer();
 assert(await digest(bytes)===pin.headerSha256,'La huella de la cabecera no coincide.');
 return validateHeader(JSON.parse(decoder.decode(bytes)),pin);
}
export function blockSlice(file,header,index,pin=MORPHEUS_PACK_PIN){
 const b=header.blocks[index];assert(b,'Bloque no disponible.');
 const start=12+pin.headerBytes+b.offset;return file.slice(start,start+b.bytes);
}
export async function verifyBlock(blob,b){
 assert(blob instanceof Blob&&blob.size===b.bytes,'Bloque incompleto.');
 const bytes=await blob.arrayBuffer();
 assert(await digest(bytes)===b.sha256,'La huella del bloque no coincide.');
 return bytes;
}
export async function decodeBlock(blob,header,index){
 const b=header.blocks[index];await verifyBlock(blob,b);
 assert(typeof DecompressionStream==='function','Este navegador no permite descomprimir gzip localmente.');
 const reader=blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const chunks=[];let total=0;
 try{for(;;){const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>b.rawBytes){await reader.cancel();throw Error('Bloque descomprimido demasiado grande.');}chunks.push(r.value);}}finally{reader.releaseLock();}
 assert(total===b.rawBytes,'Longitud descomprimida incorrecta.');
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 const text=decoder.decode(bytes),lines=text.split('\n');if(lines.at(-1)==='')lines.pop();
 assert(lines.length===b.rows,'Recuento de consultas incorrecto.');
 const rows=new Map(),queries=new Set();
 for(const line of lines){
  const row=JSON.parse(line);
  assert(typeof row.query==='string'&&row.query.length>0&&row.error===null&&row.selected===null&&row.certified===false&&!queries.has(row.query)&&Array.isArray(row.identities)&&row.identities.length>0&&Array.isArray(row.generatedGroups),'Registro generado inválido.');
  queries.add(row.query);
  for(const ident of row.identities){
   const id=ident.sourceId;assert(typeof id==='string'&&Object.hasOwn(header.index,id)&&header.index[id]===index&&!rows.has(id),'Identidad de bloque incorrecta.');
   rows.set(id,row);
  }
  assert(integer(row.skippedRecords,0,65536)&&row.generatedGroups.every(g=>typeof g.rawLemma==='string'&&Array.isArray(g.readings)&&g.readings.every(r=>typeof r.surface==='string'&&r.lemma===g.rawLemma&&r.evidence==='engine-generated'&&r.certified===false)),'Grupo de formas inválido.');
 }
 const expected=Object.values(header.index).filter(x=>x===index).length;assert(rows.size===expected,'Identidades faltantes en bloque.');
 return rows;
}
const slot=r=>r.truncatedFields?.length||r.mood!=='indicative'||r.person!=='first'||r.grammaticalNumber!=='singular'?null:principalSlot({persons:[1],numbers:['singular'],moods:['indicative'],tenses:[r.tense],voices:r.voices??[]});
export function generatedParadigm(row,sourceId,{offset=0,limit=250}={}){
 const base={source:'Morpheus-Alpheios',sourceRevision:MORPHEUS_PACK_PIN.sourceRevision,sourceId,identityRelation:'eulexis-query-spelling-only',selected:null,certified:false,evidence:'engine-generated'};
 if(!row)return {...base,status:'not-found'};
 assert(integer(offset,0,1_000_000)&&integer(limit,1,1000),'Página inválida.');
 const groups=row.generatedGroups.map(g=>{
  const parts=Object.fromEntries(PRINCIPAL_SLOTS.map(k=>[k,[]])),seen=new Set();
  for(const r of g.readings){
   const k=slot(r),key=JSON.stringify([k,r.surface,r.voices,r.dialects,r.geographicRegions,r.morphFlags]);
   if(!k||seen.has(key))continue;seen.add(key);
   parts[k].push({surface:globalThis.GreekUtil.betaToUni(r.surface),beta:r.surface,voices:r.voices,dialects:r.dialects,geographicRegions:r.geographicRegions,morphFlags:r.morphFlags,evidence:'engine-generated',certified:false});
  }
  return {rawLemma:g.rawLemma,lemma:globalThis.GreekUtil.betaToUni(g.rawLemma),strictSpelling:g.strictSpelling,principalParts:parts,total:g.readings.length,offset,readings:g.readings.slice(offset,offset+limit).map(r=>({...r,beta:r.surface,surfaceUnicode:globalThis.GreekUtil.betaToUni(r.surface)})),nextOffset:offset+limit<g.readings.length?offset+limit:null};
 });
 return {...base,status:groups.some(g=>g.total)?'ok':'no-generated-forms',query:row.query,identities:row.identities,requestedIdentity:row.identities.find(x=>x.sourceId===sourceId)??null,groups,possibleGeneratedSlots:row.possibleGeneratedSlots,skippedRecords:row.skippedRecords};
}
