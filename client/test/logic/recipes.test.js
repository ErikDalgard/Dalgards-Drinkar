import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { getSpiritRecommendations, renderRecipeGroups, renderSpiritLinks, renderTasteProfile, scaleIngredientQuantity } from '../../public/js/recipes.js';
import { setSpirits } from '../../public/js/spirits.js';

function withRecipe(callback) {
  const dom = new JSDOM('<div id="recipe-groups"></div>');
  globalThis.document = dom.window.document;
  try { callback(dom.window.document); }
  finally { delete globalThis.document; dom.window.close(); }
}
test('recipe headings become subsections rather than ingredients or numbered steps', () => withRecipe(document => {
  renderRecipeGroups('# Drinken;5 cl gin;# Bärsyrup;150 g bär;½ dl vatten', '# Bärsyrup;Koka;Låt svalna;# Drinken;Skaka;Sila', 'Testdrink');
  assert.deepEqual([...document.querySelectorAll('.recipe-shopping h4')].map(el => el.textContent), ['Drinken', 'Bärsyrup']);
  assert.deepEqual([...document.querySelectorAll('.recipe-method h4')].map(el => el.textContent), ['Bärsyrup', 'Drinken']);
  assert.deepEqual([...document.querySelectorAll('ul')].map(el => el.children.length), [1, 2]);
  assert.equal(document.querySelector('.recipe-ingredients li .ingredient-amount').textContent, '5 cl');
  assert.equal(document.querySelector('.recipe-ingredients li .ingredient-name').textContent, 'gin');
  // Each method section gets its own ordered list, restarting at 1.
  assert.deepEqual([...document.querySelectorAll('ol')].map(el => el.children.length), [2, 2]);
  assert.deepEqual([...document.querySelectorAll('ol li')].map(el => el.textContent), ['Koka', 'Låt svalna', 'Skaka', 'Sila']);
}));
test('plain recipes and legacy multiple recipes still render normally', () => withRecipe(document => {
  renderRecipeGroups('5 cl gin;citron||vodka', 'Skaka;Sila||Rör', 'Gin & Vodka');
  assert.equal(document.querySelectorAll('.recipe-subsection').length, 0);
  assert.deepEqual([...document.querySelectorAll('.recipe-group-label')].map(el => el.textContent), ['Gin', 'Vodka']);
  assert.equal(document.querySelectorAll('li').length, 6);
}));
test('scales leading ingredient quantities while preserving unmeasured text and recipe steps', () => withRecipe(document => {
  renderRecipeGroups(
    '5 cl gin;1½ dl syrup;1-2 cl lime;toppa med sodavatten',
    'Rör med 1 isbit;toppa med sodavatten',
    'Testdrink',
    '',
    1,
    4,
  );
  assert.deepEqual([...document.querySelectorAll('.recipe-ingredients li')].map(el => el.textContent), [
    '20 cl gin',
    '6 dl syrup',
    '4-8 cl lime',
    'toppa med sodavatten',
  ]);
  assert.deepEqual([...document.querySelectorAll('.ingredient-amount')].map(el => el.textContent), ['20 cl', '6 dl', '', '']);
  assert.deepEqual([...document.querySelectorAll('.ingredient-name')].map(el => el.textContent), ['gin', 'syrup', '4-8 cl lime', 'toppa med sodavatten']);
  assert.deepEqual([...document.querySelectorAll('.recipe-steps li')].map(el => el.textContent), [
    'Rör med 1 isbit',
    'toppa med sodavatten',
  ]);
}));
test('scales each drink group using its own portions counter value', () => withRecipe(document => {
  renderRecipeGroups(
    '6 cl gin||4 cl vodka',
    'Rör||Skaka',
    'Gin & Vodka',
    '',
    2,
    [6, 4],
  );
  assert.deepEqual([...document.querySelectorAll('.recipe-ingredients li')].map(el => el.textContent), [
    '18 cl gin',
    '8 cl vodka',
  ]);
}));
test('uses each drink variant’s own saved serving baseline', () => withRecipe(document => {
  renderRecipeGroups(
    '6 cl gin||4 cl vodka',
    'Rör||Skaka',
    'Gin & Vodka',
    '',
    [2, 4],
    [6, 8],
  );
  assert.deepEqual([...document.querySelectorAll('.recipe-ingredients li')].map(el => el.textContent), [
    '18 cl gin',
    '8 cl vodka',
  ]);
}));
test('supports decimal and fraction quantities and leaves quantities intact at the recipe baseline', () => {
  assert.equal(scaleIngredientQuantity('0,5 dl juice', 2), '1 dl juice');
  assert.equal(scaleIngredientQuantity('1/2 lime', 4), '2 lime');
  assert.equal(scaleIngredientQuantity('1 1/2 cl syrup', 2), '3 cl syrup');
  assert.equal(scaleIngredientQuantity('6 cl gin', 0.5), '3 cl gin');
  assert.equal(scaleIngredientQuantity('½ dl juice', 1), '½ dl juice');
  assert.equal(scaleIngredientQuantity('Toppas med soda', 4), 'Toppas med soda');
});
test('unnamed opening items remain visible and headings render as text', () => withRecipe(document => {
  renderRecipeGroups('citron;# <img src=x onerror=alert(1)>;vatten', '# Förberedelser', 'Test');
  assert.deepEqual([...document.querySelectorAll('ul li')].map(el => el.textContent), ['citron', 'vatten']);
  assert.equal(document.querySelector('h4').textContent, '<img src=x onerror=alert(1)>');
  assert.equal(document.querySelectorAll('img').length, 0);
  assert.equal(document.querySelectorAll('ol').length, 0);
}));

