import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256, teachingSealFormat, validateRatifiedPackage, evaluatePlacement, present, absent, uncertain, unaudited } from './ratified-data.js';
import { assertPublicR30, r30ReleaseConfig } from './r30-public-release.mjs';
import { prepareLocalSeed } from './ratified-bank.js';
import { applyDegreeReview } from './degree-review.mjs';
import { groupPauPassages } from './pau-national-storage.js';
import { pauCvIdentity } from './pau-cv-seed.js';

// Only the versioned source is required. The digest is an integrity check,
// never a claim of independent philological certification.
export async function compileTeachingBank(sourceBytes, degreeReviewBytes) {
  const source = JSON.parse(new TextDecoder().decode(sourceBytes));
  if (source.format !== 'scrinium-pau-source-v1' || source.productionCertified !== false)
    throw Error('Formato de fuente docente incompatible.');
  const reviewBytes = degreeReviewBytes ?? await readFile(new URL('../data/pau/degree-review.json',import.meta.url));
  const degrees = applyDegreeReview(source, JSON.parse(new TextDecoder().decode(reviewBytes)));
  const {exchange,catalogue,evidence,program,duplicates,tips,legacyMigration,commonOptions} = source;
  const texts = exchange.bank.payload.corpus.texts;
  const annotations = exchange.annotations;
  const positions = [1,2,3].flatMap(t => program['T'+t].map((_,i)=>[t,i+1]));
  const matrix = {program, rows: annotations.map(a=>({id:a.id,slots:positions.map(slot=>evaluatePlacement(a,catalogue.concepts,slot))}))};
  const bundle = {format:'scrinium-teaching-package-v1',productionCertified:false,manifestSha256:await sha256(JSON.stringify([await sha256(sourceBytes),await sha256(reviewBytes)])),
    exchange,catalogue,evidence,matrix,duplicates,tips,legacyMigration,commonOptions};
  const states = {[present]:0,[absent]:0,[uncertain]:0,[unaudited]:0};
  for (const a of annotations) for (const v of Object.values(a.featureStates)) {
    if (!Object.hasOwn(states,v.state)) throw Error('Estado gramatical desconocido: '+a.id);
    states[v.state]++;
  }
  const counts={texts:texts.length,evidence:evidence.records.length,pau:annotations.filter(a=>a.PAU).length,
    prose:texts.filter(t=>t.literaryForm==='prose').length,poetry:texts.filter(t=>t.literaryForm==='poetry').length,
    blockedD26:annotations.filter(a=>a.profile.imperativeD26!==absent).length,pairs:duplicates.pairs.length,states};
  const bytes=new TextEncoder().encode(JSON.stringify(bundle));
  const seal={format:teachingSealFormat,scope:'public-pau',packageSha256:await sha256(bytes),
    manifestSha256:bundle.manifestSha256,matrixSha256:await sha256(JSON.stringify(matrix)),counts,visible:texts.length-commonOptions.length};
  const data=await validateRatifiedPackage(bundle,seal);
  const documentaryVisible=await assertPublicR30(bundle,data);
  const visible=groupPauPassages(texts,pauCvIdentity).active.length;
  const aliases=new Set(commonOptions.map(p=>p.aliasId));
  data.unavailable=aliases;
  const eligible=(allowPoetry)=>[...data.texts.values()].filter(t=>!aliases.has(t.id)&&
    (t.literaryForm==='prose'||(allowPoetry&&t.literaryForm==='poetry'))&&
    data.placements.get(t.id).some(p=>p.status==='admitido_en_modelo')).length;
  return {bundle,bytes,seal,data,report:{visible,documentaryVisible,counts,degrees,eligibleProse:eligible(false),eligibleIncludingPoetry:eligible(true)}};
}
export async function packageTeachingBank(source,ui) {
  const {bundle,bytes,seal,data,report}=await compileTeachingBank(await readFile(source));
  const {validateCorpus}=await import(pathToFileURL(join(ui,'../core/validation.js')).href);
  validateCorpus(prepareLocalSeed(data,bundle.exchange));
  await writeFile(join(ui,'ratified-release-'+seal.packageSha256+'.json'),bytes);
  await writeFile(join(ui,'ratified-release-seal.json'),JSON.stringify({seal,legacyMigration:bundle.legacyMigration}));
  await writeFile(join(ui,'ratified-release-config.js'),r30ReleaseConfig(seal,bundle.legacyMigration));
  console.log('Banco docente verificado:',JSON.stringify(report));
  return report;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  console.log(JSON.stringify((await compileTeachingBank(await readFile(process.argv[2]??'data/pau/bank.json'))).report,null,2));
}
