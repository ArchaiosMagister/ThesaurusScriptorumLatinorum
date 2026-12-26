import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

async function list(root, prefix) {
  const result = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await list(root, path + '/'));
    else if (entry.isFile() && !/(^|\/)(?:sw|service-worker)\.js$/.test(path)) result.push('./' + path);
  }
  return result.sort();
}

// All static relative module imports/re-exports reachable from the root shell
// must belong to that same verified shell. In particular backup-store imports
// compiled Cuaderno modules. Missing a single one prevents navigation.js from
// evaluating, even if its own cached bytes are correct.
async function includeStaticImports(root, shell, files) {
  const known = new Set([...shell, ...files]);
  const included = new Set(shell);
  // Match top-level static ESM declarations, including multiline named imports.
  // Dynamic imports remain optional; the normal runtime handles their errors.
  const imports = /(?:^|\n)[\t ]*(?:import[\t ]+(?:[^;'"]*?\bfrom[\t \r\n]+)?|export[\t ]+(?:\*[^;'"]*?|\{[^}]*\})[\t \r\n]+from[\t \r\n]+)(['"])(\.{1,2}\/[^'"\r\n]+)\1/g;
  for (let index = 0; index < shell.length; index++) {
    const path = shell[index];
    if (!/\.m?js$/.test(path)) continue;
    const source = await readFile(join(root, path), 'utf8');
    for (const match of source.matchAll(imports)) {
      const dependency = './' + posix.normalize(posix.join(posix.dirname(path), match[2]));
      if (!known.has(dependency)) throw Error('Dependencia estática fuera del paquete PWA: ' + path + ' → ' + dependency);
      if (!included.has(dependency)) {
        included.add(dependency);
        shell.push(dependency);
      }
    }
  }
  return files.filter(path => !included.has(path));
}

async function embedStartup(root) {
  const marker = '<script src="./startup.js"></script>';
  const index = join(root, 'index.html');
  const html = await readFile(index, 'utf8');
  // Synthetic worker fixtures deliberately have no HTML bootstrap.
  if (!html.includes(marker)) return;
  // HTML parsing normalizes line endings; hash exactly the inline script
  // text that will be evaluated, including its surrounding newlines.
  const startup = (await readFile(join(root, 'startup.js'), 'utf8')).replace(/\r\n?/gu, '\n');
  if (/<\/script/i.test(startup)) throw Error('El arranque no se puede incluir en línea.');
  const source = '\n' + startup + '\n';
  const inline = '<script>' + source + '</script>';
  const hash = createHash('sha256').update(source).digest('base64');
  const scriptPolicy = "script-src 'self';";
  for (const page of ['index.html', 'recuperar.html']) {
    const filename = join(root, page);
    const content = await readFile(filename, 'utf8');
    if (content.split(marker).length !== 2) throw Error('Arranque independiente ausente o duplicado: ' + page);
    const policies = [...content.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/gu)];
    if (policies.length !== 1 || policies[0][1].split(scriptPolicy).length !== 2 ||
        policies[0].index > content.indexOf(marker))
      throw Error('Política de scripts de arranque ausente o ambigua: ' + page);
    const secured = content.replace(policies[0][0], () => policies[0][0].replace(scriptPolicy,
      "script-src 'self' 'sha256-" + hash + "';"));
    await writeFile(filename, secured.replace(marker, () => inline));
  }
}

/**
 * Each generated asset receives its own digest, so a ready offline pack can be
 * upgraded without downloading unchanged academic banks, libraries and fonts.
 */
export async function buildRootWorker(root) {
  await embedStartup(root);
  let files = await list(root, 'modulos/');
  const shell = ['./', './index.html', './manifest.webmanifest', './navigation.js', './shell-ui.js', './styles.css', './ui-tokens.css', './pwa.js',
    './backup-ui.js', './maintenance.js', './recovery-history.js', './backup-store.js', './workspace-restore-journal.js', './exam-file-validation.js', './exam-draft-lock.js', './ratified-journal.js', './dropbox-sync.js', './dropbox-plan.js', './dropbox-recovery-copy.js', './curriculum-templates.js', './partial-backup.js', './pau-progress.js', './pau-corpus-policy.js', './pau-storage.js', './teacher-records.js', './exam-format-model.js', './bank-collections-model.js', './exam-variants.js', './exam-versions-model.js', './passage-comparison.js', './latin-preview.js', './global-search.js', './global-search-model.js', './usage-history.js', './usage-history-model.js', './lexical-history-model.js', './lexical-history.js', './lexical-history.css'];
  // The navigation shell is unusable without the editor entry documents.
  // Their small bootstrap scripts must be available in the same revision.
  const entries = new Set([
    './modulos/cuaderno-integrado/examinator-cuadernos/atl-repertorios.html',
    './modulos/cuaderno-integrado/examinator-cuadernos/js/util.js',
    './modulos/cuaderno-integrado/examinator-cuadernos/js/library.js',
    './modulos/cuaderno-integrado/ui/atl-repertorios.js',
    './modulos/examinator/index.html',
    './modulos/examinator/js/atl-exam-start.js',
    './modulos/examinator/js/atl-exam-editor.js',
    './modulos/examinator/atl-exam-bank.js'
  ]);
  shell.push(...files.filter(path => entries.has(path)));
  files = await includeStaticImports(root, shell, files);
  const template = await readFile(new URL('./root-worker.js', import.meta.url), 'utf8');
  const digests = {};
  for (const path of [...shell.slice(1), ...files]) {
    const bytes = await readFile(join(root, path));
    digests[path] = createHash('sha256').update(bytes).digest('hex');
  }
  const revision = createHash('sha256').update(template).update(JSON.stringify(digests)).digest('hex').slice(0, 20);
  // Intentionally outside the cached shell: this lightweight endpoint reports
  // the deployed build, not the revision kept by a previously installed PWA.
  await writeFile(join(root, 'version.json'), JSON.stringify({ revision }) + '\n');
  await writeFile(join(root, 'sw.js'), template
    .replace('ATL_SHELL', JSON.stringify(shell))
    .replace('ATL_FILES', JSON.stringify(files))
    .replace('ATL_DIGESTS', JSON.stringify(digests))
    .replace('ATL_REVISION', JSON.stringify(revision)));
}
