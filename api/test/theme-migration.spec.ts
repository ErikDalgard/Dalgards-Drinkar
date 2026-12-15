import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import migration from "../migrations/0003_theme_catalog.sql?raw";
import orderMigration from "../migrations/0004_theme_order.sql?raw";
import colorMigration from "../migrations/0006_theme_colors.sql?raw";
import categoryMigration from "../migrations/0009_category_catalog.sql?raw";
import descriptionMigration from "../migrations/0010_theme_descriptions.sql?raw";

beforeEach(async () => {
  await env.DB.exec("DROP TABLE IF EXISTS drinks; DROP TABLE IF EXISTS themes");
  await env.DB.prepare("CREATE TABLE drinks (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, theme TEXT, drink TEXT NOT NULL, video_url TEXT NOT NULL, photo_url TEXT, note TEXT, ingredients TEXT, steps TEXT, taste TEXT, servings INTEGER NOT NULL DEFAULT 1)").run();
  const insertDrink = env.DB.prepare(
    "INSERT INTO drinks (date, theme, drink, video_url) VALUES (?, ?, ?, ?)"
  );
  await env.DB.batch([
    insertDrink.bind("2025-01-01", " Friday ", "A", "a.mp4"),
    insertDrink.bind("2025-01-02", "Friday", "B", "b.mp4"),
    insertDrink.bind("2025-01-03", "", "C", "c.mp4"),
    insertDrink.bind("2025-03-01", "Summer", "D", "d.mp4"),
  ]);
  for (const sql of [migration, orderMigration, colorMigration, descriptionMigration]
    .flatMap((source) => source.split(";"))
    .map((statement) => statement.trim())
    .filter(Boolean)) {
    await env.DB.prepare(sql).run();
  }
});

describe("theme catalog migration", () => {
  it("adds empty categories and a nullable category reference to existing drinks", async () => {
    for (const statement of categoryMigration.split(";").map((part) => part.trim()).filter(Boolean)) await env.DB.prepare(statement).run();
    const categories = await env.DB.prepare("SELECT id, name, created_at FROM categories").all();
    expect(categories.results).toEqual([]);
    const columns = await env.DB.prepare("PRAGMA table_info(drinks)").all();
    expect(columns.results.find((column) => column.name === "category_id")?.notnull).toBe(0);
    const inserted = await env.DB.prepare("INSERT INTO categories(name) VALUES (?)").bind("Jul").run();
    await env.DB.prepare("UPDATE drinks SET category_id=? WHERE drink=?").bind(inserted.meta.last_row_id, "A").run();
    expect((await env.DB.prepare("SELECT category_id FROM drinks WHERE drink=?").bind("A").first())?.category_id).toBe(inserted.meta.last_row_id);
    await env.DB.prepare("DELETE FROM categories WHERE id=?").bind(inserted.meta.last_row_id).run();
    expect((await env.DB.prepare("SELECT category_id FROM drinks WHERE drink=?").bind("A").first())?.category_id).toBeNull();
  });

  it("moves existing drink themes into the catalog and replaces text with a foreign key", async () => {
    const themes = await env.DB.prepare("SELECT id, name, position FROM themes ORDER BY position").all();
    expect(themes.results).toHaveLength(2);
    expect(themes.results.map((theme) => theme.name)).toEqual(["Summer", "Friday"]);
    expect(themes.results.map((theme) => theme.position)).toEqual([0, 1]);

    const drinks = await env.DB.prepare("SELECT drink, theme_id FROM drinks ORDER BY id").all();
    expect(drinks.results[0].theme_id).toBe(themes.results[1].id);
    expect(drinks.results[1].theme_id).toBe(themes.results[1].id);
    expect(drinks.results[2].theme_id).toBeNull();
    expect(drinks.results[3].theme_id).toBe(themes.results[0].id);

    const columns = await env.DB.prepare("PRAGMA table_info(drinks)").all();
    expect(columns.results.map((column) => column.name)).not.toContain("theme");
    expect(columns.results.map((column) => column.name)).toContain("theme_id");
  });
  it("adds a nullable color override without changing existing themes", async () => {
    const themes = await env.DB.prepare("SELECT name, color FROM themes ORDER BY position").all();
    expect(themes.results).toEqual([
      { name: "Summer", color: null },
      { name: "Friday", color: null },
    ]);
  });
});
