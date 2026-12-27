import {glossNote} from '../lexicon-backup/gloss-notes.mjs';
import {integrateLexicon} from './lexicon-backup.mjs';
import { packageCertifiedRelease } from './ratified-release.mjs';
import { packageTeachingBank } from './teaching-bank.mjs';
import { publishBuild } from './publish-build.mjs';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { assertVendoredSources } from './vendor-upstreams.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareLibrary } from './library-integration.mjs';
import { adaptModule } from './adapt.mjs';
import { prepareSharedAcademic } from './shared-academic.mjs';
import { requiredPatch, requiredPatches } from './required-patch.mjs';
import { buildRootWorker } from './root-pwa.mjs';
import { integrateVerbHeadwords } from './verb-headword-integration.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pins = JSON.parse(await readFile(join(root, 'upstream.json'), 'utf8'));
const ratifiedTest = process.env.THESAURUS_RATIFIED_TEST === '1';
const certifiedSource = process.env.SCRINIUM_CERTIFIED_BANK;
const certifiedSeal = process.env.SCRINIUM_CERTIFIED_SEAL;
if (Boolean(certifiedSource) !== Boolean(certifiedSeal) || (ratifiedTest && certifiedSource))
  throw Error('La compilación de pruebas requiere su propio banco y sello.');
const releaseSource = certifiedSource;
const teaching = !releaseSource && !ratifiedTest && process.env.SCRINIUM_LEGACY_TEST !== '1';
const candidate = teaching && process.env.SCRINIUM_TEACHING_CANDIDATE === '1';
const output = join(root, (releaseSource || candidate) ? 'dist-candidate' : ratifiedTest ? 'dist-ratified' : 'dist');
const staging = join(root, (releaseSource || candidate) ? 'dist-build-candidate' : ratifiedTest ? 'dist-build-ratified' : 'dist-build');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(tool, args, cwd) {
  execFileSync(tool, args, { cwd, stdio: 'inherit' });
}

const [cuaderno, examinator] = await assertVendoredSources(root, pins);
const notebookDist = join(cuaderno, 'dist');
await rm(notebookDist, { recursive: true, force: true });
const locked = await stat(join(cuaderno, 'package-lock.json')).then(() => true, () => false);
run(npm, [
  ...(locked ? ['ci'] : ['install', '--package-lock=false']),
  '--ignore-scripts', '--no-audit', '--no-fund',
], cuaderno);
run(npm, ['run', 'build'], cuaderno);

await rm(staging, { recursive: true, force: true });
await cp(join(root, 'app'), staging, { recursive: true });
const candidateRevision = process.env.THESAURUS_CANDIDATE_REVISION;
if (candidateRevision) {
  if (!releaseSource || !/^R[1-9][0-9]*$/.test(candidateRevision)) throw Error('Revisión privada inválida.');
  const index = join(staging, 'index.html');
  await writeFile(index, requiredPatch(await readFile(index, 'utf8'),
    '<title>Scrinium</title>',
    '<title>Scrinium · ' + candidateRevision + '</title>', 'Identificación de candidata'));
}
// Earlier local builds installed cache-first workers under modulos/cuaderno/.
const notebook = join(staging, 'modulos', 'cuaderno-integrado');
const exam = join(staging, 'modulos', 'examinator');
await cp(notebookDist, notebook, { recursive: true });
const pdfjs = join(notebook, 'pdfjs');
await mkdir(pdfjs, { recursive: true });
for (const file of ['pdf.mjs', 'pdf.worker.mjs']) await cp(join(root, 'node_modules', 'pdfjs-dist', 'legacy', 'build', file), join(pdfjs, file));
await cp(join(root, 'node_modules', 'pdfjs-dist', 'LICENSE'), join(pdfjs, 'LICENSE'));
for (const folder of ['standard_fonts','wasm','cmaps']) await cp(join(root, 'node_modules', 'pdfjs-dist', folder), join(pdfjs, folder), { recursive: true });
await mkdir(exam, { recursive: true });

const examFiles = ['index.html', 'styles.css', 'fonts.css', 'icon.png', 'icon-192.png', 'icono.svg',
  'manifest.webmanifest', 'sw.js', 'FUENTES.md', 'js', 'lib', 'fonts'];
