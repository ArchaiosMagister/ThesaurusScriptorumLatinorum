import { expect, test } from '@playwright/test';
import { openBankManagement, openBankFilters, closeBankFilters, useSinglePanel } from './scrinium-ui.mjs';

const path = '/ThesaurusScriptorumLatinorum/';
const cards = bank => bank.locator('.atl-bank-card');

async function openQuarterly(bank) {
  const entry = bank.getByRole('button', { name: 'Crear cuaderno por trimestres', exact: true });
  if (!await entry.isVisible()) await openBankManagement(bank);
  await entry.click();
}

// Estos casos usan convocatorias y conceptos del banco docente versionado.
test.beforeEach(async ({ page }) => {
  await page.goto(path);
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await expect(frame.locator('body')).toHaveAttribute('data-scrinium-bank', 'ready', { timeout: 45000 });
  await useSinglePanel(page);
});

test('agrupación gramatical compartida por el buscador y el creador trimestral', async ({ page }) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await openBankFilters(bank, 'grammar');
  const family = bank.locator('.atl-filter-family[data-family="participle"]');
  if (await family.getAttribute('open') === null) await family.locator('summary').click();
  const picker = family.locator('.atl-grammar-section-picker');
  await picker.selectOption('presente');
  const absolute = family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true });
  await absolute.check();
  await picker.selectOption('perfecto');
  await expect(absolute).toBeVisible();
  await expect(absolute).toBeChecked();
  await expect(family.locator('.atl-tag-option:visible').filter({ hasText: /de perfecto/i })).toHaveCount(3);
  await expect(family.locator('.atl-tag-option:visible').filter({ hasText: /de presente/i })).toHaveCount(0);
  await bank.getByRole('button', { name: 'Quitar filtro Ablativo absoluto' }).click();
  await picker.selectOption('');
  await expect(absolute).not.toBeChecked();
  await closeBankFilters(bank);
  await openQuarterly(bank);
  const dialog = frame.locator('.quarterly-dialog');
  await dialog.getByText('Configuración avanzada', { exact: true }).click();
  await dialog.getByText('Roles gramaticales', { exact: true }).click();
  await expect(dialog.locator('.quarterly-concept')).toHaveCount(89);
  await dialog.getByText('Participios y ablativo absoluto', { exact: true }).click();
  const group = dialog.locator('.quarterly-catalogue > details').filter({ hasText: 'Participios y ablativo absoluto' });
  await group.locator('.atl-grammar-section-picker').selectOption('perfecto');
  await expect(group.locator('.quarterly-concept:visible')).toHaveCount(5);
  expect(await group.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
});

test('la búsqueda por construcción distingue agens de copiis congregatis en la PAU de 2006', async ({ page }) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('asedio de Sagunto');
  const card = cards(bank).filter({ hasText: /comienzo de la segunda guerra/i });
  await expect(card).toHaveCount(1, { timeout: 15000 });
  await openBankFilters(bank, 'grammar');
  const family = bank.locator('.atl-filter-family[data-family="participle"]');
  if (await family.getAttribute('open') === null) await family.locator('summary').click();
  await family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  const present = family.locator('input[value="gram.ratified.morph.part.presente.activa"]');
  await present.check();
  await expect(bank.getByText(/Los rasgos combinados/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await bank.locator('#atl-grammar-match').selectOption('text');
  await expect(card).toHaveCount(1);
  await bank.locator('#atl-grammar-match').selectOption('all');
  await present.uncheck();
  await family.locator('input[value="gram.ratified.morph.part.perfecto.pasiva"]').check();
  await expect(card).toHaveCount(1);
});

test('Examinator distingue los participios de la PAU de 2006 en el banco compartido', async ({page}) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = exam.locator('.atl-exam-bank-picker');
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('asedio de Sagunto');
  const result = picker.locator('[data-source-id="pau.cv.2006.junio.b"]');
  await expect(result).toHaveCount(1);
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const family = picker.locator('[data-family="participle"]');
  await family.locator('summary').click();
  await family.getByRole('checkbox', { name: 'Ablativo absoluto', exact: true }).check();
  await family.locator('input[value="gram.ratified.morph.part.presente.activa"]').check();
  await expect(result).toHaveCount(0);
  await picker.locator('#atl-grammar-match').selectOption('text');
  await expect(result).toHaveCount(1);
});

test('el filtro de reflexivos encuentra y resalta se en el pasaje de Milón', async ({page}) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('Milón planificó');
  await openBankFilters(bank, 'grammar');
  const drawer = bank.getByRole('dialog', { name: 'Filtros' });
  await drawer.getByRole('searchbox', {name:'Buscar etiquetas gramaticales'}).fill('sibi');
  const reflexive = drawer.getByRole('checkbox', {name:'Pronombre reflexivo', exact:true});
  await reflexive.check();
  await drawer.getByRole('checkbox', { name: /Resaltar construcciones/ }).check();
  await closeBankFilters(bank);
  await bank.getByRole('button', {name:/Abrir ficha de .*Milón planificó/i}).click();
  await expect(frame.locator('.modal .atl-reader-latin mark')).toHaveText('se');
  await expect(frame.locator('.modal .atl-bank-reader')).toContainText('reglas de forma y contexto');
});

