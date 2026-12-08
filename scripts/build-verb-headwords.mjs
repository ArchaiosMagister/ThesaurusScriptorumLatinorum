import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {unpackCollatinus,loadMotor,readMotor} from './scrinium-lexico/verb-audit.mjs';
import {MODEL_CONJUGATIONS} from './scrinium-lexico/verbal-paradigm.mjs';
import {editorialMotor} from './exam-editorial-improvements.mjs';
import {MODES,packVerbRow,unpackVerbRow} from './scrinium-lexico/verb-headwords.mjs';

const AUTO=['auto-certified-paradigms.json','auto-certified-supplements.json','auto-certified-words.json','auto-certified-closure.json'];
const DEP=new Set(['imitor','uereor','sequor','patior','morior','potior']);
const IRR=new Set(['aio','sum','absum','possum','prosum','uolo','nolo','malo','eo','fero','fio','edo']);
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/æ/g,'ae').replace(/œ/g,'oe').toLowerCase().replace(/v/g,'u').replace(/j/g,'i');
const asPart=(form,state=form?'available':'unknown')=>({form,state});
const validPart=p=>p&&['available','verified','unknown','absent','not-applicable'].includes(p.state)&&
  (p.form==null||typeof p.form==='string'&&/^[\p{L}\p{M}]+(?: (?:sum|est))?$/u.test(p.form));

export async function collectVerbRegistry(root) {
  const audit=join(root,'docs/auditoria-verbos');
  const read=async p=>JSON.parse(await readFile(join(audit,p),'utf8'));
  const motorPath=join(root,'vendor/examinator/js/motor.js');
  const motor=await readFile(motorPath,'utf8');
  const data=unpackCollatinus(await readFile(join(root,'vendor/examinator/js/datos.js'),'utf8'));
  const {rows}=readMotor(motor,data);
  const notebook=readMotor(await readFile(join(root,'vendor/cuaderno/reference/examinator2/js/motor.js'),'utf8'),data);
  const byKey=new Map(rows.map(r=>[r.key,r]));
  if (rows.length!==9673||notebook.rows.length!==rows.length||byKey.size!==rows.length||
      notebook.rows.some(r=>{const x=byKey.get(r.key);return !x||x.uid!==r.uid||x.model!==r.model||x.line!==r.line||JSON.stringify(x.forms)!==JSON.stringify(r.forms)}))
    throw Error('Censo verbal o identidad entre motores incompatible');
  const reviewedBytes=await readFile(join(audit,'reviewed-paradigms.json'));
  const manualSha=createHash('sha256').update(reviewedBytes).digest('hex');
  const records=new Map();
  function bind(rec) {
    const r=byKey.get(rec.key);
    if(!r||records.has(rec.key)||rec.model!==r.model||rec.uid!==r.uid||rec.sourceLine!==r.line)
      throw Error('Identidad verbal no coincidente: '+rec.key);
    if(rec.parts&&Object.values(rec.parts).some(p=>!validPart(p)))throw Error('Parte verbal inválida: '+rec.key);
    records.set(rec.key,rec);
  }
  for(const r of Object.values(JSON.parse(reviewedBytes).records))bind({...r,status:'certified'});
  for(const name of AUTO){
    const registry=await read(name);
    if(registry.manualSha256!==manualSha)throw Error('Registro automático obsoleto: '+name);
    for(const [key,model,sourceLine,uid,gaffiotId,conjugation,kind,present,perfect,supine] of registry.rows)
      bind({key,model,sourceLine,uid,gaffiotId,conjugation,kind,status:'certified',
        parts:{present:asPart(present),perfect:asPart(perfect),supine:asPart(supine,supine?'available':kind==='periphrastic'?'not-applicable':'absent')}});
  }
  const manifest=await read('disposicion-final/manifest.json');
  if(manifest.schema!=='scrinium-final-audit-disposition-v1'||manifest.records!==6177||manifest.previousCertified!==records.size)
    throw Error('Manifiesto verbal final incompatible');
  for(const name of manifest.shards)for(const row of await read('disposicion-final/'+name)){
    const [key,model,sourceLine,uid,status,conjugation,kind,present,perfect,supine]=row;
    const unpack=p=>p?{form:p[0],state:manifest.stateCodes[p[1]],evidence:p[2]==null?null:manifest.evidence[p[2]]}:null;
    bind({key,model,sourceLine,uid,conjugation,kind,status:manifest.statusCodes[status],
      parts:status===2?null:{present:unpack(present),perfect:unpack(perfect),supine:unpack(supine)}});
  }
  if(records.size!==rows.length)throw Error('Censo verbal incompleto');
  // Additional reviewed exceptions are separately versioned; only unknown or
  // blocked identities can be replaced. No audit record is rewritten.
  let extra;
  try {extra=await read('display-exceptions.json')} catch(e){if(e.code!=='ENOENT')throw e;}
  if(extra){
    if(extra.schema!=='scrinium-display-exceptions-v1')throw Error('Registro de excepciones no válido');
    for(const rec of extra.rows){
      const old=records.get(rec.key);
      if(!old||old.status==='certified'||old.status==='complete'||rec.uid!==old.uid||
         rec.model!==old.model||rec.sourceLine!==old.sourceLine||
         Object.values(rec.parts).some(p=>!validPart(p)))throw Error('Excepción verbal incompatible: '+rec.key);
      records.set(rec.key,{...old,...rec,status:rec.status??'complete'});
    }
  }
  return {rows,records,motor,data};
}

