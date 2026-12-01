import { populateSearchSuggestion } from "./search-suggestions.js";
import { loadThemes } from "./theme-catalog.js";

const NO_THEME_KEY = "none";

export function createThemeEditor(getKey, getDrinks, onChange, showToast) {
  const rows = document.getElementById("themes-rows");
  const addForm = document.getElementById("theme-add-form");
  const addName = document.getElementById("theme-add-name");
  const status = document.getElementById("themes-status");
  const retry = document.getElementById("themes-retry");
  const detail = document.getElementById("theme-drinks-panel");
  const detailTitle = document.getElementById("theme-drinks-title");
  const search = document.getElementById("theme-drink-search");
  const searchResults = document.getElementById("theme-drink-search-results");
  const members = document.getElementById("theme-drinks-list");
  let themes = [];
  let selectedThemeKey = null;
  let busy = false;
  let loaded = false;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("error", error);
  }

  function currentTheme() {
    if (selectedThemeKey === NO_THEME_KEY) return { id: null, name: "Inget tema" };
    return themes.find((theme) => String(theme.id) === selectedThemeKey) || null;
  }

  function themeForDrink(drink) {
    return drink.themeId == null ? null : Number(drink.themeId);
  }

  function renderSearchResults() {
    searchResults.replaceChildren();
    const theme = currentTheme();
    const query = search.value.trim().toLocaleLowerCase("sv");
    if (!theme || !query) {
      searchResults.classList.remove("open");
      return;
    }

    const matches = getDrinks()
      .filter((drink) => themeForDrink(drink) !== theme.id &&
        `${drink.drink} ${drink.date} ${drink.theme || ""}`.toLocaleLowerCase("sv").includes(query))
      .slice(0, 20);
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "edit-search-empty";
      empty.textContent = "Inga drinkar hittades";
      searchResults.append(empty);
      searchResults.classList.add("open");
      return;
    }

    matches.forEach((drink) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "edit-search-result search-suggestion";
      populateSearchSuggestion(item, drink);
      item.addEventListener("click", () => updateDrinkTheme(drink, theme.id));
      searchResults.append(item);
    });
    searchResults.classList.add("open");
  }

  function renderMembers() {
    members.replaceChildren();
    const theme = currentTheme();
    if (!theme) {
      detail.hidden = true;
      return;
    }

    detail.hidden = false;
    detailTitle.textContent = `Drinkar: ${theme.name}`;
    search.placeholder = `Sök drink att lägga till i ${theme.name} …`;
    const themeDrinks = getDrinks()
      .filter((drink) => themeForDrink(drink) === theme.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!themeDrinks.length) {
      const empty = document.createElement("p");
      empty.className = "admin-theme-empty";
      empty.textContent = "Inga drinkar är kopplade till det här temat ännu.";
      members.append(empty);
    }

    themeDrinks.forEach((drink) => {
      const row = document.createElement("div");
      row.className = "admin-theme-drink-row";
      const info = document.createElement("div");
      info.className = "admin-theme-drink-info search-suggestion";
      populateSearchSuggestion(info, drink);
      row.append(info);
      if (theme.id !== null) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn btn-danger";
        remove.textContent = "Ta bort från temat";
        remove.setAttribute("aria-label", `Ta bort ${drink.drink} från temat`);
        remove.addEventListener("click", () => updateDrinkTheme(drink, null));
        row.append(remove);
      }
      members.append(row);
    });
    renderSearchResults();
  }

  function selectTheme(key) {
    selectedThemeKey = key;
    search.value = "";
    searchResults.classList.remove("open");
    renderMembers();
    search.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function makeThemeRow(theme, { noTheme = false } = {}) {
    const row = document.createElement("div");
    row.className = "admin-theme-row";
    if (noTheme) {
      row.classList.add("admin-theme-row-no-theme");
      const name = document.createElement("span");
      name.className = "admin-theme-name";
      name.textContent = "Inget tema";
      const count = document.createElement("span");
      count.className = "admin-theme-count";
      count.textContent = `${getDrinks().filter((drink) => themeForDrink(drink) === null).length} drinkar`;
      const open = document.createElement("button");
      open.type = "button";
      open.className = "btn btn-secondary theme-open";
      open.textContent = "Hantera drinkar";
      open.addEventListener("click", () => selectTheme(NO_THEME_KEY));
      const actions = document.createElement("div");
      actions.className = "admin-theme-actions";
      actions.append(open);
      row.append(name, count, actions);
      return row;
    }

    const name = document.createElement("input");
    name.className = "input theme-name";
    name.value = theme.name;
    name.maxLength = 80;
    name.required = true;
    name.setAttribute("aria-label", `Temanamn, ${theme.name}`);
    const count = document.createElement("span");
    count.className = "admin-theme-count";
    count.textContent = `${theme.drinkCount} drinkar`;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "btn btn-secondary theme-open";
    open.textContent = "Hantera drinkar";
    open.setAttribute("aria-label", `Hantera drinkar i temat ${theme.name}`);
    open.addEventListener("click", () => selectTheme(String(theme.id)));
    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn btn-secondary";
    save.textContent = "Spara namn";
    save.disabled = true;
    const updateSaveButton = () => {
      const changed = name.value.trim() !== theme.name;
      save.disabled = !changed;
      save.classList.toggle("btn-primary", changed);
      save.classList.toggle("btn-secondary", !changed);
    };
    name.addEventListener("input", updateSaveButton);
    save.addEventListener("click", () => update(theme, name.value));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-danger";
    remove.textContent = "Ta bort tema";
    remove.setAttribute("aria-label", `Ta bort temat ${theme.name}`);
    remove.addEventListener("click", () => removeTheme(theme));
    const actions = document.createElement("div");
    actions.className = "admin-theme-actions";
    actions.append(open, save, remove);
    row.append(name, count, actions);
    return row;
  }

  function render() {
    if (selectedThemeKey && selectedThemeKey !== NO_THEME_KEY && !currentTheme()) {
      selectedThemeKey = null;
    }
    rows.replaceChildren();
    themes.forEach((theme) => rows.append(makeThemeRow(theme)));
    rows.append(makeThemeRow(null, { noTheme: true }));
    renderMembers();
  }

  async function reload() {
    themes = await loadThemes(API_BASE);
    loaded = true;
    render();
    await onChange(themes);
    render();
  }

  async function send(path, method, body) {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Key": getKey(),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(response.status === 401
        ? "Logga in igen för att ändra teman."
        : data.error || "Kunde inte spara temat.");
    }
    return data;
  }

  async function update(theme, value) {
    if (busy) return;
    busy = true;
    setStatus("Sparar…");
    try {
      await send(`/themes/${theme.id}`, "PUT", { name: value });
      await reload();
      setStatus("");
      showToast("Temat har sparats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte spara temat.", true);
    } finally {
      busy = false;
    }
  }

  async function removeTheme(theme) {
    if (busy) return;
    const message = theme.drinkCount
      ? `Ta bort temat "${theme.name}"? De ${theme.drinkCount} drinkarna blir utan tema.`
      : `Ta bort temat "${theme.name}"?`;
    if (!confirm(message)) return;
    busy = true;
    setStatus("Tar bort…");
    try {
      await send(`/themes/${theme.id}`, "DELETE");
      await reload();
      setStatus("");
      showToast("Temat har tagits bort.", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte ta bort temat.", true);
    } finally {
      busy = false;
    }
  }

  async function updateDrinkTheme(drink, themeId) {
    if (busy) return;
    busy = true;
    setStatus("Uppdaterar drinkens tema…");
    try {
      await send(`/drinks/${drink.id}/theme`, "PUT", { themeId });
      search.value = "";
      await reload();
      setStatus("");
      showToast("Temat har uppdaterats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte uppdatera drinkens tema.", true);
    } finally {
      busy = false;
    }
  }

  async function load() {
    if (busy) return;
    busy = true;
    retry.hidden = true;
    try {
      await reload();
      setStatus("");
    } catch {
      setStatus("Kunde inte ladda teman. Försök igen.", true);
      retry.hidden = false;
    } finally {
      busy = false;
    }
  }

  addForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !addForm.reportValidity()) return;
    busy = true;
    setStatus("Skapar tema…");
    try {
      await send("/themes", "POST", { name: addName.value });
      addName.value = "";
      await reload();
      setStatus("");
      showToast("Temat har skapats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte skapa temat.", true);
    } finally {
      busy = false;
    }
  });

  search.addEventListener("input", renderSearchResults);
  search.addEventListener("focus", renderSearchResults);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") searchResults.classList.remove("open");
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".admin-theme-search-wrap")) {
      searchResults.classList.remove("open");
    }
  });
  document.getElementById("theme-drinks-close").addEventListener("click", () => {
    selectedThemeKey = null;
    renderMembers();
  });
  retry.addEventListener("click", load);
  return {
    load,
    setDrinks() {
      if (loaded) render();
    },
  };
}