test('spirit recommendations rank by shared spirit similarity and exclude the current drink', () => {
  setSpirits([
    { name: 'Gin', synonyms: ['gin'] },
    { name: 'Vodka', synonyms: ['vodka'] },
    { name: 'Rum', synonyms: ['rum'] },
  ]);
  const current = { id: 1, drink: 'Current', ingredients: '4 cl gin;2 cl vodka' };
  const drinks = [
    { id: 1, drink: 'Current', ingredients: '4 cl gin;2 cl vodka' },
    { id: 2, drink: 'Gin drink', ingredients: '4 cl gin' },
    { id: 3, drink: 'Gin and vodka', ingredients: '4 cl gin;2 cl vodka' },
    { id: 4, drink: 'Vodka and rum', ingredients: '4 cl vodka;2 cl rum' },
    { id: 5, drink: 'No overlap', ingredients: '4 cl rum' },
  ];
  assert.deepEqual(getSpiritRecommendations(current, drinks).map(({ drink }) => drink), [
    'Gin and vodka',
    'Gin drink',
    'Vodka and rum',
  ]);
  assert.deepEqual(
    getSpiritRecommendations(current, drinks, { excludedIds: [1, 3, 2] }).map(({ id }) => id),
    [4],
  );
});

test('similar name keywords including Coffee and Kaffe rank spirit-equivalent drinks higher', () => {
  setSpirits([{ name: 'Gin', synonyms: ['gin'] }]);
  const current = { id: 1, drink: 'Gin Coffee', ingredients: '4 cl gin' };
  const drinks = [
    { id: 1, drink: 'Gin Coffee', ingredients: '4 cl gin' },
    { id: 2, drink: 'Gin Fizz', ingredients: '4 cl gin' },
    { id: 3, drink: 'Gin Kaffe', ingredients: '4 cl gin' },
  ];
  assert.deepEqual(getSpiritRecommendations(current, drinks).map(({ id }) => id), [3, 2]);
});

test('similar taste profiles improve recommendation ranking after spirit similarity', () => {
  setSpirits([{ name: 'Gin', synonyms: ['gin'] }]);
  const current = {
    id: 1,
    drink: 'Gin Coffee',
    ingredients: '4 cl gin',
    taste: '4/5,4/5,0/5,2/5,0/5||1/5,2/5,4/5,1/5,1/5',
  };
  const drinks = [
    { id: 1, drink: 'Gin Coffee', ingredients: '4 cl gin', taste: current.taste },
    { id: 2, drink: 'Gin Coffee', ingredients: '4 cl gin', taste: '0/5,0/5,5/5,0/5,5/5' },
    { id: 3, drink: 'Gin Fizz', ingredients: '4 cl gin', taste: '1/5,2/5,4/5,1/5,1/5' },
  ];
  assert.deepEqual(getSpiritRecommendations(current, drinks).map(({ id }) => id), [3, 2]);
});

test('recommendation cards show photos and open their drink', () => {
  const dom = new JSDOM('<div id="recipe-spirit-links"></div>');
  globalThis.document = dom.window.document;
  setSpirits([{ name: 'Gin', synonyms: ['gin'] }]);
  const current = { id: 1, drink: 'Current', ingredients: '4 cl gin' };
  const recommendation = { id: 2, drink: 'Gin drink', ingredients: '3 cl gin', photo: 'gin.jpg' };
  let openedDrink = null;
  let excludedIds = null;
  try {
    renderSpiritLinks(
      current,
      [current, recommendation],
      () => {},
      (drink, exclusions) => {
        openedDrink = drink;
        excludedIds = exclusions;
      },
      (photo) => `https://example.test/${photo}`,
    );
    const card = document.querySelector('.recipe-recommendation');
    const openButton = card.querySelector('.card-open');
    assert.equal(card.querySelector('img').src, 'https://example.test/gin.jpg');
    assert.equal(openButton.getAttribute('aria-label'), 'Visa Gin drink');
    openButton.click();
    assert.equal(openedDrink, recommendation);
    assert.deepEqual(excludedIds, ['1', '2']);
  } finally {
    delete globalThis.document;
    dom.window.close();
  }
});

test('multiple taste profiles render after their matching drink', () => {
  const dom = new JSDOM(`
    <div id="recipe-groups"></div>
    <div id="modal-drink" style="display:none">Gin Sour & Vodka Sour</div>
    <div id="taste-profile">
      <div id="taste-rows"></div>
    </div>
  `);
  globalThis.document = dom.window.document;
  try {
    renderRecipeGroups(
      '4 cl gin;citron||4 cl vodka;citron',
      'Skaka;Sila||Skaka;Sila',
      'Gin Sour & Vodka Sour',
      '3/5,4/5,0/5,4/5,0/5||4/5,2/5,0/5,3/5,0/5',
    );
    assert.deepEqual([...document.querySelectorAll('.recipe-group-label')].map(el => el.textContent), ['Gin Sour', 'Vodka Sour']);
    assert.equal(document.querySelectorAll('.recipe-taste-profile').length, 2);
  } finally {
    delete globalThis.document;
    dom.window.close();
  }
});
