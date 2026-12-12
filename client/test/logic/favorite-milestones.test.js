import assert from "node:assert/strict";
import { test } from "node:test";
import { getFavoriteBaseSpirit, claimFavoriteMilestone } from "../../public/js/favorite-milestones.js";
import { toggleFavorite, subscribeFavoriteMilestones, getFavoriteIds } from "../../public/js/favorites.js";
import { setSpirits } from "../../public/js/spirits.js";
import { JSDOM } from "jsdom";
import { createFavoriteMilestones } from "../../public/js/favorite-milestones.js";

test("milestone events fire only when adding at 5, 10, and 20 favorites", () => {
    const observed = [];
    const unsubscribe = subscribeFavoriteMilestones((count) => observed.push(count));
    for (let i = 0; i < 21; i++) toggleFavorite(`milestone-test-${i}`);
    toggleFavorite("milestone-test-20"); // removing from 21
    toggleFavorite("milestone-test-20"); // adding back to 21
    unsubscribe();
    assert.deepEqual(observed, [5, 10, 20]);
});

test("claimed milestones persist as a one-time crossing", () => {
    const reached = new Set();
    assert.equal(claimFavoriteMilestone(reached, 5), true);
    const persisted = JSON.parse(JSON.stringify([...reached]));
    assert.equal(claimFavoriteMilestone(new Set(persisted), 5), false);
    assert.equal(claimFavoriteMilestone(reached, 6), false);
    assert.equal(claimFavoriteMilestone(reached, 10), true);
    assert.equal(claimFavoriteMilestone(reached, 20), true);
});

test("favorite base spirit counts matching saved drinks", () => {
    setSpirits([
        { name: "Gin", synonyms: ["gin"] },
        { name: "Vodka", synonyms: ["vodka"] },
    ]);
    const videos = [
        { id: 1, ingredients: "2 cl gin" },
        { id: 2, ingredients: "gin; vodka" },
        { id: 3, ingredients: "vodka" },
    ];
    assert.deepEqual(getFavoriteBaseSpirit(videos, [1, 2, 3]), { spirit: "Gin", count: 2 });
    assert.equal(getFavoriteBaseSpirit(videos, [1, 3]), null);
});

test("show favorites CTA activates favorites filter and dismisses overlay", () => {
    getFavoriteIds().forEach((id) => toggleFavorite(id));
    const dom = new JSDOM('<body><div id="grid"></div></body>', { url: "https://example.test" });
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    globalThis.localStorage = dom.window.localStorage;
    const state = { favoritesOnly: false };
    const filters = {
        getState: () => state,
        setState: (next) => Object.assign(state, next),
    };
    const cleanup = createFavoriteMilestones({ videos: [], filters });
    for (let i = 0; i < 5; i++) toggleFavorite(`cta-test-${i}`);
    const overlay = document.querySelector(".milestone-backdrop");
    assert.ok(overlay);
    overlay.querySelector(".milestone-primary").click();
    assert.equal(state.favoritesOnly, true);
    assert.equal(document.querySelector(".milestone-backdrop"), null);
    cleanup();
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
});
