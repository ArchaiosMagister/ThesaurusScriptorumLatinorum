import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { projectR29 } from './r29-projection.mjs';
import { verifyProductionBank } from './verify-production-bank.mjs';
import { r30ReleaseConfig } from './r30-public-release.mjs';
import { prepareLocalSeed } from './ratified-bank.js';
import { join } from 'node:path';
import { sha256, stagedBankSha256, validateRatifiedPackage, r29ProjectionHashes } from './ratified-data.js';

export async function packageRatifiedRelease(source, ui) {
  const bytes = await readFile(source);
  if (await sha256(bytes) !== stagedBankSha256) throw Error('La fuente de la V1 no coincide con su huella.');
  const bundle = JSON.parse(bytes);
  const { exchange } = bundle;
  const { corpus, latinHashes } = exchange.bank.payload;
  const text = corpus.texts.find(item => item.id === 'pau.national.seed.canarias-2027-modelo.a');
  if (!text || exchange.bank.payload.latinHashes[text.id] !== '11bd76f0a3f58a7c936b8885d9be49969e6abac7f9835eb883c1cc9b2b3f56e1') {
    throw Error('La ficha de Canarias no corresponde al testigo cotejado.');
  }
  const bold = [{ exact: 'His rebus', startUtf16: 0, endUtf16: 9 },
    { exact: 'Coacto', startUtf16: 95, endUtf16: 101 }];
  for (const mark of bold) if (text.latin.slice(mark.startUtf16, mark.endUtf16) !== mark.exact) {
    throw Error('Ancla tipográfica de Canarias incompatible.');
  }
  text.facsimileBold = bold;
  bundle.exchange = { format: exchange.format, version: exchange.version,
    annotations: exchange.annotations.map(({ id, latinSha256, historicalTagIds, candidateTagIds, featureStates, PAU, profile }) => ({
      id, latinSha256, historicalTagIds, candidateTagIds, PAU,
      profile: { imperativeD26: profile.imperativeD26, productionCertified: profile.productionCertified },
      featureStates: Object.fromEntries(Object.entries(featureStates).map(([concept, { state, evidence, reviewRef }]) =>
        [concept, { state, evidence, reviewRef }]))
    })),
    bank: { payload: { latinHashes, corpus: { ...corpus, notebooks: [] } } } };
  bundle.evidence = { records: bundle.evidence.records.map(
    ({ evidenceId, anchor, features, state, supersededForConcepts }) => ({ evidenceId, anchor, features, state, supersededForConcepts })) };
  bundle.matrix = { program: bundle.matrix.program, rows: bundle.matrix.rows.map(({ id, slots }) => ({ id, slots })) };
  const data = await validateRatifiedPackage(bundle);
  const { validateCorpus } = await import(pathToFileURL(join(ui, '../core/validation.js')).href);
  validateCorpus(prepareLocalSeed(data, bundle.exchange));
  const json = JSON.stringify(bundle);
  const digest = await sha256(json);
  await writeFile(join(ui, 'ratified-release-' + digest + '.json'), json);
  await writeFile(join(ui, 'ratified-release-config.js'), 'export const releaseSha256 = ' + JSON.stringify(digest) + ';\n');
}

// A sealed acceptance build is still private. The seal is checked against the
// exact bytes distributed to the browser: no reserialization or transformation.
export async function packageCertifiedRelease(source, sealPath, ui) {
  const bytes = await readFile(source);
  const seal = JSON.parse(await readFile(sealPath, 'utf8'));
  const report = await verifyProductionBank(bytes, seal);
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  const data = await validateRatifiedPackage(bundle, seal);
  const { validateCorpus } = await import(pathToFileURL(join(ui, '../core/validation.js')).href);
  validateCorpus(prepareLocalSeed(data, bundle.exchange));
  await writeFile(join(ui, 'ratified-release-' + report.packageSha256 + '.json'), bytes);
  if (data.r30Scope) {
    const legacyMigration = bundle.legacyMigration;
    await writeFile(join(ui, 'ratified-release-seal.json'), JSON.stringify({ seal, legacyMigration }));
    await writeFile(join(ui, 'ratified-release-config.js'), r30ReleaseConfig(seal, legacyMigration));
  } else {
    await writeFile(join(ui, 'ratified-release-config.js'),
      'export const releaseSha256 = ' + JSON.stringify(report.packageSha256) + ';\n' +
      'export const productionSeal = ' + JSON.stringify(seal) + ';\n');
  }
  return report;
}

export async function packageR29Release(source, scope, ui) {
  const bytes = await readFile(source);
  const bundle = await projectR29(bytes,scope);
  const original = JSON.parse(new TextDecoder().decode(bytes));
  const originalPAU = new Set(original.exchange.annotations.filter(a=>a.PAU).map(a=>a.id));
  const legacyIds = original.exchange.bank.payload.corpus.texts.slice(0,401)
    .filter(t=>scope==='local'||originalPAU.has(t.id)).map(t=>t.id);
  const data = await validateRatifiedPackage(bundle);
  const { validateCorpus } = await import(pathToFileURL(join(ui,'../core/validation.js')).href);
  validateCorpus(prepareLocalSeed(data,bundle.exchange));
  const json = JSON.stringify(bundle), digest = await sha256(json);
  await writeFile(join(ui,'ratified-release-'+digest+'.json'),json);
  await writeFile(join(ui,'ratified-release-config.js'),
    'export const releaseSha256 = '+JSON.stringify(digest)+';\n'+
    'export const r29Scope = '+JSON.stringify(scope)+';\n'+
    'export const legacyReleaseSha256 = "59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe";\n'+
    'export const legacySeedIds = '+JSON.stringify(legacyIds)+';\n');
  return {digest,scope,productionCertified:false,texts:data.texts.size};
}

// Build the public candidate from the already-redacted projection alone.
 // The original private R29 source must not be required on a public runner.
export async function packagePublicR29Projection(source,ui) {
  const bytes=await readFile(source);
  const digest=await sha256(bytes);
  if(digest!==r29ProjectionHashes['public-pau']) throw Error('La proyección pública R29 no coincide con su huella.');
  const bundle=JSON.parse(new TextDecoder().decode(bytes));
  if(bundle.r29Projection?.scope!=='public-pau'||bundle.productionCertified!==false) throw Error('Alcance de la proyección incompatible.');
  const data=await validateRatifiedPackage(bundle);
  const {validateCorpus}=await import(pathToFileURL(join(ui,'../core/validation.js')).href);
  validateCorpus(prepareLocalSeed(data,bundle.exchange));
  // The frozen public projection contains the 247 retained R16 PAU first,
  // followed by the 567 additions. The twelve excluded models are not seeded.
  const legacyIds=[...data.texts.keys()].slice(0,247);
  await writeFile(join(ui,'ratified-release-'+digest+'.json'),bytes);
  await writeFile(join(ui,'ratified-release-config.js'),
    'export const releaseSha256 = '+JSON.stringify(digest)+';\n'+
    'export const r29Scope = "public-pau";\n'+
    'export const legacyReleaseSha256 = "59162cc768ab0c1e8e1cc5cef292a2a894bd48bb553fe074982c67c72e8f5bfe";\n'+
    'export const legacySeedIds = '+JSON.stringify(legacyIds)+';\n');
  return {digest,scope:'public-pau',productionCertified:false,texts:data.texts.size};
}
