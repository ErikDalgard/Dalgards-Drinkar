import { test, expect } from '@playwright/test';
import { buildThemeColorMap, themePickerColor } from '../../public/js/themes.js';

test('public theme filter shows the description spotlight and clears the theme', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/drinks') return route.fulfill({ json: [] });
      if (url.pathname === '/themes') return route.fulfill({ json: [
        { id: 1, name: 'Sommar', color: null, description: 'Friska drinkar för långa sommarkvällar.', drinkCount: 3 },
      ] });
      if (url.pathname === '/categories' || url.pathname === '/spirits') return route.fulfill({ json: [] });
      if (url.pathname === '/analytics/event') return route.fulfill({ json: { success: true } });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
  await page.goto('/');
  const spotlight = page.locator('#theme-spotlight');
  await expect(spotlight).toBeHidden();
  await page.locator('.dev-banner-close').click();
  await page.locator('#filter-toggle').click();
  await page.locator('#theme-picker-toggle').click();
  await page.locator('#theme-chip-list').getByRole('button', { name: 'Sommar' }).click();
  await expect(spotlight).toBeVisible();
  await expect(spotlight).toContainText('Friska drinkar för långa sommarkvällar.');
  await expect(spotlight.locator('#theme-spotlight-title')).toHaveText('Sommar');
  buildThemeColorMap([{ name: 'Sommar', color: null }]);
  await expect(spotlight).toHaveCSS('--spotlight-color', themePickerColor('Sommar'));
});
