// Private corpus installation: exact source, separate compact headers and article blocks.
export const BAILLY_PIN=Object.freeze({sha256:'a23262413c51639d7550b105a36067f0034d22646c2b9624c592ee4a6ef5cbad',bytes:55054035,archiveSha256:'659bfdc1fc3ac203e75fb2b945644ba1181c3615e996478e455d675271783e35',entries:110646,bibliography:4385,date:'2026.11.30'});
export const BAILLY_BLOCK_SIZE=256;
export const BAILLY_STORAGE_SCHEMA='lexicon-classicum/bailly-blocks-1';
function require(condition,message){if(!condition)throw Error(message);}
export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
function partitionBook(book,count,bookname,prefix,fieldType){
  require(book?.schema==='lexicon-classicum/stardict-1'&&book.metadata?.bookname===bookname&&book.metadata?.sametypesequence===fieldType,'Invalid StarDict book');
  require(Array.isArray(book.entries)&&book.entries.length===count&&Number(book.metadata.wordcount)===count&&book.audit?.entries===count,'Wrong entry count');
  require(Array.isArray(book.synonyms),'Missing synonym table');
  const headers=[],blocks=[];
  for(let i=0;i<count;i++){
    const e=book.entries[i];
    require(e?.ordinal===i&&typeof e.head==='string'&&e.head.length>0&&e.head.length<=256&&Number.isSafeInteger(e.offset)&&e.offset>=0&&Number.isSafeInteger(e.size)&&e.size>0&&/^[a-f0-9]{64}$/u.test(e.sha256)&&Array.isArray(e.fields)&&e.fields.length===1&&e.fields[0]?.type===fieldType&&typeof e.fields[0].text==='string','Invalid indexed article '+i);
    headers.push({ordinal:i,head:e.head});
    if(i%BAILLY_BLOCK_SIZE===0)blocks.push([prefix+Math.floor(i/BAILLY_BLOCK_SIZE),[]]);
    blocks.at(-1)[1].push(e);
  }
  for(const a of book.synonyms)require(typeof a?.head==='string'&&a.head.length>0&&Number.isInteger(a.ordinal)&&a.ordinal>=0&&a.ordinal<count,'Invalid synonym target');
  const {entries,synonyms,bibliography,...meta}=book;
  return {headers,synonyms,blocks,meta};
}
export function partitionBailly(data,pin=BAILLY_PIN){
  require(data?.schema==='lexicon-classicum/stardict-1'&&data.language==='grc'&&data.archive_sha256===pin.archiveSha256&&data.metadata?.date===pin.date,'Wrong Bailly edition');
  const main=partitionBook(data,pin.entries,'Bailly','a:','h'),biblio=partitionBook(data.bibliography,pin.bibliography,'biblio.2020','biblio:','x');
  require(Array.isArray(data.license_files)&&data.license_files.length>0,'Missing source license');
  return {meta:{schema:BAILLY_STORAGE_SCHEMA,revision:pin.sha256,count:main.headers.length,bibliographyCount:biblio.headers.length,main:main.meta,bibliography:biblio.meta},headers:main.headers,synonyms:main.synonyms,bibliographyHeaders:biblio.headers,bibliographySynonyms:biblio.synonyms,blocks:[...main.blocks,...biblio.blocks]};
}
export async function prepareBailly(bytes,pin=BAILLY_PIN){
  require(bytes instanceof ArrayBuffer||ArrayBuffer.isView(bytes),'Expected private JSON bytes');
  require(bytes.byteLength===pin.bytes&&await sha256(bytes)===pin.sha256,'File does not match the verified Bailly 4.8 JSON');
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  return partitionBailly(data,pin);
}
export function articleLocation(ordinal,count,bibliography=false){
  require(Number.isInteger(ordinal)&&ordinal>=0&&ordinal<count,'Invalid article ordinal');
  return {key:(bibliography?'biblio:':'a:')+Math.floor(ordinal/BAILLY_BLOCK_SIZE),index:ordinal%BAILLY_BLOCK_SIZE};
}
