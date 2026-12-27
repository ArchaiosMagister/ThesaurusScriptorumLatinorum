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
      // Native select menus and touch emulation can leave a hover active.
      // Inspect the actual CSS state, instead of assuming every control rests.
      await page.mouse.move(1, 1);
      const layout = await page.locator('header').evaluate(header => {
        const actions = [...header.querySelectorAll('.app-actions > button:not(#app-settings-toggle)')].filter(button => button.getClientRects().length);
        const row = header.querySelector('.app-actions').getBoundingClientRect();
        const nav = header.querySelector('nav').getBoundingClientRect();
        const style=getComputedStyle(header);
        const probe=document.createElement('span');
        probe.hidden=true;header.append(probe);
        const color=token=>{probe.style.color='var('+token+')';return getComputedStyle(probe).color;};
        const palette={ink:color('--shell-control-ink'),outline:color('--shell-control-rule'),
          hover:color('--shell-control-hover'),focus:color('--shell-control-focus')};
        probe.remove();
        return {
          palette,
          actionBottom: row.bottom,
          navTop: nav.top,
          domOrder: Boolean(header.querySelector('.app-actions')
            .compareDocumentPosition(header.querySelector('nav')) & Node.DOCUMENT_POSITION_FOLLOWING),
          count: actions.length,
          controls: actions.map(button => {
            const css=getComputedStyle(button);
            return {id:button.id,hover:button.matches(':hover')&&!button.disabled,disabled:button.disabled,
              color:css.backgroundColor,foreground:css.color,border:css.borderTopColor,
              radius:parseFloat(css.borderTopLeftRadius),opacity:Number(css.opacity)};
          }),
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
      expect(layout.count).toBe(2);
      // Search and synchronization remain visible outside the settings panel.
      const channels=color=>color.match(/\d+(?:\.\d+)?/g).map(Number);
      const blend=(over,base)=>{
        const alpha=over[3]??1;
        return base.slice(0,3).map((v,i)=>over[i]*alpha+v*(1-alpha));
      };
      const luminance=rgb=>{
        const values=rgb.slice(0,3).map(v=>v/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
        return .2126*values[0]+.7152*values[1]+.0722*values[2];
      };
      for(const control of layout.controls){
        const label=theme+' '+width+' '+control.id;
        expect(control.foreground,label).toBe(layout.palette.ink);
        expect(control.color,label).toBe(control.hover?layout.palette.hover:'rgba(0, 0, 0, 0)');
        expect(control.border,label).toBe(control.hover?layout.palette.focus:layout.palette.outline);
        expect(control.border,label).not.toBe('rgba(0, 0, 0, 0)');
        expect(control.radius,label).toBeGreaterThanOrEqual(4);
        expect(control.radius,label).toBeLessThanOrEqual(10);
        if(control.disabled){
          expect(control.opacity,label).toBeLessThan(1);
        }else{
          const fill=blend(channels(control.color),channels(layout.background));
          const values=[luminance(channels(control.foreground)),luminance(fill)].sort((a,b)=>b-a);
          expect((values[0]+.05)/(values[1]+.05),label).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  }
});

test('el menú lateral conserva el plegado y permite navegar con flechas', async ({page}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ThesaurusScriptorumLatinorum/');
  test.skip(await page.evaluate(() => !matchMedia('(hover: hover) and (pointer: fine)').matches));
  const fold = page.locator('#fold-nav');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#tab-banco').press('ArrowDown');
  await expect(page.locator('#tab-cuadernos')).toHaveAttribute('aria-selected', 'true');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
});
