// Exercise the real compiled core and the candidate-only integration.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture } from './production-bank-fixture.mjs';
import { sha256 } from '../scripts/ratified-data.js';

const temp = await mkdtemp(join(tmpdir(),'scrinium-synthetic-'));
try {
  const { bytes, seal } = await fixture();
  const source = join(temp,'synthetic.json'), sealPath = join(temp,'synthetic-seal.json');
  await writeFile(source,bytes);
  await writeFile(sealPath,JSON.stringify(seal));
  const ordinaryWorker = await readFile('dist/sw.js');
  const env = {...process.env,SCRINIUM_CERTIFIED_BANK:source,SCRINIUM_CERTIFIED_SEAL:sealPath,THESAURUS_CANDIDATE_REVISION:'R1'};
  delete env.THESAURUS_V1_BANK;
  delete env.THESAURUS_RATIFIED_TEST;
  delete env.SCRINIUM_R29_BANK;
  delete env.SCRINIUM_R29_SCOPE;
  delete env.SCRINIUM_PUBLIC_R29_BANK;
  execFileSync(process.execPath,['scripts/build.mjs'],{env,stdio:'inherit'});
  const dir='dist-candidate/modulos/cuaderno-integrado/ui/';
  const delivered = await readFile(dir+'ratified-release-'+seal.packageSha256+'.json');
  assert.equal(await sha256(delivered),seal.packageSha256);
  assert.deepEqual(delivered,Buffer.from(bytes));
  assert.deepEqual(await readFile('dist/sw.js'),ordinaryWorker);
  await assert.rejects(stat('dist/modulos/cuaderno-integrado/ui/ratified-release-config.js'),{code:'ENOENT'});
  const module = await import(pathToFileURL(process.cwd()+'/'+dir+'ratified-install.js'));
  const config = await import(pathToFileURL(process.cwd()+'/'+dir+'ratified-release-config.js'));
  assert.equal(config.productionSeal.packageSha256,seal.packageSha256);
  assert.equal(typeof module.installRatifiedSeed,'function');
  assert.match(await readFile('dist-candidate/index.html','utf8'),/<title>Scrinium · R1<\/title>/);
  console.log('Compilación privada sintética verificada; dist intacto.');
} finally {
  await rm(temp,{recursive:true,force:true});
  if (process.env.SCRINIUM_KEEP_SYNTHETIC !== '1') await rm('dist-candidate',{recursive:true,force:true});
}
