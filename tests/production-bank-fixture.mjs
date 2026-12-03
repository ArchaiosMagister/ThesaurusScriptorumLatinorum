import { absent, present, uncertain, unaudited, evaluatePlacement, sha256 } from '../scripts/ratified-data.js';
// Synthetic structural fixture. It does not assert any real philological reading.
export async function fixture() {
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
  concepts.push({id:'numeral',label:'Numeral',role:'fondo'},...Array.from({length:29},(_,i)=>({id:'background.'+i,label:'Fondo '+i,role:'fondo'})));
  const texts = [1,2,3].map(n=>({id:'fixture.'+n,title:'Testigo sintético '+n,source:{author:null,work:null,reference:null},latin:'Testis '+n+'.',tagIds:[],literaryForm:'prose',
    selectividad:{year:2025,community:'Aragón',session:'Ordinaria',model:'Examen oficial'},bankProvenance:'selectividad'}));
  const hashes = Object.fromEntries(await Promise.all(texts.map(async x=>[x.id,await sha256(x.latin)])));
  const records = texts.map((x,i)=>({evidenceId:'E'+i,state:present,features:concepts.filter(c=>c.trimester===i+1).map(c=>c.id),
    anchor:{id:x.id,latinSha256:hashes[x.id],startUtf16:0,endUtf16:6,exact:'Testis'}}));
  const annotations = texts.map((x,i)=>({id:x.id,latinSha256:hashes[x.id],historicalTagIds:[],candidateTagIds:records[i].features,PAU:true,
    profile:{productionCertified:true,imperativeD26:absent,imperativeReviewRef:'synthetic-review'},
    featureStates:Object.fromEntries(concepts.map(c=>[c.id,c.trimester===i+1?
      {state:present,evidence:{[present]:['E'+i]}}:{state:absent,reviewRef:'synthetic-review'}]))}));
  const bundle = {format:'thesaurus-ratified-production-v1',productionCertified:true,manifestSha256:'a'.repeat(64),
    exchange:{format:'thesaurus-philological-exchange-draft',version:5,bank:{payload:{corpus:{schemaVersion:1,texts,tags:[],notebooks:[]},latinHashes:hashes}},annotations},
    catalogue:{concepts,relationships:[],pendingPolicy:{imperativo_presente:{id:'D26',approved:false}}},
    evidence:{records},matrix:{program,rows:annotations.map(a=>({id:a.id,slots:[1,2,3].flatMap(t=>
      program['T'+t].map((_,i)=>evaluatePlacement(a,concepts,[t,i+1])))}))},duplicates:{pairs:[]},tips:[]};
  const bytes = new TextEncoder().encode(JSON.stringify(bundle));
  const seal = {format:'scrinium-production-seal-v1',scope:'public-pau',manifestSha256:bundle.manifestSha256,
    packageSha256:await sha256(bytes),counts:{texts:3,pau:3,prose:3,poetry:0,blockedD26:0,pairs:0,evidence:3,
      states:{[present]:57,[absent]:3*87-57,[uncertain]:0,[unaudited]:0}}};
  return {bundle,seal,bytes};
}
