import {EULEXIS_SOURCE,EULEXIS_SCHEMA,EULEXIS_PATHS,EULEXIS_PACK_PIN} from './eulexis-pack-pin.mjs';
export function validateEulexisData(data){
  if(data?.schema!==EULEXIS_SCHEMA||data.sourceCommit!==EULEXIS_SOURCE||!Array.isArray(data.files)||data.files.length!==EULEXIS_PATHS.length)throw Error('Paquete Eulexis incorrecto.');
  const files=[],ids=new Set();let lemmas=0;
  for(let i=0;i<EULEXIS_PATHS.length;i++){
    const f=data.files[i];
    if(f?.path!==EULEXIS_PATHS[i]||typeof f.text!=='string'||!f.text.length)throw Error('Recurso Eulexis incorrecto.');
    const shard=f.path.match(/^data\/l\/(\d+)\.txt$/u);
    if(shard)for(const line of f.text.split('\n')){
      if(!line)continue;
      const fields=line.split('\t');
      if(fields.length!==7||!/^[0-9a-z]+$/u.test(fields[0])||!fields[1]||fields[2]||fields[3]||fields[4]!=='0'||fields[5]||fields[6])throw Error('Suplemento léxico no permitido.');
      const id=parseInt(fields[0],36);
      if(!Number.isSafeInteger(id)||id%32!==Number(shard[1])||ids.has(id))throw Error('Identificador morfológico incorrecto.');
      ids.add(id);lemmas++;
    }
    files.push(f);
  }
  const meta=JSON.parse(files.find(f=>f.path==='data/meta.json').text);
  if(lemmas!==meta.n||lemmas!==98518)throw Error('Recuento Eulexis incorrecto.');
  return {files,lemmas};
}
export async function prepareEulexisData(bytes,pin=EULEXIS_PACK_PIN){
  if(!pin||bytes.byteLength!==pin.size)throw Error('Selecciona el paquete privado Eulexis verificado.');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==pin.sha256)throw Error('La huella del paquete Eulexis no coincide.');
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  return {...validateEulexisData(data),revision:hash};
}
