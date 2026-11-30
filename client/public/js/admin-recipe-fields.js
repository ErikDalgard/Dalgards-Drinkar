// Keep semicolon-separated API fields; an explicit "# " prefix marks a heading.
function createRecipeFields(kind, label, multiline, options = {}) {
  const container = options.container || document.getElementById(`f-${kind}`);
  const addButton = options.addButton || document.getElementById(`add-${kind}`);
  const headingButton = options.headingButton || document.getElementById(`add-${kind}-heading`);
  const idPrefix = options.idPrefix || `recipe-${kind}`;
  let nextId = 0;

function updateLabels() {
    let number = 0;
    const isSingleEmpty =
      container.children.length === 1 &&
      !container.firstElementChild.querySelector(".admin-recipe-value").value.trim();

    [...container.children].forEach((row) => {
      const isHeading = row.dataset.type === "heading";
      if (isHeading) number = 0;
      else number++;
      const rowLabel = isHeading ? "Rubrik" : `${label} ${number}`;
      row.querySelector("label").textContent = rowLabel;
      row.querySelector("button").setAttribute("aria-label", `Ta bort ${rowLabel.toLowerCase()}`);
      row.querySelector(".admin-drag-handle").style.visibility = isSingleEmpty ? "hidden" : "visible";
      row.querySelector(".admin-recipe-remove").style.visibility = isSingleEmpty ? "hidden" : "visible";
    });
  }

  if (window.Sortable && !container.dataset.sortableReady) {
    container.dataset.sortableReady = "true";
    new Sortable(container, {
      handle: ".admin-drag-handle",
      animation: 160,
      forceFallback: true,
      fallbackOnBody: true,
      fallbackTolerance: 3,
      ghostClass: "is-dragging",
      chosenClass: "is-drag-chosen",
      dragClass: "is-drag-floating",
      onEnd: updateLabels,
    });
  }

function addRow(value = "", focus = false, type = "item") {
    const row = document.createElement("div");
    row.className = "admin-recipe-row";
    row.dataset.type = type;
    row.classList.toggle("admin-recipe-heading-row", type === "heading");

    const header = document.createElement("div");
    header.className = "admin-recipe-row-header";

    const dragHandle = document.createElement("span");
    dragHandle.className = "admin-drag-handle";
    dragHandle.textContent = "⋮⋮";
    dragHandle.title = "Dra för att ändra ordning";
    dragHandle.setAttribute("aria-label", "Dra för att ändra ordning");

    const rowLabel = document.createElement("label");
    const input = document.createElement(multiline ? "textarea" : "input");
    input.id = `${idPrefix}-${nextId++}`;
    rowLabel.htmlFor = input.id;
    input.className = "input admin-recipe-value";
    if (!multiline) input.type = "text";
    input.value = value;
    input.placeholder = type === "heading" ? "T.ex. Bärsyrup" : multiline ? "Beskriv steget…" : "T.ex. 6 cl whiskey";
    if (multiline) input.rows = type === "heading" ? 1 : 2;

    header.append(rowLabel);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "admin-recipe-remove";
    remove.textContent = "Ta bort";
    remove.setAttribute("aria-label", `Ta bort ${rowLabel.textContent.toLowerCase()}`);
    input.addEventListener("input", updateLabels);
    remove.addEventListener("click", () => {
      const rows = [...container.children];
      const index = rows.indexOf(row);
      row.remove();
      if (!container.children.length) addRow();
      updateLabels();
      const next = container.children[Math.min(index, container.children.length - 1)];
      next.querySelector("input, textarea").focus();
    });
    row.append(header, dragHandle, input, remove);
    container.appendChild(row);
    updateLabels();
    if (focus) input.focus();
  }
  function setValue(value) {
    container.replaceChildren();
    // Existing || recipe-group separators remain untouched inside their rows.
    const values = (value || "").split(";").map((item) => item.trim()).filter(Boolean);
    (values.length ? values : [""]).forEach((item) => {
      const heading = item.match(/^#\s+(.+)$/s);
      addRow(heading ? heading[1] : item, false, heading ? "heading" : "item");
    });
  }
  function getValue() {
    return [...container.children].map((row) => {
      const value = row.querySelector(".admin-recipe-value").value.trim();
      if (!value) return "";
      return row.dataset.type === "heading" ? `# ${value}` : value;
    }).filter(Boolean).join(";");
  }
  addButton.addEventListener("click", () => addRow("", true));
  headingButton.addEventListener("click", () => {
    // Reuse the initial/trailing blank row so a new section starts cleanly.
    const last = container.lastElementChild;
    if (last && !last.querySelector(".admin-recipe-value").value.trim()) last.remove();
    addRow("", true, "heading");
  });
  setValue("");
  return { setValue, getValue };
}
window.createRecipeFields = createRecipeFields;