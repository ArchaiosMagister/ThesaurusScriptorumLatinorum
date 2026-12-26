export async function openActions(scope, selector) {
  const disclosure = scope.locator('details.' + selector);
  if (await disclosure.getAttribute('open') === null) {
    await disclosure.locator('summary').click();
  }
}

export const openBankAdd = scope => openActions(scope, 'atl-add-menu');
export const openBankManagement = scope => openActions(scope, 'atl-management');
export const openNotebookAdd = scope => openActions(scope, 'atl-notebook-add');

export async function openBankFilters(bank, ...groups) {
  if (!await bank.locator('.atl-filter-drawer[open]').count()) {
    await bank.getByRole('button', { name: /^Filtros \(/ }).click();
  }
  for (const group of groups) {
    const details = bank.locator('.atl-advanced-section[data-section="' + group + '"]');
    if (await details.getAttribute('open') === null) await details.locator(':scope > summary').click();
  }
}

export async function editBankCard(card) {
  const row = card.locator('xpath=ancestor::article[1]');
  await openActions(row, 'atl-card-more');
  await row.getByRole('button', { name: 'Editar ficha', exact: true }).click();
}

export async function closeBankFilters(bank) {
  const close = bank.locator('.atl-filter-drawer[open]').getByRole('button', { name: 'Ver resultados' });
  if (await close.count()) await close.click();
}

export async function tagBankCard(bank, title) {
  const card = bank.getByRole('button', { name: 'Abrir ficha de «' + title + '»', exact: true });
  const row = card.locator('xpath=ancestor::article[1]');
  await openActions(row, 'atl-card-more');
  await row.getByRole('button', { name: 'Etiquetar «' + title + '»', exact: true }).click();
}

export async function selectBankFilter(bank, group, control, value) {
  await openBankFilters(bank, group);
  await control.selectOption(value);
  await closeBankFilters(bank);
}

export async function orderBank(bank, control, value) {
  await openActions(bank, 'atl-bank-display');
  await control.selectOption(value);
  await bank.locator('.atl-bank-display summary').press('Escape');
}

/** The same settings controls remain directly available on wide screens. */
export async function openShellSettings(page) {
  // The dialog's own navigation buttons remain accessible when the shell is inert.
  if (await page.locator('dialog[open]').count()) return;
  const toggle = page.locator('#app-settings-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}

// Tests that exercise the modal reader or the detailed tags on each card.
export async function useSinglePanel(page) {
  const split = page.frameLocator('#panel-cuaderno iframe').locator('.study-toggle');
  await split.waitFor({state:'attached'});
  if (await split.isVisible() && await split.getAttribute('aria-pressed') === 'true') await split.click();
}