function dictionaryText(rec,row,render) {
  const conjugation=rec.conjugation|| (IRR.has(row.model)?'irr.':MODEL_CONJUGATIONS[row.model]);
  if(!conjugation)throw Error('Conjugación no reconocida: '+row.key);
  const kind=rec.kind|| (DEP.has(row.model)||row.model==='fio'?'periphrastic':row.model==='licet'?'impersonal':'active');
  const parts=rec.parts||{present:asPart(row.head),perfect:asPart(null),
    supine:asPart(null,kind==='periphrastic'?'not-applicable':'unknown')};
  const get=p=>p?.form?render(p.form):p?.state==='absent'?'–':'?';
  let result;
  if(kind==='defective-present')result=get(parts.present);
  else if(kind==='perfect-only')result=get(parts.perfect)+(parts.supine?.state==='absent'?' –':'');
  else {
    result=get(parts.present)+', '+get(parts.perfect);
    if(kind!=='periphrastic')result+=(parts.supine?.state==='absent'?' –':', '+get(parts.supine));
  }
  return result+' ('+conjugation+')';
}
export {dictionaryText};

export async function buildVerbHeads(root,lexicalDir) {
  const {rows,records,motor,data}=await collectVerbRegistry(root);
  const X=loadMotor(motor,data),core=X.lat('/app/data');
  const Y=loadMotor(editorialMotor(motor),data),editorial=Y.lat('/app/data');
  // Reuse the exact existing ligature algorithm and the actual quantity mode.
  const a=motor.indexOf('function vocabLigatures('),b=motor.indexOf('/* ---------- diptongos en textos latinos',a);
  if(a<0||b<0)throw Error('Formateador de ligaduras no encontrado');
  const ligatures=new Function('X',motor.slice(a,b)+'\nreturn vocabLigatures;')(X);
  const payload=[];
  const stats={certified:0,complete:0,partial:0,blocked:0};
  for(const row of rows){
    const rec=records.get(row.key),lem=core.lemmes.get(row.key),old=editorial.lemmes.get(row.key);
    if(!lem||!old||lem.uid!==row.uid||old.uid!==row.uid)throw Error('Lema sin identidad: '+row.key);
    const all=X.enunciado(lem,'todas'),oldAll=Y.vocabEnunciado(old,'todas');
    const full=MODES.map(m=>ligatures(X.enunciado(lem,m),all,row.head));
    const legacy=MODES.map(m=>ligatures(Y.vocabEnunciado(old,m),oldAll,row.head));
    const dict=MODES.map(m=>dictionaryText(rec,row,word=>word.split(' ').map(w=>ligatures(X.qty(w,m),w,row.head)).join(' ')));
    stats[rec.status]=(stats[rec.status]||0)+1;
    const original=[row.uid,full,legacy,dict];
    const packed=packVerbRow(original);
    if(JSON.stringify(unpackVerbRow(packed))!==JSON.stringify(original))
      throw Error('La compactación altera una forma verbal: '+row.key);
    payload.push(packed);
  }
  // The same classic script is usable as a side-effect ES module (Cuadernos)
  // or as a script before Examinator's synchronous editor. It works offline.
  const runtime=await readFile(join(root,'scripts/scrinium-lexico/verb-headwords.mjs'),'utf8');
  const js='/* Generated from the pinned audit; no definitions or third-party lexicon. */\n(function(){\n'+
    runtime.replace(/^export /gm,'')+'\nglobalThis.ScriniumVerbHeads=createVerbHeads(()=>JSON.parse('+JSON.stringify(JSON.stringify(payload))+').map(unpackVerbRow));\n})();\n';
  await writeFile(join(lexicalDir,'verb-headwords.js'),js);
  console.log('VERB_HEADWORDS '+JSON.stringify({identities:payload.length,bytes:Buffer.byteLength(js),...stats}));
  return stats;
}
