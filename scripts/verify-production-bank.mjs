import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import createHiGHS from 'highs';
import { r30EditorialFormat, sha256, validateRatifiedPackage } from './ratified-data.js';
import { assertPublicR30 } from './r30-public-release.mjs';
import { solveRatifiedCurriculum } from './ratified-plan.js';

// The caller must obtain this seal from the reviewed delivery, not generate it
// from arbitrary candidate bytes. A checksum verifies integrity, not authorship.
export async function verifyProductionBank(bytes, seal) {
  if (!seal || !/^[a-f0-9]{64}$/u.test(seal.packageSha256) ||
      await sha256(bytes) !== seal.packageSha256)
    throw Error('La huella del paquete no coincide con el sello independiente.');
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  const data = await validateRatifiedPackage(bundle, seal);
  const visible = data.r30Scope ? await assertPublicR30(bundle, data) : undefined;
  if (data.r30Scope) data.unavailable = new Set(bundle.commonOptions.map(pair => pair.aliasId));
  const highs = await createHiGHS();
  const { baseline, plan } = solveRatifiedCurriculum(data, highs.solve, true, false);
  if (seal.format !== r30EditorialFormat && (plan.covered !== 57 || plan.target !== 57))
    throw Error('Cobertura curricular insuficiente sin poesía: ' + plan.covered + '/57.');
  return { scope:seal.scope, packageSha256:seal.packageSha256, manifestSha256:seal.manifestSha256,
    texts:data.texts.size, concepts:data.concepts.size, evidence:data.records.size,
    states:data.totals, blockedD26:data.blockedD26, pairs:data.pairs.size,
    coverage:{withoutPau:baseline.covered,withPau:plan.covered},
    ...(visible !== undefined && { visible }), structurallyVerified:true };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [packagePath, sealPath] = process.argv.slice(2);
  if (!packagePath || !sealPath)
    throw Error('Uso: node scripts/verify-production-bank.mjs PAQUETE_JSON SELLO_JSON');
  const bytes = await readFile(packagePath);
  const seal = JSON.parse(await readFile(sealPath,'utf8'));
  console.log(JSON.stringify(await verifyProductionBank(bytes,seal),null,2));
}
