import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const modules = ['cuaderno', 'examinator'];

async function inventory(directory, base = directory) {
  const result = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name, 'en'))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && ['.git', 'node_modules', 'dist', '.test-dist'].includes(entry.name)) continue;
    if (entry.isDirectory()) result.push(...await inventory(path, base));
    else if (entry.isFile()) {
      const content = await readFile(path);
      result.push({
        path: relative(base, path).split(sep).join('/'),
        sha256: createHash('sha256').update(content).digest('hex'),
      });
    } else throw new Error('Entrada no regular en el motor incorporado: ' + path);
  }
  return result;
}

/** La compilación corriente nunca necesita abrir ni clonar los repositorios antiguos. */
export async function assertVendoredSources(root = projectRoot, pins) {
  const pinned = pins ?? JSON.parse(await readFile(join(root, 'upstream.json'), 'utf8'));
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(root, 'vendor', 'manifest.json'), 'utf8'));
  } catch {
    throw new Error('Faltan los motores incorporados. Restaura vendor/ desde una revisión verificada de Scrinium o un respaldo local; no se consulta ningún repositorio histórico.');
  }
  const directories = [];
  for (const name of modules) {
    const original = pinned[name];
    const snapshot = manifest[name];
    if (!snapshot || snapshot.commit !== original.commit || snapshot.repository !== original.repository)
      throw new Error('La instantánea de ' + name + ' no corresponde a upstream.json.');
    const directory = join(root, 'vendor', name);
    const actual = await inventory(directory);
    if (JSON.stringify(actual) !== JSON.stringify(snapshot.files))
      throw new Error('La instantánea de ' + name + ' está incompleta o modificada.');
    directories.push(directory);
  }
  return directories;
}

/** Compatibilidad del antiguo comando vendor: únicamente verificación local.
 * Para restaurar, recupera una revisión de ESTE repositorio o un respaldo
 * privado verificado. Nunca se reemplazan motores locales desde GitHub.
 */
export async function vendorPinnedSources(root = projectRoot) {
  const directories = await assertVendoredSources(root);
  console.log('Motores incorporados verificados. No se descargan ni sustituyen fuentes.');
  return directories;
}

/**
 * Permite mantener los motores ya incorporados aunque sus antiguos repositorios
 * se hayan archivado o eliminado. Solo actualiza huellas locales, nunca consulta la red.
 */
export async function sealVendoredSources(root = projectRoot) {
  const pins = JSON.parse(await readFile(join(root, 'upstream.json'), 'utf8'));
  const vendor = join(root, 'vendor');
  const manifest = { format: 1 };
  for (const name of modules) {
    const files = await inventory(join(vendor, name));
    if (!files.length) throw new Error('Motor local ausente: ' + name);
    manifest[name] = { ...pins[name], files };
  }
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(vendor, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await assertVendoredSources(root, pins);
  console.log('Huellas locales renovadas. Se puede compilar sin consultar los repositorios antiguos.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--seal-local')) await sealVendoredSources();
  else await vendorPinnedSources();
}
