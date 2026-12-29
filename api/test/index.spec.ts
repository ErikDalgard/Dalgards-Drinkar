import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

const sample = {
  date: "2026-01-02", theme: "Fredag", drink: "Whiskey Sour",
  url: "video.mp4", photo: "photo.jpeg", note: "En fredagsdrink",
  ingredients: "6 cl whiskey;3 cl citronjuice", steps: "Skaka med is;Sila upp",
  taste: "2/5,3/5,0/5,2/5,0/5", servings: 1,
};
function request(path: string, method = "GET", body?: unknown, key?: string) {
  const headers = new Headers();
  if (key !== undefined) headers.set("X-Admin-Key", key);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return SELF.fetch(`https://example.test${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function create(overrides = {}) {
  const response = await request("/drinks", "POST", { ...sample, ...overrides }, env.ADMIN_KEY);
  expect(response.status).toBe(201);
  return (await response.json<{ id: number }>()).id;
}
async function list() {
  const response = await request("/drinks");
  expect(response.status).toBe(200);
  const drinks = await response.json<Array<Omit<typeof sample, "servings"> & {
    servings: number | number[];
    id: number;
    themeId: number | null;
    categoryId: number | null;
    category_id: number | null;
    category: string;
    season_ids: number[];
    seasonIds: number[];
    seasons: string[];
  }>>();
  return drinks.map(({ themeId: _themeId, categoryId: _categoryId, category_id: _category_id, category: _category, season_ids: _season_ids, seasonIds: _seasonIds, seasons: _seasons, ...drink }) => drink);
}
beforeEach(async () => {
  // Test schema matches the columns currently used by the API.
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS themes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE, position INTEGER NOT NULL DEFAULT 0, color TEXT DEFAULT NULL, description TEXT DEFAULT NULL, icon_url TEXT DEFAULT NULL)`);
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS drinks (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, theme_id INTEGER REFERENCES themes(id) ON DELETE SET NULL, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, drink TEXT NOT NULL, video_url TEXT NOT NULL, photo_url TEXT, note TEXT, ingredients TEXT, steps TEXT, taste TEXT, servings INTEGER NOT NULL DEFAULT 1, deleted_at TEXT DEFAULT NULL)`);
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS season_banner (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT NOT NULL DEFAULT '', expires_at TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS seasons (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS drink_seasons (drink_id INTEGER NOT NULL REFERENCES drinks(id) ON DELETE CASCADE, season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE, PRIMARY KEY (drink_id, season_id))`);
});

