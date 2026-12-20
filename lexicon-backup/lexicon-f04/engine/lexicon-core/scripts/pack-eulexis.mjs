// Deterministic local-only package: no glosses, no remote access.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {EULEXIS_SOURCE,EULEXIS_SCHEMA,EULEXIS_PATHS,EULEXIS_PACK_PIN} from '../eulexis-pack-pin.mjs';
import {validateEulexisData} from '../eulexis-data.mjs';
const dir=resolve(process.argv[2]??'.lexicon-local/eulexis'),output=resolve(process.argv[3]??'.lexicon-local/eulexis-local.json');
const manifest=JSON.parse(await readFile(new URL('../vendor/eulexis/source-manifest.json',import.meta.url),'utf8'));
if(manifest.commit!==EULEXIS_SOURCE)throw Error('Source revision mismatch');
const map=new Map(manifest.files.map(f=>[f.path,f]));
const files=[];
for(const path of EULEXIS_PATHS){
  const original=map.get(path);
  if(!original)throw Error('Unknown resource '+path);
  const bytes=await readFile(join(dir,path));
  if(original.mode==='verbatim'){
    const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(bytes.length!==original.size||hash!==original.gitSha)throw Error('Source digest mismatch '+path);
  }else if(original.mode!=='lemma-id-beta-only')throw Error('Unexpected resource mode');
  files.push({path,text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)});
}
const data={schema:EULEXIS_SCHEMA,sourceCommit:EULEXIS_SOURCE,files};
const info=validateEulexisData(data);
const bytes=Buffer.from(JSON.stringify(data)+'\n');
const pin={size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
if(EULEXIS_PACK_PIN&&(pin.size!==EULEXIS_PACK_PIN.size||pin.sha256!==EULEXIS_PACK_PIN.sha256))throw Error('Private package differs from verified pin');
await writeFile(output,bytes,{flag:'wx'});
console.log(JSON.stringify({packagePin:pin,files:info.files.length,lemmas:info.lemmas}));
