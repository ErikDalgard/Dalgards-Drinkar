import { loadThemes } from "./theme-catalog.js";

export function createThemeEditor(getKey, onChange, showToast) {
  const rows = document.getElementById("themes-rows");
  const addForm = document.getElementById("theme-add-form");
  const addName = document.getElementById("theme-add-name");
  const status = document.getElementById("themes-status");
  const retry = document.getElementById("themes-retry");
  let themes = [];
  let busy = false;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("error", error);
  }

  function render() {
    rows.replaceChildren();
    themes.forEach((theme) => {
      const row = document.createElement("div");
      row.className = "admin-theme-row";
      const name = document.createElement("input");
      name.className = "input theme-name";
      name.value = theme.name;
      name.maxLength = 80;
      name.required = true;
      name.setAttribute("aria-label", `Temanamn, ${theme.name}`);
      const count = document.createElement("span");
      count.className = "admin-theme-count";
      count.textContent = `${theme.drinkCount} drinkar`;
      const save = document.createElement("button");
      save.type = "button";
      save.className = "btn btn-secondary";
      save.textContent = "Spara namn";
      save.addEventListener("click", () => update(theme, name.value));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-danger";
      remove.textContent = "Ta bort";
      remove.setAttribute("aria-label", `Ta bort temat ${theme.name}`);
      remove.addEventListener("click", () => removeTheme(theme));
      row.append(name, count, save, remove);
      rows.append(row);
    });
  }

  async function reload() {
    themes = await loadThemes(API_BASE);
    render();
    onChange(themes);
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

  retry.addEventListener("click", load);
  return { load };
}
