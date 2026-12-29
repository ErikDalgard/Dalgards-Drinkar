export default {
  async fetch(request: Request, env: any) {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Kontrollerar att requesten har rätt hemlig nyckel i headern.
    // Skriv-routes och privata adminvyer kräver adminnyckel.
    function isAuthorized(req: Request): boolean {
      const providedKey = req.headers.get("X-Admin-Key");
      return providedKey === env.ADMIN_KEY;
    }

    function broadDevice(request: Request): string {
      if (request.headers.get("Sec-CH-UA-Mobile") === "?1") return "mobile";
      const platform = (request.headers.get("Sec-CH-UA-Platform") || "").toLowerCase();
      const ua = (request.headers.get("User-Agent") || "").toLowerCase();
      if (platform.includes("android") || platform.includes("ios") || /android|iphone|ipad|mobile/.test(ua)) {
        return "mobile";
      }
      if (/tablet|ipad/.test(ua)) return "tablet";
      return "desktop";
    }

    function browserName(request: Request): string {
      const ua = request.headers.get("User-Agent") || "";
      if (/edg\//i.test(ua)) return "Edge";
      if (/chrome|chromium/i.test(ua) && !/edg\//i.test(ua)) return "Chrome";
      if (/firefox/i.test(ua)) return "Firefox";
      if (/safari/i.test(ua) && !/chrome|chromium/i.test(ua)) return "Safari";
      return "Other";
    }

    // Seasonal hero notice
    if (url.pathname === "/settings/season-banner" && request.method === "GET") {
      const row = await env.DB.prepare("SELECT text, expires_at FROM season_banner WHERE id=1").first();
      const active = row && row.text && (!row.expires_at || !Number.isNaN(Date.parse(row.expires_at)) && Date.parse(row.expires_at) >= Date.now());
      return Response.json(active ? { text: row.text, expiresAt: row.expires_at ?? null } : null, {
        headers: { ...corsHeaders, "Cache-Control": "public, max-age=60" },
      });
    }
    if (url.pathname === "/admin/settings/season-banner" && request.method === "PUT") {
      if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: unknown;
      try { body = await request.json(); } catch { return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders }); }
      const payload = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
      if (!payload || typeof payload.text !== "string") return Response.json({ error: "Texten måste vara en sträng." }, { status: 400, headers: corsHeaders });
      const text = payload.text.trim();
      if (text.length > 300) return Response.json({ error: "Texten får vara högst 300 tecken." }, { status: 400, headers: corsHeaders });
      const rawExpiry = payload.expiresAt;
      const expiryText = typeof rawExpiry === "string" ? rawExpiry.trim() : rawExpiry;
      if (expiryText !== undefined && expiryText !== null && expiryText !== "" && (typeof expiryText !== "string" || Number.isNaN(Date.parse(expiryText)))) {
        return Response.json({ error: "Slutdatumet måste vara ett giltigt datum." }, { status: 400, headers: corsHeaders });
      }
      const expiresAt = typeof expiryText === "string" && expiryText ? expiryText : null;
      await env.DB.prepare(`INSERT INTO season_banner (id, text, expires_at) VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET text=excluded.text, expires_at=excluded.expires_at, updated_at=CURRENT_TIMESTAMP`).bind(text, expiresAt).run();
      return Response.json({ text, expiresAt }, { headers: corsHeaders });
    }

    // Admin
    if (url.pathname === "/admin/verify" && request.method === "POST") {
      if (!isAuthorized(request)) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Recently deleted drinks
    if (url.pathname === "/admin/drinks/trash" && request.method === "GET") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }
      const { results } = await env.DB.prepare(
        `SELECT drinks.*, themes.name AS theme_name,
          (SELECT GROUP_CONCAT(ds.season_id) FROM drink_seasons ds WHERE ds.drink_id=drinks.id) AS season_ids_csv,
          (SELECT GROUP_CONCAT(s.name, '|||') FROM drink_seasons ds JOIN seasons s ON s.id=ds.season_id WHERE ds.drink_id=drinks.id) AS season_names_csv
         FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
         WHERE drinks.deleted_at IS NOT NULL
         ORDER BY drinks.deleted_at DESC`
      ).all();
      return Response.json(results.map((row: any) => ({
        ...rowToDrink({
          ...row,
          video_url: trashMediaKey(row.video_url),
          photo_url: trashMediaKey(row.photo_url),
        }),
        deletedAt: row.deleted_at,
        daysRemaining: daysRemaining(row.deleted_at),
      })), { headers: corsHeaders });
    }

    const restoreMatch = url.pathname.match(/^\/(?:admin\/)?drinks\/(\d+)\/restore$/);
    if (restoreMatch && request.method === "POST") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }
      const id = restoreMatch[1];
      const drink = await env.DB.prepare(
        "SELECT photo_url, video_url FROM drinks WHERE id=? AND deleted_at IS NOT NULL"
      ).bind(id).first();
      if (!drink) {
        return Response.json({ error: "Drink not found" }, { status: 404, headers: corsHeaders });
      }
      await restoreMedia(env.MEDIA, drink.photo_url);
      await restoreMedia(env.MEDIA, drink.video_url);
      await env.DB.prepare("UPDATE drinks SET deleted_at=NULL WHERE id=?").bind(id).run();
      return Response.json({ success: true }, { headers: corsHeaders });
    }

    const permanentDeleteMatch = url.pathname.match(/^\/(?:admin\/)?drinks\/(\d+)\/permanent$/);
    if (permanentDeleteMatch && request.method === "DELETE") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }
      const id = permanentDeleteMatch[1];
      const drink = await env.DB.prepare(
        "SELECT photo_url, video_url FROM drinks WHERE id=? AND deleted_at IS NOT NULL"
      ).bind(id).first();
      if (!drink) {
        return Response.json({ error: "Drink not found" }, { status: 404, headers: corsHeaders });
      }
      await deleteDrinkMedia(env.MEDIA, drink.photo_url);
      await deleteDrinkMedia(env.MEDIA, drink.video_url);
      await env.DB.prepare("DELETE FROM drinks WHERE id=?").bind(id).run();
      return Response.json({ success: true }, { headers: corsHeaders });
    }

    // Categories
    if (url.pathname === "/categories" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT seasons.id, seasons.name, COUNT(drink_seasons.drink_id) AS drink_count
         FROM seasons LEFT JOIN drink_seasons ON drink_seasons.season_id=seasons.id
         LEFT JOIN drinks ON drinks.id=drink_seasons.drink_id AND drinks.deleted_at IS NULL
         GROUP BY seasons.id ORDER BY seasons.name COLLATE NOCASE`
      ).all();
      return Response.json(results.map((row: any) => ({ id: row.id, name: row.name, drinkCount: row.drink_count })), { headers: corsHeaders });
    }
    if (url.pathname === "/categories" && request.method === "POST") {
      if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: any;
      try { body = await request.json(); } catch { return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders }); }
      const name = normalizeThemeName(body?.name);
      if (!name) return Response.json({ error: "Kategorinamn måste vara 1–80 tecken." }, { status: 400, headers: corsHeaders });
      if (await env.DB.prepare("SELECT id FROM seasons WHERE name=?").bind(name).first()) return Response.json({ error: "Kategorin finns redan." }, { status: 409, headers: corsHeaders });
      const created = await env.DB.prepare("INSERT INTO seasons(name) VALUES (?)").bind(name).run();
      return Response.json({ id: created.meta.last_row_id, name }, { status: 201, headers: corsHeaders });
    }
    const categoryMatch = url.pathname.match(/^\/categories\/(\d+)$/);
    if (categoryMatch && request.method === "PUT") {
      if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: any;
      try { body = await request.json(); } catch { return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders }); }
      const name = normalizeThemeName(body?.name);
      if (!name) return Response.json({ error: "Kategorinamn måste vara 1–80 tecken." }, { status: 400, headers: corsHeaders });
      const current = await env.DB.prepare("SELECT id FROM seasons WHERE id=?").bind(categoryMatch[1]).first();
      if (!current) return Response.json({ error: "Kategorin hittades inte." }, { status: 404, headers: corsHeaders });
      if (await env.DB.prepare("SELECT id FROM seasons WHERE name=? AND id<>?").bind(name, categoryMatch[1]).first()) return Response.json({ error: "Kategorin finns redan." }, { status: 409, headers: corsHeaders });
      await env.DB.prepare("UPDATE seasons SET name=? WHERE id=?").bind(name, categoryMatch[1]).run();
      return Response.json({ id: Number(categoryMatch[1]), name }, { headers: corsHeaders });
    }
    if (categoryMatch && request.method === "DELETE") {
      if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const existing = await env.DB.prepare("SELECT id FROM seasons WHERE id=?").bind(categoryMatch[1]).first();
      if (!existing) return Response.json({ error: "Kategorin hittades inte." }, { status: 404, headers: corsHeaders });
      await env.DB.batch([
        env.DB.prepare("DELETE FROM drink_seasons WHERE season_id=?").bind(categoryMatch[1]),
        env.DB.prepare("DELETE FROM seasons WHERE id=?").bind(categoryMatch[1]),
      ]);
      return Response.json({ success: true }, { headers: corsHeaders });
    }
    if (url.pathname === "/categories" || categoryMatch) return new Response("Method not allowed", { status: 405, headers: { ...corsHeaders, Allow: "GET, POST, PUT, DELETE, OPTIONS" } });

    // Themes
    // GET /themes — hämta temakatalogen, även teman utan drinkar
    if (url.pathname === "/themes" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT themes.id, themes.name, themes.color, themes.description, themes.icon_url, COUNT(drinks.id) AS drink_count
         FROM themes LEFT JOIN drinks ON drinks.theme_id = themes.id AND drinks.deleted_at IS NULL
         GROUP BY themes.id ORDER BY themes.position`
      ).all();
      return Response.json(results.map((row: any) => ({
        id: row.id,
        name: row.name,
        color: row.color,
        description: row.description,
        icon_url: row.icon_url,
        drinkCount: row.drink_count,
      })), { headers: corsHeaders });
    }

    // POST /themes — skapa ett tema utan att kräva en kopplad drink
    if (url.pathname === "/themes" && request.method === "POST") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders });
      }
      const payload = body && typeof body === "object" && !Array.isArray(body)
        ? body as Record<string, unknown>
        : null;
      const name = normalizeThemeName(payload?.name);
      if (!name) {
        return Response.json({ error: "Temanamn måste vara 1–80 tecken." }, { status: 400, headers: corsHeaders });
      }
      const color = payload?.color ?? null;
      if (color !== null &&
          (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color))) {
        return Response.json({ error: "Temafärgen måste vara en sexsiffrig hexkod eller null." }, {
          status: 400,
          headers: corsHeaders,
        });
      }
      const normalizedColor = typeof color === "string" ? color.toLowerCase() : null;
      const rawDrinkIds = payload && Object.hasOwn(payload, "drinkIds") ? payload.drinkIds : [];
      if (!Array.isArray(rawDrinkIds) ||
          !rawDrinkIds.every((id: unknown) => typeof id === "number" && Number.isSafeInteger(id) && id > 0)) {
        return Response.json({ error: "Välj giltiga drinkar till temat." }, { status: 400, headers: corsHeaders });
      }
      const drinkIds = rawDrinkIds as number[];
      if (new Set(drinkIds).size !== drinkIds.length) {
        return Response.json({ error: "En drink kan bara väljas en gång." }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.DB.prepare("SELECT id FROM themes WHERE name=?").bind(name).first();
      if (existing) {
        return Response.json({ error: "Det temat finns redan." }, { status: 409, headers: corsHeaders });
      }

      for (let offset = 0; offset < drinkIds.length; offset += 100) {
        const ids = drinkIds.slice(offset, offset + 100);
        const placeholders = ids.map(() => "?").join(",");
        const { results } = await env.DB.prepare(
          `SELECT id FROM drinks WHERE deleted_at IS NULL AND id IN (${placeholders})`
        ).bind(...ids).all();
        if (results.length !== ids.length) {
          return Response.json({ error: "En eller flera valda drinkar hittades inte." }, {
            status: 400,
            headers: corsHeaders,
          });
        }
      }

      const statements = [
        env.DB.prepare(
          "INSERT INTO themes (name, position, color) SELECT ?, COALESCE(MAX(position), -1) + 1, ? FROM themes"
        ).bind(name, normalizedColor),
      ];
      for (let offset = 0; offset < drinkIds.length; offset += 100) {
        const ids = drinkIds.slice(offset, offset + 100);
        const placeholders = ids.map(() => "?").join(",");
        statements.push(env.DB.prepare(
          `UPDATE drinks SET theme_id=(SELECT id FROM themes WHERE name=?) WHERE deleted_at IS NULL AND id IN (${placeholders})`
        ).bind(name, ...ids));
      }
      const results = await env.DB.batch(statements);
      return Response.json({ id: results[0].meta.last_row_id, name, color: normalizedColor }, {
        status: 201,
        headers: corsHeaders,
      });
    }

    const themeMatch = url.pathname.match(/^\/themes\/(\d+)$/);
    if (themeMatch && request.method === "PUT") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders });
      }
      const payload = body as Record<string, unknown> | null;
      const hasName = payload !== null && Object.hasOwn(payload, "name");
      const hasColor = payload !== null && Object.hasOwn(payload, "color");
      const hasDescription = payload !== null && Object.hasOwn(payload, "description");
      const hasIconUrl = payload !== null && Object.hasOwn(payload, "icon_url");
      if (!hasName && !hasColor && !hasDescription && !hasIconUrl) {
        return Response.json({ error: "Ange ett temanamn, en färg eller en beskrivning." }, { status: 400, headers: corsHeaders });
      }

      const name = hasName ? normalizeThemeName(payload?.name) : null;
      if (hasName && !name) {
        return Response.json({ error: "Temanamn måste vara 1–80 tecken." }, { status: 400, headers: corsHeaders });
      }
      const color = hasColor ? payload?.color : undefined;
      const description = hasDescription
        ? (typeof payload?.description === "string" ? payload.description.trim() || null : payload?.description)
        : undefined;
      if (hasDescription && description !== null && (typeof description !== "string" || description.length > 500)) {
        return Response.json({ error: "Beskrivningen måste vara högst 500 tecken eller tom." }, { status: 400, headers: corsHeaders });
      }
      const iconUrl = hasIconUrl ? (payload?.icon_url === null ? null : payload?.icon_url) : undefined;
      if (hasIconUrl && iconUrl !== null &&
          (typeof iconUrl !== "string" || !/^themes\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|png|jpg)(?:\?v=\d+)?$/.test(iconUrl))) {
        return Response.json({ error: "Ogiltig emblemfil." }, { status: 400, headers: corsHeaders });
      }
      if (hasColor && color !== null &&
          (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color))) {
        return Response.json({ error: "Temafärgen måste vara en sexsiffrig hexkod eller null." }, {
          status: 400,
          headers: corsHeaders,
        });
      }

      const current = await env.DB.prepare("SELECT id, icon_url FROM themes WHERE id=?").bind(themeMatch[1]).first();
      if (!current) {
        return Response.json({ error: "Temat hittades inte." }, { status: 404, headers: corsHeaders });
      }
      if (name) {
        const duplicate = await env.DB.prepare("SELECT id FROM themes WHERE name=? AND id<>?")
          .bind(name, themeMatch[1]).first();
        if (duplicate) {
          return Response.json({ error: "Det temat finns redan." }, { status: 409, headers: corsHeaders });
        }
      }

      const assignments: string[] = [];
      const values: unknown[] = [];
      if (name) { assignments.push("name=?"); values.push(name); }
      if (hasColor) { assignments.push("color=?"); values.push(typeof color === "string" ? color.toLowerCase() : null); }
      if (hasDescription) { assignments.push("description=?"); values.push(description); }
      if (hasIconUrl) { assignments.push("icon_url=?"); values.push(iconUrl); }
      if (assignments.length) {
        await env.DB.prepare(`UPDATE themes SET ${assignments.join(", ")} WHERE id=?`).bind(...values, themeMatch[1]).run();
      }
      const previousIconKey = typeof current.icon_url === "string" ? current.icon_url.split("?")[0] : null;
      const nextIconKey = typeof iconUrl === "string" ? iconUrl.split("?")[0] : null;
      if (hasIconUrl && previousIconKey && previousIconKey !== nextIconKey) {
        try { await env.MEDIA.delete(previousIconKey); } catch (error) { console.warn("Failed to clean up previous theme icon", error); }
      }
      const updated = await env.DB.prepare("SELECT id, name, color, description, icon_url FROM themes WHERE id=?")
        .bind(themeMatch[1]).first();
      return Response.json(updated, { headers: corsHeaders });
    }

    if (themeMatch && request.method === "DELETE") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }
      const existing = await env.DB.prepare("SELECT id, icon_url FROM themes WHERE id=?").bind(themeMatch[1]).first();
      if (!existing) {
        return Response.json({ error: "Temat hittades inte." }, { status: 404, headers: corsHeaders });
      }
      await env.DB.batch([
        env.DB.prepare("UPDATE drinks SET theme_id=NULL WHERE theme_id=?").bind(themeMatch[1]),
        env.DB.prepare("DELETE FROM themes WHERE id=?").bind(themeMatch[1]),
      ]);
      if (existing.icon_url) {
        try { await env.MEDIA.delete(String(existing.icon_url).split("?")[0]); } catch (error) { console.warn("Failed to clean up deleted theme icon", error); }
      }
      return Response.json({ success: true }, { headers: corsHeaders });
    }

    if (url.pathname === "/themes" || themeMatch) {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...corsHeaders, Allow: "GET, POST, PUT, DELETE, OPTIONS" },
      });
    }

    const drinkThemeMatch = url.pathname.match(/^\/drinks\/(\d+)\/theme$/);
    if (drinkThemeMatch && request.method === "PUT") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders });
      }
      if (!body || typeof body !== "object" || !Object.hasOwn(body, "themeId")) {
        return Response.json({ error: "Välj ett giltigt tema." }, { status: 400, headers: corsHeaders });
      }

      const themeId = (body as Record<string, unknown>).themeId;
      if (themeId !== null &&
          (typeof themeId !== "number" || !Number.isSafeInteger(themeId) || themeId < 1)) {
        return Response.json({ error: "Välj ett giltigt tema." }, { status: 400, headers: corsHeaders });
      }
      if (themeId !== null) {
        const theme = await env.DB.prepare("SELECT id FROM themes WHERE id=?").bind(themeId).first();
        if (!theme) {
          return Response.json({ error: "Temat hittades inte." }, { status: 404, headers: corsHeaders });
        }
      }

      const drink = await env.DB.prepare(
        `SELECT drinks.id, drinks.drink, drinks.theme_id, themes.name AS theme_name
         FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
         WHERE drinks.id=? AND drinks.deleted_at IS NULL`
      ).bind(drinkThemeMatch[1]).first();
      if (!drink) {
        return Response.json({ error: "Drink not found" }, { status: 404, headers: corsHeaders });
      }
      await env.DB.prepare("UPDATE drinks SET theme_id=? WHERE id=? AND deleted_at IS NULL")
        .bind(themeId, drinkThemeMatch[1]).run();
      const newTheme = themeId === null
        ? null
        : await env.DB.prepare("SELECT name FROM themes WHERE id=?").bind(themeId).first();
      console.log(JSON.stringify({
        event: "drink_theme_changed",
        drink_id: String(drink.id),
        drink_name: drink.drink,
        from: drink.theme_name || null,
        to: newTheme?.name || null,
      }));
      return Response.json({ success: true }, { headers: corsHeaders });
    }

    // SPIRITS ----------------------------------------------
    // GET /spirits — hämta spritsorter och sökord, publik
    if (url.pathname === "/spirits" && request.method === "GET") {
      const [{ results: spiritsRows}, {results: synonymRows}] = await env.DB.batch([
        env.DB.prepare("SELECT id, name FROM spirits ORDER BY position ASC"),
        env.DB.prepare("SELECT spirit_id, name FROM spirit_synonyms ORDER BY id ASC")
      ])

      const synonymsBySpiritId = new Map<number, string[]>(); 
      for (const row of synonymRows as {spirit_id:number; name:string}[]) {
        const list = synonymsBySpiritId.get(row.spirit_id) ?? [];
        list.push(row.name);
        synonymsBySpiritId.set(row.spirit_id, list);
      }
      const spirits = (spiritsRows as {id: number; name: string}[]).map((row)=>({
        name: row.name,
        synonyms: synonymsBySpiritId.get(row.id) ?? [],
      }));
      return Response.json(spirits, { headers: corsHeaders });
    }

    // PUT /spirits — spara hela listan, KRÄVER nyckel
    if (url.pathname === "/spirits" && request.method === "PUT") {
      if (!isAuthorized(request)) {
        return Response.json({ error: "Unauthorized" }, {
          status: 401,
          headers: corsHeaders,
        });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Ogiltig JSON" }, {
          status: 400,
          headers: corsHeaders,
        });
      }

      const catalog = validateSpirits(body);
      if (!catalog) {
        return Response.json({
          error: "Ange unika spritsorter (max 50), namn (max 80 tecken) och minst ett sökord per sort (max 100 sökord à 100 tecken).",
        }, { status: 400, headers: corsHeaders });
      }

      // Alla ändringar görs tillsammans. Vid fel behålls den gamla listan.
      const deleteRemovedStmt = catalog.length === 0
      ? env.DB.prepare("DELETE FROM spirits")
      : env.DB.prepare(`DELETE FROM spirits WHERE name NOT IN (${catalog.map(() => "?").join(",")})`).bind(...catalog.map((item) => item.name));

      // Upsert the spirits
      const upsertSpiritStmts = catalog.map((item, index)=>
        env.DB.prepare(
          `INSERT INTO spirits (name, position) VALUES (?, ?)
           ON CONFLICT (name) DO UPDATE SET position = excluded.position`
          ).bind(item.name, index)
        );



      // Synchronize the synonyms
      const syncSynonymStmts = catalog.flatMap((item) => [
      env.DB.prepare(
        `DELETE FROM spirit_synonyms
        WHERE spirit_id = (SELECT id FROM spirits WHERE name = ?)`
      ).bind(item.name),

      ...item.synonyms.map((synonym) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO spirit_synonyms (spirit_id, name)
          VALUES ((SELECT id FROM spirits WHERE name = ?), ?)`
        ).bind(item.name, synonym)
      ),
    ]);

  // Alla ändringar körs atomiskt i en transaktion. Vid fel behålls den gamla listan.
        await env.DB.batch([
          deleteRemovedStmt,
          ...upsertSpiritStmts,
          ...syncSynonymStmts,
        ]);

        return Response.json(catalog, { headers: corsHeaders });
      }

      if (url.pathname === "/spirits") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { ...corsHeaders, Allow: "GET, PUT, OPTIONS" },
        });
      }

      // Drinks
      // GET /drinks — hämta alla, publik, ingen nyckel krävs
      if (url.pathname === "/drinks" && request.method === "GET") {
        const seasonId = url.searchParams.get("season_id");
        const seasonFilter = seasonId ? Number(seasonId) : null;
        if (seasonId && (!Number.isSafeInteger(seasonFilter) || Number(seasonFilter) <= 0)) return Response.json({ error: "Ogiltig säsong." }, { status: 400, headers: corsHeaders });
        const { results } = await env.DB.prepare(
          `SELECT drinks.*, themes.name AS theme_name,
          (SELECT GROUP_CONCAT(ds.season_id) FROM drink_seasons ds WHERE ds.drink_id=drinks.id) AS season_ids_csv,
          (SELECT GROUP_CONCAT(s.name, '|||') FROM drink_seasons ds JOIN seasons s ON s.id=ds.season_id WHERE ds.drink_id=drinks.id) AS season_names_csv
          FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
          WHERE drinks.deleted_at IS NULL
            AND (? IS NULL OR EXISTS (SELECT 1 FROM drink_seasons filter_ds WHERE filter_ds.drink_id=drinks.id AND filter_ds.season_id=?))
          ORDER BY drinks.date DESC`
        ).bind(seasonFilter, seasonFilter).all();
        const drinks = results.map(rowToDrink);
        return new Response(JSON.stringify(drinks), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

    // GET /drinks/:id — public lookup for individual drink links and metadata.
    const getMatch = url.pathname.match(/^\/drinks\/(\d+)$/);
    if (getMatch && request.method === "GET") {
      const row = await env.DB.prepare(
        `SELECT drinks.*, themes.name AS theme_name,
          (SELECT GROUP_CONCAT(ds.season_id) FROM drink_seasons ds WHERE ds.drink_id=drinks.id) AS season_ids_csv,
          (SELECT GROUP_CONCAT(s.name, '|||') FROM drink_seasons ds JOIN seasons s ON s.id=ds.season_id WHERE ds.drink_id=drinks.id) AS season_names_csv
         FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
         WHERE drinks.id=? AND drinks.deleted_at IS NULL`
      )
        .bind(getMatch[1]).first();
      if (row) {
        const cf = (request as Request & {
          cf?: {
            city?: string;
            country?: string;
            timezone?: string;
          };
        }).cf;
        console.log(JSON.stringify({
          event: "drink_viewed",
          drink_id: String(row.id),
          drink_name: row.drink,
          city: cf?.city || null,
          country: cf?.country || null,
          device: broadDevice(request),
          browser: browserName(request),
          timezone: cf?.timezone || null,
        }));
      }
      return Response.json(row ? rowToDrink(row) : { error: "Drink not found" }, {
        status: row ? 200 : 404,
        headers: corsHeaders,
      });
    }

    const drinkCategoryMatch = url.pathname.match(/^\/drinks\/(\d+)\/category$/);
    if (drinkCategoryMatch && request.method === "PUT") {
      if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: any;
      try { body = await request.json(); } catch { return Response.json({ error: "Ogiltig JSON" }, { status: 400, headers: corsHeaders }); }
      let seasonIds;
      if (body?.season_ids !== undefined || body?.seasonIds !== undefined) {
        seasonIds = await resolveSeasonIds(env.DB, body.season_ids ?? body.seasonIds);
      } else {
        const categoryId = await resolveCategory(env.DB, body?.category_id ?? body?.categoryId);
        seasonIds = categoryId.valid ? await resolveSeasonIds(env.DB, categoryId.id == null ? [] : [categoryId.id]) : { valid: false, ids: [] };
      }
      if (!seasonIds.valid) return Response.json({ error: "Välj giltiga säsonger." }, { status: 400, headers: corsHeaders });
      const exists = await env.DB.prepare("SELECT id FROM drinks WHERE id=? AND deleted_at IS NULL").bind(drinkCategoryMatch[1]).first();
      if (!exists) return Response.json({ error: "Drink not found" }, { status: 404, headers: corsHeaders });
      await env.DB.batch([
        env.DB.prepare("DELETE FROM drink_seasons WHERE drink_id=?").bind(drinkCategoryMatch[1]),
        ...seasonIds.ids.map((seasonId: number) => env.DB.prepare("INSERT INTO drink_seasons (drink_id, season_id) VALUES (?, ?)").bind(drinkCategoryMatch[1], seasonId)),
      ]);
      return Response.json({ success: true }, { headers: corsHeaders });
    }

    // POST /drinks — skapa ny drink, KRÄVER nyckel
    if (url.pathname === "/drinks" && request.method === "POST") {
      if (!isAuthorized(request)) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const body: any = await request.json();
      const theme = await resolveTheme(env.DB, body);
      if (!theme.valid) {
        return Response.json({ error: "Välj ett giltigt tema." }, { status: 400, headers: corsHeaders });
      }
      const seasonIds = await resolveSeasonIds(env.DB, body.season_ids ?? body.seasonIds ?? (body.category_id == null ? [] : [body.category_id]));
      if (!seasonIds.valid) return Response.json({ error: "Välj giltiga säsonger." }, { status: 400, headers: corsHeaders });
      const servings = normalizeServings(body.servings);
      if (servings === null) {
        return Response.json({ error: "Portionsantal måste vara positiva heltal." }, {
          status: 400,
          headers: corsHeaders,
        });
      }
      const storedServings = serializeServings(servings);
      const createStatements = [env.DB.prepare(
        `INSERT INTO drinks (date, theme_id, drink, video_url, photo_url, note, ingredients, steps, taste, servings)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        body.date, theme.id, body.drink, body.url,
        body.photo || "", body.note || "", body.ingredients || "",
        body.steps || "", body.taste || "", storedServings
      ), ...seasonIds.ids.map((seasonId: number) => env.DB.prepare("INSERT INTO drink_seasons (drink_id, season_id) SELECT last_insert_rowid(), ?").bind(seasonId))];
      const [result] = await env.DB.batch(createStatements);

      console.log(JSON.stringify({
        event: "drink_created",
        drink_id: String(result.meta.last_row_id),
        drink_name: body.drink,
      }));

      return new Response(JSON.stringify({ id: result.meta.last_row_id }), {
        status: 201,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // PUT /drinks/:id — uppdatera, KRÄVER nyckel
    const putMatch = url.pathname.match(/^\/drinks\/(\d+)$/);
    if (putMatch && request.method === "PUT") {
      if (!isAuthorized(request)) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const id = putMatch[1];
      const body: any = await request.json();
      const previous = await env.DB.prepare(
        `SELECT drinks.*, themes.name AS theme_name,
          (SELECT GROUP_CONCAT(ds.season_id) FROM drink_seasons ds WHERE ds.drink_id=drinks.id) AS season_ids_csv,
          (SELECT GROUP_CONCAT(s.name, '|||') FROM drink_seasons ds JOIN seasons s ON s.id=ds.season_id WHERE ds.drink_id=drinks.id) AS season_names_csv
         FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
         WHERE drinks.id=? AND drinks.deleted_at IS NULL`
      )
        .bind(id).first();
      if (!previous) {
        return Response.json({ error: "Drink not found" }, { status: 404, headers: corsHeaders });
      }
      const theme = await resolveTheme(env.DB, body);
      if (!theme.valid) {
        return Response.json({ error: "Välj ett giltigt tema." }, { status: 400, headers: corsHeaders });
      }
      const seasonIds = await resolveSeasonIds(env.DB, body.season_ids ?? body.seasonIds ?? (body.category_id == null ? [] : [body.category_id]));
      if (!seasonIds.valid) return Response.json({ error: "Välj giltiga säsonger." }, { status: 400, headers: corsHeaders });
      const previousServings = parseStoredServings(previous?.servings ?? 1);
      const servings = normalizeServings(body.servings, previousServings);
      if (servings === null) {
        return Response.json({ error: "Portionsantal måste vara positiva heltal." }, {
          status: 400,
          headers: corsHeaders,
        });
      }
      const storedServings = serializeServings(servings);
      await env.DB.prepare(
        `UPDATE drinks SET date=?, theme_id=?, drink=?, video_url=?, photo_url=?,
         note=?, ingredients=?, steps=?, taste=?, servings=? WHERE id=? AND deleted_at IS NULL`
      ).bind(
        body.date, theme.id, body.drink, body.url,
        body.photo || "", body.note || "", body.ingredients || "",
        body.steps || "", body.taste || "", storedServings, id
      ).run();
      await env.DB.batch([
        env.DB.prepare("DELETE FROM drink_seasons WHERE drink_id=?").bind(id),
        ...seasonIds.ids.map((seasonId: number) => env.DB.prepare("INSERT INTO drink_seasons (drink_id, season_id) VALUES (?, ?)").bind(id, seasonId)),
      ]);

      const updated = await env.DB.prepare(
        `SELECT drinks.*, themes.name AS theme_name,
          (SELECT GROUP_CONCAT(ds.season_id) FROM drink_seasons ds WHERE ds.drink_id=drinks.id) AS season_ids_csv,
          (SELECT GROUP_CONCAT(s.name, '|||') FROM drink_seasons ds JOIN seasons s ON s.id=ds.season_id WHERE ds.drink_id=drinks.id) AS season_names_csv
         FROM drinks LEFT JOIN themes ON themes.id = drinks.theme_id
         WHERE drinks.id=? AND drinks.deleted_at IS NULL`
      )
        .bind(id).first();
      if (updated) {
        const normalizeChangeValue = (value: unknown): unknown =>
          value == null ? "" : value;
        const fields = [
          ["date", "date", body.date],
          ["theme_name", "theme", theme.name || ""],
          ["drink", "drink", body.drink],
          ["video_url", "video_url", body.url],
          ["photo_url", "photo_url", body.photo || ""],
          ["note", "note", body.note || ""],
          ["ingredients", "ingredients", body.ingredients || ""],
          ["steps", "steps", body.steps || ""],
          ["taste", "taste", body.taste || ""],
          ["servings", "servings", storedServings],
        ] as const;
        const changes = Object.fromEntries(fields
          .filter(([column, , value]) =>
            normalizeChangeValue(previous?.[column]) !== normalizeChangeValue(value))
          .map(([column, label, value]) => [label, {
            from: normalizeChangeValue(previous?.[column]),
            to: normalizeChangeValue(value),
          }]));
        console.log(JSON.stringify({
          event: "drink_updated",
          drink_id: id,
          drink_name: updated.drink,
          changes,
        }));
        for (const [field, change] of Object.entries(changes)) {
          if (!change || typeof change !== "object") continue;
          console.log(JSON.stringify({
            event: "drink_field_updated",
            drink_id: id,
            drink_name: updated.drink,
            field,
            from: "from" in change ? change.from : null,
            to: "to" in change ? change.to : null,
          }));
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // DELETE /drinks/:id — flytta till Recently Deleted, KRÄVER nyckel
   const deleteMatch = url.pathname.match(/^\/drinks\/(\d+)$/);

  if (deleteMatch && request.method === "DELETE") {
    if (!isAuthorized(request)) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const id = deleteMatch[1];

    // Hämta drinken först så vi vet vilka mediafiler som hör till den
    const drink = await env.DB
      .prepare("SELECT drink, photo_url, video_url FROM drinks WHERE id=? AND deleted_at IS NULL")
      .bind(id)
      .first();

    if (!drink) {
      return new Response(JSON.stringify({ error: "Drink not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    await moveToTrash(env.MEDIA, drink.photo_url);
    await moveToTrash(env.MEDIA, drink.video_url);
    await env.DB.prepare("UPDATE drinks SET deleted_at=datetime('now') WHERE id=?")
      .bind(id).run();

    console.log(JSON.stringify({
      event: "drink_soft_deleted",
      drink_id: id,
      drink_name: drink.drink,
    }));

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

    // Analytics
    // POST /analytics/event — publik, endast normaliserade filter- och sökinformation loggas
    if (url.pathname === "/analytics/event" && request.method === "POST") {
      const userAgent = request.headers.get("User-Agent") || "";
      if (/GrafanaSyntheticMonitoring/i.test(userAgent)) {
        return Response.json({ success: true, synthetic: true }, { headers: corsHeaders });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Ogiltig JSON" }, {
          status: 400,
          headers: corsHeaders,
        });
      }

      if (!body || typeof body !== "object") {
        return Response.json({ error: "Ogiltigt analytics-event" }, {
          status: 400,
          headers: corsHeaders,
        });
      }

      const payload = body as Record<string, unknown>;
      if (payload.event !== "archive_filters" &&
          payload.event !== "drink_favorite_changed" &&
          payload.event !== "page_view") {
        return Response.json({ error: "Okänd analytics-händelse" }, {
          status: 400,
          headers: corsHeaders,
        });
      }

      if (payload.event === "page_view") {
        const page = typeof payload.page === "string"
          ? payload.page.trim().slice(0, 40)
          : "";
        if (page !== "archive" && page !== "admin") {
          return Response.json({ error: "Ogiltig sida" }, {
            status: 400,
            headers: corsHeaders,
          });
        }

        console.log(JSON.stringify({
          event: "page_view",
          page,
        }));

        return Response.json({ success: true }, { headers: corsHeaders });
      }

      if (payload.event === "drink_favorite_changed") {
        const drinkId = typeof payload.drinkId === "string"
          ? payload.drinkId.trim().slice(0, 30)
          : typeof payload.drinkId === "number"
            ? String(payload.drinkId).slice(0, 30)
            : "";
        const drinkName = typeof payload.drinkName === "string"
          ? payload.drinkName.trim().slice(0, 100)
          : "";
        if (!drinkId || !drinkName || (payload.action !== "added" && payload.action !== "removed")) {
          return Response.json({ error: "Ogiltig favorit-händelse" }, {
            status: 400,
            headers: corsHeaders,
          });
        }

        console.log(JSON.stringify({
          event: "drink_favorite_changed",
          action: payload.action,
          drink_id: drinkId,
          drink_name: drinkName,
        }));

        return Response.json({ success: true }, { headers: corsHeaders });
      }

      const cleanArray = (value: unknown, maximum: number): string[] =>
        Array.isArray(value)
          ? [...new Set(value
              .filter((item): item is string => typeof item === "string")
              .map((item) => item.trim())
              .filter(Boolean)
              .slice(0, maximum))]
          : [];

      const theme = typeof payload.theme === "string" ? payload.theme.trim().slice(0, 80) : "";
      const search = typeof payload.search === "string" ? payload.search.trim().slice(0, 100) : "";
      const spirits = cleanArray(payload.spirits, 10);
      const tastes = cleanArray(payload.tastes, 10);
      const resultCount = typeof payload.resultCount === "number" &&
        Number.isSafeInteger(payload.resultCount) && payload.resultCount >= 0
        ? payload.resultCount
        : null;

      console.log(JSON.stringify({
        event: "archive_filters",
        theme: theme || null,
        spirits,
        tastes,
        search: search || null,
        result_count: resultCount,
        favorites_only: payload.favoritesOnly === true,
      }));

      return Response.json({ success: true }, { headers: corsHeaders });
    }

    if (url.pathname === "/analytics/event") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...corsHeaders, Allow: "POST, OPTIONS" },
      });
    }

    // Uploads
    // POST /upload — laddar upp en fil (video eller bild) till R2, KRÄVER nyckel
  if (url.pathname === "/upload" && request.method === "POST") {
    if (!isAuthorized(request)) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const filename = url.searchParams.get("filename");
    const date = url.searchParams.get("date");

    if (url.searchParams.get("kind") === "theme-icon") {
      const slug = url.searchParams.get("slug") || "";
      const contentType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
      const formats: Record<string, { extension: string; signatures: Array<{ offset: number; bytes: number[] }> }> = {
        "image/webp": { extension: "webp", signatures: [
          { offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
          { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
        ] },
        "image/png": { extension: "png", signatures: [
          { offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
        ] },
        "image/jpeg": { extension: "jpg", signatures: [
          { offset: 0, bytes: [0xff, 0xd8, 0xff] },
        ] },
      };
      const format = contentType ? formats[contentType] : undefined;
      const length = Number(request.headers.get("Content-Length") || 0);
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !format ||
          (length && length > 2 * 1024 * 1024) || !request.body) {
        return Response.json({ error: "Bilden måste vara en PNG-, JPEG- eller WebP-bild under 2 MB." }, { status: 400, headers: corsHeaders });
      }
      const bytes = await new Response(request.body).arrayBuffer();
      const minimumSize = Math.max(...format.signatures.map((signature) => signature.offset + signature.bytes.length));
      if (bytes.byteLength > 2 * 1024 * 1024 || bytes.byteLength < minimumSize) {
        return Response.json({ error: "Bilden måste vara en PNG-, JPEG- eller WebP-bild under 2 MB." }, { status: 400, headers: corsHeaders });
      }
      const data = new Uint8Array(bytes);
      const signatureMatches = format.signatures.every(({ offset, bytes: signature }) =>
        signature.every((byte, index) => data[offset + index] === byte));
      if (!signatureMatches) {
        return Response.json({ error: "Filtypen matchar inte bildens innehåll." }, { status: 400, headers: corsHeaders });
      }
      const key = `themes/${slug}.${format.extension}`;
      await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: contentType!, cacheControl: "public, max-age=0, must-revalidate" } });
      const stored = await env.MEDIA.head(key);
      if (!stored || stored.size !== bytes.byteLength) {
        return Response.json({ error: "Bilden kunde inte verifieras efter uppladdning.", key }, { status: 500, headers: corsHeaders });
      }
      return Response.json({ key, url: `${key}?v=${Date.now()}` }, { status: 201, headers: corsHeaders });
    }

    if (!filename || !date) {
      return new Response(
        JSON.stringify({ error: "Filnamn och datum krävs" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // YYYY-MM-DD → YYYYMMDD
    const datePrefix = date.replace(/-/g, "");

    // Behåll filens riktiga extension (.jpg, .heic, .mov, .mp4 osv.)
    const extension = filename.includes(".")
      ? "." + filename.split(".").pop()!.toLowerCase()
      : "";

    // Hitta första lediga filnamnet
    let counter = 0;
    let finalFilename: string;

    while (true) {
      finalFilename =
        counter === 0
          ? `${datePrefix}${extension}`
          : `${datePrefix}_${counter}${extension}`;

      const existing = await env.MEDIA.head(finalFilename);

      if (!existing) {
        break;
      }

      counter++;
    }

    // Ladda upp filen
    try {
      await env.MEDIA.put(finalFilename, request.body);
      console.log(JSON.stringify({
        event: "upload_succeeded",
        upload_type: "file",
        key: finalFilename,
      }));

    } catch (err) {
        console.error(JSON.stringify({
          event: "upload_failed",
          upload_type: "file",
          key: finalFilename,
          error: err instanceof Error ? err.message : String(err),
        }));

      return new Response(
        JSON.stringify({
          error: "Uppladdningen till lagringen misslyckades",
          details: err instanceof Error ? err.message : String(err),
        }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        }
      );
    }
    return new Response(
      JSON.stringify({ url: finalFilename }),
      {
        status: 201,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      }
    );
  }

  // Multipart video uploads
  if (url.pathname === "/upload/start" && request.method === "POST") {
    if (!isAuthorized(request)) return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json",...corsHeaders}});

    const filename=url.searchParams.get("filename");
    const date=url.searchParams.get("date");
    if (!filename||!date) return new Response(JSON.stringify({error:"Filnamn och datum krävs"}),{status:400,headers:{"Content-Type":"application/json",...corsHeaders}});

    const prefix=date.replace(/-/g,"");
    const ext=filename.includes(".")?"."+filename.split(".").pop()!.toLowerCase():"";
    let counter=0, key="";

    while (true) {
      key=counter===0?`${prefix}${ext}`:`${prefix}_${counter}${ext}`;
      if (!(await env.MEDIA.head(key))) break;
      counter++;
    }

    try {
      const upload=await env.MEDIA.createMultipartUpload(key,{
        httpMetadata:{contentType:filename.toLowerCase().endsWith(".mov")?"video/quicktime":"video/mp4"}
      });
      return new Response(JSON.stringify({key,uploadId:upload.uploadId}),{status:201,headers:{"Content-Type":"application/json",...corsHeaders}});
    } catch(err) {
        console.error(JSON.stringify({
          event:"upload_failed",
          upload_type:"multipart_start",
          error: String(err),
          key,
        }));
        return new Response(JSON.stringify({error:"Kunde inte starta videouppladdningen",details:String(err)}),{status:500,headers:{"Content-Type":"application/json",...corsHeaders}});
    }
  }

  if (url.pathname === "/upload/part" && request.method === "PUT") {
    if (!isAuthorized(request)) return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json",...corsHeaders}});

    const key=url.searchParams.get("key");
    const uploadId=url.searchParams.get("uploadId");
    const partNumber=Number(url.searchParams.get("partNumber"));

    if (!key||!uploadId||!partNumber||!request.body) return new Response(JSON.stringify({error:"Ogiltiga upload-parametrar"}),{status:400,headers:{"Content-Type":"application/json",...corsHeaders}});

    try {
      const upload=env.MEDIA.resumeMultipartUpload(key,uploadId);
      const part=await upload.uploadPart(partNumber,request.body);
      return new Response(JSON.stringify(part),{headers:{"Content-Type":"application/json",...corsHeaders}});
    } catch(err) {
      console.error(JSON.stringify({
        event:"upload_failed",
        upload_type:"multipart_part",
        key,
        part_number:partNumber,
        error:String(err),
      }));
      return new Response(JSON.stringify({error:"Deluppladdning misslyckades",details:String(err)}),{status:500,headers:{"Content-Type":"application/json",...corsHeaders}});
    }
  }

  if (url.pathname === "/upload/complete" && request.method === "POST") {
    if (!isAuthorized(request)) return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json",...corsHeaders}});

    const key=url.searchParams.get("key");
    const uploadId=url.searchParams.get("uploadId");
    if (!key||!uploadId) return new Response(JSON.stringify({error:"Upload-parametrar saknas"}),{status:400,headers:{"Content-Type":"application/json",...corsHeaders}});

    try {
      const {parts}=await request.json<{parts:R2UploadedPart[]}>();
      const upload=env.MEDIA.resumeMultipartUpload(key,uploadId);
      await upload.complete(parts);
      console.log(JSON.stringify({
        event:"upload_succeeded",
        upload_type:"multipart",
        key,
      }));
      return new Response(JSON.stringify({url:key}),{status:201,headers:{"Content-Type":"application/json",...corsHeaders}});
    } catch(err) {
      console.error(JSON.stringify({
        event:"upload_failed",
        upload_type:"multipart_complete",
        key,
        error:String(err),
      }));
      return new Response(JSON.stringify({error:"Kunde inte slutföra videon",details:String(err)}),{status:500,headers:{"Content-Type":"application/json",...corsHeaders}});
    }
  }

  if (url.pathname === "/upload/abort" && request.method === "POST") {
    if (!isAuthorized(request)) return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json",...corsHeaders}});

    const key=url.searchParams.get("key");
    const uploadId=url.searchParams.get("uploadId");
    if (!key||!uploadId) return new Response(JSON.stringify({error:"Upload-parametrar saknas"}),{status:400,headers:{"Content-Type":"application/json",...corsHeaders}});

    try {
      await env.MEDIA.resumeMultipartUpload(key,uploadId).abort();
      return new Response(null,{status:204,headers:corsHeaders});
    } catch(err) {
      console.error(JSON.stringify({
        event:"upload_failed",
        upload_type:"multipart_abort",
        key,
        error:String(err),
      }));
      return new Response(JSON.stringify({error:String(err)}),{status:500,headers:{"Content-Type":"application/json",...corsHeaders}});
    }
  }
    return new Response("Not found", { status: 404, headers: corsHeaders });
  },
  // Daily cleanup for expired trash items
  async scheduled(_controller: ScheduledController, env: any, _ctx: ExecutionContext) {
    const { results } = await env.DB.prepare(
      `SELECT id, photo_url, video_url FROM drinks
       WHERE deleted_at IS NOT NULL AND deleted_at <= datetime('now', '-30 days')`
    ).all();
    for (const drink of results) {
      await deleteDrinkMedia(env.MEDIA, drink.photo_url);
      await deleteDrinkMedia(env.MEDIA, drink.video_url);
      await env.DB.prepare("DELETE FROM drinks WHERE id=?").bind(drink.id).run();
    }
  },
};

// Shared helpers
function trashMediaKey(key: unknown): string {
  if (typeof key !== "string" || !key || key.startsWith("trash/")) return typeof key === "string" ? key : "";
  return `trash/${key}`;
}

function daysRemaining(deletedAt: string): number {
  const timestamp = Date.parse(`${deletedAt.replace(" ", "T")}Z`);
  if (!Number.isFinite(timestamp)) return 0;
  return Math.max(0, Math.ceil((timestamp + 30 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000)));
}

async function moveR2Object(bucket: any, fromKey: string, toKey: string) {
  const object = await bucket.get(fromKey);
  if (!object?.body) return;
  await bucket.put(toKey, object.body, {
    httpMetadata: object.httpMetadata,
    customMetadata: object.customMetadata,
  });
  await bucket.delete(fromKey);
}

async function moveToTrash(bucket: any, key: unknown) {
  if (typeof key !== "string" || !key || key.startsWith("trash/")) return;
  await moveR2Object(bucket, key, `trash/${key}`);
}

async function restoreMedia(bucket: any, key: unknown) {
  if (typeof key !== "string" || !key) return;
  const originalKey = key.startsWith("trash/") ? key.slice("trash/".length) : key;
  await moveR2Object(bucket, `trash/${originalKey}`, originalKey);
}

async function deleteDrinkMedia(bucket: any, key: unknown) {
  if (typeof key !== "string" || !key) return;
  const originalKey = key.startsWith("trash/") ? key.slice("trash/".length) : key;
  await bucket.delete([originalKey, `trash/${originalKey}`]);
}

function rowToDrink(row: any) {
  const seasonIds = String(row.season_ids_csv || "").split(",").filter(Boolean).map(Number);
  const seasons = String(row.season_names_csv || "").split("|||").filter(Boolean);
  return {
    id: row.id,
    date: row.date,
    themeId: row.theme_id ?? null,
    season_ids: seasonIds,
    seasonIds,
    seasons,
    categoryId: seasonIds[0] ?? null,
    category_id: seasonIds[0] ?? null,
    category: seasons[0] || "",
    theme: row.theme_name || "",
    drink: row.drink,
    url: row.video_url,
    photo: row.photo_url || "",
    note: row.note || "",
    ingredients: row.ingredients || "",
    steps: row.steps || "",
    taste: row.taste || "",
    servings: row.servings == null ? 1 : parseStoredServings(row.servings),
  };
}

async function resolveCategory(db: any, value: unknown): Promise<{ valid: boolean; id: number | null }> {
  if (value === undefined || value === null || value === "") return { valid: true, id: null };
  const id = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) return { valid: false, id: null };
  const found = await db.prepare("SELECT id FROM seasons WHERE id=?").bind(id).first();
  return found ? { valid: true, id } : { valid: false, id: null };
}

async function resolveSeasonIds(db: any, value: unknown): Promise<{ valid: boolean; ids: number[] }> {
  if (value == null) value = [];
  if (!Array.isArray(value)) return { valid: false, ids: [] };
  const ids = [...new Set(value.map((item) => typeof item === "number" ? item : Number(item)))];
  if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) return { valid: false, ids: [] };
  for (const id of ids) {
    if (!await db.prepare("SELECT id FROM seasons WHERE id=?").bind(id).first()) return { valid: false, ids: [] };
  }
  return { valid: true, ids };
}

function normalizeThemeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && name.length <= 80 ? name : null;
}

async function resolveTheme(db: any, body: unknown): Promise<{
  valid: boolean;
  id: number | null;
  name: string;
}> {
  if (!body || typeof body !== "object") return { valid: false, id: null, name: "" };
  const payload = body as Record<string, unknown>;

  if (Object.hasOwn(payload, "themeId")) {
    if (payload.themeId === null) return { valid: true, id: null, name: "" };
    if (typeof payload.themeId !== "number" || !Number.isSafeInteger(payload.themeId) || payload.themeId < 1) {
      return { valid: false, id: null, name: "" };
    }
    const theme = await db.prepare("SELECT id, name FROM themes WHERE id=?").bind(payload.themeId).first();
    return theme
      ? { valid: true, id: theme.id, name: theme.name }
      : { valid: false, id: null, name: "" };
  }

  const legacyName = normalizeThemeName(payload.theme);
  if (!legacyName) {
    return payload.theme == null || (typeof payload.theme === "string" && !payload.theme.trim())
      ? { valid: true, id: null, name: "" }
      : { valid: false, id: null, name: "" };
  }
  await db.prepare(
    `INSERT INTO themes (name, position)
     VALUES (?, COALESCE((SELECT MAX(position) + 1 FROM themes), 0))
     ON CONFLICT(name) DO NOTHING`
  )
    .bind(legacyName).run();
  const theme = await db.prepare("SELECT id, name FROM themes WHERE name=?").bind(legacyName).first();
  return theme
    ? { valid: true, id: theme.id, name: theme.name }
    : { valid: false, id: null, name: "" };
}

type Servings = number | number[];

function normalizeServings(value: unknown, fallback: Servings = 1): Servings | null {
  if (value === undefined) return fallback;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (Array.isArray(value) && value.length > 0 &&
      value.every((item) => typeof item === "number" && Number.isSafeInteger(item) && item > 0)) {
    return value;
  }
  return null;
}

function serializeServings(value: Servings): number | string {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}

function parseStoredServings(value: unknown): Servings {
  if (typeof value === "string" && value.startsWith("[")) {
    const parsed: unknown = JSON.parse(value);
    const servings = normalizeServings(parsed);
    if (!Array.isArray(servings)) {
      throw new Error("Stored drink portions are invalid.");
    }
    return servings;
  }
  const servings = normalizeServings(typeof value === "string" ? Number(value) : value);
  if (servings === null) {
    throw new Error("Stored drink portions are invalid.");
  }
  return servings;
}

type Spirit = { name: string; synonyms: string[] };

// Validate the complete draft before replacing anything in the database.
function validateSpirits(value: unknown): Spirit[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const names = new Set<string>();
  const catalog: Spirit[] = [];
  for (const item of value) {
    if (!item || typeof item.name !== "string" || !Array.isArray(item.synonyms)) return null;
    const name = item.name.trim();
    if (!name || name.length > 80 || names.has(name.toLowerCase()) || item.synonyms.length > 100) return null;
    names.add(name.toLowerCase());
    const synonyms: string[] = [];
    for (const word of item.synonyms) {
      if (typeof word !== "string" || !word.trim() || word.trim().length > 100) return null;
      const normalized = word.trim().toLowerCase();
      if (!synonyms.includes(normalized)) synonyms.push(normalized);
    }
    if (!synonyms.length) return null;
    catalog.push({ name, synonyms });
  }
  return catalog;
}
