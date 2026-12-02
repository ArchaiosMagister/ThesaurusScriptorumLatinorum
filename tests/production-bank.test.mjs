import test from 'node:test';
import assert from 'node:assert/strict';
import { absent, present, uncertain, unaudited, evaluatePlacement, sha256, validateRatifiedPackage } from '../scripts/ratified-data.js';
import { verifyProductionBank } from '../scripts/verify-production-bank.mjs';

// Synthetic structural fixture. It does not assert any real philological reading.
async function fixture() {
  const ids = Array.from({length:53},(_,i)=>'goal.'+i).concat(
    'rel.subjuntivo','rel.caracterizacion','rel.final','rel.consecutiva');
  const program = {T1:[],T2:[],T3:[]};
  const concepts = [];
  let at = 0;
  for (const [t,n] of [[1,8],[2,7],[3,4]]) {
    for(let b=1;b<=n;b++) {
      const group = ids.slice(at,at+=3);
      program['T'+t].push(group);
      concepts.push(...group.map(id=>({id,label:id,role:'progresivo',trimester:t,
        diagnosticRequired:true,introducedAt:[t,b]})));
    }
  }
  concepts.push({id:'numeral',role:'fondo'},...Array.from({length:29},(_,i)=>({id:'background.'+i,role:'fondo'})));
  const texts = [1,2,3].map(n=>({id:'fixture.'+n,latin:'Testis '+n+'.',tagIds:[],literaryForm:'prose',
    selectividad:{year:2025,community:'Aragón',session:'Ordinaria',model:'Examen oficial'},bankProvenance:'selectividad'}));
  const hashes = Object.fromEntries(await Promise.all(texts.map(async x=>[x.id,await sha256(x.latin)])));
  const records = texts.map((x,i)=>({evidenceId:'E'+i,state:present,features:concepts.filter(c=>c.trimester===i+1).map(c=>c.id),
    anchor:{id:x.id,latinSha256:hashes[x.id],startUtf16:0,endUtf16:6,exact:'Testis'}}));
  const annotations = texts.map((x,i)=>({id:x.id,latinSha256:hashes[x.id],historicalTagIds:[],candidateTagIds:records[i].features,PAU:true,
    profile:{productionCertified:true,imperativeD26:absent,imperativeReviewRef:'synthetic-review'},
    featureStates:Object.fromEntries(concepts.map(c=>[c.id,c.trimester===i+1?
      {state:present,evidence:{[present]:['E'+i]}}:{state:absent,reviewRef:'synthetic-review'}]))}));
  const bundle = {format:'thesaurus-ratified-production-v1',productionCertified:true,manifestSha256:'a'.repeat(64),
    exchange:{format:'thesaurus-philological-exchange-draft',version:5,bank:{payload:{corpus:{texts,notebooks:[]},latinHashes:hashes}},annotations},
    catalogue:{concepts,relationships:[],pendingPolicy:{imperativo_presente:{id:'D26',approved:false}}},
    evidence:{records},matrix:{program,rows:annotations.map(a=>({id:a.id,slots:[1,2,3].flatMap(t=>
      program['T'+t].map((_,i)=>evaluatePlacement(a,concepts,[t,i+1])))}))},duplicates:{pairs:[]},tips:[]};
  const bytes = new TextEncoder().encode(JSON.stringify(bundle));
  const seal = {format:'scrinium-production-seal-v1',scope:'public-pau',manifestSha256:bundle.manifestSha256,
    packageSha256:await sha256(bytes),counts:{texts:3,pau:3,prose:3,poetry:0,blockedD26:0,pairs:0,evidence:3,
      states:{[present]:57,[absent]:3*87-57,[uncertain]:0,[unaudited]:0}}};
  return {bundle,seal,bytes};
}
test('valida por separado una entrega de producción sellada y demuestra la cobertura sin verso', async()=>{
  const {bundle,seal,bytes}=await fixture();
  const data=await validateRatifiedPackage(bundle,seal);
  assert.equal(data.productionCertified,true);
  assert.equal(data.concepts.size,87);
  await assert.rejects(validateRatifiedPackage(bundle),/entrega ratificada de pruebas/);
  const report=await verifyProductionBank(bytes,seal);
  assert.deepEqual(report.coverage,{withoutPau:0,withPau:57});
});
test('rechaza una huella falsa, recuentos ajenos y un banco provisional',async()=>{
  const {bundle,seal,bytes}=await fixture();
  await assert.rejects(verifyProductionBank(bytes,{...seal,packageSha256:'b'.repeat(64)}),/huella/);
  await assert.rejects(validateRatifiedPackage(bundle,{...seal,counts:{...seal.counts,evidence:4}}),/Recuentos/);
  bundle.productionCertified=false;
  await assert.rejects(validateRatifiedPackage(bundle,seal),/certificación/);
});
test('rechaza modelos orientativos, datos personales y cuadernos en una entrega pública',async()=>{
  const {bundle,seal}=await fixture();
  const text=bundle.exchange.bank.payload.corpus.texts[0];
  text.selectividad.model='Modelo orientativo';
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Fuente no autorizada/);
  text.selectividad.model='Examen oficial';
  text.bankProvenance='personal';
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Fuente no autorizada/);
  text.bankProvenance='selectividad';
  bundle.exchange.bank.payload.corpus.notebooks.push({id:'privado'});
  await assert.rejects(validateRatifiedPackage(bundle,seal),/cuadernos/);
});
test('rechaza indeterminaciones, ausencia sin revisión y anclas tipográficas inválidas',async()=>{
  const {bundle,seal}=await fixture();
  const annotation=bundle.exchange.annotations[0];
  const id='numeral';
  annotation.featureStates[id]={state:uncertain,evidence:{}};
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Estado no cerrado/);
  annotation.featureStates[id]={state:absent};
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Ausencia sin revisión/);
  annotation.featureStates[id]={state:absent,reviewRef:'synthetic-review'};
  bundle.exchange.bank.payload.corpus.texts[0].facsimileBold=[{startUtf16:0,endUtf16:6,exact:'Otro'}];
  await assert.rejects(validateRatifiedPackage(bundle,seal),/Ancla UTF-16/);
});
test('D26 mantiene el veto pendiente y no se admite una lectura indeterminada',async()=>{
  const {bundle,seal}=await fixture();
  const a=bundle.exchange.annotations[0];
  a.profile.imperativeD26=uncertain;
  await assert.rejects(validateRatifiedPackage(bundle,seal),/D26 sin revisión/);
  a.profile.imperativeD26=present;
  bundle.matrix.rows[0].slots=bundle.matrix.rows[0].slots.map(s=>evaluatePlacement(a,bundle.catalogue.concepts,s.slot));
  seal.counts.blockedD26=1;
  const data=await validateRatifiedPackage(bundle,seal);
  assert.ok(data.placements.get(a.id).every(s=>s.status==='bloqueado'));
  const bytes=new TextEncoder().encode(JSON.stringify(bundle));
  seal.packageSha256=await sha256(bytes);
  await assert.rejects(verifyProductionBank(bytes,seal),/Cobertura curricular insuficiente/);
});
