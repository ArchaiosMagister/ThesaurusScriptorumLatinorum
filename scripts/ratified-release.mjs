import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { verifyProductionBank } from './verify-production-bank.mjs';
import { r30ReleaseConfig } from './r30-public-release.mjs';
import { prepareLocalSeed } from './ratified-bank.js';
import { join } from 'node:path';
import { validateRatifiedPackage } from './ratified-data.js';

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
