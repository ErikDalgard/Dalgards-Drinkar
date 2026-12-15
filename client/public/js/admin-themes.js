import { populateSearchSuggestion } from "./search-suggestions.js";
import { loadThemes } from "./theme-catalog.js";
import { buildThemeColorMap, themePickerColor } from "./themes.js";

const NO_THEME_KEY = "none";
const NEW_THEME_KEY = "new";

export function createThemeEditor(getKey, getDrinks, onChange, showToast) {
  const rows = document.getElementById("themes-rows");
  const overview = document.getElementById("admin-themes-overview");
  const addButton = document.getElementById("theme-add-button");
  const status = document.getElementById("themes-status");
  const retry = document.getElementById("themes-retry");
  const detail = document.getElementById("theme-drinks-panel");
  const detailHeader = detail.querySelector(".admin-theme-drinks-header");
  const detailTitle = document.getElementById("theme-drinks-title");
  const search = document.getElementById("theme-drink-search");
  const searchResults = document.getElementById("theme-drink-search-results");
  const members = document.getElementById("theme-drinks-list");
  let themes = [];
  let selectedThemeKey = null;
  let editingThemeId = null;
  let editingThemeDraft = null;
  let newThemeDraft = null;
  let draftDrinkIds = new Set();
  let busy = false;
  let loaded = false;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("error", error);
  }

  function currentTheme() {
    if (selectedThemeKey === NO_THEME_KEY) return { id: null, name: "Inget tema" };
    if (selectedThemeKey === NEW_THEME_KEY) return newThemeDraft;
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

    const creating = theme.id === NEW_THEME_KEY;
    const matches = getDrinks()
      .filter((drink) => (creating
        ? !draftDrinkIds.has(Number(drink.id))
        : themeForDrink(drink) !== theme.id) &&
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
      item.addEventListener("click", () => {
        item.disabled = true;
        if (creating) {
          draftDrinkIds.add(Number(drink.id));
          search.value = "";
          render();
          showToast("Drinken har lagts till i temat.", "success");
        } else {
          updateDrinkTheme(drink, theme.id, item);
        }
      });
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
    detailHeader.hidden = theme.id !== null;
    detailTitle.textContent = `Drinkar: ${theme.name}`;
    const displayedThemeName = editingThemeDraft?.themeId === theme.id
      ? editingThemeDraft.name.trim() || theme.name
      : theme.name;
    search.placeholder = `Sök drink att lägga till i ${displayedThemeName} …`;
    const creating = theme.id === NEW_THEME_KEY;
    const themeDrinks = getDrinks()
      .filter((drink) => (creating
        ? draftDrinkIds.has(Number(drink.id))
        : themeForDrink(drink) === theme.id))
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
        remove.className = "admin-theme-drink-remove";
        remove.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';
        remove.title = `Ta bort ${drink.drink} från temat`;
        remove.setAttribute("aria-label", `Ta bort ${drink.drink} från temat`);
        remove.addEventListener("click", () => {
          remove.disabled = true;
          if (creating) {
            draftDrinkIds.delete(Number(drink.id));
            render();
            showToast("Drinken har tagits bort från temat.", "success");
          } else {
            updateDrinkTheme(drink, null, remove);
          }
        });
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

  function makeThemeRow(theme, { noTheme = false, editing = false, creating = false } = {}) {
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

    if (!editing) {
      row.classList.add("admin-theme-row-summary");
      const name = document.createElement("span");
      name.className = "admin-theme-name";
      name.textContent = theme.name;
      const color = document.createElement("span");
      color.className = "admin-theme-color-swatch";
      color.style.backgroundColor = themePickerColor(theme.name);
      color.setAttribute("aria-hidden", "true");
      color.title = theme.color || "Automatisk färg";
      const count = document.createElement("span");
      count.className = "admin-theme-count";
      count.textContent = `${theme.drinkCount} drinkar`;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary admin-theme-edit";
      edit.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
      edit.setAttribute("aria-label", `Redigera temat ${theme.name}`);
      edit.title = `Redigera ${theme.name}`;
      edit.addEventListener("click", () => {
        editingThemeId = theme.id;
        editingThemeDraft = null;
        selectedThemeKey = String(theme.id);
        search.value = "";
        searchResults.classList.remove("open");
        render();
      });
      const actions = document.createElement("div");
      actions.className = "admin-theme-actions";
      actions.append(edit);
      row.append(name, color, count, actions);
      return row;
    }

    row.classList.add("admin-theme-row-editing");
    const savedDraft = !creating && editingThemeDraft?.themeId === theme.id
      ? editingThemeDraft
      : null;
    const initialName = savedDraft?.name ?? theme.name;
    const name = document.createElement("input");
    name.className = "input theme-name";
    name.value = initialName;
    name.maxLength = 80;
    name.required = true;
    name.setAttribute("aria-label", `Temanamn, ${theme.name}`);
    const nameField = document.createElement("label");
    nameField.className = "admin-theme-name-field";
    const nameLabel = document.createElement("span");
    nameLabel.textContent = "Temanamn";
    nameField.append(nameLabel, name);

    const description = document.createElement("textarea");
    description.className = "input theme-description";
    description.rows = 3;
    description.maxLength = 500;
    description.value = savedDraft?.description ?? theme.description ?? "";
    description.placeholder = "Kort beskrivning av temaserien...";
    description.setAttribute("aria-label", `Beskrivning av temat ${theme.name}`);
    const descriptionField = document.createElement("label");
    descriptionField.className = "admin-theme-description-field";
    const descriptionLabel = document.createElement("span");
    descriptionLabel.textContent = "Beskrivning";
    descriptionField.append(descriptionLabel, description);

    const colorField = document.createElement("div");
    colorField.className = "admin-theme-color-field";
    const colorLabel = document.createElement("span");
    colorLabel.textContent = "Färg";
    const colorPicker = document.createElement("input");
    colorPicker.type = "color";
    colorPicker.className = "admin-theme-color";
    let selectedColor = creating
      ? theme.color || null
      : savedDraft?.color ?? theme.color ?? null;
    colorPicker.value = selectedColor || themePickerColor(theme.name);
    colorPicker.setAttribute("aria-label", `Färg för temat ${theme.name}`);
    colorPicker.title = "Välj temafärg";
    const resetColor = document.createElement("button");
    resetColor.type = "button";
    resetColor.className = "btn btn-secondary admin-theme-color-reset";
    resetColor.textContent = "Auto";
    resetColor.hidden = selectedColor === null;
    resetColor.setAttribute("aria-label", `Återställ automatisk färg för ${theme.name}`);
    colorPicker.addEventListener("change", () => {
      if (creating) {
        theme.color = colorPicker.value;
      } else {
        selectedColor = colorPicker.value;
      }
      resetColor.hidden = false;
      updateSaveButton();
    });
    resetColor.addEventListener("click", () => {
      if (creating) {
        theme.color = null;
      } else {
        selectedColor = null;
      }
      colorPicker.value = themePickerColor(name.value);
      resetColor.hidden = true;
      updateSaveButton();
    });
    const colorControls = document.createElement("div");
    colorControls.className = "admin-theme-color-controls";
    colorControls.append(colorPicker, resetColor);
    colorField.append(colorLabel, colorControls);
    const count = document.createElement("span");
    count.className = "admin-theme-count";
    count.textContent = `${creating ? draftDrinkIds.size : theme.drinkCount} drinkar`;
    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn btn-secondary";
    save.textContent = "Spara";
    save.disabled = true;
    const updateSaveButton = () => {
      if (creating) theme.name = name.value;
      else editingThemeDraft = { themeId: theme.id, name: name.value, color: selectedColor, description: description.value };
      const nameChanged = !creating && name.value.trim() !== theme.name;
      const colorChanged = !creating && selectedColor !== (theme.color || null);
      const descriptionChanged = !creating && description.value.trim() !== (theme.description || "");
      const canSave = creating
        ? Boolean(name.value.trim())
        : (nameChanged || colorChanged || descriptionChanged) && Boolean(name.value.trim());
      save.disabled = !canSave;
      colorPicker.title = "Välj temafärg";
      save.classList.toggle("btn-primary", canSave);
      save.classList.toggle("btn-secondary", !canSave);
      if ((creating && !theme.color) || (!creating && !selectedColor)) {
        colorPicker.value = themePickerColor(name.value);
      }
      search.placeholder = `Sök drink att lägga till i ${name.value.trim() || "temat"} …`;
    };
    name.addEventListener("input", updateSaveButton);
    description.addEventListener("input", updateSaveButton);
    updateSaveButton();
    save.addEventListener("click", () => {
      if (creating) {
        createTheme(theme, name.value);
      } else {
        update(theme, name.value, selectedColor, description.value);
      }
    });
    const actions = document.createElement("div");
    actions.className = "admin-theme-actions";
    actions.append(save);
    if (!creating) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-danger";
      remove.textContent = "Ta bort tema";
      remove.setAttribute("aria-label", `Ta bort temat ${theme.name}`);
      remove.addEventListener("click", () => removeTheme(theme));
      actions.append(remove);
    }
    row.append(nameField, descriptionField, colorField, count, actions);
    return row;
  }

  function backToThemes() {
    editingThemeId = null;
    editingThemeDraft = null;
    newThemeDraft = null;
    draftDrinkIds.clear();
    selectedThemeKey = null;
    render();
  }

  function makeBackButton() {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn btn-secondary admin-theme-back";
    back.textContent = "Tillbaka";
    back.addEventListener("click", backToThemes);
    return back;
  }

  function render() {
    if (selectedThemeKey && selectedThemeKey !== NO_THEME_KEY && !currentTheme()) {
      selectedThemeKey = null;
    }
    rows.replaceChildren();
    const editingTheme = themes.find((theme) => theme.id === editingThemeId);
    const isEditing = Boolean(editingTheme || newThemeDraft);
    overview.hidden = isEditing;
    addButton.hidden = isEditing;
    if (newThemeDraft) {
      rows.append(makeBackButton());
      rows.append(makeThemeRow(newThemeDraft, { editing: true, creating: true }));
    } else if (editingTheme) {
      rows.append(makeBackButton());
      rows.append(makeThemeRow(editingTheme, { editing: true }));
    } else {
      editingThemeId = null;
      themes.forEach((theme) => rows.append(makeThemeRow(theme)));
      rows.append(makeThemeRow(null, { noTheme: true }));
    }
    renderMembers();
  }

  async function reload() {
    themes = await loadThemes(API_BASE);
    buildThemeColorMap(themes);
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

  async function update(theme, value, color, description) {
    if (busy) return;
    busy = true;
    setStatus("Sparar…");
    try {
      await send(`/themes/${theme.id}`, "PUT", { name: value, color, description });
      editingThemeId = null;
      editingThemeDraft = null;
      selectedThemeKey = null;
      await reload();
      setStatus("");
      showToast("Temat har sparats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte spara temat.", true);
    } finally {
      busy = false;
    }
  }

  async function createTheme(theme, value) {
    if (busy) return;
    busy = true;
    setStatus("Skapar tema…");
    try {
      await send("/themes", "POST", {
        name: value,
        color: theme.color,
        drinkIds: [...draftDrinkIds],
      });
      newThemeDraft = null;
      draftDrinkIds.clear();
      selectedThemeKey = null;
      await reload();
      setStatus("");
      showToast("Temat har skapats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte skapa temat.", true);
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
      editingThemeId = null;
      editingThemeDraft = null;
      selectedThemeKey = null;
      await reload();
      setStatus("");
      showToast("Temat har tagits bort.", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte ta bort temat.", true);
    } finally {
      busy = false;
    }
  }

  async function updateDrinkTheme(drink, themeId, clickedButton = null) {
    if (busy) { if (clickedButton) clickedButton.disabled = false; return; }
    busy = true;
    setStatus("Uppdaterar drinkens tema…");
    try {
      await send(`/drinks/${drink.id}/theme`, "PUT", { themeId });
      search.value = "";
      await reload();
      setStatus("");
      showToast(themeId == null ? "Drinken har tagits bort från temat." : "Drinken har lagts till i temat.", "success");
    } catch (error) {
      if (clickedButton) clickedButton.disabled = false;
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

  addButton.addEventListener("click", () => {
    newThemeDraft = { id: NEW_THEME_KEY, name: "", color: null, drinkCount: 0 };
    draftDrinkIds = new Set();
    editingThemeId = null;
  editingThemeDraft = null;
    selectedThemeKey = NEW_THEME_KEY;
    search.value = "";
    render();
    rows.querySelector(".theme-name").focus();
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