test('Examinator encuentra a Milón por reflexivo y distingue el posesivo suus', async ({page}) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  await page.getByRole('tab', { name: 'Examinator' }).click();
  const exam = page.frameLocator('#panel-examinator iframe');
  await exam.getByRole('button', { name: 'Texto del banco' }).click();
  const picker = exam.locator('.atl-exam-bank-picker');
  await picker.getByRole('searchbox', { name: 'Buscar en el banco de textos' }).fill('Milón planificó');
  const result = picker.locator('[data-source-id="pau.cv.2012.septiembre.b"]');
  await expect(result).toHaveCount(1);
  await picker.locator('.atl-exam-bank-grammar > summary').click();
  const search = picker.getByRole('searchbox',{name:'Buscar etiquetas gramaticales'});
  await search.fill('reflexivo');
  await picker.getByRole('checkbox', {name:'Pronombre reflexivo', exact:true}).check();
  await expect(result).toHaveCount(1);
  await search.fill('suus');
  await picker.getByRole('checkbox',{name:/Posesivo de tercera persona/}).check();
  await expect(result).toHaveCount(0);
});

test('cuarta fase · filtros por forma, recuento conjunto, exclusión y creador', async ({page}) => {
  const frame = page.frameLocator('#panel-cuaderno iframe');
  const bank = frame.locator('.cuaderno-home-bank[data-phase-one]');
  await bank.getByRole('searchbox').fill('asedio de Sagunto');
  const result = cards(bank).filter({hasText:/comienzo de la segunda guerra/i});
  await expect(result).toHaveCount(1, {timeout: 15000});
  await openBankFilters(bank,'grammar');
  async function family(id) {
    const group = bank.locator('.atl-filter-family[data-family="' + id + '"]');
    if (await group.getAttribute('open') === null) await group.locator('summary').click();
    return group;
  }
  const part = await family('participle');
  const time = part.getByLabel('Tiempo · Participio');
  const voice = part.getByLabel('Voz · Participio');
  const absolute = part.getByRole('checkbox',{name:'Ablativo absoluto',exact:true});
  await time.selectOption('presente');
  await expect(voice.locator('option[value=pasiva]')).toHaveJSProperty('disabled', true);
  await voice.selectOption('activa');
  const tally = absolute.locator('..').locator('.atl-tag-text-count');
  await expect(tally).toHaveText('0');
  await time.selectOption('perfecto');
  await voice.selectOption('pasiva');
  await expect(tally).toHaveText('1');
  await time.selectOption('');
  await voice.selectOption('');
  await part.getByRole('checkbox', {name:'Participio concertado',exact:true}).check();
  await part.getByRole('button',{name:'Excluir Ablativo absoluto',exact:true}).click();
  await expect(result).toHaveCount(0);
  await closeBankFilters(bank);
  await page.reload();
  await openBankFilters(bank,'grammar');
  await expect(part.getByRole('button',{name:'Excluir Ablativo absoluto',exact:true})).toHaveAttribute('aria-pressed','true');
  await bank.getByRole('button',{name:'Limpiar etiquetas'}).click();
  const finite = await family('finite');
  await finite.getByLabel('Tiempo o tema · Forma personal').selectOption('perfectum');
  await finite.getByLabel('Modo · Forma personal').selectOption('indicativo');
  await finite.getByLabel('Voz · Forma personal').selectOption('activa');
  await expect(result).toHaveCount(1);
  const sub = await family('subordinate');
  await sub.getByLabel('Tipo · Subordinada').selectOption('completiva');
  const nexus = sub.getByLabel('Nexo · Subordinada');
  await expect(nexus.locator('option[value=cum]')).toHaveJSProperty('disabled', true);
  await nexus.selectOption('ne');
  await expect(result).toHaveCount(0);
  await nexus.selectOption('ut');
  await expect(result).toHaveCount(1);
  await closeBankFilters(bank);
  await openQuarterly(bank);
  const wizard = frame.locator('.quarterly-dialog');
  const apply = wizard.getByRole('checkbox',{name:/Aplicar los filtros gramaticales/});
  await apply.check();
  await expect(apply).toBeChecked();
  await wizard.getByText('Configuración avanzada',{exact:true}).click();
  await wizard.getByText('Roles gramaticales',{exact:true}).click();
  await wizard.getByLabel('Voz · Forma personal').selectOption('pasiva');
  await expect(wizard.locator('.quarterly-catalogue > details').first().locator('.quarterly-concept:visible')).toHaveCount(4);
});
