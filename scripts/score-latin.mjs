import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';

const bank=JSON.parse(readFileSync('data/pau/bank.json'));
const paths=process.argv.slice(2);
const records=path=>readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line));
const rows=records(paths[0]);
assert.equal(rows.length,50);
assert.equal(new Set(rows.map(r=>r.id)).size,50);
const methods=['reader','lex','previous','combined','notebook'];
const key=(id,t)=>[id,t.s,t.e].join('|');
const evidence=new Map();
for(const e of bank.evidence.records){
 const a=e.anchor;
 if(e.state!=='presencia_confirmada')continue;
 for(const f of e.features.filter(f=>/^(verb|morph)\./u.test(f))){
  const k=key(a.id,{s:a.startUtf16,e:a.endUtf16});
  if(!evidence.has(k))evidence.set(k,new Set());
  evidence.get(k).add(f);
 }
}
function agrees(t,tag){
 const m=(t.sel?.morpho||'').split(':')[0].split(',')[0];
 const [family,aspect,type,voice]=tag.split('.');
 if(family==='verb'){
  const tenses=aspect==='infectum'?['presente','imperfecto']:['perfecto','pluscuamperfecto'];
  return tenses.some(tense=>m===tense+' de '+type+' '+voice.slice(0,-1)+'o');
 }
 const stem=aspect==='inf'?'infinitivo':'participio';
 const lemma=t.cands.find(c=>c.lid===t.sel?.lid)?.lemma||'';
 if(voice==='deponente' && !/or$/u.test(lemma.normalize('NFD').replace(/\p{M}/gu,'').split(',')[0]))return false;
 return m===stem+' de '+type+' '+(voice==='pasiva'?'pasivo':'activo');
}
const summary=Object.fromEntries(methods.map(k=>[k,{lemma:0,gloss:0,inf:0,part:0,finite:0}]));
const n={words:0,inf:0,part:0,finite:0,prose:0,brackets:0},problems=[],details=[],changes=[];
for(const r of rows){
 const doc=bank.exchange.bank.payload.corpus.texts.find(t=>t.id===r.id);
 assert.equal(doc.latin,r.text);
 n.prose+=Number(r.literaryForm==='prose');
 n.brackets+=[...r.text.matchAll(/\[[^\]]*\]/gu)].flatMap(m=>m[0].match(/\p{L}+/gu)||[]).length;
 const stats={id:r.id,words:r.reader.tokens.length,inf:0,previous:0,combined:0,missed:[]};
 for(const [i,t] of r.reader.tokens.entries()){
  n.words++;
  const tags=[...(evidence.get(key(r.id,t))||[])];
  // Mismo criterio de la primera revisión. Las perífrasis se anotan como
  // unidad y la voz de los deponentes puede estar anotada semánticamente.
  const tag=tags.length===1 && !(t.w==='acta' && tags[0]==='verb.perfectum.indicativo.pasiva') &&
    !(t.w==='versarentur' && tags[0]==='verb.infectum.subjuntivo.activa') ? tags[0] : null;
  const category=!tag?null:tag.startsWith('morph.inf.')?'inf':tag.startsWith('morph.part.')?'part':'finite';
  if(category)n[category]++;
  if(category==='inf')stats.inf++;
  for(const name of methods){
   const u=r[name].tokens[i],s=summary[name];
   assert.equal(key(r.id,u),key(r.id,t));
   assert.equal(t.w,u.w);
   const id=u.sel?.lid;
   const candidate=u.sel && u.cands.find(c=>c.lid===id);
   if(candidate?.lemma)s.lemma++;
   const e=id!=null && r[name].entries.find(v=>v.lid===id);
   if(e?.head?.trim() && e.trad?.trim() && !/^(?:adj|pron|tr|intr|ac|1|Q|\+ ind|\+ Acc|[-–—.…?]+)$/u.test(e.trad.trim()))s.gloss++;
   if(category){
    if(agrees(u,tag)){
     s[category]++;
     if(category==='inf' && ['previous','combined'].includes(name))stats[name]++;
    }else if(name==='combined'){
     problems.push([r.id,t.w,tag,u.sel?.morpho||'']);
     if(category==='inf')stats.missed.push(t.w);
    }
   }
  }
  const a=r.previous.tokens[i],b=r.combined.tokens[i];
  if(a.sel?.lid!==b.sel?.lid || a.sel?.morpho!==b.sel?.morpho)
   changes.push([r.id,t.s,t.w,a.lemma,a.sel?.morpho,b.lemma,b.sel?.morpho]);
 }
 details.push(stats);
}
const signature=rs=>createHash('sha256').update(JSON.stringify(rs.map(r=>[r.id,...methods.map(k=>[
 r[k].tokens.map(t=>[t.s,t.e,t.w,t.sel?.lid,t.lemma,t.sel?.morpho]),
 r[k].entries.map(e=>[e.lid,e.head,e.trad])
])]))).digest('hex');
for(const path of paths.slice(1))assert.equal(signature(records(path)),signature(rows));
console.log(JSON.stringify({n,summary,signature:signature(rows),details,changes,problems},null,2));
