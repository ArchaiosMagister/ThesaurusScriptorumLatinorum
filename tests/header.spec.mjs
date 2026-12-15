import { openShellSettings } from './scrinium-ui.mjs';
import { expect, test } from './isolated-bank.mjs';

test('las acciones están encima de las secciones y conservan el estilo verde editorial en los tres temas', async ({ page }) => {
  await page.goto('/ThesaurusScriptorumLatinorum/');
  for (const width of [320, 360, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark', 'oled']) {
      await openShellSettings(page);
      await page.locator('#app-theme').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const layout = await page.locator('header').evaluate(header => {
        const actions = [...header.querySelectorAll('.app-actions > button:not(#app-settings-toggle)')].filter(button => button.getClientRects().length);
        const row = header.querySelector('.app-actions').getBoundingClientRect();
        const nav = header.querySelector('nav').getBoundingClientRect();
        return {
          actionBottom: row.bottom,
          navTop: nav.top,
          domOrder: Boolean(header.querySelector('.app-actions')
            .compareDocumentPosition(header.querySelector('nav')) & Node.DOCUMENT_POSITION_FOLLOWING),
          count: actions.length,
          colors: actions.map(button => getComputedStyle(button).backgroundColor),
          foregrounds: actions.map(button => getComputedStyle(button).color),
          borders: actions.map(button => getComputedStyle(button).borderTopColor),
          radii: actions.map(button => parseFloat(getComputedStyle(button).borderTopLeftRadius)),
          background: getComputedStyle(header).backgroundColor,
          overflow: actions.some(button => {
            const rect = button.getBoundingClientRect();
            return rect.left < 0 || rect.right > innerWidth;
          }),
        };
      });
      expect(layout.domOrder).toBe(true);
      expect(layout.actionBottom).toBeLessThanOrEqual(layout.navTop);
      expect(layout.overflow).toBe(false);
      expect(layout.count).toBe(7);
      // Kibotos uses transparent outlined controls rather than seven unrelated
      // fills. Keep all seven controls and check the new visual contract.
      expect(layout.colors).toEqual(Array(7).fill('rgba(0, 0, 0, 0)'));
      expect(layout.foregrounds).toEqual(Array(7).fill('rgb(240, 245, 235)'));
      expect(new Set(layout.borders).size).toBe(1);
      expect(layout.borders[0]).not.toBe('rgba(0, 0, 0, 0)');
      expect(layout.radii.every(r=>r>=4&&r<=10)).toBe(true);
      const luminance=color=>{
        const channels=color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(v=>{
          const c=Number(v)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
        });
        return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
      };
      for(const foreground of layout.foregrounds){
        const values=[luminance(foreground),luminance(layout.background)].sort((a,b)=>b-a);
        expect((values[0]+.05)/(values[1]+.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});