for (const entry of examFiles) {
  await cp(join(examinator, entry), join(exam, entry), { recursive: true });
}

const fontAssets = join(notebook, 'examinator2-original');
await mkdir(fontAssets);
for (const entry of ['fonts.css', 'icon.png', 'fonts']) {
  await cp(join(examinator, entry), join(fontAssets, entry), { recursive: true });
}

// Share Examinator's diphthong rules while keeping Cuaderno's pinned
// morphological engine and its existing analysis/cache contract.
const examMotor = await readFile(join(exam, 'js', 'motor.js'), 'utf8');
function motorSection(start, end) {
  const from = examMotor.indexOf(start);
  const to = examMotor.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error('Revisar la normalización de diptongos de Examinator.');
  return examMotor.slice(from, to);
}
const bankMotor = join(notebook, 'examinator-cuadernos', 'collatinus', 'motor.js');
const diphthongs = motorSection('function vocabLigatures(', 'function ligateTokens(');
const ligateText = requiredPatch(motorSection('function ligateText(', '/* ---------- vocabulario ---------- */'),
  '(t.lig || t.w)', 'latinWordLigatures(t.w, t.sel?.lid)', 'Ligaduras del banco');
await writeFile(bankMotor, requiredPatches(await readFile(bankMotor, 'utf8'), [
  ['const api = {', diphthongs + ligateText + 'const api = {'],
  ['  analyze, tokenInfo, vocabEntries, lookup,', '  analyze, tokenInfo, vocabEntries, lookup, ligateText,']
], 'Ligaduras del banco'));

const academicRevision = await prepareSharedAcademic(notebook, exam, join(staging, 'modulos', 'academic'));
const shared = join(staging, 'modulos', 'shared');
await mkdir(shared, { recursive: true });
for (const file of ['latin-context-edit.js', 'latin-context-menu.js', 'latin-context-academic.js', 'teacher-forms.js'])
  await cp(join(root, 'scripts', file), join(shared, file));
await cp(join(root, 'scripts', 'text-usage.js'), join(shared, 'text-usage.js'));
await cp(join(root, 'scripts', 'personal-academic.js'), join(shared, 'personal-academic.js'));
await cp(join(root, 'scripts', 'latin-library.js'), join(shared, 'latin-library.js'));
const lexical = join(shared, 'scrinium-lexico');
await mkdir(lexical);
for (const file of ['recognizer.mjs', 'selection.mjs', 'integration.mjs', 'vocabulary-format.mjs',
  'scrinium-bridge.mjs', 'reading-controls.mjs', 'reading-groups.mjs', 'vocabulary-projection.mjs', 'gaffiot.mjs',
  'gaffiot-store.mjs', 'gaffiot-worker.mjs', 'gaffiot-worker-client.mjs', 'phrases.json', 'names.json']) {
  await cp(join(root, 'scripts', 'scrinium-lexico', file), join(lexical, file));
}
await prepareLibrary(notebook, exam, shared);
await adaptModule(notebook, 'cuaderno', ['', 'examinator-cuadernos'], academicRevision, ratifiedTest, Boolean(releaseSource) || teaching, teaching);
if (teaching) await packageTeachingBank(join(root, 'data/pau/bank.json'), join(notebook, 'ui'));
else if (certifiedSource) await packageCertifiedRelease(certifiedSource, certifiedSeal, join(notebook, 'ui'));
await adaptModule(exam, 'examinator', [''], academicRevision, false, Boolean(releaseSource) || teaching);
await integrateVerbHeadwords(root, notebook, exam, lexical);
await integrateLexicon(root,exam,notebook);
for (const path of [bankMotor, join(exam, 'js', 'motor.js')]) {
  const motor = await readFile(path, 'utf8');
  await writeFile(path, requiredPatch(motor, 'function shortGloss(trad) {',
    glossNote.toString() + '\nfunction shortGloss(trad) {', 'Aclaraciones del vocabulario')
    .replace('return { trad: t, note };', 'return glossNote(t, note);'));
}
await buildRootWorker(staging);

// Preserve the last working build if the final filesystem operation fails.
await publishBuild(staging, output);
console.log('Compilación integrada disponible en ' + output);
