// Explicit one-time acquisition only. Never called by the app/build.
import {readFile,mkdir,mkdtemp,writeFile,rename,rm,access,copyFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const vendor=join(root,'vendor','eulexis');
const pin=JSON.parse(await readFile(join(vendor,'source-manifest.json'),'utf8'));
export function gitBlobSHA(bytes){
  return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
}
function stripLemmaRows(text,shard){
  const output=[],ids=new Set();
  for(const raw of text.split(/\r?\n/u)){
    if(!raw)continue;
    const [id,beta]=raw.split('\t');
    if(!/^[0-9a-z]+$/u.test(id)||!beta||!/^\d+$/u.test(String(shard)))throw Error('Invalid lemma row');
    const ordinal=parseInt(id,36);
    if(!Number.isSafeInteger(ordinal)||ordinal%32!==shard||ids.has(ordinal))throw Error('Invalid or duplicate lemma ID');
    ids.add(ordinal);
    // Keep only morphology identity, never source glosses, translations,
    // construction notes, dictionary headword supplements or ranking.
    output.push([id,beta,'','','0','',''].join('\t'));
  }
  return {text:output.join('\n')+'\n',count:ids.size};
}
export {stripLemmaRows};
function verify(bytes,file){
  if(bytes.length!==file.size||gitBlobSHA(bytes)!==file.gitSha)throw Error('Upstream integrity mismatch: '+file.path);
}
async function download(file){
  const url='https://raw.githubusercontent.com/genuensis/lector-griego/'+pin.commit+'/'+file.path;
  let last;
  for(let n=0;n<3;n++){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(45000),redirect:'error'});
      if(!response.ok)throw Error('HTTP '+response.status+' for '+file.path);
      const bytes=Buffer.from(await response.arrayBuffer());verify(bytes,file);return bytes;
    }catch(error){last=error;if(n<2)await new Promise(r=>setTimeout(r,500*(n+1)));}
  }
  throw last;
}
export async function prepare(output){
  const out=resolve(output);
  if(await access(out).then(()=>true,()=>false))throw Error('Output already exists: '+out);
  await mkdir(dirname(out),{recursive:true});
  const tmp=await mkdtemp(join(dirname(out),'.eulexis-stage-'));
  const summary={sourceCommit:pin.commit,files:pin.files.length,originalBytes:0,localBytes:0,lemmaRows:0};
  const sourceFiles=[...pin.files];
  try{
    await Promise.all(Array.from({length:10},async()=>{
      while(sourceFiles.length){
        const file=sourceFiles.shift();
        if(!/^(?:greek\.js|data\/(?:f\/\d+\.txt|l\/\d+\.txt|meta\.json|morph\.json))$/u.test(file.path))throw Error('Unexpected resource path');
        const raw=file.path==='greek.js'?await readFile(join(vendor,'greek.js')):await download(file);
        verify(raw,file);summary.originalBytes+=raw.length;
        let local=raw;
        if(file.mode==='lemma-id-beta-only'){
          const shard=Number(file.path.match(/\/(\d+)\.txt$/u)[1]);
          const transformed=stripLemmaRows(new TextDecoder('utf-8',{fatal:true}).decode(raw),shard);
          summary.lemmaRows+=transformed.count;local=Buffer.from(transformed.text,'utf8');
        }else if(file.mode!=='verbatim')throw Error('Unexpected import mode');
        const path=join(tmp,file.path);await mkdir(dirname(path),{recursive:true});await writeFile(path,local);
        summary.localBytes+=local.length;
      }
    }));
    const actual=JSON.parse(await readFile(join(tmp,'data','meta.json'),'utf8')).n;
    summary.declaredLemmaRows=actual;summary.lemmaCountMatches=actual===summary.lemmaRows;
    if(!summary.lemmaCountMatches)throw Error('Lemma count mismatch: '+JSON.stringify(summary));
    for(const name of ['worker.js','PROVENANCE.md','GPL-3.txt','source-manifest.json'])await copyFile(join(vendor,name),join(tmp,name));
    await writeFile(join(tmp,'import-report.json'),JSON.stringify(summary,null,2)+'\n');
    await rename(tmp,out);
    return summary;
  }catch(error){await rm(tmp,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  if(!process.argv[2])throw Error('Usage: node scripts/prepare-eulexis.mjs /private/local/eulexis');
  console.log(JSON.stringify(await prepare(process.argv[2]),null,2));
}
