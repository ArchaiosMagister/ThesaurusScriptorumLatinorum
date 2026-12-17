import { test, expect } from './isolated-bank.mjs';

test('Examinator imprime solo el examen desde la ventana principal del iPad instalado', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      standalone: {value: window === window.top},
      platform: {value: 'MacIntel'},
      maxTouchPoints: {value: 5}
    });
    window.print = () => { window.printCalls = (window.printCalls || 0) + 1; };
  });
  await page.goto('/ThesaurusScriptorumLatinorum/#examinator');
  const frame = page.frameLocator('#panel-examinator iframe');
  await frame.locator('textarea[data-k="texto"]').waitFor({state:'attached'});
  await frame.locator('html').evaluate(async () => {
    const html = M.Exam.printDoc(M.S);
    window.expected = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    window.atlLoadPdfExporter = async () => {};
    window.EXPdf.generate = async source => {
      if (source !== html) throw Error('Se ha cambiado el documento');
      return new Blob(['test'], {type:'application/pdf'});
    };
    await window.api.makePdf({html,defaultName:'prueba.pdf'});
  });
  const print = frame.getByRole('button',{name:'Imprimir',exact:true});
  await print.click();
  expect(await page.evaluate(() => window.printCalls)).toBe(1);
  const host = page.locator('#atl-print-exam');
  const expected = await frame.locator('html').evaluate(() => window.expected);
  expect(expected.trim().length).toBeGreaterThan(0);
  expect(await host.evaluate(el => [...el.shadowRoot.childNodes].slice(1).map(n=>n.textContent).join(''))).toBe(expected);
  await page.emulateMedia({media:'print'});
  await expect(host).toBeVisible();
  await expect(page.locator('#panel-examinator')).toBeHidden();
  await page.emulateMedia({media:'screen'});
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(host).toHaveCount(0);
  await print.click();
  await frame.getByRole('button',{name:'Compartir o descargar'}).click();
  await expect(host).toHaveCount(0);
  await expect(frame.locator('a.pdf-download-link')).toHaveAttribute('download','prueba.pdf');
});
