export const GREEK_PHRASE_PIN=Object.freeze({commit:'385a987514c645d4c2d081bc871f78d86915dfce',path:'experimental/phraseology/greek-phrases.json',blob:'da9c3cd71f7208332452c9236f93786afc536edf',entries:173,sources:6});
export const emptyGreekPhraseCatalogue=()=>({schema:'lexicon-greek-phraseology/1',language:'grc',sources:[],entries:[]});
// Verify the Git blob (not a retyped subset), using the exact bytes.
export async function verifyGreekPhraseBytes(bytes){
 const body=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),prefix=new TextEncoder().encode('blob '+body.byteLength+'\0'),all=new Uint8Array(prefix.length+body.length);all.set(prefix);all.set(body,prefix.length);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',all)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==GREEK_PHRASE_PIN.blob)throw Error('Greek phrase catalogue does not match pinned Git blob');
 const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
 if(data.schema!=='lexicon-greek-phraseology/1'||data.language!=='grc'||data.policy!=='suggest-only'||data.entries.length!==173||data.sources.length!==6||data.entries.filter(e=>e.kind==='phrase').length!==157||data.entries.filter(e=>e.kind==='name').length!==16||data.entries.some(e=>e.mode!=='suggest'))throw Error('Greek phrase catalogue policy mismatch');
 return data;
}
