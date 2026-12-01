import { test, expect } from '@playwright/test';

test('admin can create a standalone theme, rename it and delete it', async ({ page }) => {
  let themes = [{ id: 1, name: 'Fredag', drinkCount: 1 }];
  let drinks = [
    { id: 41, date: '2026-01-02', drink: 'Fredags Sour', theme: 'Fredag', themeId: 1 },
    { id: 42, date: '2026-01-03', drink: 'Fristående Sour', theme: '', themeId: null },
  ];
  let nextId = 2;
  const updateCounts = () => {
    themes = themes.map(theme => ({
      ...theme,
      drinkCount: drinks.filter(drink => drink.themeId === theme.id).length,
    }));
  };
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://localhost:8787') {
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks' && request.method() === 'GET') return route.fulfill({ json: drinks });
      if (url.pathname.match(/^\/drinks\/\d+\/theme$/) && request.method() === 'PUT') {
        const id = Number(url.pathname.split('/')[2]);
        drinks = drinks.map(drink => drink.id === id
          ? { ...drink, themeId: request.postDataJSON().themeId }
          : drink);
        updateCounts();
        return route.fulfill({ json: { success: true } });
      }
      if (url.pathname === '/spirits') return route.fulfill({ json: [] });
      if (url.pathname === '/themes') {
        if (request.method() === 'GET') {
          updateCounts();
          return route.fulfill({ json: themes });
        }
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
        drinks = drinks.map(drink => drink.themeId === id ? { ...drink, themeId: null } : drink);
        themes = themes.filter(theme => theme.id !== id);
        updateCounts();
        return route.fulfill({ json: { success: true } });
      }
    }
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    return route.abort();
  });

  await page.goto('/admin.html');
  await page.locator('#admin-key-input').fill('test-only');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.locator('[data-admin-group="catalogs"]').click();
  await page.getByRole('button', { name: 'Teman', exact: true }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(2);
  await expect(page.locator('.admin-theme-row').last()).toContainText('Inget tema');
  await expect(page.locator('#themes-retry')).toBeHidden();

  await page.locator('#theme-add-name').fill(' Sommar ');
  await page.getByRole('button', { name: 'Skapa tema' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(3);
  const addedTheme = page.locator('.admin-theme-row').nth(1);
  await expect(addedTheme).toContainText('0 drinkar');
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileLayout = await addedTheme.evaluate(row => {
    const name = row.querySelector('.theme-name').getBoundingClientRect();
    const actions = row.querySelector('.admin-theme-actions').getBoundingClientRect();
    const button = row.querySelector('.admin-theme-actions button').getBoundingClientRect();
    return { nameTop: name.top, actionsTop: actions.top, buttonHeight: button.height };
  });
  expect(mobileLayout.nameTop).toBeLessThan(mobileLayout.actionsTop);
  expect(mobileLayout.buttonHeight).toBeLessThanOrEqual(40);
  await page.setViewportSize({ width: 1280, height: 900 });

  await addedTheme.getByRole('button', { name: 'Hantera drinkar' }).click();
  await expect(page.locator('#theme-drink-search')).toBeInViewport();
  await page.locator('#theme-drink-search').fill('Fristående Sour');
  await page.locator('#theme-drink-search-results .search-suggestion').click();
  const drinkInfo = page.locator('.admin-theme-drink-info');
  await expect(drinkInfo).toContainText('Fristående Sour');
  await expect(drinkInfo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await drinkInfo.hover();
  await expect(drinkInfo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Ta bort Fristående Sour från temat' }).click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Inga drinkar är kopplade');

  const themeName = addedTheme.locator('.theme-name');
  const saveName = addedTheme.getByRole('button', { name: 'Spara namn' });
  await expect(saveName).toBeDisabled();
  await expect(saveName).toHaveClass(/btn-secondary/);
  await themeName.fill('Midsommar');
  await expect(saveName).toBeEnabled();
  await expect(saveName).toHaveClass(/btn-primary/);
  await themeName.fill('Sommar');
  await expect(saveName).toBeDisabled();
  await themeName.fill('Midsommar');
  await saveName.click();
  await expect(page.locator('.admin-theme-row').nth(1).locator('.theme-name')).toHaveValue('Midsommar');

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ta bort temat Midsommar' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(2);

  await page.locator('.admin-theme-row').last().getByRole('button', { name: 'Hantera drinkar' }).click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Fristående Sour');
  await page.locator('[data-admin-group="drinks"]').click();
  await page.locator('[data-admin-mode="add"]').click();
  await expect(page.locator('#f-theme option')).toHaveCount(2);
});
