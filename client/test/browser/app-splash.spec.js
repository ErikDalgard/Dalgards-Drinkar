import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const spirits = JSON.parse(readFileSync(new URL('../spirits.json', import.meta.url), 'utf8'));
const drinks = [{
  id: 1,
  date: '2026-01-01',
  drink: 'Test Cocktail',
  theme: 'Classic',
  ingredients: '2 cl gin',
  steps: 'Skaka',
  note: '',
  photo: '',
  url: '',
  taste: '',
  servings: 1,
}];

async function mockApi(page, { failDrinks = false, failDrinksDelay = 0 } = {}) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/drinks' && failDrinks) {
        if (failDrinksDelay) await new Promise(resolve => setTimeout(resolve, failDrinksDelay));
        return route.abort();
      }
      if (url.pathname === '/drinks') return route.fulfill({ json: drinks });
      if (url.pathname === '/themes') return route.fulfill({ json: [{ id: 1, name: 'Classic' }] });
      if (url.pathname === '/spirits') return route.fulfill({ json: spirits });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
}

test('launch splash is hidden in regular browser tabs', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('#grid .card')).toHaveCount(1);
  await expect(page.locator('#app-splash')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/is-standalone/);
  const startupImages = page.locator('head link[rel="apple-touch-startup-image"]');
  await expect(startupImages).toHaveCount(46);
  await expect(startupImages.first()).toHaveAttribute('href', 'public/assets/splash/apple-splash-2064-2752.png');
});

test('standalone splash remains through the initial render and fades after at least 1100ms', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
    window.__splashTestStartedAt = performance.now();
  });
  await mockApi(page);
  await page.goto('/');

  const splash = page.locator('#app-splash');
  const pageContent = page.locator('body > *:not(#app-splash)').first();
  await expect(splash).toBeVisible();
  await expect(page.locator('#grid .card')).toHaveCount(1);
  await expect(pageContent).toHaveCSS('opacity', '0');
  await page.waitForFunction(() => document.getElementById('app-splash')?.classList.contains('is-dismissing'));
  await expect(page.locator('html')).toHaveClass(/splash-dismissing/);
  await expect(pageContent).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => performance.now() - window.__splashTestStartedAt)).toBeGreaterThanOrEqual(1100);
  await expect(splash).toHaveCount(0);
});

test('standalone splash is dismissed by the 3000ms fallback if drinks fail to load', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
    window.__splashTestStartedAt = performance.now();
  });
  await mockApi(page, { failDrinks: true, failDrinksDelay: 1200 });
  await page.goto('/');

  const splash = page.locator('#app-splash');
  await expect(splash).toBeVisible();
  await expect(page.locator('#load-error')).toBeVisible();
  await page.waitForFunction(() => document.getElementById('app-splash')?.classList.contains('is-dismissing'));
  expect(await page.evaluate(() => performance.now() - window.__splashTestStartedAt)).toBeGreaterThanOrEqual(3000);
  await expect(splash).toHaveCount(0);
});
