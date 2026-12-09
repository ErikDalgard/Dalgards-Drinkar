import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const initial = JSON.parse(readFileSync(new URL('../spirits.json', import.meta.url), 'utf8'));

test('admin changes persist and drive public spirit filters and recipe links', async ({ page }) => {
  let catalog = structuredClone(initial);
  let writes = 0;
  const drink = { id: 1, date: '2026-01-02', drink: 'Testdrink', theme: 'Fredag', ingredients: '6 cl majswhiskey', steps: 'Skaka', note: '', photo: '', url: '', taste: '' };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks') return route.fulfill({ json: [drink] });
      if (url.pathname === '/themes') return route.fulfill({ json: [{ id: 1, name: 'Fredag', drinkCount: 1 }] });
      if (url.pathname === '/spirits') {
        if (request.method() === 'PUT') {
          expect(request.headers()['x-admin-key']).toBe('test-only');
          catalog = request.postDataJSON();
          writes++;
        }
        return route.fulfill({ json: catalog });
      }
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.locator('[data-admin-group="catalogs"]').click();
  await page.getByRole('button', { name: 'Spritsorter', exact: true }).click();
  await expect(page.locator('.admin-spirit-row')).toHaveCount(11);
  const whiskey = page.locator('.admin-spirit-row').nth(5);
  await expect(whiskey.locator('.admin-spirit-editor')).toBeHidden();
  await expect(whiskey.locator('.admin-spirit-title')).toHaveText('Whiskey');
  await expect(whiskey.locator('.admin-spirit-preview-tag').first()).toHaveText('whiskey');
  await expect(whiskey.locator('.admin-spirit-edit')).toHaveAttribute('aria-label', 'Redigera spritsorten Whiskey');
  await expect(page.locator('#spirits-fields > .admin-spirits-actions')).toBeVisible();
  expect(await page.locator('#spirits-fields > .admin-spirits-actions').evaluate(element => element.nextElementSibling.id)).toBe('spirits-add');
  expect(await page.locator('#spirits-add').evaluate(element => element.nextElementSibling.id)).toBe('spirits-rows');
  await expect(whiskey.locator('.admin-spirit-preview')).toBeVisible();
  await expect(whiskey.locator('.admin-spirit-delete')).toBeHidden();
  await whiskey.locator('.admin-spirit-edit').click();
  await expect(page.locator('#spirits-add')).toBeHidden();
  await expect(page.locator('.admin-spirit-row').first()).toBeHidden();
  await expect(whiskey.locator('.admin-spirit-editor')).toBeVisible();
  await expect(whiskey.locator('.admin-spirit-preview')).toBeHidden();
  await expect(whiskey.locator('.admin-spirit-edit')).toHaveAttribute('aria-label', 'Stäng redigering av spritsorten Whiskey');
  await expect(whiskey.locator('.admin-spirit-edit')).toHaveText('Stäng');
  await expect(whiskey.locator('.admin-spirit-delete')).toBeVisible();
  const addWordButton = whiskey.locator('.admin-spirit-add-word');
  await expect(addWordButton).toHaveClass(/btn-primary/);
  await expect(addWordButton).toHaveCSS('width', '48px');
  await expect(addWordButton).toHaveCSS('height', '48px');
  await expect(addWordButton).toHaveCSS('align-items', 'center');
  await expect(addWordButton).toHaveCSS('justify-content', 'center');
  await expect(addWordButton.locator('svg')).toBeVisible();
  await expect(addWordButton.locator('svg')).toHaveCSS('width', '20px');
  await expect(whiskey.locator('.admin-spirit-delete')).toHaveAttribute('aria-label', 'Ta bort spritsort Whiskey');
  await expect(whiskey.getByLabel('Spritsort', { exact: true })).toHaveValue('Whiskey');
  await whiskey.getByLabel('Spritsort', { exact: true }).fill('Bourbon');
  const wordInput = whiskey.locator('.spirit-word-input');
  await wordInput.fill('majswhiskey');
  await wordInput.press('Enter');
  await expect(whiskey.locator('.admin-spirit-keyword')).toHaveCount(8);
  await wordInput.fill(' BOURBON ');
  await whiskey.getByRole('button', { name: 'Lägg till sökord för Bourbon' }).click();
  await expect(whiskey.locator('.admin-spirit-keyword')).toHaveCount(8);
  await expect(whiskey.getByRole('button', { name: 'Ta bort sökord bourbon' })).toHaveCount(1);
  await expect(page.locator('#spirits-unsaved')).toBeVisible();
  await page.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Spritsorterna har sparats');
  await expect(page.locator('#spirits-status')).toBeHidden();
  await expect(page.locator('#spirits-unsaved')).toBeHidden();
  await expect(page.locator('#spirits-add')).toBeVisible();
  await expect(page.locator('.admin-spirit-row').first()).toBeVisible();
  expect(writes).toBe(1);
  expect(catalog[5].synonyms).toContain('majswhiskey');
  expect(catalog[5].synonyms.filter(word => word.toLowerCase() === 'bourbon')).toHaveLength(1);
  await page.getByRole('button', { name: 'Lägg till ny spritsort', exact: true }).click();
  await expect(page.locator('.admin-spirit-row')).toHaveCount(12);
  const addedRow = page.locator('.admin-spirit-row').last();
  await expect(addedRow.locator('.admin-spirit-editor')).toBeVisible();
  await addedRow.getByLabel('Spritsort', { exact: true }).fill('Test Spirit');
  await addedRow.locator('.spirit-word-input').fill('test spirit');
  await addedRow.getByRole('button', { name: 'Lägg till sökord för Test Spirit' }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await addedRow.getByRole('button', { name: 'Ta bort spritsort Test Spirit' }).click();
  await expect(page.locator('.admin-spirit-row')).toHaveCount(12);
  page.once('dialog', dialog => dialog.accept());
  await addedRow.getByRole('button', { name: 'Ta bort spritsort Test Spirit' }).click();
  await expect(page.locator('.admin-spirit-row')).toHaveCount(11);
  await expect(page.locator('#spirits-unsaved')).toBeHidden();
  expect(writes).toBe(1);
  await page.goto('/');
  await expect(page.locator('#grid .card')).toHaveCount(1);
  await page.locator('#filter-toggle').click();
  await page.locator('#spirit-picker-toggle').click();
  await page.locator('#spirit-chip-list').getByRole('button', { name: 'Bourbon', exact: true }).click();
  const applyFilters = page.getByRole('button', { name: 'Visa resultat', exact: true });
  if (await applyFilters.isVisible()) await applyFilters.click();
  await expect(page.locator('#grid .card')).toHaveCount(1);
  await page.locator('#grid .card-open').first().click();
  await expect(page.locator('#recipe-spirit-links')).toContainText('Bourbon');
});

test('unsaved filter badge clears when edits are reverted', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks') return route.fulfill({ json: [] });
      if (url.pathname === '/themes') return route.fulfill({ json: [] });
      if (url.pathname === '/spirits') return route.fulfill({ json: initial });
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });
  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  await page.locator('#key-save').click();
  await page.locator('[data-admin-group="catalogs"]').click();
  await page.locator('[data-admin-mode="filters"]').click();
  await page.locator('.admin-spirit-row').first().locator('.admin-spirit-edit').click();
  const name = page.locator('.spirit-name').first();
  await expect(name).toHaveValue('Vodka');
  await expect(page.locator('#spirits-unsaved')).toBeHidden();
  await name.fill('Vodkasorter');
  await expect(page.locator('#spirits-unsaved')).toBeVisible();
  await expect(page.locator('#spirits-save')).toBeEnabled();
  await name.fill('Vodka');
  await expect(page.locator('#spirits-unsaved')).toBeHidden();
  await expect(page.locator('#spirits-save')).toBeDisabled();
  await expect(page.locator('#spirits-discard')).toBeDisabled();
});
