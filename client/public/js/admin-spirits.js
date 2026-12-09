import { loadSpirits, setSpirits } from "./spirits.js";

export function createSpiritEditor(getKey, showToast, onStateChange = () => {}) {
  const form = document.getElementById("spirits-form");
  const fields = document.getElementById("spirits-fields");
  const rows = document.getElementById("spirits-rows");
  const status = document.getElementById("spirits-status");
  const badge = document.getElementById("spirits-unsaved");
  const save = document.getElementById("spirits-save");
  const discard = document.getElementById("spirits-discard");
  const retry = document.getElementById("spirits-retry");
  let saved = [];
  let busy = false;
  let saving = false;
  let loaded = false;
  let nextId = 0;
  let savedSnapshot = "";

  function readSynonyms(row) {
    return Array.from(row.querySelectorAll(".admin-spirit-keyword"), (chip) => chip.dataset.word);
  }
  function snapshot() {
    return JSON.stringify(Array.from(rows.children, (row) => [
      row.querySelector(".spirit-name").value,
      readSynonyms(row),
    ]));
  }
  function setStatus(message, error = false) {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("error", error);
  }
  function changed() {
    const dirty = loaded && snapshot() !== savedSnapshot;
    save.disabled = discard.disabled = busy || !loaded || !dirty;
    badge.hidden = !dirty;
    setStatus("");
  }
  function renderPreview(row, preview) {
    preview.replaceChildren();
    const words = readSynonyms(row);
    if (!words.length) {
      const empty = document.createElement("span");
      empty.className = "admin-spirit-preview-empty";
      empty.textContent = "Inga sökord än";
      preview.append(empty);
      return;
    }
    words.slice(0, 4).forEach((word) => {
      const tag = document.createElement("span");
      tag.className = "admin-spirit-preview-tag";
      tag.textContent = word;
      preview.append(tag);
    });
    if (words.length > 4) {
      const extra = document.createElement("span");
      extra.className = "admin-spirit-preview-more";
      extra.textContent = `+${words.length - 4}`;
      preview.append(extra);
    }
  }
  function updateSummary(row, name, preview) {
    const title = row.querySelector(".admin-spirit-title");
    const remove = row.querySelector(".admin-spirit-delete");
    const nameValue = name.value.trim();
    title.textContent = nameValue || "Ny spritsort";
    remove.setAttribute("aria-label", `Ta bort spritsort ${nameValue || "utan namn"}`);
    remove.title = `Ta bort spritsort ${nameValue || "utan namn"}`;
    row.querySelector(".admin-spirit-add-word").setAttribute(
      "aria-label",
      `Lägg till sökord för ${nameValue || "spritsort"}`,
    );
    updateEditButton(row);
    renderPreview(row, preview);
  }
  function updateEditButton(row) {
    const button = row.querySelector(".admin-spirit-edit");
    const name = row.querySelector(".spirit-name").value.trim() || "utan namn";
    const editing = row.classList.contains("is-expanded");
    const label = editing
      ? `Stäng redigering av spritsorten ${name}`
      : `Redigera spritsorten ${name}`;
    button.innerHTML = editing
      ? "Stäng"
      : '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
    button.setAttribute("aria-label", label);
    button.title = label;
  }
  function setExpanded(row, expanded) {
    const hasOpenRow = Boolean(row && expanded);
    rows.classList.toggle("is-expanded", hasOpenRow);
    const addBtn = document.getElementById("spirits-add");
    if (addBtn) {
      addBtn.hidden = hasOpenRow;
      addBtn.style.display = hasOpenRow ? "none" : "";
    }

    Array.from(rows.children).forEach((candidate) => {
      const open = candidate === row && expanded;
      const editor = candidate.querySelector(".admin-spirit-editor");
      const preview = candidate.querySelector(".admin-spirit-preview");
      const toggle = candidate.querySelector(".admin-spirit-edit");
      const shouldHide = hasOpenRow && !open;
      candidate.hidden = shouldHide;
      candidate.style.display = shouldHide ? "none" : "";
      candidate.classList.toggle("is-expanded", open);
      editor.hidden = !open;
      preview.hidden = open;
      toggle.setAttribute("aria-expanded", String(open));
      updateEditButton(candidate);
    });
  }
  function addRow(item = { name: "", synonyms: [] }, expanded = false) {
    const id = ++nextId;
    const row = document.createElement("section");
    row.className = "admin-spirit-row";
    const header = document.createElement("div");
    header.className = "admin-spirit-card-head";
    const title = document.createElement("h3");
    title.className = "admin-spirit-title";
    const actions = document.createElement("div");
    actions.className = "admin-spirit-card-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn btn-secondary admin-theme-edit admin-spirit-edit";
    edit.setAttribute("aria-expanded", "false");
    edit.addEventListener("click", () => setExpanded(row, row.querySelector(".admin-spirit-editor").hidden));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "admin-spirit-delete";
    remove.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';
    remove.addEventListener("click", () => {
      const nameValue = row.querySelector(".spirit-name").value.trim() || "utan namn";
      if (!confirm(`Ta bort spritsorten "${nameValue}"?`)) return;
      row.remove();
      setExpanded(null, false);
      changed();
      document.getElementById("spirits-add").focus();
    });
    actions.append(edit, remove);
    header.append(title, actions);
    const preview = document.createElement("div");
    preview.className = "admin-spirit-preview";

    const editor = document.createElement("div");
    editor.className = "admin-spirit-editor";
    editor.hidden = true;
    const nameLabel = document.createElement("label");
    nameLabel.htmlFor = `spirit-name-${id}`;
    nameLabel.textContent = "Spritsort";
    const name = document.createElement("input");
    name.id = nameLabel.htmlFor;
    name.className = "input spirit-name";
    name.value = item.name;
    name.maxLength = 80;
    name.placeholder = "T.ex. Whiskey";
    name.addEventListener("input", () => updateSummary(row, name, preview));

    const wordsLabel = document.createElement("label");
    wordsLabel.textContent = "Sökord";
    const keywords = document.createElement("div");
    keywords.className = "admin-spirit-keywords";
    const chips = document.createElement("div");
    chips.className = "admin-spirit-chips";
    const addWord = document.createElement("div");
    addWord.className = "admin-spirit-word-add";
    const wordInput = document.createElement("input");
    wordInput.type = "text";
    wordInput.id = `spirit-word-input-${id}`;
    wordInput.className = "input spirit-word-input";
    wordInput.maxLength = 100;
    wordInput.placeholder = "Lägg till sökord...";
    const addWordButton = document.createElement("button");
    addWordButton.type = "button";
    addWordButton.className = "btn btn-primary admin-spirit-add-word";
    addWordButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>';
    addWordButton.setAttribute("aria-label", `Lägg till sökord för ${item.name || "spritsort"}`);
    wordsLabel.htmlFor = wordInput.id;
    addWord.append(wordInput, addWordButton);
    keywords.append(wordsLabel, chips, addWord);

    const renderChips = () => renderPreview(row, preview);
    function appendChip(word) {
      const chip = document.createElement("span");
      chip.className = "admin-spirit-keyword";
      chip.dataset.word = word;
      const text = document.createElement("span");
      text.textContent = word;
      const removeWord = document.createElement("button");
      removeWord.type = "button";
      removeWord.className = "admin-spirit-keyword-remove";
      removeWord.textContent = "×";
      removeWord.setAttribute("aria-label", `Ta bort sökord ${word}`);
      removeWord.addEventListener("click", () => {
        chip.remove();
        renderChips();
        changed();
      });
      chip.append(text, removeWord);
      chips.append(chip);
    }
    function addSynonym() {
      const word = wordInput.value.trim();
      if (!word) return;
      const normalized = word.toLocaleLowerCase("sv");
      if (readSynonyms(row).some((existing) => existing.toLocaleLowerCase("sv") === normalized)) {
        wordInput.value = "";
        setStatus("Sökordet finns redan.");
        return;
      }
      if (readSynonyms(row).length >= 100) {
        setStatus("Du kan ha högst 100 sökord per spritsort.", true);
        return;
      }
      appendChip(word);
      wordInput.value = "";
      renderChips();
      changed();
      wordInput.focus();
    }
    item.synonyms.forEach(appendChip);
    addWordButton.addEventListener("click", addSynonym);
    wordInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addSynonym();
      }
    });
    editor.append(nameLabel, name, keywords);
    row.append(header, preview, editor);
    rows.append(row);
    updateSummary(row, name, preview);
    if (expanded) setExpanded(row, true);
    return name;
  }
  function render() {
    rows.replaceChildren();
    saved.forEach((item) => addRow(item, false));
    setExpanded(null, false);
    savedSnapshot = snapshot();
    badge.hidden = true;
    setStatus("");
    save.disabled = discard.disabled = true;
    onStateChange(true);
  }
  async function load() {
    if (busy) return;
    busy = true;
    fields.disabled = true;
    retry.hidden = true;
    try {
      saved = await loadSpirits(API_BASE);
      loaded = true;
      render();
    } catch {
      setStatus("Kunde inte ladda spritsorterna. Försök igen.", true);
      retry.hidden = false;
    } finally {
      busy = false;
      fields.disabled = !loaded;
    }
  }
  form.addEventListener("input", changed);
  document.getElementById("spirits-add").addEventListener("click", () => {
    if (rows.children.length >= 50) {
      setStatus("Du kan ha högst 50 spritsorter.", true);
      return;
    }
    addRow({ name: "", synonyms: [] }, true).focus();
    changed();
  });
  discard.addEventListener("click", () => {
    render();
  });
  retry.addEventListener("click", load);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !loaded) return;
    rows.querySelectorAll(".spirit-word-input").forEach((input) => {
      if (input.value.trim()) input.parentElement.querySelector(".admin-spirit-add-word").click();
    });
    const catalog = [];
    for (const row of rows.children) {
      const name = row.querySelector(".spirit-name").value.trim();
      const synonyms = readSynonyms(row).map((word) => word.trim()).filter(Boolean);
      if (!name) {
        setExpanded(row, true);
        row.querySelector(".spirit-name").focus();
        setStatus("Ange ett namn för varje spritsort.", true);
        return;
      }
      if (!synonyms.length) {
        setExpanded(row, true);
        row.querySelector(".spirit-word-input").focus();
        setStatus("Lägg till minst ett sökord för varje spritsort.", true);
        return;
      }
      catalog.push({ name, synonyms });
    }
    busy = true;
    saving = true;
    onStateChange();
    fields.disabled = true;
    setStatus("Sparar…");
    try {
      const response = await fetch(`${API_BASE}/spirits`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Admin-Key": getKey() },
        body: JSON.stringify(catalog),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Logga in igen för att spara." : data.error || "Kunde inte spara spritsorterna.");
      setSpirits(data);
      saved = data;
      render();
      showToast("Spritsorterna har sparats!", "success");
    } catch (error) {
      setStatus(error.message || "Kunde inte spara. Försök igen.", true);
    } finally {
      busy = false;
      saving = false;
      fields.disabled = false;
      onStateChange();
    }
  });
  return { load, isSaving: () => saving };
}
