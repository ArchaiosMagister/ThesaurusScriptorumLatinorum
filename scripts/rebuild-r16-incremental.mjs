// Fallback for R15's verified prebuilt vendor dependencies when npm cannot run.
// The original stylesheet is extracted from the original verified R15 ZIP.
// Run once on the pristine R15 dist, with its original source stylesheet path.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {protectQuarterlyComposer} from './curriculum-integration.mjs';
import {buildRootWorker} from './root-pwa.mjs';
const root=new URL('../',import.meta.url);
const dist=new URL('dist-candidate/',root);
const ui=new URL('modulos/cuaderno-integrado/ui/',dist);
const read=path=>readFile(path,'utf8');
for(const name of ['quarterly-program.js','quarterly-selection.js','quarterly-wizard.js']) await copyFile(new URL(name,import.meta.url),new URL(name,ui));
await copyFile(new URL('app/backup-store.js',root),new URL('backup-store.js',dist));
const composer=new URL('atl-edition.js',ui);
const original=await read(composer); await writeFile(composer,protectQuarterlyComposer(original));
const css=new URL('modulos/cuaderno-integrado/examinator-cuadernos/atl-style.css',dist);
const before=await read(process.argv[2]); const old=await read(css);
if(old.split(before).length!==2) throw Error('No se localiza la hoja R15 exacta');
// use exact source stylesheet in place of R15 (no additive overlay)
const next=await read(new URL('notebook-integration.css',import.meta.url));
await writeFile(css,old.replace(before,()=>next));
const index=new URL('index.html',dist);const html=await read(index);
if(!html.includes('Thesaurus Scriptorum Latinorum · R15')) throw Error('No es R15');
await writeFile(index,html.replace('Thesaurus Scriptorum Latinorum · R15','Thesaurus Scriptorum Latinorum · R16'));
await buildRootWorker(dist.pathname);