describe("public API", () => {
  it("saves and serves the seasonal banner with expiry and validation", async () => {
    const empty = await request("/settings/season-banner");
    expect(await empty.json()).toBeNull();
    expect(empty.headers.get("Cache-Control")).toBe("public, max-age=60");
    expect((await request("/admin/settings/season-banner", "PUT", { text: "Hej" })).status).toBe(401);
    const saved = await request("/admin/settings/season-banner", "PUT", { text: "  Nästa säsong  ", expiresAt: null }, env.ADMIN_KEY);
    expect(await saved.json()).toEqual({ text: "Nästa säsong", expiresAt: null });
    expect(await (await request("/settings/season-banner")).json()).toEqual({ text: "Nästa säsong", expiresAt: null });
    expect((await request("/admin/settings/season-banner", "PUT", { text: "x".repeat(301) }, env.ADMIN_KEY)).status).toBe(400);
    expect((await request("/admin/settings/season-banner", "PUT", { text: "x".repeat(300) }, env.ADMIN_KEY)).status).toBe(200);
    expect((await request("/admin/settings/season-banner", "PUT", { text: "Hej", expiresAt: "not a date" }, env.ADMIN_KEY)).status).toBe(400);
    await request("/admin/settings/season-banner", "PUT", { text: "Utgången", expiresAt: "2000-01-01" }, env.ADMIN_KEY);
    expect(await (await request("/settings/season-banner")).json()).toBeNull();
  });
  it("returns an empty JSON list without authentication", async () => {
    const response = await request("/drinks");
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.json()).toEqual([]);
  });
  it("returns newest first with frontend field names and intact recipe separators", async () => {
    const oldId = await create({ date: "2025-01-01" });
    const newId = await create({ date: "2026-01-01" });
    expect(await list()).toEqual([{ ...sample, date: "2026-01-01", id: newId }, { ...sample, date: "2025-01-01", id: oldId }]);
  });
  it("defaults optional fields to empty strings", async () => {
    const response = await request("/drinks", "POST", { date: sample.date, drink: sample.drink, url: sample.url }, env.ADMIN_KEY);
    expect(response.status).toBe(201); await response.json();
    expect((await list())[0]).toMatchObject({ theme: "", photo: "", note: "", ingredients: "", steps: "", taste: "", servings: 1 });
  });
  it("returns 404 for unknown routes", async () => {
    const response = await request("/does-not-exist");
    expect(response.status).toBe(404); expect(await response.text()).toBe("Not found");
  });
  it("returns the theme id alongside its name for drink editing", async () => {
    const id = await create();
    const response = await request(`/drinks/${id}`);
    expect(await response.json()).toMatchObject({ theme: "Fredag", themeId: expect.any(Number) });
  });
  it("creates themes without drinks, renames them, and unassigns drinks when deleted", async () => {
    const created = await request("/themes", "POST", { name: " Helg " }, env.ADMIN_KEY);
    expect(created.status).toBe(201);
    const theme = await created.json<{ id: number; name: string }>();
    expect(theme.name).toBe("Helg");
    expect(await (await request("/themes")).json()).toEqual([
      { id: theme.id, name: "Helg", color: null, description: null, icon_url: null, drinkCount: 0 },
    ]);

    const drinkId = await create({ themeId: theme.id });
    const renamed = await request(`/themes/${theme.id}`, "PUT", { name: "Långhelg" }, env.ADMIN_KEY);
    expect(renamed.status).toBe(200);
    const updatedDrink = await (await request(`/drinks/${drinkId}`)).json<{ theme: string }>();
    expect(updatedDrink.theme).toBe("Långhelg");

    expect(await (await request("/themes")).json()).toEqual([
      { id: theme.id, name: "Långhelg", color: null, description: null, icon_url: null, drinkCount: 1 },
    ]);

    const deleted = await request(`/themes/${theme.id}`, "DELETE", undefined, env.ADMIN_KEY);
    expect(deleted.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ theme: "", themeId: null });
  });
  it("saves trimmed theme descriptions and returns them in the public catalog", async () => {
    const created = await request("/themes", "POST", { name: "Vinter" }, env.ADMIN_KEY);
    const theme = await created.json<{ id: number }>();
    const saved = await request(`/themes/${theme.id}`, "PUT", { description: "  Kryddiga vinterdrinkar  " }, env.ADMIN_KEY);
    expect(await saved.json()).toMatchObject({ description: "Kryddiga vinterdrinkar" });
    expect(await (await request("/themes")).json()).toMatchObject([
      { id: theme.id, description: "Kryddiga vinterdrinkar" },
    ]);
    const cleared = await request(`/themes/${theme.id}`, "PUT", { description: "   " }, env.ADMIN_KEY);
    expect(await cleared.json()).toMatchObject({ description: null });
  });
  it("creates, assigns, renames, and deletes categories safely", async () => {
    const unauthorized = await request("/categories", "POST", { name: "Jul" });
    expect(unauthorized.status).toBe(401);
    const response = await request("/categories", "POST", { name: " Jul " }, env.ADMIN_KEY);
    expect(response.status).toBe(201);
    const category = await response.json<{ id: number; name: string }>();
    const drinkId = await create({ category_id: category.id });
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ categoryId: category.id, category_id: category.id, category: "Jul" });
    expect(await (await request("/categories")).json()).toEqual([{ ...category, drinkCount: 1 }]);
    expect((await request("/drinks", "POST", { ...sample, drink: "No category" }, env.ADMIN_KEY)).status).toBe(201);
    expect(await (await request("/categories")).json()).toEqual([{ ...category, drinkCount: 1 }]);
    const renamed = await request(`/categories/${category.id}`, "PUT", { name: "Högtid" }, env.ADMIN_KEY);
    expect(renamed.status).toBe(200);
    const removed = await request(`/categories/${category.id}`, "DELETE", undefined, env.ADMIN_KEY);
    expect(removed.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ categoryId: null, category_id: null });
  });

  it("creates and edits drinks with multiple seasons, clears them, and filters by a season", async () => {
    const summer = await (await request("/categories", "POST", { name: "Sommar" }, env.ADMIN_KEY)).json<{ id: number }>();
    const newYear = await (await request("/categories", "POST", { name: "Nyår" }, env.ADMIN_KEY)).json<{ id: number }>();
    const drinkId = await create({ season_ids: [summer.id, newYear.id] });
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ season_ids: [summer.id, newYear.id], seasons: ["Sommar", "Nyår"] });
    expect(await (await request(`/drinks?season_id=${summer.id}`)).json()).toMatchObject([expect.objectContaining({ id: drinkId })]);
    expect(await (await request(`/drinks?season_id=${newYear.id}`)).json()).toMatchObject([expect.objectContaining({ id: drinkId })]);
    const edited = await request(`/drinks/${drinkId}`, "PUT", { ...sample, season_ids: [newYear.id] }, env.ADMIN_KEY);
    expect(edited.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ season_ids: [newYear.id], seasons: ["Nyår"] });
    const cleared = await request(`/drinks/${drinkId}`, "PUT", { ...sample, season_ids: [] }, env.ADMIN_KEY);
    expect(cleared.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({ season_ids: [], seasons: [] });
  });

  it("creates a theme with its color and selected drinks in one request", async () => {
    const firstDrinkId = await create({ drink: "First selected drink" });
    const secondDrinkId = await create({ drink: "Second selected drink" });
    const created = await request("/themes", "POST", {
      name: "New theme with drinks",
      color: "#Ab12Cd",
      drinkIds: [firstDrinkId, secondDrinkId],
    }, env.ADMIN_KEY);

    expect(created.status).toBe(201);
    const theme = await created.json<{ id: number; name: string; color: string }>();
    expect(theme).toMatchObject({ name: "New theme with drinks", color: "#ab12cd" });
    expect(await (await request("/themes")).json()).toContainEqual({
      ...theme,
      description: null,
      icon_url: null,
      drinkCount: 2,
    });
    for (const id of [firstDrinkId, secondDrinkId]) {
      expect(await (await request(`/drinks/${id}`)).json()).toMatchObject({
        theme: theme.name,
        themeId: theme.id,
      });
    }

    const invalid = await request("/themes", "POST", {
      name: "Invalid theme with drinks",
      drinkIds: [Number.MAX_SAFE_INTEGER],
    }, env.ADMIN_KEY);
    expect(invalid.status).toBe(400);
    expect(await (await request("/themes")).json()).not.toContainEqual(
      expect.objectContaining({ name: "Invalid theme with drinks" }),
    );
  });
  it("rejects unauthorized and duplicate theme changes", async () => {
    expect((await request("/themes", "POST", { name: "New" })).status).toBe(401);
    const created = await request("/themes", "POST", { name: "New" }, env.ADMIN_KEY);
    const theme = await created.json<{ id: number }>();
    expect((await request("/themes", "POST", { name: " new " }, env.ADMIN_KEY)).status).toBe(409);
    expect((await request(`/themes/${theme.id}`, "PUT", { name: " " }, env.ADMIN_KEY)).status).toBe(400);
  });
  it("saves, clears, and validates theme color overrides", async () => {
    const created = await request("/themes", "POST", { name: "Färg" }, env.ADMIN_KEY);
    const theme = await created.json<{ id: number }>();

    const saved = await request(`/themes/${theme.id}`, "PUT", { color: "#Ab12Cd" }, env.ADMIN_KEY);
    expect(await saved.json()).toMatchObject({ id: theme.id, name: "Färg", color: "#ab12cd" });
    expect(await (await request("/themes")).json()).toContainEqual(
      { id: theme.id, name: "Färg", color: "#ab12cd", description: null, icon_url: null, drinkCount: 0 },
    );

    expect((await request(`/themes/${theme.id}`, "PUT", { color: "red" }, env.ADMIN_KEY)).status).toBe(400);
    const reset = await request(`/themes/${theme.id}`, "PUT", { color: null }, env.ADMIN_KEY);
    expect(await reset.json()).toMatchObject({ id: theme.id, name: "Färg", color: null });
    expect((await request(`/themes/${theme.id}`, "PUT", { color: null })).status).toBe(401);
  });
  it("keeps themes in the order they were created", async () => {
    await request("/themes", "POST", { name: "Zebra" }, env.ADMIN_KEY);
    await request("/themes", "POST", { name: "Alfa" }, env.ADMIN_KEY);
    expect(await (await request("/themes")).json()).toEqual([
      { id: 1, name: "Zebra", color: null, description: null, icon_url: null, drinkCount: 0 },
      { id: 2, name: "Alfa", color: null, description: null, icon_url: null, drinkCount: 0 },
    ]);
  });
  it("moves a drink between themes without changing its other data", async () => {
    const drinkId = await create();
    const destination = await request("/themes", "POST", { name: "Lördag" }, env.ADMIN_KEY);
    const theme = await destination.json<{ id: number }>();
    const moved = await request(`/drinks/${drinkId}/theme`, "PUT", { themeId: theme.id }, env.ADMIN_KEY);
    expect(moved.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({
      ...sample,
      id: drinkId,
      theme: "Lördag",
      themeId: theme.id,
    });

    const removed = await request(`/drinks/${drinkId}/theme`, "PUT", { themeId: null }, env.ADMIN_KEY);
    expect(removed.status).toBe(200);
    expect(await (await request(`/drinks/${drinkId}`)).json()).toMatchObject({
      ...sample,
      id: drinkId,
      theme: "",
      themeId: null,
    });
  });
  it("allows CORS preflight without authentication", async () => {
    const response = await request("/drinks", "OPTIONS");
    expect(response.ok).toBe(true);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("X-Admin-Key");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("DELETE");
    await response.text();
  });
});
describe("admin authentication", () => {
  it("accepts the test admin key", async () => {
    const response = await request("/admin/verify", "POST", undefined, env.ADMIN_KEY);
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ success: true });
  });
  it.each([
    ["POST", "/admin/verify"], ["POST", "/drinks"], ["PUT", "/drinks/1"], ["DELETE", "/drinks/1"],
    ["GET", "/admin/drinks/trash"], ["POST", "/admin/drinks/1/restore"], ["DELETE", "/admin/drinks/1/permanent"],
    ["POST", "/upload"], ["POST", "/upload/start"], ["PUT", "/upload/part"], ["POST", "/upload/complete"], ["POST", "/upload/abort"],
  ])("rejects missing and incorrect keys for %s %s", async (method, path) => {
    const id = await create(); await env.MEDIA.put(sample.url, "original-video");
    for (const key of [undefined, "incorrect-key"]) {
      const response = await request(path, method, undefined, key);
      expect(response.status).toBe(401); expect(await response.json()).toEqual({ error: "Unauthorized" });
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    }
    expect(await list()).toEqual([{ ...sample, id }]);
    expect(await (await env.MEDIA.get(sample.url))!.text()).toBe("original-video");
  });
});
describe("drink lifecycle", () => {
  it("logs one structured field event for each drink change", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const id = await create();
    log.mockClear();

    const response = await request(`/drinks/${id}`, "PUT", {
      ...sample,
      theme: "Lördag",
      drink: "Updated Sour",
    }, env.ADMIN_KEY);

    expect(response.status).toBe(200);
    const fieldEvents = log.mock.calls
      .map(([value]) => typeof value === "string" ? JSON.parse(value) : null)
      .filter((event) => event?.event === "drink_field_updated");

    expect(fieldEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event: "drink_field_updated",
        drink_id: String(id),
        drink_name: "Updated Sour",
        field: "theme",
        from: "Fredag",
        to: "Lördag",
      }),
      expect.objectContaining({
        event: "drink_field_updated",
        drink_id: String(id),
        drink_name: "Updated Sour",
        field: "drink",
        from: "Whiskey Sour",
        to: "Updated Sour",
      }),
    ]));
    expect(fieldEvents).toHaveLength(2);
    expect(fieldEvents.map((event) => event.field)).not.toContain("taste");
    log.mockRestore();
  });
  it("creates, edits, soft-deletes, and restores a drink with its associated media", async () => {
    const id = await create();
    await env.MEDIA.put(sample.url, "video", {
      httpMetadata: { contentType: "video/mp4" },
      customMetadata: { source: "fixture" },
    });
    await env.MEDIA.put(sample.photo, "photo");
    await env.MEDIA.put("unrelated.mp4", "keep");
    const edited = { ...sample, drink: "Updated Sour", ingredients: "4 cl whiskey;2 cl citronjuice", steps: "Skaka;Sila;Servera" };
    const updated = await request(`/drinks/${id}`, "PUT", edited, env.ADMIN_KEY);
    expect(updated.status).toBe(200); expect(await updated.json()).toEqual({ success: true });
    expect(await list()).toEqual([{ ...edited, id }]);
    const deleted = await request(`/drinks/${id}`, "DELETE", undefined, env.ADMIN_KEY);
    expect(deleted.status).toBe(200); expect(await deleted.json()).toEqual({ success: true });
    expect(await list()).toEqual([]);
    expect(await env.MEDIA.head(sample.url)).toBeNull(); expect(await env.MEDIA.head(sample.photo)).toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.url}`)).not.toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.photo}`)).not.toBeNull();
    const trashedVideo = await env.MEDIA.get(`trash/${sample.url}`);
    expect(await trashedVideo!.text()).toBe("video");
    expect(trashedVideo!.httpMetadata?.contentType).toBe("video/mp4");
    expect(trashedVideo!.customMetadata).toEqual({ source: "fixture" });
    expect(await (await env.MEDIA.get(`trash/${sample.photo}`))!.text()).toBe("photo");
    const trash = await request("/admin/drinks/trash", "GET", undefined, env.ADMIN_KEY);
    expect(await trash.json()).toMatchObject([{
      id,
      url: `trash/${sample.url}`,
      photo: `trash/${sample.photo}`,
      deletedAt: expect.any(String),
      daysRemaining: expect.any(Number),
    }]);
    const restored = await request(`/admin/drinks/${id}/restore`, "POST", undefined, env.ADMIN_KEY);
    expect(restored.status).toBe(200);
    expect(await list()).toEqual([{ ...edited, id }]);
    expect(await env.MEDIA.head(sample.url)).not.toBeNull(); expect(await env.MEDIA.head(sample.photo)).not.toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.url}`)).toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.photo}`)).toBeNull();
    const restoredVideo = await env.MEDIA.get(sample.url);
    expect(await restoredVideo!.text()).toBe("video");
    expect(restoredVideo!.httpMetadata?.contentType).toBe("video/mp4");
    expect(restoredVideo!.customMetadata).toEqual({ source: "fixture" });
    expect(await (await env.MEDIA.get(sample.photo))!.text()).toBe("photo");
    expect(await env.MEDIA.head("unrelated.mp4")).not.toBeNull();
  });
  it("permanently deletes a soft-deleted drink and both possible media keys", async () => {
    const id = await create();
    await env.MEDIA.put(sample.url, "video");
    await env.MEDIA.put(sample.photo, "photo");
    await request(`/drinks/${id}`, "DELETE", undefined, env.ADMIN_KEY);
    await env.MEDIA.put(sample.url, "stale original");
    const deleted = await request(`/admin/drinks/${id}/permanent`, "DELETE", undefined, env.ADMIN_KEY);
    expect(deleted.status).toBe(200);
    expect(await env.DB.prepare("SELECT id FROM drinks WHERE id=?").bind(id).first()).toBeNull();
    expect(await env.MEDIA.head(sample.url)).toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.url}`)).toBeNull();
    expect(await env.MEDIA.head(`trash/${sample.photo}`)).toBeNull();
  });
  it("hides deleted drinks from public lookup and theme counts", async () => {
    const id = await create();
    await request(`/drinks/${id}`, "DELETE", undefined, env.ADMIN_KEY);
    expect((await request(`/drinks/${id}`)).status).toBe(404);
    expect(await list()).toEqual([]);
    expect(await (await request("/themes")).json()).toEqual([
      expect.objectContaining({ name: "Fredag", drinkCount: 0 }),
    ]);
  });
  it("permanently removes drinks older than 30 days during the scheduled cleanup", async () => {
    const expiredId = await create({ url: "expired.mp4", photo: "expired.jpeg" });
    const recentId = await create({ url: "recent.mp4", photo: "recent.jpeg" });
    await env.DB.prepare("UPDATE drinks SET deleted_at=datetime('now', '-31 days') WHERE id=?")
      .bind(expiredId).run();
    await env.DB.prepare("UPDATE drinks SET deleted_at=datetime('now', '-29 days') WHERE id=?")
      .bind(recentId).run();
    await env.MEDIA.put("expired.mp4", "stale video");
    await env.MEDIA.put("trash/expired.mp4", "trashed video");
    await env.MEDIA.put("trash/expired.jpeg", "trashed photo");
    await env.MEDIA.put("trash/recent.mp4", "recent video");

    await worker.scheduled(
      { scheduledTime: Date.now(), cron: "0 4 * * *", noRetry() {} },
      env,
      {} as ExecutionContext,
    );

    expect(await env.DB.prepare("SELECT id FROM drinks WHERE id=?").bind(expiredId).first()).toBeNull();
    expect(await env.DB.prepare("SELECT id FROM drinks WHERE id=?").bind(recentId).first()).not.toBeNull();
    expect(await env.MEDIA.head("expired.mp4")).toBeNull();
    expect(await env.MEDIA.head("trash/expired.mp4")).toBeNull();
    expect(await env.MEDIA.head("trash/expired.jpeg")).toBeNull();
    expect(await env.MEDIA.head("trash/recent.mp4")).not.toBeNull();
  });
  it("deletes a drink even if its media is already absent", async () => {
    const id = await create(); const response = await request(`/drinks/${id}`, "DELETE", undefined, env.ADMIN_KEY);
    expect(response.status).toBe(200); await response.json(); expect(await list()).toEqual([]);
  });
  it("persists the recipe's base servings and keeps them when an older client omits the field", async () => {
    const id = await create({ servings: 3 });
    expect(await list()).toEqual([{ ...sample, servings: 3, id }]);
    const { servings: _servings, ...legacyPayload } = sample;
    const updated = await request(`/drinks/${id}`, "PUT", { ...legacyPayload, drink: "Updated Sour" }, env.ADMIN_KEY);
    expect(updated.status).toBe(200);
    await updated.json();
    expect(await list()).toEqual([{ ...sample, drink: "Updated Sour", servings: 3, id }]);
  });
  it("persists separate servings for each drink variant", async () => {
    const variants = {
      drink: "Whiskey Sour & Vodka Sour",
      ingredients: "6 cl whiskey||4 cl vodka",
      steps: "Skaka||Rör",
      servings: [2, 4],
    };
    const id = await create(variants);
    const savedRecipe = { ...sample, ...variants };
    expect(await list()).toEqual([{ ...savedRecipe, id }]);
    const { servings: _servings, ...legacyPayload } = savedRecipe;
    const updated = await request(`/drinks/${id}`, "PUT", {
      ...legacyPayload,
      drink: "Updated Whiskey & Vodka Sour",
    }, env.ADMIN_KEY);
    expect(updated.status).toBe(200);
    await updated.json();
    expect(await list()).toEqual([{
      ...savedRecipe,
      drink: "Updated Whiskey & Vodka Sour",
      id,
    }]);
  });
  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "2", [], [1, 0], [1, 1.5]])("rejects invalid servings %j", async (servings) => {
    const response = await request("/drinks", "POST", { ...sample, servings }, env.ADMIN_KEY);
    expect(response.status).toBe(400);
    expect(await response.json()).toHaveProperty("error");
    expect(await list()).toEqual([]);
  });
  it("returns 404 for nonexistent drinks without removing other media", async () => {
    await env.MEDIA.put("keep.jpeg", "keep");
    const response = await request("/drinks/999", "DELETE", undefined, env.ADMIN_KEY);
    expect(response.status).toBe(404); expect(await response.json()).toEqual({ error: "Drink not found" });
    expect(await env.MEDIA.head("keep.jpeg")).not.toBeNull();
  });
});
describe("media uploads", () => {
  it("stores uploaded bytes without overwriting an existing filename", async () => {
    await env.MEDIA.put("20260102.jpeg", "original");
    const response = await SELF.fetch("https://example.test/upload?filename=photo.JPEG&date=2026-01-02", {
      method: "POST", headers: { "X-Admin-Key": env.ADMIN_KEY, "Content-Type": "image/jpeg" }, body: "new-photo",
    });
    expect(response.status).toBe(201); expect(await response.json()).toEqual({ url: "20260102_1.jpeg" });
    expect(await (await env.MEDIA.get("20260102_1.jpeg"))!.text()).toBe("new-photo");
    expect(await (await env.MEDIA.get("20260102.jpeg"))!.text()).toBe("original");
  });
  it.each(["/upload", "/upload/start", "/upload/complete", "/upload/abort"])("rejects missing parameters at %s", async (path) => {
    const response = await request(path, "POST", undefined, env.ADMIN_KEY);
    expect(response.status).toBe(400); expect(await response.json()).toHaveProperty("error");
  });
});

describe("archive analytics", () => {
  it("accepts archive page view events", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "page_view",
      page: "archive",
    });
    expect(response.status).toBe(200);
  });

  it("ignores Grafana Synthetic Monitoring events", async () => {
    const response = await SELF.fetch("https://example.test/analytics/event", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "GrafanaSyntheticMonitoring/1.0",
      },
      body: JSON.stringify({
        event: "page_view",
        page: "archive",
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, synthetic: true });
  });

  it("rejects unknown page view pages", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "page_view",
      page: "unknown",
    });
    expect(response.status).toBe(400);
  });

  it("accepts normalized filter events", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "archive_filters",
      theme: "Fredag",
      spirits: ["Gin", "Gin", "Rom"],
      tastes: ["sour", "sweet"],
      search: "citron",
      resultCount: 4,
      favoritesOnly: false,
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
  });

  it("rejects unknown event types", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "unknown",
    });
    expect(response.status).toBe(400);
  });

  it("accepts drink favorite events", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "drink_favorite_changed",
      action: "added",
      drinkId: "577",
      drinkName: "Testdrink",
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
  });

  it("rejects malformed favorite events", async () => {
    const response = await request("/analytics/event", "POST", {
      event: "drink_favorite_changed",
      action: "unknown",
      drinkId: "577",
      drinkName: "Testdrink",
    });
    expect(response.status).toBe(400);
  });

  it("rejects invalid JSON", async () => {
    const headers = new Headers({ "Content-Type": "application/json" });
    const response = await SELF.fetch("https://example.test/analytics/event", {
      method: "POST",
      headers,
      body: "{",
    });
    expect(response.status).toBe(400);
  });
});

describe("individual drink links", () => {
  it("loads a drink by id without authentication", async () => {
    const id = await create();
    const response = await request(`/drinks/${id}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ...sample, id, themeId: expect.any(Number) });
  });
  it("returns JSON 404 when the drink does not exist", async () => {
    const response = await request('/drinks/999');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Drink not found' });
  });
});
