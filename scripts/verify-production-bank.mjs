import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import createHiGHS from 'highs';
import { sha256, validateRatifiedPackage } from './ratified-data.js';
import { solveRatifiedCurriculum } from './ratified-plan.js';

// The caller must obtain this seal from the reviewed delivery, not generate it
// from arbitrary candidate bytes. A checksum verifies integrity, not authorship.
export async function verifyProductionBank(bytes, seal) {
  if (!seal || !/^[a-f0-9]{64}$/u.test(seal.packageSha256) ||
      await sha256(bytes) !== seal.packageSha256)
    throw Error('La huella del paquete no coincide con el sello independiente.');
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  const data = await validateRatifiedPackage(bundle, seal);
  const highs = await createHiGHS();
  const { baseline, plan } = solveRatifiedCurriculum(data, highs.solve, true, false);
  if (plan.covered !== 57 || plan.target !== 57)
    throw Error('Cobertura curricular insuficiente sin poesía: ' + plan.covered + '/57.');
  return { scope:seal.scope, packageSha256:seal.packageSha256, manifestSha256:seal.manifestSha256,
    texts:data.texts.size, concepts:data.concepts.size, evidence:data.records.size,
    states:data.totals, blockedD26:data.blockedD26, pairs:data.pairs.size,
    coverage:{withoutPau:baseline.covered,withPau:plan.covered},
    structurallyVerified:true };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [packagePath, sealPath] = process.argv.slice(2);
  if (!packagePath || !sealPath)
    throw Error('Uso: node scripts/verify-production-bank.mjs PAQUETE_JSON SELLO_JSON');
  const bytes = await readFile(packagePath);
  const seal = JSON.parse(await readFile(sealPath,'utf8'));
  console.log(JSON.stringify(await verifyProductionBank(bytes,seal),null,2));
}
