import { test, expect } from '@playwright/test';

test('empty result shows the glass trigger and opens the game', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787' && url.pathname === '/categories') return route.fulfill({ json: [] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/drinks') return route.fulfill({ json: [{ id: 1, drink: 'Gin Sour', theme: '', date: '2026-01-01', ingredients: 'gin', note: '', steps: '' }] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/spirits') return route.fulfill({ json: [] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/themes') return route.fulfill({ json: [] });
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
  await page.goto('/');
  await page.locator('#search').fill('no matching drink');
  const trigger = page.getByRole('button', { name: 'Spela Fånga isbitarna' });
  await expect(trigger).toBeVisible();
  await expect(trigger.locator('img')).toHaveAttribute('src', 'public/assets/glass.png');
  await trigger.evaluate(button => button.click());
  await expect(page.getByRole('dialog', { name: 'Fånga Isbitarna' })).toBeVisible();
  await expect(page.locator('.ice-game-canvas')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ice-game-backdrop')).toHaveCount(0);
});

test('spel query opens game directly and water search hides trigger', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787' && url.pathname === '/categories') return route.fulfill({ json: [] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/drinks') return route.fulfill({ json: [] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/spirits') return route.fulfill({ json: [] });
    if (url.origin === 'http://localhost:8787' && url.pathname === '/themes') return route.fulfill({ json: [] });
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
  await page.goto('/?spel=1');
  await expect(page.getByRole('dialog', { name: 'Fånga Isbitarna' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('alkoholfri');
  await expect(page.locator('.empty-game-trigger')).toBeHidden();
});
