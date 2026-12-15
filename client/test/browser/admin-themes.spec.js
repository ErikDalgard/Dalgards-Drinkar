import { test, expect } from '@playwright/test';

test('admin can edit a theme in focused mode, set and reset its color, rename it and delete it', async ({ page }) => {
  let themes = [{ id: 1, name: 'Fredag', color: null, description: null, drinkCount: 1 }];
  let drinks = [
    { id: 41, date: '2026-01-02', drink: 'Fredags Sour', theme: 'Fredag', themeId: 1 },
    { id: 42, date: '2026-01-03', drink: 'Fristående Sour', theme: '', themeId: null },
    { id: 43, date: '2026-01-04', drink: 'Ny Sour', theme: '', themeId: null },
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
      if (url.pathname === '/categories') return route.fulfill({ json: [] });
      if (url.pathname === '/admin/verify') return route.fulfill({ json: { success: true } });
      if (url.pathname === '/drinks' && request.method() === 'GET') return route.fulfill({ json: drinks });
      if (url.pathname.match(/^\/drinks\/\d+\/theme$/) && request.method() === 'PUT') {
        const id = Number(url.pathname.split('/')[2]);
        const themeId = request.postDataJSON().themeId;
        drinks = drinks.map(drink => drink.id === id
          ? {
            ...drink,
            themeId,
            theme: themes.find(theme => theme.id === themeId)?.name || '',
          }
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
        const data = request.postDataJSON();
        const theme = {
          id: nextId++,
          name: data.name.trim(),
          color: data.color || null,
          drinkCount: 0,
        };
        themes.push(theme);
        drinks = drinks.map(drink => data.drinkIds.includes(drink.id)
          ? { ...drink, themeId: theme.id, theme: theme.name }
          : drink);
        updateCounts();
        return route.fulfill({ status: 201, json: themes.at(-1) });
      }
      if (url.pathname.startsWith('/themes/')) {
        const id = Number(url.pathname.split('/').at(-1));
        if (request.method() === 'PUT') {
          const updates = request.postDataJSON();
          themes = themes.map(theme => theme.id === id
            ? {
              ...theme,
              ...(updates.name ? { name: updates.name.trim() } : {}),
              ...(Object.hasOwn(updates, 'color') ? { color: updates.color } : {}),
              ...(Object.hasOwn(updates, 'description') ? { description: updates.description?.trim() || null } : {}),
            }
            : theme);
          return route.fulfill({ json: themes.find(theme => theme.id === id) });
        }
        drinks = drinks.map(drink => drink.themeId === id ? { ...drink, themeId: null, theme: '' } : drink);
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

  await page.getByRole('button', { name: 'Skapa nytt' }).click();
  await expect(page.locator('.admin-theme-row-editing')).toBeVisible();
  await expect(page.locator('#themes-rows > .admin-theme-back')).toHaveClass(/btn-secondary/);
  await page.getByRole('button', { name: 'Tillbaka' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(2);
  await expect(page.locator('#admin-themes-overview')).toBeVisible();

  await page.getByRole('button', { name: 'Skapa nytt' }).click();
  const draftTheme = page.locator('.admin-theme-row-editing');
  await expect(page.locator('#admin-themes-overview')).toBeHidden();
  await expect(page.locator('#theme-drinks-panel')).toBeVisible();
  await expect(draftTheme.getByRole('button', { name: 'Ta bort tema' })).toHaveCount(0);
  await draftTheme.locator('.theme-name').fill(' Sommar ');
  const draftColorPicker = draftTheme.locator('.admin-theme-color');
  await draftColorPicker.evaluate(input => {
    input.value = '#7abf43';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#theme-drink-search').fill('Ny Sour');
  await page.locator('#theme-drink-search-results .search-suggestion').click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Ny Sour');
  await expect(draftTheme.locator('.admin-theme-count')).toHaveText('1 drinkar');
  const createResponse = page.waitForResponse(response =>
    response.url().endsWith('/themes') && response.request().method() === 'POST');
  await draftTheme.getByRole('button', { name: 'Spara' }).click();
  expect((await createResponse).status()).toBe(201);
  await expect(page.locator('.admin-theme-row')).toHaveCount(3);
  const addedTheme = page.locator('.admin-theme-row').nth(1);
  await expect(addedTheme).toContainText('1 drinkar');
  const addedThemeId = themes.find(theme => theme.name === 'Sommar').id;
  expect(themes.find(theme => theme.id === addedThemeId).color).toBe('#7abf43');
  expect(drinks.find(drink => drink.id === 43).themeId).toBe(addedThemeId);
  await expect(page.locator('#theme-add-button')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  const swatchCenters = await page.locator('.admin-theme-color-swatch').evaluateAll(swatches =>
    swatches.map(swatch => {
      const bounds = swatch.getBoundingClientRect();
      return (bounds.left + bounds.right) / 2;
    }),
  );
  expect(new Set(swatchCenters).size).toBe(1);
  const desktopThemeNameSize = await page.locator('.admin-theme-row-summary .admin-theme-name').first()
    .evaluate(name => Number.parseFloat(getComputedStyle(name).fontSize));
  expect(desktopThemeNameSize).toBeGreaterThanOrEqual(20);
  await page.locator('.admin-theme-row-summary').first().getByRole('button', { name: 'Redigera temat Fredag' }).click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Fredags Sour');
  await expect(page.locator('#theme-drinks-panel .admin-theme-drinks-header')).toBeHidden();
  await page.getByRole('button', { name: 'Tillbaka' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(3);

  await addedTheme.getByRole('button', { name: 'Redigera temat Sommar' }).click();
  const editingTheme = page.locator('.admin-theme-row').first();
  await expect(page.locator('.admin-theme-row')).toHaveCount(1);
  await expect(page.locator('#theme-add-button')).toBeHidden();
  await expect(page.locator('#admin-themes-overview')).toBeHidden();
  await expect(page.locator('#theme-drinks-panel')).toBeVisible();
  await expect(page.locator('#theme-drinks-panel .admin-theme-drinks-header')).toBeHidden();
  await expect(editingTheme.getByRole('button', { name: 'Hantera drinkar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tillbaka' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(3);
  await expect(page.locator('#admin-themes-overview')).toBeVisible();
  await expect(page.locator('#theme-drinks-panel')).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileSummaryCenters = await page.locator('.admin-theme-row-summary').nth(1).evaluate(row =>
    ['.admin-theme-name', '.admin-theme-color-swatch', '.admin-theme-edit'].map(selector => {
      const bounds = row.querySelector(selector).getBoundingClientRect();
      return (bounds.top + bounds.bottom) / 2;
    }),
  );
  expect(Math.max(...mobileSummaryCenters) - Math.min(...mobileSummaryCenters)).toBeLessThan(2);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('.admin-theme-row').nth(1).getByRole('button', { name: 'Redigera temat Sommar' }).click();
  const activeTheme = page.locator('.admin-theme-row').first();
  await expect(page.locator('#theme-drinks-panel')).toBeVisible();
  const colorPicker = activeTheme.locator('.admin-theme-color');
  const desktopAlignment = await activeTheme.evaluate(row => {
    const name = row.querySelector('.admin-theme-name-field').getBoundingClientRect();
    const color = row.querySelector('.admin-theme-color-field').getBoundingClientRect();
    return Math.abs((name.left + name.right) / 2 - (color.left + color.right) / 2);
  });
  expect(desktopAlignment).toBeLessThan(1);
  const saveButton = activeTheme.getByRole('button', { name: 'Spara' });
  await expect(saveButton).toBeDisabled();
  await colorPicker.evaluate(input => {
    input.value = '#ab12cd';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => themes.find(theme => theme.id === addedThemeId).color).toBe('#7abf43');
  await expect(saveButton).toBeEnabled();
  await expect(activeTheme.getByRole('button', { name: 'Återställ automatisk färg för Sommar' })).toBeVisible();
  await activeTheme.getByRole('button', { name: 'Återställ automatisk färg för Sommar' }).click();
  await expect.poll(() => themes.find(theme => theme.id === addedThemeId).color).toBe('#7abf43');
  await expect(activeTheme.locator('.admin-theme-color-reset')).toBeHidden();
  await colorPicker.evaluate(input => {
    input.value = '#ab12cd';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => themes.find(theme => theme.id === addedThemeId).color).toBe('#7abf43');

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileLayout = await activeTheme.evaluate(row => {
    const name = row.querySelector('.admin-theme-name-field').getBoundingClientRect();
    const color = row.querySelector('.admin-theme-color-field').getBoundingClientRect();
    const actions = row.querySelector('.admin-theme-actions').getBoundingClientRect();
    const button = row.querySelector('.admin-theme-actions button').getBoundingClientRect();
    return { nameTop: name.top, colorTop: color.top, actionsTop: actions.top, buttonHeight: button.height };
  });
  expect(mobileLayout.nameTop).toBeLessThan(mobileLayout.colorTop);
  expect(mobileLayout.colorTop).toBeLessThan(mobileLayout.actionsTop);
  await page.setViewportSize({ width: 1280, height: 900 });

  await expect(page.locator('#theme-drink-search')).toBeInViewport();
  await page.locator('#theme-drink-search').fill('Fristående Sour');
  await page.locator('#theme-drink-search-results .search-suggestion').click();
  const drinkInfo = page.locator('.admin-theme-drink-info').filter({ hasText: 'Fristående Sour' });
  await expect(drinkInfo).toContainText('Fristående Sour');
  await expect(drinkInfo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await drinkInfo.hover();
  await expect(drinkInfo).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Ta bort Fristående Sour från temat' }).click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Ny Sour');
  await expect(page.locator('#theme-drinks-list')).not.toContainText('Fristående Sour');
  await expect(activeTheme.locator('.admin-theme-color')).toHaveValue('#ab12cd');
  await expect(saveButton).toBeEnabled();

  const themeName = activeTheme.locator('.theme-name');
  const saveName = saveButton;
  await expect(saveName).toBeEnabled();
  await expect(saveName).toHaveClass(/btn-primary/);
  await themeName.fill('Midsommar');
  await expect(saveName).toBeEnabled();
  await expect(saveName).toHaveClass(/btn-primary/);
  await themeName.fill('Sommar');
  const descriptionField = activeTheme.locator('.theme-description');
  await expect(descriptionField).toHaveValue('');
  await descriptionField.fill('  Sommarens favoriter  ');
  await expect(saveName).toBeEnabled();
  await themeName.fill('Midsommar');
  await saveName.click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(3);
  const renamedTheme = page.locator('.admin-theme-row-summary').nth(1);
  await expect(renamedTheme).toContainText('Midsommar');
  expect(themes.find(theme => theme.id === addedThemeId).description).toBe('Sommarens favoriter');
  expect(themes.find(theme => theme.id === addedThemeId).color).toBe('#ab12cd');

  await renamedTheme.getByRole('button', { name: 'Redigera temat Midsommar' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.admin-theme-row').first().getByRole('button', { name: 'Ta bort temat Midsommar' }).click();
  await expect(page.locator('.admin-theme-row')).toHaveCount(2);

  await page.locator('.admin-theme-row').last().getByRole('button', { name: 'Hantera drinkar' }).click();
  await expect(page.locator('#theme-drinks-list')).toContainText('Fristående Sour');
  await expect(page.locator('#theme-drinks-panel .admin-theme-drinks-header')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stäng' })).toBeVisible();
  await page.locator('[data-admin-group="drinks"]').click();
  await page.locator('[data-admin-mode="add"]').click();
  await expect(page.locator('#f-theme option')).toHaveCount(2);
});
