// One-time migration only. Normal builds use data/pau/bank.json directly.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import assert from 'node:assert/strict';
const [published, overlayDirectory, output] = process.argv.slice(2);
assert(published && overlayDirectory && output, 'Expected published JSON, overlay directory, output');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(published);
assert.equal(hash(bytes), 'c7c1faefde60d3ac273c476ffbaa529289ca75ec45c79c956ce8df704b3bff2b');
const overlay = (await Promise.all(Array.from({length:5}, (_,i)=>readFile(`${overlayDirectory}/recovery-${i}.b64`,'utf8')))).join('');
assert.equal(hash(overlay), '29d97019f1e90d0a8a7176afba6a77303e0ba1c1acaf506a14f2ca0541d8ed40');
const data = brotliDecompressSync(Buffer.from(overlay,'base64'));
let offset = 0;
function byte() { assert(offset < data.length, 'Unexpected end of recovered readings'); return data[offset++]; }
function variable() { let n=0, factor=1; for(let i=0;i<5;i++){const b=byte(); n+=(b&127)*factor; if(b<128)return n; factor*=128;} throw Error('Invalid variable integer'); }
const bundle=JSON.parse(bytes);
const {exchange,catalogue,evidence,duplicates,tips,legacyMigration,commonOptions}=bundle;
const texts=exchange.bank.payload.corpus.texts;
const annotations=exchange.annotations;
const concepts=catalogue.concepts.map(c=>c.id);
const present='presencia_confirmada', absent='ausencia_confirmada', pending='no_auditado';
const review='Lectura contextual docente del pasaje completo';
assert.equal(texts.length,1219); assert.equal(concepts.length,87);
const byId=new Map(texts.map((t,i)=>[t.id,{text:t,i}]));
let recovered=0, rows=0, anchors=0;
for(const a of annotations){
  if(!Object.values(a.featureStates).some(v=>v.state===pending)) continue;
  rows++;
  const {text,i}=byId.get(a.id);
  assert.equal(hash(text.latin),a.latinSha256);
  const mask=Array.from({length:11},byte), flags=byte();
  assert(flags<4); assert(!(mask[10]&128));
  if(text.literaryForm==='unknown')text.literaryForm=flags&2?'poetry':'prose';
  assert.equal(text.literaryForm,flags&2?'poetry':'prose');
  a.profile.imperativeD26=flags&1?present:absent;
  a.profile.imperativeReviewRef=review;
  for(const [j,concept] of concepts.entries()){
    const bit=Boolean(mask[j>>3]&(1<<(j%8)));
    if(a.featureStates[concept].state!==pending){assert(!bit);continue;}
    recovered++;
    if(!bit){a.featureStates[concept]={state:absent,reviewRef:review};continue;}
    const n=variable(), ids=[];assert(n>0&&n<100);
    for(let k=0;k<n;k++){
      const startUtf16=variable(),endUtf16=startUtf16+variable();
      assert(startUtf16<endUtf16&&endUtf16<=text.latin.length);
      const evidenceId=`DOC-${i}-${j}-${k}`;
      evidence.records.push({evidenceId,anchor:{ordinal:i,id:a.id,exact:text.latin.slice(startUtf16,endUtf16),startUtf16,endUtf16,latinSha256:a.latinSha256},features:[concept],state:present});ids.push(evidenceId);anchors++;
    }
    a.featureStates[concept]={state:present,evidence:{[present]:ids}};
  }
  a.candidateTagIds=concepts.filter(c=>a.featureStates[c].state===present).sort();
  a.profile.productionCertified=false;
  a.profile.reviewBasis='lectura_contextual_docente';
}
assert.equal(rows,405);assert.equal(recovered,35232);assert.equal(anchors,4861);assert.equal(offset,data.length);
const key=ids=>JSON.stringify([...ids].sort());
const seen=new Set(duplicates.pairs.map(p=>key(p.ids))), groups=new Map();
for(const a of annotations){if(!groups.has(a.latinSha256))groups.set(a.latinSha256,[]);groups.get(a.latinSha256).push(a.id);}
for(const group of groups.values()){group.sort();for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){const ids=[group[i],group[j]];if(!seen.has(key(ids))){duplicates.pairs.push({ids,blockSameWorkbook:true,warnOwnMatch:false});seen.add(key(ids));}}}
const source={format:'scrinium-pau-source-v1',productionCertified:false,exchange,catalogue,evidence,program:bundle.matrix.program,duplicates,tips,legacyMigration,commonOptions};
assert.equal(duplicates.pairs.length,274);assert.equal(evidence.records.length,22650);
assert(annotations.every(a=>Object.values(a.featureStates).every(v=>[present,absent].includes(v.state))));
assert.equal(annotations.reduce((n,a)=>n+a.candidateTagIds.length,0),13956);
const json=JSON.stringify(source);
assert.equal(hash(json),'83994921407291f997dab112fa6d0d2017ecb2d3b1aa6793025aa58c6e03b010');
await mkdir(dirname(output),{recursive:true});
await writeFile(output,json);
console.log('Source:',hash(json), 'records:',texts.length, 'restored:',recovered, 'anchors:',anchors);
