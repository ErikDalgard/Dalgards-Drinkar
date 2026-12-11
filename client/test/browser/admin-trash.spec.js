import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const spirits = JSON.parse(readFileSync(new URL('../spirits.json', import.meta.url), 'utf8'));
const activeDrink = {
  id: 8, date: '2026-01-02', drink: 'Active Sour', theme: 'Fredag', themeId: 1,
  url: 'active.mp4', photo: 'active.jpeg', note: '', ingredients: '', steps: '', taste: '', servings: 1,
};
const deletedDrinks = [
  {
    ...activeDrink,
    id: 41,
    drink: 'Restorable Sour',
    url: 'trash/deleted.mp4',
    photo: 'trash/deleted.jpeg',
    deletedAt: '2026-01-02 12:00:00',
    daysRemaining: 4,
  },
  {
    ...activeDrink,
    id: 42,
    drink: 'Expired Sour',
    deletedAt: '2026-01-01 12:00:00',
    daysRemaining: 0,
  },
];

test('Recently Deleted lists drinks and restores or permanently deletes them', async ({ page }) => {
  const requests = [];
  let trash = [...deletedDrinks];
  let releaseRestore;
  let notifyRestoreStarted;
  const restoreStarted = new Promise((resolve) => {
    notifyRestoreStarted = resolve;
  });
  const restoreGate = new Promise((resolve) => {
    releaseRestore = resolve;
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/categories') return route.fulfill({ json: [] });
      if (url.pathname === '/spirits') return route.fulfill({ json: spirits });
      if (url.pathname === '/themes') return route.fulfill({ json: [{ id: 1, name: 'Fredag', drinkCount: 1 }] });
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks' && request.method() === 'GET') return route.fulfill({ json: [activeDrink] });
      if (url.pathname === '/admin/drinks/trash' && request.method() === 'GET') return route.fulfill({ json: trash });
      requests.push({ path: url.pathname, method: request.method() });
      if (url.pathname.endsWith('/restore')) {
        notifyRestoreStarted();
        await restoreGate;
        trash = trash.filter((drink) => !url.pathname.includes(`/${drink.id}/`));
      } else if (url.pathname.endsWith('/permanent')) {
        trash = trash.filter((drink) => !url.pathname.includes(`/${drink.id}/`));
      }
      return route.fulfill({ json: { success: true } });
    }
    if (url.hostname.endsWith('.r2.dev')) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
      });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });

  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  const loaded = page.waitForResponse((response) => response.url() === 'http://localhost:8787/drinks');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await loaded;

  await page.locator('[data-admin-mode="trash"]').click();
  const trashView = page.locator('#admin-trash-view');
  await expect(trashView).toBeVisible();
  await expect(trashView).toContainText('Restorable Sour');
  await expect(trashView).toContainText('4 dagar kvar');
  await expect(trashView).toContainText('Expired Sour');
  const trashImage = trashView.locator('.admin-trash-item').first().locator('.admin-trash-image');
  await expect(trashImage).toBeVisible();
  await expect(trashImage).toHaveAttribute('src', /trash\/deleted\.jpeg$/);

  const restorable = trashView.locator('.admin-trash-item').filter({ hasText: 'Restorable Sour' });
  const restoreButton = restorable.getByRole('button', { name: 'Återställ' });
  const removeButton = restorable.getByRole('button', { name: 'Radera för alltid' });
  const restoreClick = restoreButton.click();
  await restoreStarted;
  await expect(restoreButton).toBeDisabled();
  await expect(removeButton).toBeDisabled();
  releaseRestore();
  await restoreClick;
  await expect(trashView).not.toContainText('Restorable Sour');

  const expired = trashView.locator('.admin-trash-item').filter({ hasText: 'Expired Sour' });
  page.once('dialog', (dialog) => dialog.accept());
  await expired.getByRole('button', { name: 'Radera för alltid' }).click();
  await expect(trashView.locator('.admin-trash-item')).toHaveCount(0);
  expect(requests).toEqual([
    { path: '/admin/drinks/41/restore', method: 'POST' },
    { path: '/admin/drinks/42/permanent', method: 'DELETE' },
  ]);
});

test('shows trash skeletons while loading and a styled empty state when there are no drinks', async ({ page }) => {
  let releaseTrash;
  let notifyTrashRequested;
  const trashRequested = new Promise((resolve) => {
    notifyTrashRequested = resolve;
  });
  const trashGate = new Promise((resolve) => {
    releaseTrash = resolve;
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/categories') return route.fulfill({ json: [] });
      if (url.pathname === '/spirits') return route.fulfill({ json: spirits });
      if (url.pathname === '/themes') return route.fulfill({ json: [{ id: 1, name: 'Fredag', drinkCount: 0 }] });
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks' && request.method() === 'GET') return route.fulfill({ json: [activeDrink] });
      if (url.pathname === '/admin/drinks/trash' && request.method() === 'GET') {
        notifyTrashRequested();
        await trashGate;
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ json: { success: true } });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });

  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  const loaded = page.waitForResponse((response) => response.url() === 'http://localhost:8787/drinks');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await loaded;

  await page.locator('[data-admin-mode="trash"]').click();
  await trashRequested;
  const list = page.locator('#trash-drinks-list');
  await expect(list).toHaveAttribute('aria-busy', 'true');
  await expect(list.locator('.admin-trash-skeleton')).toHaveCount(1);

  releaseTrash();
  await expect(list.locator('.admin-trash-empty')).toBeVisible();
  await expect(list.locator('.admin-trash-empty')).toContainText('Papperskorgen är tom');
  await expect(list.locator('.admin-trash-empty')).toContainText('upp till 30 dagar');
  await expect(list).not.toHaveAttribute('aria-busy', 'true');
});

test('disables the standard delete action while the request is pending', async ({ page }) => {
  let releaseDelete;
  let notifyDeleteStarted;
  const deleteStarted = new Promise((resolve) => {
    notifyDeleteStarted = resolve;
  });
  const deleteGate = new Promise((resolve) => {
    releaseDelete = resolve;
  });
  const deletes = [];
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/categories') return route.fulfill({ json: [] });
      if (url.pathname === '/spirits') return route.fulfill({ json: spirits });
      if (url.pathname === '/themes') return route.fulfill({ json: [{ id: 1, name: 'Fredag', drinkCount: 1 }] });
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks' && request.method() === 'GET') return route.fulfill({ json: [activeDrink] });
      if (url.pathname === '/drinks/8' && request.method() === 'DELETE') {
        deletes.push(url.pathname);
        notifyDeleteStarted();
        await deleteGate;
        return route.fulfill({ json: { success: true } });
      }
      return route.fulfill({ json: { success: true } });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });

  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  const loaded = page.waitForResponse((response) => response.url() === 'http://localhost:8787/drinks');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await loaded;
  await page.getByRole('button', { name: 'Redigera' }).click();
  await page.locator('#edit-search').fill('Active Sour');
  await page.locator('.edit-search-result').click();

  page.once('dialog', (dialog) => dialog.accept());
  const deleteButton = page.locator('#delete-btn');
  const deleteClick = deleteButton.click();
  await deleteStarted;
  await expect(deleteButton).toBeDisabled();
  await expect(deleteButton).toHaveText('Flyttar…');
  releaseDelete();
  await deleteClick;
  await expect(page.locator('#delete-btn')).toBeHidden();
  expect(deletes).toEqual(['/drinks/8']);
});
