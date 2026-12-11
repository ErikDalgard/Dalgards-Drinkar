import { test, expect } from '@playwright/test';

const storageKey = 'dalgardsarkivet-admin-key';

async function routeAdminApi(page, verifyKey = () => true) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/categories') return route.fulfill({ json: [] });
      if (url.pathname === '/admin/verify') {
        return route.fulfill({ status: verifyKey(route.request()) ? 200 : 401, json: { success: true } });
      }
      if (url.pathname === '/drinks') return route.fulfill({ json: [] });
      if (url.pathname === '/themes' || url.pathname === '/spirits') return route.fulfill({ json: [] });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
}

test('remembered admin key restores the session and logout removes it', async ({ page }) => {
  const verifiedKeys = [];
  await routeAdminApi(page, request => {
    verifiedKeys.push(request.headers()['x-admin-key']);
    return true;
  });
  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  await page.locator('#remember-login').check();
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page.locator('#admin-panel')).toBeVisible();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBe('test-only');

  await page.reload();
  await expect(page.locator('#admin-panel')).toBeVisible();
  await expect(page.locator('#admin-logout')).toBeVisible();
  await expect(page.locator('#admin-logout')).toHaveClass(/btn-danger/);
  expect(verifiedKeys).toEqual(['test-only', 'test-only']);

  await page.getByRole('button', { name: 'Logga ut' }).click();
  await expect(page.locator('#key-section')).toBeVisible();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();

  await page.locator('#admin-key-input').fill('test-only');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page.locator('#admin-panel')).toBeVisible();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
});

test('invalid remembered admin key is removed and manual login is restored', async ({ page }) => {
  await page.addInitScript(({ key }) => localStorage.setItem(key, 'expired-key'), { key: storageKey });
  await routeAdminApi(page, request => request.headers()['x-admin-key'] !== 'expired-key');
  await page.goto('/admin.html');
  await expect(page.locator('#key-section')).toBeVisible();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
  await expect(page.locator('#remember-login')).not.toBeChecked();
});
