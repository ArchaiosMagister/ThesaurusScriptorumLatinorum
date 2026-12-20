import {SOURCE,fold,plain,parseGaffiotMarkup} from './core.mjs';
export const PAGE_SCHEMA='magistergaffiot-pages-v1';
export const PAGE_METHOD='unique-text-anchor-v1';
export const PAGE_METHOD_V2='corroborated-text-anchor-v2';
export const VERIFIED_PDF=Object.freeze({url:'https://www.alesiajura.fr/Dico_latin_franc_Gaffiot%202016.pdf',sha256:'20b59aee5c322423474e7f33d7737a05fed7ab9a8b06c8b6deb50fb4c7fa8b47',bytes:44366323,pageCount:1440});
export const MAX_PDF_SIZE=256*1024*1024;
export const PDF_SOURCES=Object.freeze([
  VERIFIED_PDF.url,
  'https://archive.org/download/Gaffiot2016/Gaffiot%20-%202016.pdf'
]);
const MAX_RECORDS=150000;
const words=text=>fold(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/u).filter(Boolean);
const prefix=(list,n)=>list.slice(0,n).join(' ');
// Retain numbered homographs and the original inflectional head; no guessing by alphabetical range.
export function articleAnchor(row){
  const head=words(plain(parseGaffiotMarkup(row.latin)));
  const body=words(plain(parseGaffiotMarkup(row.french)));
  if(!head.length||head.length>12||body.length<5)return null;
  const anchor=[...head,...body.slice(0,Math.min(10,body.length))];
  if(anchor.join('').length<22)return null;
  return anchor;
}
// Pages are physical, one-based PDF pages, not printed folios. Ambiguous or
// incomplete anchors return null. Duplicate anchors across dictionary rows are excluded.
export function matchPages(rows,pageTexts){
  const signatures=new Map(),prefixes=new Map();
  for(let i=0;i<rows.length;i++){
    const anchor=articleAnchor(rows[i]);if(!anchor)continue;
    const signature=anchor.join(' ');
    const known=signatures.get(signature);
    if(known){known.duplicate=true;continue;}
    const a={ordinal:i,anchor,duplicate:false,page:null,ambiguous:false};
    signatures.set(signature,a);
    const p=prefix(anchor,4);
    if(!prefixes.has(p))prefixes.set(p,[]);
    prefixes.get(p).push(a);
  }
  for(let page=0;page<pageTexts.length;page++){
    const tokens=words(pageTexts[page]);
    for(let i=0;i+4<=tokens.length;i++){
      const candidates=prefixes.get(tokens.slice(i,i+4).join(' '));
      if(!candidates)continue;
      for(const a of candidates){
        if(a.duplicate||a.ambiguous||i+a.anchor.length>tokens.length)continue;
        if(!a.anchor.every((w,j)=>w===tokens[i+j]))continue;
        if(a.page!==null&&a.page!==page+1)a.ambiguous=true;
        else a.page=page+1;
      }
    }
  }
  const pages=Array(rows.length).fill(null);
  for(const a of signatures.values())if(!a.duplicate&&!a.ambiguous&&a.page!==null)pages[a.ordinal]=a.page;
  return pages;
}
// Nearest strong matches constrain where a brief heading may occur. No page
// is assigned merely from its alphabetical position; a textual match is needed.
export function matchPagesDetailed(rows,pageTexts){
  const pages=matchPages(rows,pageTexts);
  const evidence=pages.map(p=>p===null?null:'direct');
  const bounds=Array(rows.length).fill(null),after=Array(rows.length).fill(null);
  let prev=null,ordered=true;
  for(let i=0;i<pages.length;i++){
    bounds[i]=prev;
    if(pages[i]!==null){if(prev!==null&&pages[i]<prev)ordered=false;prev=pages[i];}
  }
  if(!ordered)return {pages,evidence,ordered:false};
  prev=null;
  for(let i=pages.length-1;i>=0;i--){after[i]=prev;if(pages[i]!==null)prev=pages[i];}
  const signatures=new Map(),prefixes=new Map();
  for(let i=0;i<rows.length;i++){
    // Count duplicate signatures even when another occurrence already has a
    // strong match. Duplicate short anchors cannot identify separate articles.
    const head=words(plain(parseGaffiotMarkup(rows[i].latin)));
    const body=words(plain(parseGaffiotMarkup(rows[i].french)));
    if(!head.length||head.length>12||!body.length)continue;
    const anchor=[...head,...body.slice(0,Math.min(5,body.length))];
    if(anchor.length<2||anchor.join('').length<8)continue;
    const signature=anchor.join(' ');
    const known=signatures.get(signature);
    if(known){known.duplicate=true;continue;}
    const a={ordinal:i,anchor,duplicate:false,page:null,ambiguous:false};
    signatures.set(signature,a);
    if(pages[i]!==null||bounds[i]===null||after[i]===null||after[i]-bounds[i]>2)continue;
    const p=prefix(anchor,2);
    if(!prefixes.has(p))prefixes.set(p,[]);
    prefixes.get(p).push(a);
  }
  for(let page=0;page<pageTexts.length;page++){
    const tokens=words(pageTexts[page]),physical=page+1;
    for(let i=0;i+2<=tokens.length;i++){
      const candidates=prefixes.get(tokens.slice(i,i+2).join(' '));
      if(!candidates)continue;
      for(const a of candidates){
        if(a.duplicate||a.ambiguous||physical<bounds[a.ordinal]||physical>after[a.ordinal]||i+a.anchor.length>tokens.length)continue;
        if(!a.anchor.every((w,j)=>w===tokens[i+j]))continue;
        if(a.page!==null&&a.page!==physical)a.ambiguous=true;
        else a.page=physical;
      }
    }
  }
  for(const a of signatures.values())if(!a.duplicate&&!a.ambiguous&&a.page!==null){pages[a.ordinal]=a.page;evidence[a.ordinal]='corroborated';}
  // Reject the entire second pass if even one new inversion occurs.
  prev=null;
  for(let i=0;i<pages.length;i++)if(pages[i]!==null){
    if(prev!==null&&pages[i]<prev){
      for(let j=0;j<pages.length;j++)if(evidence[j]==='corroborated'){pages[j]=null;evidence[j]=null;}
      break;
    }
    prev=pages[i];
  }
  // An article bracketed by two strong matches on the same page can be
  // suggested, but never asserted as a verified textual match.
  for(let i=0;i<pages.length;i++)if(pages[i]===null&&bounds[i]!==null&&bounds[i]===after[i]){
    pages[i]=bounds[i];evidence[i]='estimated';
  }
  return {pages,evidence,ordered:true};
}
export function validatePageIndex(value){
  if(!value||value.schema!==PAGE_SCHEMA||![PAGE_METHOD,PAGE_METHOD_V2].includes(value.method)||value.dictionarySha!==SOURCE.sha||
    typeof value.pdfSha256!=='string'||!/^[a-f0-9]{64}$/u.test(value.pdfSha256)||
    !Number.isInteger(value.pdfBytes)||value.pdfBytes<5||value.pdfBytes>MAX_PDF_SIZE||
    !Number.isInteger(value.pageCount)||value.pageCount<1||value.pageCount>10000||
    !Array.isArray(value.pages)||!value.pages.length||value.pages.length>MAX_RECORDS||
    value.pages.some(n=>n!==null&&(!Number.isInteger(n)||n<1||n>value.pageCount)))
    throw Error('Índice de páginas incompatible o dañado.');
  if(value.method===PAGE_METHOD_V2&&(!Array.isArray(value.evidence)||value.evidence.length!==value.pages.length||
    value.evidence.some((e,i)=>value.pages[i]===null?e!==null:!['direct','corroborated','estimated'].includes(e))))
    throw Error('Evidencias del índice incompatibles.');
  return value;
}
export function pageEvidence(index,ordinal,recordCount){
  const page=pageFor(index,ordinal,recordCount);
  return page===null?null:index.method===PAGE_METHOD_V2?index.evidence[ordinal]:'direct';
}
export function detailedCoverage(index){
  validatePageIndex(index);
  const coverage={direct:0,corroborated:0,estimated:0,unmatched:0,total:index.pages.length};
  for(let i=0;i<index.pages.length;i++)coverage[pageEvidence(index,i,index.pages.length)??'unmatched']++;
  return coverage;
}
export function pageCoverage(index){
  validatePageIndex(index);
  const matched=index.pages.filter(p=>p!==null).length;
  return {matched,total:index.pages.length,percent:100*matched/index.pages.length};
}
export function pageFor(index,ordinal,recordCount){
  if(!index||index.pages.length!==recordCount||!Number.isInteger(ordinal)||ordinal<0||ordinal>=index.pages.length)return null;
  return index.pages[ordinal]??null;
}
// An unresolved article can still be searched between two text-supported
// neighboring entries. Never turn this interval into an exact page.
export function pageRange(index,ordinal,recordCount){
  if(!index||index.pages.length!==recordCount||!Number.isInteger(ordinal)||ordinal<0||ordinal>=recordCount)return null;
  if(pageFor(index,ordinal,recordCount)!==null)return null;
  const strong=i=>{const e=pageEvidence(index,i,recordCount);return e==='direct'||e==='corroborated';};
  let from=null,to=null;
  for(let i=ordinal-1;i>=0;i--)if(strong(i)){from=index.pages[i];break;}
  for(let i=ordinal+1;i<recordCount;i++)if(strong(i)){to=index.pages[i];break;}
  if(from===null||to===null||from>to||to-from>5)return null;
  return {from,to};
}
export async function verifyPageBundle(index,pdf){
  validatePageIndex(index);
  if(!(pdf instanceof Blob)||pdf.size!==index.pdfBytes)throw Error('El PDF no coincide con el índice.');
  const magic=await pdf.slice(0,5).text();
  if(magic!=='%PDF-')throw Error('El archivo no es un PDF válido.');
  const hash=await crypto.subtle.digest('SHA-256',await pdf.arrayBuffer());
  const actual=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  if(actual!==index.pdfSha256)throw Error('La huella del PDF no coincide con el índice.');
  return {index,pdf:pdf.type==='application/pdf'?pdf:pdf.slice(0,pdf.size,'application/pdf')};
}
function database(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('magistergaffiot-pages-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('local');
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Cierra otras pestañas del diccionario.'));
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
  });
}
// File/Blob persistence is unreliable in some WebKit contexts. Store verified
// PDF bytes as fixed-size ArrayBuffers in a single transaction instead.
export const PDF_CHUNK_BYTES=4*1024*1024;
const STORE_FORMAT='arraybuffer-chunks-v2';
export async function splitPdfBytes(pdf){
  if(!(pdf instanceof Blob)||pdf.size<5||pdf.size>MAX_PDF_SIZE)throw Error('PDF fuera de los límites locales.');
  const chunks=[];
  for(let offset=0;offset<pdf.size;offset+=PDF_CHUNK_BYTES)chunks.push(await pdf.slice(offset,offset+PDF_CHUNK_BYTES).arrayBuffer());
  return chunks;
}
export function rebuildPdf(index,chunks){
  validatePageIndex(index);
  const count=Math.ceil(index.pdfBytes/PDF_CHUNK_BYTES);
  if(!Array.isArray(chunks)||chunks.length!==count)throw Error('Copia PDF local incompleta.');
  for(let i=0;i<chunks.length;i++){
    const length=Math.min(PDF_CHUNK_BYTES,index.pdfBytes-i*PDF_CHUNK_BYTES);
    if(!(chunks[i] instanceof ArrayBuffer)||chunks[i].byteLength!==length)throw Error('Bloque PDF local dañado.');
  }
  return new Blob(chunks,{type:'application/pdf'});
}
export async function readPageBundle(){
  const db=await database();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('local','readonly'),store=tx.objectStore('local'),req=store.get('bundle');
    let result=null,failed=false;
    const fail=error=>{failed=true;reject(error??Error('No se pudo leer el PDF local.'));};
    req.onerror=()=>fail(req.error);tx.onabort=()=>fail(tx.error);
    tx.oncomplete=()=>{if(!failed)resolve(result);};
    req.onsuccess=()=>{
      const record=req.result;
      if(!record)return;
      if(record.format!==STORE_FORMAT){result=record;return;} // older Blob records
      try{
        validatePageIndex(record.index);
        const count=Math.ceil(record.index.pdfBytes/PDF_CHUNK_BYTES);
        if(record.count!==count)throw Error('Copia PDF local incompleta.');
        const chunks=Array(count);let remaining=count;
        for(let i=0;i<count;i++){
          const chunk=store.get('pdf:'+i);
          chunk.onerror=()=>fail(chunk.error);
          chunk.onsuccess=()=>{
            chunks[i]=chunk.result;
            if(--remaining===0)try{result={index:record.index,pdf:rebuildPdf(record.index,chunks)};}catch(error){fail(error);}
          };
        }
      }catch(error){fail(error);}
    };
  });}finally{db.close();}
}
export async function savePageBundle(bundle){
  let chunks=null;
  if(bundle!==null){
    validatePageIndex(bundle.index);
    if(!(bundle.pdf instanceof Blob)||bundle.pdf.size!==bundle.index.pdfBytes)throw Error('PDF e índice incompatibles.');
    chunks=await splitPdfBytes(bundle.pdf);
  }
  const db=await database();
  try{await new Promise((resolve,reject)=>{
    const tx=db.transaction('local','readwrite');tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error??Error('No se pudo guardar el PDF.'));
    const store=tx.objectStore('local');
    store.clear();
    if(bundle!==null){
      store.put({format:STORE_FORMAT,index:bundle.index,count:chunks.length},'bundle');
      for(let i=0;i<chunks.length;i++)store.put(chunks[i],'pdf:'+i);
    }
  });}finally{db.close();}
}
