import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function identities(report) {
  const ids = [];
  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        ids.push(JSON.stringify([spec.file, spec.line, spec.column, spec.title, test.projectName]));
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  for (const suite of report.suites ?? []) visit(suite);
  return ids;
}

export function verifyCoverage(full, groups) {
  if (!full.length) throw Error('No se han descubierto pruebas de WebKit.');
  const expected = new Set(full);
  if (expected.size !== full.length) throw Error('Identidades duplicadas en el inventario completo.');
  const actual = new Map();
  for (const [name, ids] of Object.entries(groups)) {
    if (!ids.length) throw Error('Grupo vacío: ' + name);
    for (const id of ids) {
      if (!expected.has(id)) throw Error('Prueba ajena al inventario: ' + id);
      if (actual.has(id)) throw Error('Prueba duplicada entre ' + actual.get(id) + ' y ' + name + ': ' + id);
      actual.set(id, name);
    }
  }
  const missing = full.filter(id => !actual.has(id));
  if (missing.length) throw Error('Pruebas omitidas: ' + missing.join('\n'));
  return { total: full.length, groups: Object.fromEntries(Object.entries(groups).map(([name, ids]) => [name, ids.length])) };
}

function list(args = []) {
  const raw = execFileSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json', ...args], {
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 60_000
  });
  return identities(JSON.parse(raw));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const critical = process.env.CRITICAL_TESTS;
  if (!critical) throw Error('CRITICAL_TESTS debe coincidir con el protocolo de validación.');
  const full = list();
  const groups = { prioritarias: list(['--grep', critical]) };
  for (let i = 1; i <= 3; i++) groups[i + '-de-3'] = list(['--grep-invert', critical, '--shard=' + i + '/3']);
  console.log('Cobertura de WebKit verificada:', JSON.stringify(verifyCoverage(full, groups), null, 2));
}
