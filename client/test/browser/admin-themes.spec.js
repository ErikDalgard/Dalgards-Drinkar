import { test, expect } from '@playwright/test';

test('admin can create a standalone theme, rename it and delete it', async ({ page }) => {
  let themes = [{ id: 1, name: 'Fredag', drinkCount: 1 }];
  let nextId = 2;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks') return route.fulfill({ json: [] });
      if (url.pathname === '/spirits') return route.fulfill({ json: [] });
      if (url.pathname === '/themes') {
        if (request.method() === 'GET') return route.fulfill({ json: themes });
        const theme = request.postDataJSON();
        themes.push({ id: nextId++, name: theme.name.trim(), drinkCount: 0 });
        return route.fulfill({ status: 201, json: themes.at(-1) });
      }
      if (url.pathname.startsWith('/themes/')) {
        const id = Number(url.pathname.split('/').at(-1));
        if (request.method() === 'PUT') {
          themes = themes.map(theme => theme.id === id
            ? { ...theme, name: request.postDataJSON().name.trim() }
            : theme);
          return route.fulfill({ json: themes.find(theme => theme.id === id) });
        }
        themes = themes.filter(theme => theme.id !== id);
        return route.fulfill({ json: { success: true } });
      }
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });

  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.getByRole('button', { name: 'Redigera teman' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(1);

  await page.locator('#theme-add-name').fill(' Sommar ');
  await page.getByRole('button', { name: 'Skapa tema' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(2);
  const addedTheme = page.locator('.admin-theme-row').nth(1);
  await expect(addedTheme).toContainText('0 drinkar');

  await addedTheme.locator('.theme-name').fill('Midsommar');
  await addedTheme.getByRole('button', { name: 'Spara namn' }).click();
  await expect(page.locator('.admin-theme-row').nth(1).locator('.theme-name')).toHaveValue('Midsommar');

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ta bort temat Midsommar' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(1);

  await page.getByRole('button', { name: 'Lägg till drink' }).click();
  await expect(page.locator('#f-theme option')).toHaveCount(2);
});
