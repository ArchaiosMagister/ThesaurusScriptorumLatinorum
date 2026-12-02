// Run against the packaged executable in --serve-test mode on the private origin.
import assert from 'node:assert/strict';
import { webkit } from 'playwright';

const origin = 'http://127.0.0.1:8125';
const base = origin + '/ThesaurusLocal/';
assert.equal(await (await fetch(origin + '/__thesaurus/status')).text(), 'Thesaurus-private-R18');
const browser = await webkit.launch();
const context = await browser.newContext();
const events = [];
await context.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(base) && !/\/ratified-release-[a-f\d]{64}\.json$/u.test(url)) return route.continue();
  events.push(url);
  return route.abort();
});
try {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  assert.match(await page.title(), /R18$/);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const button = frame.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true });
  await button.click();
  const wizard = frame.locator('.quarterly-dialog');
  await wizard.getByLabel('Favorecer dificultad ascendente').check();
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await wizard.getByText('25 textos en la selección', { exact: true }).waitFor();
  await wizard.getByRole('button', { name: 'Siguiente' }).click();
  await wizard.getByLabel('Acepto guardar el cuaderno como propuesta parcial').check();
  await wizard.getByLabel('Título del cuaderno').fill('Prueba autónoma local');
  await wizard.getByRole('button', { name: 'Crear cuaderno', exact: true }).click();
  await frame.locator('#btnDocx').waitFor({ state: 'visible' });
  await page.reload();
  const saved = await page.evaluate(async () => {
    const { WorkspaceRepository } = await import('./modulos/cuaderno-integrado/storage/workspace-repository.js');
    const repo = new WorkspaceRepository();
    const { corpus } = await repo.loadCorpus();
    const { edition } = (await repo.listEditions()).find(row => row.edition.title === 'Prueba autónoma local');
    const registrations = (await navigator.serviceWorker.getRegistrations()).length;
    return [corpus.texts.length, edition.placements.length, registrations, JSON.parse(edition.curriculumProgram).difficultyProgression];
  });
  assert.deepEqual(saved, [401, 25, 0, true]);
  assert.deepEqual(errors, []);
  assert.deepEqual(events, []);
  console.log('WebKit /ThesaurusLocal/: 401 fichas en primer arranque, 25 guardadas, recarga y preferencia de dificultad verificadas. Sin conexiones externas, fetch JSON del banco ni service worker.');
} finally { await browser.close(); }
