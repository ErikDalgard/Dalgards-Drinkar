import { populateSearchSuggestion } from "./search-suggestions.js";
import { createUnsavedChanges } from "./admin-unsaved.js";
import { createSpiritEditor } from "./admin-spirits.js";
import { createAdminPreview } from "./admin-preview.js";
import { createDrinkVariants } from "./admin-variants.js?v=20261119";
import { createTasteFields } from "./admin-taste-fields.js";
import { renderAdminTimeline } from "./admin-timeline.js?v=20261125-timeline-connections";
import { appendFormattedText, serializeFormattedText } from "./season-banner.js";
import { createThemeEditor } from "./admin-themes.js";
import { THEMES } from "./theme-catalog.js";

// ============================================
// Configuration & State
// ============================================


let adminKey = "";
const ADMIN_KEY_STORAGE_KEY = "dalgardsarkivet-admin-key";
let allDrinks = [];
let categoryCatalog = [];
let toastTimeout = null;
let statusTimeout = null;
let isSaving = false;

const ingredientFields = window.createRecipeFields("ingredients", "Ingrediens", false);
const stepFields = window.createRecipeFields("steps", "Steg", true);
const tasteFields = createTasteFields();
const drinkVariants = createDrinkVariants();
const preview = createAdminPreview();
const drinkForm = document.getElementById("drink-form");
const spiritsForm = document.getElementById("spirits-form");
const themeEditor = createThemeEditor(() => adminKey, () => allDrinks, async () => {
  const drinkHasChanges = unsavedChanges.hasChanges(drinkForm);
  updateThemeOptions(!drinkHasChanges);
  if (!drinkHasChanges) unsavedChanges.markClean(drinkForm);
  await loadDrinks();
}, showToast);
const spiritEditor = createSpiritEditor(() => adminKey, showToast, (clean = false) => {
  if (clean) unsavedChanges.markClean(spiritsForm);
  else unsavedChanges.refresh();
});
const unsavedChanges = createUnsavedChanges([drinkForm, spiritsForm], () => isSaving || spiritEditor.isSaving());

function collectDrink() {
  const primaryIngredients = ingredientFields.getValue();
  const primarySteps = stepFields.getValue();
  const primaryTaste = tasteFields.getValue();
  const variants = drinkVariants.getValue();
  const names = [document.getElementById("f-drink").value.trim(), ...variants.names];
  const ingredients = [primaryIngredients, ...variants.ingredients];
  const steps = [primarySteps, ...variants.steps];
  const tastes = [primaryTaste, ...variants.tastes];
  const servings = [
    Number(document.getElementById("f-servings").value),
    ...variants.servings,
  ];
  const themeSelect = document.getElementById("f-theme");
  const seasonIds = [...document.querySelectorAll("#season-picker-panel input:checked")].map((input) => Number(input.value));
  return {
    date: document.getElementById("f-date").value.trim(),
    drink: names.join(" & "),
    theme: themeSelect.value ? themeSelect.selectedOptions[0]?.textContent || "" : "",
    themeId: themeSelect.value ? Number(themeSelect.value) : null,
    season_ids: seasonIds,
    note: document.getElementById("f-note").value,
    servings: servings.length > 1 ? servings : servings[0],
    ingredients: ingredients.join("||"),
    steps: steps.join("||"),
    taste: tastes.join("||"),
    url: document.getElementById("f-video-url").value,
    photo: document.getElementById("f-photo-url").value,
  };
}

const primaryServings = document.getElementById("f-servings");
const primaryServingsDecrease = document.getElementById("f-servings-decrease");
const primaryServingsIncrease = document.getElementById("f-servings-increase");
function updatePrimaryServingsButtons() {
  const value = Number(primaryServings.value);
  primaryServingsDecrease.disabled = value <= 1;
  primaryServingsIncrease.disabled = value >= Number.MAX_SAFE_INTEGER;
}
primaryServings.addEventListener("input", updatePrimaryServingsButtons);
primaryServings.addEventListener("change", updatePrimaryServingsButtons);
updatePrimaryServingsButtons();
primaryServingsDecrease.addEventListener("click", () => {
  const value = Number(primaryServings.value);
  if (value > 1) {
    primaryServings.value = String(value - 1);
    primaryServings.dispatchEvent(new Event("input", { bubbles: true }));
  }
});
primaryServingsIncrease.addEventListener("click", () => {
  const value = Number(primaryServings.value);
  if (Number.isSafeInteger(value) && value < Number.MAX_SAFE_INTEGER) {
    primaryServings.value = String(value + 1);
    primaryServings.dispatchEvent(new Event("input", { bubbles: true }));
  }
});
function updatePrimaryServingsLabel() {
  const drinkName = document.getElementById("f-drink").value.trim() || "första drinken";
  primaryServings.closest(".recipe-portions").setAttribute("aria-label", `Portioner för ${drinkName}`);
  primaryServings.setAttribute("aria-label", `Antal portioner för ${drinkName}`);
}
document.getElementById("f-drink").addEventListener("input", updatePrimaryServingsLabel);

function updateFormActions() {
  unsavedChanges.refresh();
  const missing = validateForm();
  const disabled = isSaving || missing.length > 0;
  document.querySelectorAll("[data-admin-group], [data-admin-mode]").forEach((button) => {
    button.disabled = isSaving;
  });
  ["submit-btn", "edit-submit-btn", "preview-btn"].forEach((id) => {
    document.getElementById(id).disabled = disabled;
  });
  const hint = document.getElementById("admin-required-hint");
  if (hint) {
    hint.textContent = missing.length
      ? `Fyll i: ${missing.join(", ")} för att förhandsgranska eller spara.`
      : "Förhandsgranska gärna innan du sparar. Ingenting laddas upp förrän du sparar.";
  }
}
document.getElementById("drink-form").addEventListener("input", updateFormActions);
document.getElementById("drink-form").addEventListener("change", updateFormActions);
document.getElementById("preview-btn").addEventListener("click", () => {
  if (isSaving || validateForm().length) return;
  try {
    preview.open(collectDrink(), {
      video: document.getElementById("f-video-file").files[0],
      photo: document.getElementById("f-photo-file").files[0],
    });
  } catch (err) {
    console.log(err);
    showToast("Kunde inte öppna förhandsgranskningen. Försök igen.", "error");
  }
});
updateFormActions();



// ============================================
// Admin Login
// ============================================

async function login(inputKey = document.getElementById("admin-key-input").value.trim(), restoring = false) {
  if (!inputKey) return;

  try {
    // Fråga API:et om nyckeln är rätt
    const res = await fetch(`${API_BASE}/admin/verify`, {
      method: "POST",
      headers: { "X-Admin-Key": inputKey }
    });

    if (!res.ok) {
      if (restoring) {
        document.getElementById("remember-login").checked = false;
        try {
          localStorage.removeItem(ADMIN_KEY_STORAGE_KEY);
        } catch (error) {
          console.error("Kunde inte ta bort den sparade adminnyckeln:", error);
          showToast("Den sparade nyckeln fungerar inte och kunde inte tas bort.", "error");
          return;
        }
        showToast("Den sparade nyckeln fungerar inte längre. Logga in igen.", "error");
      } else {
        showToast("Fel lösenord!", "error");
      }
      return;
    }

    // Om nyckeln var rätt: spara den och visa adminpanelen
    adminKey = inputKey;
    try {
      if (document.getElementById("remember-login").checked) {
        localStorage.setItem(ADMIN_KEY_STORAGE_KEY, inputKey);
      } else {
        localStorage.removeItem(ADMIN_KEY_STORAGE_KEY);
      }
    } catch (error) {
      console.error("Kunde inte uppdatera sparad admininloggning:", error);
      showToast("Inloggad, men kunde inte spara inställningen på den här enheten.", "error");
    }
    document.getElementById("key-section").style.display = "none";
    document.getElementById("admin-logout").hidden = false;
    document.getElementById("admin-panel").style.display = "block";
    document.getElementById("admin-wrap").classList.add("logged-in");

    await Promise.all([loadDrinks(), loadCategoryCatalog()]);
    spiritEditor.load();
    themeEditor.load();
  } catch (err) {
    alert("Kunde inte ansluta till servern.");
  }
}
// Koppla knappen till login-funktionen
document.getElementById("key-save").addEventListener("click", () => login());

// Gör så att man kan trycka Enter i lösenordsfältet
document.getElementById("admin-key-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    login();
  }
});

document.getElementById("admin-logout").addEventListener("click", () => {
  try {
    localStorage.removeItem(ADMIN_KEY_STORAGE_KEY);
  } catch (error) {
    console.error("Kunde inte ta bort den sparade adminnyckeln:", error);
    showToast("Kunde inte ta bort den sparade inloggningen.", "error");
    return;
  }
  window.location.reload();
});

try {
  const rememberedKey = localStorage.getItem(ADMIN_KEY_STORAGE_KEY);
  if (rememberedKey) {
    document.getElementById("remember-login").checked = true;
    login(rememberedKey, true);
  }
} catch (error) {
  console.error("Kunde inte läsa sparad admininloggning:", error);
  showToast("Kunde inte läsa sparad inloggning. Logga in manuellt.", "error");
}

document.getElementById("home-link").addEventListener("click", ()=>{
    window.location.href = "index.html";
})

// ============================================
// Drink Data
// ============================================

async function loadDrinks() {
  const res = await fetch(`${API_BASE}/drinks`);
  allDrinks = await res.json();
  themeEditor.setDrinks();
  renderAdminTimeline(document.getElementById("admin-timeline-content"), allDrinks);
}

async function loadTrash() {
  const list = document.getElementById("trash-drinks-list");
  list.setAttribute("aria-busy", "true");
  list.replaceChildren();
  const skeleton = document.createElement("div");
  skeleton.className = "admin-trash-skeleton";
  skeleton.setAttribute("aria-hidden", "true");
  skeleton.innerHTML = `
      <span class="admin-trash-skeleton-image"></span>
      <span class="admin-trash-skeleton-content">
        <span class="admin-trash-skeleton-line admin-trash-skeleton-title"></span>
        <span class="admin-trash-skeleton-line"></span>
        <span class="admin-trash-skeleton-line admin-trash-skeleton-short"></span>
      </span>`;
  list.appendChild(skeleton);

  try {
    const res = await fetch(`${API_BASE}/admin/drinks/trash`, {
      headers: { "X-Admin-Key": adminKey },
    });
    if (!res.ok) throw new Error(`Kunde inte hämta papperskorgen (${res.status}).`);
    const trashedDrinks = await res.json();
    list.replaceChildren();
    list.removeAttribute("aria-busy");
    if (!trashedDrinks.length) {
      const empty = document.createElement("div");
      empty.className = "admin-trash-empty";
      const icon = document.createElement("span");
      icon.className = "admin-trash-empty-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "✓";
      const title = document.createElement("h3");
      title.textContent = "Papperskorgen är tom";
      const description = document.createElement("p");
      description.textContent = "Drinkar du tar bort visas här i upp till 30 dagar.";
      empty.append(icon, title, description);
      list.appendChild(empty);
      return;
    }

    trashedDrinks.forEach((drink) => {
      const item = document.createElement("article");
      item.className = "admin-trash-item";
      const imageWrap = document.createElement("div");
      imageWrap.className = "admin-trash-image-wrap";
      const placeholder = document.createElement("span");
      placeholder.className = "admin-trash-image-placeholder";
      placeholder.textContent = "Ingen bild";
      imageWrap.appendChild(placeholder);
      if (drink.photo) {
        const image = document.createElement("img");
        image.className = "admin-trash-image";
        image.alt = `Bild på ${drink.drink}`;
        image.hidden = true;
        image.addEventListener("load", () => {
          image.hidden = false;
          placeholder.hidden = true;
        }, { once: true });
        image.addEventListener("error", () => image.remove(), { once: true });
        image.src = `${R2_BASE_URL}${drink.photo}`;
        imageWrap.appendChild(image);
      }

      const details = document.createElement("div");
      details.className = "admin-trash-details";
      const title = document.createElement("h3");
      title.textContent = drink.drink;
      const deleted = document.createElement("p");
      const deletedDate = new Date(`${String(drink.deletedAt).replace(" ", "T")}Z`);
      deleted.textContent = `Borttagen ${Number.isNaN(deletedDate.getTime())
        ? drink.deletedAt
        : deletedDate.toLocaleDateString("sv-SE")}`;
      const remaining = document.createElement("p");
      remaining.className = "admin-trash-countdown";
      remaining.textContent = `${drink.daysRemaining} ${drink.daysRemaining === 1 ? "dag" : "dagar"} kvar`;

      const actions = document.createElement("div");
      actions.className = "admin-trash-actions";
      const restore = document.createElement("button");
      restore.type = "button";
      restore.className = "btn btn-primary";
      restore.textContent = "Återställ";
      restore.addEventListener("click", () => changeTrashItem(drink, "restore", restore));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-danger";
      remove.textContent = "Radera för alltid";
      remove.addEventListener("click", () => changeTrashItem(drink, "permanent", remove));
      actions.append(restore, remove);
      details.append(title, deleted, remaining);
      item.append(imageWrap, details, actions);
      list.appendChild(item);
    });
  } catch (error) {
    console.error("Could not load Recently Deleted:", error);
    list.replaceChildren();
    list.removeAttribute("aria-busy");
    const message = document.createElement("p");
    message.className = "admin-trash-error";
    message.textContent = "Kunde inte hämta papperskorgen. Försök igen.";
    list.appendChild(message);
    showToast(error.message || "Kunde inte hämta papperskorgen.", "error");
  }
}

async function changeTrashItem(drink, action, clickedButton) {
  if (clickedButton.disabled) return;
  if (action === "permanent" &&
      !confirm(`Radera ${drink.drink} för alltid? Det går inte att ångra.`)) return;

  const item = clickedButton.closest(".admin-trash-item");
  const actionButtons = item.querySelectorAll("button");
  const originalLabel = clickedButton.textContent;
  actionButtons.forEach((button) => {
    button.disabled = true;
  });
  clickedButton.textContent = action === "restore" ? "Återställer…" : "Raderar…";
  item.setAttribute("aria-busy", "true");

  try {
    const res = await fetch(`${API_BASE}/admin/drinks/${drink.id}/${action}`, {
      method: action === "restore" ? "POST" : "DELETE",
      headers: { "X-Admin-Key": adminKey },
    });
    if (!res.ok) throw new Error(`Åtgärden misslyckades (${res.status}).`);
    showToast(action === "restore" ? "Drinken har återställts." : "Drinken har raderats permanent.");
    await Promise.all([loadTrash(), loadDrinks()]);
  } catch (error) {
    console.error("Could not update Recently Deleted drink:", error);
    showToast(error.message || "Åtgärden misslyckades.", "error");
  } finally {
    clickedButton.textContent = originalLabel;
    item.removeAttribute("aria-busy");
    actionButtons.forEach((button) => {
      button.disabled = false;
    });
  }
}

let selectedCategoryId = null;
let draftCategoryDrinkIds = new Set();
async function loadCategoryCatalog() {
  const res = await fetch(`${API_BASE}/categories`);
  if (!res.ok) throw new Error("Kunde inte ladda säsonger");
  categoryCatalog = await res.json();
  renderSeasonPicker();
  renderCategoryCatalog();
}
function renderSeasonPicker(selected = null) {
  const panel = document.getElementById("season-picker-panel");
  if (!panel) return;
  const chosen = selected || new Set([...panel.querySelectorAll("input:checked")].map((input) => Number(input.value)));
  panel.replaceChildren();
  const seasonOrder = ["Höst", "Jul", "Midsommar", "Nyår", "Påsk", "Sommar", "Vinter", "Vår"];
  [...categoryCatalog].sort((a, b) => {
    const ai = seasonOrder.indexOf(a.name), bi = seasonOrder.indexOf(b.name);
    return (ai < 0 ? seasonOrder.length : ai) - (bi < 0 ? seasonOrder.length : bi) || a.name.localeCompare(b.name, "sv");
  }).forEach((season) => {
    const label = document.createElement("label"); label.className = "season-picker-chip";
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.value = String(season.id); checkbox.checked = chosen.has(Number(season.id));
    checkbox.addEventListener("change", updateSeasonPickerLabel);
    const text = document.createElement("span"); text.textContent = season.name;
    label.append(checkbox, text); panel.append(label);
  });
  updateSeasonPickerLabel();
}
function updateSeasonPickerLabel() {
  const toggle = document.getElementById("season-picker-toggle");
  const names = [...document.querySelectorAll("#season-picker-panel input:checked")].map((input) => categoryCatalog.find((season) => Number(season.id) === Number(input.value))?.name).filter(Boolean);
  toggle.textContent = names.length ? names.join(", ") : "Välj säsong";
}
document.getElementById("season-picker-toggle")?.addEventListener("click", () => {
  const panel = document.getElementById("season-picker-panel"); panel.hidden = !panel.hidden;
  document.getElementById("season-picker-toggle").setAttribute("aria-expanded", String(!panel.hidden));
});
document.addEventListener("click", (event) => {
  const wrap = document.getElementById("season-multi-select"); if (wrap && !wrap.contains(event.target)) {
    const panel = document.getElementById("season-picker-panel"); panel.hidden = true;
    document.getElementById("season-picker-toggle").setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape") {
  const panel = document.getElementById("season-picker-panel"); if (panel && !panel.hidden) {
    panel.hidden = true; document.getElementById("season-picker-toggle").setAttribute("aria-expanded", "false");
  }
}});
function renderCategoryCatalog() {
  const list = document.getElementById("categories-list");
  if (!list) return;
  list.replaceChildren();
  categoryCatalog.forEach((category) => {
    const row = document.createElement("article"); row.className = "admin-theme-row category-row";
    const name = document.createElement("span"); name.className = "admin-theme-name"; name.textContent = category.name;
    const count = document.createElement("span"); count.className = "admin-theme-count"; count.textContent = `${category.drinkCount} drinkar`;
    const actions = document.createElement("div"); actions.className = "admin-theme-actions";
    const edit = document.createElement("button"); edit.type = "button"; edit.className = "btn btn-secondary admin-theme-edit"; edit.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
    edit.setAttribute("aria-label", `Redigera kategorin ${category.name}`);
    edit.addEventListener("click", () => openCategory(category.id));
    actions.append(edit); row.append(name, count, actions); list.append(row);
  });
  if (selectedCategoryId !== null && !categoryCatalog.some(c => Number(c.id) === Number(selectedCategoryId))) closeCategory();
  else if (selectedCategoryId !== null) renderCategoryDetail();
}
function openCategory(id) {
  selectedCategoryId = Number(id);
  document.getElementById("admin-categories-overview").hidden = true;
  document.getElementById("categories-list").hidden = true;
  document.getElementById("category-drinks-panel").hidden = false;
  draftCategoryDrinkIds.clear();
  document.getElementById("category-drink-search").value = "";
  document.getElementById("category-save-name").textContent = "Spara";
  document.getElementById("category-delete").hidden = false;
  renderCategoryDetail();
  updateCategorySaveButton();
}
function openNewCategory() {
  selectedCategoryId = "new";
  draftCategoryDrinkIds.clear();
  document.getElementById("admin-categories-overview").hidden = true;
  document.getElementById("categories-list").hidden = true;
  document.getElementById("category-drinks-panel").hidden = false;
  document.getElementById("category-edit-name").value = "";
  document.getElementById("category-drink-search").value = "";
  document.getElementById("category-save-name").textContent = "Spara";
  document.getElementById("category-delete").hidden = true;
  renderCategoryDetail();
  updateCategorySaveButton();
}
function closeCategory() {
  selectedCategoryId = null;
  draftCategoryDrinkIds.clear();
  document.getElementById("admin-categories-overview").hidden = false;
  document.getElementById("categories-list").hidden = false;
  document.getElementById("category-drinks-panel").hidden = true;
}
function renderCategoryDetail() {
  const isNew = selectedCategoryId === "new";
  const category = isNew ? null : categoryCatalog.find(c => Number(c.id) === Number(selectedCategoryId));
  if (!isNew && !category) return;
  if (!isNew) document.getElementById("category-edit-name").value = category.name;
  const members = document.getElementById("category-drinks-list"); members.replaceChildren();
  const selectedDrinks = allDrinks.filter(drink => isNew
    ? draftCategoryDrinkIds.has(Number(drink.id))
    : (drink.season_ids || drink.seasonIds || [drink.categoryId]).some((id) => Number(id) === Number(category.id)));
  selectedDrinks.sort((a,b)=>String(b.date).localeCompare(String(a.date))).forEach(drink => {
    const row=document.createElement("div"); row.className="admin-theme-drink-row";
    const info=document.createElement("div"); info.className="admin-theme-drink-info search-suggestion"; populateSearchSuggestion(info,drink);
    const remove=document.createElement("button"); remove.type="button"; remove.className="admin-theme-drink-remove"; remove.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>'; remove.title=`Ta bort ${drink.drink} från kategorin`; remove.setAttribute("aria-label", `Ta bort ${drink.drink} från kategorin`);
    remove.addEventListener("click",async()=>{remove.disabled=true;try{if(isNew){draftCategoryDrinkIds.delete(Number(drink.id));renderCategoryDetail();showToast("Drinken har tagits bort från säsongen.","success");return;}const seasons=(drink.season_ids||drink.seasonIds||[]).filter(id=>Number(id)!==Number(category.id));await categoryRequest(`/drinks/${drink.id}/category`,"PUT",{season_ids:seasons});await Promise.all([loadDrinks(),loadCategoryCatalog()]);showToast("Drinken har tagits bort från säsongen.","success");}catch(error){remove.disabled=false;showCategoryError(error);}});
    row.append(info,remove);members.append(row);
  });
  renderCategorySearchResults();
}
function renderCategorySearchResults() {
  const results=document.getElementById("category-drink-search-results"), input=document.getElementById("category-drink-search");
  results.replaceChildren();
  const isNew=selectedCategoryId === "new";
  const category=categoryCatalog.find(c=>Number(c.id)===Number(selectedCategoryId));
  const query=input.value.trim().toLocaleLowerCase("sv");
  if((!isNew&&!category)||!query){results.classList.remove("open");return;}
  const matches=allDrinks.filter(d=>isNew
    ? !draftCategoryDrinkIds.has(Number(d.id))
    : !(d.season_ids||d.seasonIds||[]).some(id=>Number(id)===Number(category.id)))
    .filter(d=>`${d.drink} ${d.date} ${d.category||""}`.toLocaleLowerCase("sv").includes(query)).slice(0,20);
  if(!matches.length){const empty=document.createElement("div");empty.className="edit-search-empty";empty.textContent="Inga drinkar hittades";results.append(empty);results.classList.add("open");return;}
  matches.forEach(drink=>{const item=document.createElement("button");item.type="button";item.className="edit-search-result search-suggestion";populateSearchSuggestion(item,drink);item.addEventListener("click",async()=>{item.disabled=true;try{if(isNew){draftCategoryDrinkIds.add(Number(drink.id));input.value="";renderCategoryDetail();showToast("Drink tillagd","success");return;}const seasons=[...(drink.season_ids||drink.seasonIds||[]),Number(category.id)];await categoryRequest(`/drinks/${drink.id}/category`,"PUT",{season_ids:seasons});input.value="";await Promise.all([loadDrinks(),loadCategoryCatalog()]);showToast("Drink tillagd","success");}catch(error){item.disabled=false;showCategoryError(error);}});results.append(item);});
  results.classList.add("open");
}
function updateCategorySaveButton() {
  const button = document.getElementById("category-save-name");
  const name = document.getElementById("category-edit-name").value.trim();
  const current = categoryCatalog.find(c => Number(c.id) === Number(selectedCategoryId));
  const changed = selectedCategoryId === "new" ? Boolean(name) : Boolean(current && name && name !== current.name);
  button.disabled = !changed;
  button.classList.toggle("btn-primary", changed);
  button.classList.toggle("btn-secondary", !changed);
}
document.getElementById("category-edit-name")?.addEventListener("input", updateCategorySaveButton);
document.getElementById("category-drink-search")?.addEventListener("input",renderCategorySearchResults);
document.getElementById("category-drinks-close")?.addEventListener("click",closeCategory);
document.getElementById("category-create-button")?.addEventListener("click",openNewCategory);
document.getElementById("category-save-name")?.addEventListener("click",async()=>{try{
  const name=document.getElementById("category-edit-name").value.trim();
  if(selectedCategoryId === "new"){
    const created=await categoryRequest("/categories","POST",{name});
    for(const id of draftCategoryDrinkIds) await categoryRequest(`/drinks/${id}/category`,"PUT",{season_ids:[created.id]});
    await loadDrinks(); await loadCategoryCatalog(); closeCategory();
    showToast("Kategorin har skapats.", "success");
  } else {
    await categoryRequest(`/categories/${selectedCategoryId}`,"PUT",{name});
    await loadCategoryCatalog(); closeCategory();
    showToast("Kategorin har sparats.", "success");
  }
}catch(error){showCategoryError(error);}});
document.getElementById("category-delete")?.addEventListener("click",async()=>{const category=categoryCatalog.find(c=>Number(c.id)===Number(selectedCategoryId));if(!category||!confirm(`Ta bort kategorin ${category.name}? Drinkarna blir utan kategori.`))return;try{await categoryRequest(`/categories/${category.id}`,"DELETE");await loadDrinks();await loadCategoryCatalog();closeCategory();}catch(error){showCategoryError(error);}});
function showCategoryError(error) { const status = document.getElementById("categories-status"); status.textContent = error.message || "Kategorin kunde inte sparas"; status.hidden = false; }
async function categoryRequest(path, method, body) {
  const res = await fetch(`${API_BASE}${path}`, {method, headers:{"Content-Type":"application/json", "X-Admin-Key":adminKey}, body:body ? JSON.stringify(body) : undefined});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Kategorin kunde inte sparas");
  return data;
}

function updateThemeOptions(selectDefault = true) {
  const select = document.getElementById("f-theme");
  const selected = select.value;
  select.replaceChildren(new Option("Inget tema", ""));
  THEMES.forEach((theme) => {
    select.add(new Option(theme.name, String(theme.id)));
  });
  const defaultTheme = THEMES.find((theme) => theme.name.toLocaleLowerCase("sv") === "inget tema");
  if (!selected && defaultTheme && selectDefault) {
    select.value = String(defaultTheme.id);
  } else if ([...select.options].some((option) => option.value === selected)) {
    select.value = selected;
  } else if (defaultTheme && selectDefault) {
    select.value = String(defaultTheme.id);
  }
}


// ============================================
// Mode Selection
// ============================================

let drinkMode = "add";
let catalogMode = "themes";
let pageMode = "timeline";
let seasonBannerLoaded = false;

function selectAdminMode(mode) {
  const group = mode === "add" || mode === "edit" || mode === "trash"
    ? "drinks"
    : mode === "filters" || mode === "themes" || mode === "categories"
      ? "catalogs"
      : mode === "timeline" || mode === "season-banner"
        ? "page"
        : "drinks";
  document.querySelectorAll("[data-admin-group]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.adminGroup === group));
  });
  document.querySelectorAll("[data-admin-mode]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.adminMode === mode));
  });
  document.getElementById("admin-drinks-navigation").hidden = group !== "drinks";
  document.getElementById("admin-catalog-navigation").hidden = group !== "catalogs";
  document.getElementById("admin-page-navigation").hidden = group !== "page";
  document.getElementById("admin-drinks-view").hidden = mode !== "add" && mode !== "edit";
  document.getElementById("admin-trash-view").hidden = mode !== "trash";
  document.getElementById("admin-filters-view").hidden = mode !== "filters";
  document.getElementById("admin-themes-view").hidden = mode !== "themes";
  document.getElementById("admin-categories-view").hidden = mode !== "categories";
  document.getElementById("admin-timeline-view").hidden = mode !== "timeline";
  document.getElementById("admin-season-banner-view").hidden = mode !== "season-banner";
  if (group === "catalogs") catalogMode = mode;
  if (group === "page") pageMode = mode;
  if (mode === "season-banner" && !seasonBannerLoaded) loadSeasonBanner();

  // Switching to filters and back keeps the current drink draft/search intact.
  if (mode === "filters" || mode === "themes" || mode === "categories" || mode === "timeline" || mode === "season-banner" ||
      mode === "trash" || mode === drinkMode) return;
  drinkMode = mode;
  const isEdit = mode === "edit";
  const form = document.getElementById("drink-form");
  document.getElementById("edit-picker-group").style.display = isEdit ? "block" : "none";

  if (isEdit) {
    clearForm();
    editSearch.value = "";
    editResults.classList.remove("open");
    // Show the form once a drink has been selected.
    form.style.display = "none";
    document.getElementById("submit-btn").style.display = "none";
    document.getElementById("edit-submit-btn").style.display = "none";
    document.getElementById("delete-btn").style.display = "none";
  } else {
    clearForm();
    editSearch.value = "";
    editResults.classList.remove("open");
    form.style.display = "grid";
    document.getElementById("submit-btn").style.display = "inline-block";
    document.getElementById("edit-submit-btn").style.display = "none";
    document.getElementById("delete-btn").style.display = "none";
  }
}

function requestAdminMode(mode) {
  if (isSaving) return;
  if (mode !== "filters" && mode !== "themes" && mode !== "categories" && mode !== "timeline" && mode !== "season-banner" &&
      mode !== drinkMode && !unsavedChanges.confirmDiscard(drinkForm)) return;
  selectAdminMode(mode);
}

const seasonBannerEditor = document.getElementById("season-banner-editor");
const seasonBannerExpiry = document.getElementById("season-banner-expiry");
const seasonBannerLinkRow = document.getElementById("season-banner-link-row");
const seasonBannerLinkUrl = document.getElementById("season-banner-link-url");
let savedSeasonBannerRange = null;

function setSeasonBannerEditorText(text) {
  seasonBannerEditor.replaceChildren();
  appendFormattedText(seasonBannerEditor, text);
  
}
function updateSeasonBannerCounter() {
  const visibleLength = seasonBannerEditor.textContent.length;
  const counter = document.getElementById("season-banner-counter");
  counter.textContent = `${visibleLength}/300`;
  counter.classList.toggle("is-over-limit", visibleLength > 300);
}
async function loadSeasonBanner() {
  seasonBannerLoaded = true;
  try {
    const data = await categoryRequest("/settings/season-banner", "GET");
    setSeasonBannerEditorText(data?.text || "");
    if (data?.expiresAt) {
      const date = new Date(data.expiresAt);
      seasonBannerExpiry.value = Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    } else seasonBannerExpiry.value = "";
    updateSeasonBannerCounter();
  } catch (error) {
    seasonBannerLoaded = false;
  }
}
seasonBannerEditor.addEventListener("input", updateSeasonBannerCounter);
seasonBannerEditor.addEventListener("paste", (event) => {
  event.preventDefault();
  const plainText = event.clipboardData?.getData("text/plain") || "";
  document.execCommand("insertText", false, plainText);
  seasonBannerEditor.dispatchEvent(new Event("input", { bubbles: true }));
});
document.querySelectorAll("[data-season-format]").forEach((button) => {
  button.addEventListener("mousedown", (event) => {
    event.preventDefault();
    const selection = window.getSelection();
    savedSeasonBannerRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    if (savedSeasonBannerRange && !seasonBannerEditor.contains(savedSeasonBannerRange.commonAncestorContainer)) savedSeasonBannerRange = null;
  });
  button.addEventListener("click", () => {
    const type = button.dataset.seasonFormat;
    if (type === "link") {
      seasonBannerLinkRow.hidden = false;
      seasonBannerLinkUrl.focus();
      return;
    }
    seasonBannerEditor.focus();
    if (savedSeasonBannerRange) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedSeasonBannerRange);
    }
    document.execCommand(type, false);
    savedSeasonBannerRange = null;
    seasonBannerEditor.dispatchEvent(new Event("input", { bubbles: true }));
  });
});
function validSeasonBannerHref(value) {
  const href = value.trim();
  if (!href) return null;
  if (/^\/(?!\/)/.test(href) || href.startsWith("#")) return href;

  // If it already has a scheme (e.g. https:, http:, javascript:), validate it strictly
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    try {
      const url = new URL(href);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  }

  // Otherwise assume https:// for domain-like input (e.g. www.google.com, dalgardsdrinkar.com/foo)
  if (href.includes(".") && !/\s/.test(href)) {
    try {
      return new URL(`https://${href}`).href;
    } catch {
      return null;
    }
  }

  return null;
}
function applySeasonBannerLink() {
  const href = validSeasonBannerHref(seasonBannerLinkUrl.value);
  if (!href) {
    showToast("Ange en giltig länk (/..., #... eller http/https).", "error");
    seasonBannerLinkUrl.focus();
    return;
  }
  seasonBannerEditor.focus();
  const selection = window.getSelection();
  if (savedSeasonBannerRange) {
    selection.removeAllRanges();
    selection.addRange(savedSeasonBannerRange);
  }
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const selectedText = range && seasonBannerEditor.contains(range.commonAncestorContainer) && !range.collapsed;
  if (selectedText) {
    document.execCommand("createLink", false, href);
    const linkedNode = selection.anchorNode?.nodeType === Node.ELEMENT_NODE
      ? selection.anchorNode
      : selection.anchorNode?.parentElement;
    const anchor = linkedNode?.closest?.("a") || [...seasonBannerEditor.querySelectorAll("a")].find((item) => item.getAttribute("href") === href);
    if (anchor) {
      const caret = document.createRange();
      caret.setStartAfter(anchor);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
    }
  } else {
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.textContent = href;
    if (range && seasonBannerEditor.contains(range.commonAncestorContainer)) {
      range.deleteContents();
      range.insertNode(anchor);
      range.setStartAfter(anchor);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else seasonBannerEditor.appendChild(anchor);
  }
  seasonBannerEditor.dispatchEvent(new Event("input", { bubbles: true }));
  savedSeasonBannerRange = null;
  seasonBannerLinkUrl.value = "";
  seasonBannerLinkRow.hidden = true;
  seasonBannerEditor.focus();
}
document.getElementById("season-banner-link-apply").addEventListener("click", applySeasonBannerLink);
seasonBannerLinkUrl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); applySeasonBannerLink(); }
});
document.getElementById("season-banner-link-cancel").addEventListener("click", () => {
  savedSeasonBannerRange = null;
  seasonBannerLinkUrl.value = "";
  seasonBannerLinkRow.hidden = true;
  seasonBannerEditor.focus();
});
document.getElementById("season-banner-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const response = await saveSeasonBanner(serializeFormattedText(seasonBannerEditor), seasonBannerExpiry.value || null);
  if (response) {
    showToast("Notisen har sparats", "success");
  } else {
    showToast("Kunde inte spara notis", "error");
  }
});
document.getElementById("season-banner-clear").addEventListener("click", async () => {
  setSeasonBannerEditorText("");
  seasonBannerExpiry.value = "";
  updateSeasonBannerCounter();
  const response = await saveSeasonBanner("", null);
  if (response) {
    showToast("Notisen har raderats", "success");
  } else {
    showToast("Kunde inte radera notis", "error");
  }
});
async function saveSeasonBanner(text, expiresAt) {
  try {
    const data = await categoryRequest("/admin/settings/season-banner", "PUT", { text, expiresAt });
    console.log("Sparat:", JSON.stringify(text));
    console.log("Svar:", JSON.stringify(data.text));
    setSeasonBannerEditorText(data.text);
    seasonBannerExpiry.value = data.expiresAt ? new Date(new Date(data.expiresAt).getTime() - new Date(data.expiresAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
    updateSeasonBannerCounter();
    return true;
  } catch (error) {
    return false;
  }
}

document.querySelectorAll("[data-admin-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    requestAdminMode(button.dataset.adminMode);
    if (button.dataset.adminMode === "trash" && !document.getElementById("admin-trash-view").hidden) {
      loadTrash();
    }
  });
});

document.querySelectorAll("[data-admin-group]").forEach((button) => {
  button.addEventListener("click", () => {
    const mode = {
      drinks: drinkMode,
      catalogs: catalogMode,
      page: pageMode,
    }[button.dataset.adminGroup];
    requestAdminMode(mode);
  });
});


// ============================================
// Edit Search
// ============================================

const editSearch = document.getElementById("edit-search");
const editResults = document.getElementById("edit-search-results");

editSearch.addEventListener("input", () => {
  const q = editSearch.value.toLowerCase().trim();

  editResults.innerHTML = "";

  if (!q) {
    editResults.classList.remove("open");
    return;
  }

  const matches = allDrinks
    .filter(
      (d) =>
        d.drink.toLowerCase().includes(q) ||
        d.date.includes(q)
    )
    .slice(0, 20); // Begränsa till 20 träffar

  if (matches.length === 0) {
    editResults.innerHTML =
      '<div class="edit-search-empty">Inga träffar</div>';

    editResults.classList.add("open");
    return;
  }

  matches.forEach((d) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "edit-search-result search-suggestion";
    populateSearchSuggestion(item, d);

    item.addEventListener("click", () => {
      if (isSaving || !unsavedChanges.confirmDiscard(drinkForm)) return;
      editSearch.value = `${d.date} — ${d.drink}`;
      editResults.classList.remove("open");

      document.getElementById("delete-btn").style.display = "inline-block";

      fillForm(d);
    });

    editResults.appendChild(item);
  });

  editResults.classList.add("open");
});

editSearch.addEventListener("focus", () => {
  if (editSearch.value.trim()) {
    editResults.classList.add("open");
  }
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".edit-search-wrap")) {
    editResults.classList.remove("open");
  }
});


// ============================================
// Toast Notifications
// ============================================

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");

  clearTimeout(toastTimeout);

  toast.textContent = message;
  toast.className = `toast ${type} show`;

  toastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

function setStatus(message, progress = null) {
  clearTimeout(statusTimeout);
  statusTimeout = null;
  const statusEl = document.getElementById("status-msg");
  const statusText = document.getElementById("status-text");
  const statusProgress = document.getElementById("status-progress");

  statusText.textContent = message;
  statusEl.style.display = "flex";

  if (progress === null) {
    statusProgress.hidden = true;
    statusProgress.removeAttribute("aria-valuenow");
    return;
  }

  const value = Math.max(0, Math.min(100, progress));
  statusProgress.hidden = false;
  statusProgress.style.setProperty("--progress", `${value}%`);
  statusProgress.setAttribute("aria-valuenow", String(value));
}

function clearStatus() {
  clearTimeout(statusTimeout);
  statusTimeout = null;
  const statusEl = document.getElementById("status-msg");
  const statusText = document.getElementById("status-text");
  const statusProgress = document.getElementById("status-progress");

  statusText.textContent = "";
  statusEl.style.display = "none";
  statusProgress.hidden = true;
  statusProgress.style.setProperty("--progress", "0%");
  statusProgress.setAttribute("aria-valuenow", "0");
}


// ============================================
// Form Helpers
// ============================================

function clearForm() {
  preview.close();
  ingredientFields.setValue("");
  stepFields.setValue("");
  tasteFields.setValue("");
  drinkVariants.setValue({});
  [
    "f-date",
    "f-drink",
    "f-theme",
    "f-note",
    "f-servings",
    "f-video-url",
    "f-photo-url",
    "f-id",
  ].forEach((id) => {
    document.getElementById(id).value = "";
  });
  renderSeasonPicker(new Set());
  document.getElementById("f-servings").value = "1";
  updatePrimaryServingsButtons();
  updatePrimaryServingsLabel();

  document.getElementById("f-video-file").value = "";
  document.getElementById("f-photo-file").value = "";

  const videoFilenameEl = document.getElementById("f-video-filename");
  videoFilenameEl.classList.remove("file-name-with-video");
  videoFilenameEl.textContent =
    "Ingen fil vald";

  const photoFilenameEl = document.getElementById("f-photo-filename");
  photoFilenameEl.classList.remove("file-name-with-photo");
  photoFilenameEl.textContent = "Ingen fil vald";
  unsavedChanges.markClean(drinkForm);
  updateFormActions();
}

function renderExistingVideo(videoFilenameEl, videoUrl, filename) {
  videoFilenameEl.classList.remove("file-name-with-video");
  if (!videoUrl) {
    videoFilenameEl.textContent = "Ingen fil vald";
    return;
  }

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "file-video-preview-toggle";
  toggle.textContent = filename;
  toggle.setAttribute("aria-label", `Visa och spela upp videon ${filename}`);
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "admin-existing-video-preview");

  const video = document.createElement("video");
  video.id = "admin-existing-video-preview";
  video.className = "file-video-preview";
  video.controls = true;
  video.playsInline = true;
  video.preload = "none";
  video.src = `${R2_BASE_URL}${videoUrl}`;
  video.hidden = true;

  toggle.addEventListener("click", () => {
    if (!video.hidden) {
      video.pause();
      video.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      return;
    }

    video.hidden = false;
    video.preload = "metadata";
    toggle.setAttribute("aria-expanded", "true");
    video.play().catch((error) => {
      console.error("Kunde inte spela upp videon:", error);
      showToast("Kunde inte spela upp videon automatiskt. Tryck på uppspelningsknappen.", "error");
    });
  });

  videoFilenameEl.classList.add("file-name-with-video");
  videoFilenameEl.replaceChildren(toggle, video);
}

function renderExistingPhoto(photoFilenameEl, photoUrl, filename) {
  photoFilenameEl.classList.remove("file-name-with-photo");
  if (!photoUrl) {
    photoFilenameEl.textContent = "Ingen fil vald";
    return;
  }

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "file-photo-preview-toggle";
  toggle.textContent = filename;
  toggle.setAttribute("aria-label", `Visa förhandsvisning av bilden ${filename}`);
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "admin-existing-photo-preview");

  const image = document.createElement("img");
  image.id = "admin-existing-photo-preview";
  image.className = "file-photo-preview";
  image.alt = `Förhandsvisning av ${filename}`;
  image.hidden = true;

  toggle.addEventListener("click", () => {
    image.hidden = !image.hidden;
    toggle.setAttribute("aria-expanded", String(!image.hidden));
    if (!image.hidden && !image.hasAttribute("src")) {
      image.src = `${R2_BASE_URL}${photoUrl}`;
    }
  });

  photoFilenameEl.classList.add("file-name-with-photo");
  photoFilenameEl.replaceChildren(toggle, image);
}

function fillForm(d) {
  preview.close();
  document.getElementById("f-id").value = d.id;
  document.getElementById("f-date").value = d.date;
  const drinkNames = String(d.drink || "").split("&").map((value) => value.trim());
  document.getElementById("f-drink").value = drinkNames[0] || "";
  updatePrimaryServingsLabel();
  document.getElementById("f-theme").value = d.themeId == null ? "" : String(d.themeId);
  renderSeasonPicker(new Set((d.season_ids || d.seasonIds || (d.categoryId == null ? [] : [d.categoryId])).map(Number)));
  document.getElementById("f-note").value = d.note;
  const servings = Array.isArray(d.servings) ? d.servings : null;
  document.getElementById("f-servings").value = String(servings?.[0] ?? d.servings ?? 1);
  updatePrimaryServingsButtons();
  const ingredientGroups = String(d.ingredients || "").split("||").map((value) => value.trim());
  const stepGroups = String(d.steps || "").split("||").map((value) => value.trim());
  ingredientFields.setValue(ingredientGroups[0] || "");
  stepFields.setValue(stepGroups[0] || "");
  const tasteGroups = String(d.taste || "").split("||").map((value) => value.trim());
  tasteFields.setValue(tasteGroups[0] || "");
  drinkVariants.setValue(d);
  document.getElementById("f-video-url").value = d.url;
  document.getElementById("f-photo-url").value = d.photo;

  // Visa befintliga filnamn
  const videoFilename = d.url
    ? decodeURIComponent(d.url.split("/").pop())
    : "Ingen fil vald";

  const photoFilename = d.photo
    ? decodeURIComponent(d.photo.split("/").pop())
    : "Ingen fil vald";

  document.getElementById("f-video-file").value = "";
  document.getElementById("f-photo-file").value = "";

const videoFilenameEl = document.getElementById("f-video-filename");
const photoFilenameEl = document.getElementById("f-photo-filename");

renderExistingVideo(videoFilenameEl, d.url, videoFilename);
renderExistingPhoto(photoFilenameEl, d.photo, photoFilename);

  // Visa redigeringsknappar
  document.getElementById("submit-btn").style.display = "none";
  document.getElementById("edit-submit-btn").style.display = "inline-block";
  document.getElementById("delete-btn").style.display = "inline-block";

  // Visa formuläret
  document.getElementById("drink-form").style.display = "grid";
  unsavedChanges.markClean(drinkForm);
  updateFormActions();
}

function validateForm() {
  const date = document.getElementById("f-date").value.trim();
  const drink = document.getElementById("f-drink").value.trim();

  const videoFile = document.getElementById("f-video-file").files[0];
  const photoFile = document.getElementById("f-photo-file").files[0];

  const existingVideo =
    document.getElementById("f-video-url").value.trim();

  const existingPhoto =
    document.getElementById("f-photo-url").value.trim();

  const missing = [];
  const servings = Number(document.getElementById("f-servings").value);
  if (!tasteFields.isComplete()) missing.push("Smakprofil – välj alla fem värden eller rensa profilen");
  if (!drinkVariants.isComplete()) missing.push("Ytterligare drink – ange namn, ett positivt portionsantal och en hel smakprofil eller rensa den");

  if (!date) missing.push("Datum");
  if (!drink) missing.push("Drinknamn");
  if (!Number.isSafeInteger(servings) || servings < 1) missing.push("Portioner (ett positivt heltal) för första drinken");

  if (!videoFile && !existingVideo) {
    missing.push("Video");
  }

  if (!photoFile && !existingPhoto) {
    missing.push("Poster-bild");
  }

  return missing;
}


// ============================================
// File Inputs
// ============================================

document.getElementById("f-video-file").addEventListener("change", (e) => {
  const file = e.target.files[0];

  const filename = document.getElementById("f-video-filename");
  filename.classList.remove("file-name-with-video");
  filename.textContent = file?.name || "Ingen fil vald";
});

document.getElementById("f-photo-file").addEventListener("change", (e) => {
  const file = e.target.files[0];

  const filename = document.getElementById("f-photo-filename");
  filename.classList.remove("file-name-with-photo");
  filename.textContent = file?.name || "Ingen fil vald";
});


// ============================================
// File Upload
// ============================================

async function uploadFile(file,type,onProgress=()=>{},onStage=()=>{}) {
  const date=document.getElementById("f-date").value;

  // Bilder komprimeras i webbläsaren före vanlig upload.
  if (type!=="Video") {
    try {
      const { compressImageBeforeUpload } = await import("./admin-image-compressor.js");
      file = await compressImageBeforeUpload(file, {
        onProgress: (pct, message) => {
          onStage(message, 5 + Math.round(pct * 0.25));
        }
      });
    } catch (err) {
      console.warn("Bildkomprimering hoppades över, laddar upp original:", err);
    }

    const data=await new Promise((resolve,reject)=>{
      const request=new XMLHttpRequest();
      request.open("POST",`${API_BASE}/upload?filename=${encodeURIComponent(file.name)}&date=${encodeURIComponent(date)}`);
      request.setRequestHeader("X-Admin-Key",adminKey);
      request.setRequestHeader("Content-Type",file.type||"application/octet-stream");
      request.upload.onprogress=(event)=>{
        if(event.lengthComputable) onProgress(event.loaded, file.size);
      };
      request.onload=()=>{
        if(request.status<200||request.status>=300) {
          reject(new Error(`${type}-uppladdning misslyckades (${request.status}): ${request.responseText}`));
          return;
        }
        try {
          onProgress(file.size, file.size);
          resolve(JSON.parse(request.responseText));
        } catch {
          reject(new Error(`${type}-uppladdningen returnerade ett ogiltigt svar.`));
        }
      };
      request.onerror=()=>reject(new Error(`Nätverksfel vid uppladdning av ${type.toLowerCase()}.`));
      request.onabort=()=>reject(new Error(`${type}-uppladdningen avbröts.`));
      request.send(file);
    });
    if(!data.url) throw new Error(`${type}-uppladdningen returnerade ingen URL.`);
    return data.url;
  }

  // Video: komprimera om möjligt, annars ladda upp originalet som vanligt
  try {
    onStage("Komprimerar video...", 5);
    const { compressVideo } = await import("./admin-video-compressor.js");
    file = await compressVideo(file, (pct) => {
      onStage(`Komprimerar video (${pct}%)...`, 5 + Math.round(pct * 0.25));
    });
  } catch (err) {
    console.warn("Videokomprimering hoppades över, laddar upp original:", err);
  }

  onStage("Laddar upp video...", 30);

  // Video: multipart, 10 MB per del
  const CHUNK_SIZE=10*1024*1024;
  const totalChunks=Math.ceil(file.size/CHUNK_SIZE);

  let startRes;
  try {
    startRes=await fetch(`${API_BASE}/upload/start?filename=${encodeURIComponent(file.name)}&date=${encodeURIComponent(date)}`,{
      method:"POST",
      headers:{"X-Admin-Key":adminKey}
    });
  } catch(err) {
    throw new Error("Kunde inte starta videouppladdningen. Kontrollera internetanslutningen.");
  }

  if(!startRes.ok) throw new Error(`Kunde inte starta videouppladdningen (${startRes.status}): ${await startRes.text()}`);

  const {key,uploadId}=await startRes.json();
  const parts=[];

  try {
    for(let i=0;i<totalChunks;i++) {
      const partNumber=i+1;
      const chunk=file.slice(i*CHUNK_SIZE,Math.min((i+1)*CHUNK_SIZE,file.size));
      let uploaded=null;
      let lastError=null;
      for(let attempt=1;attempt<=3;attempt++) {
        try {
          uploaded=await new Promise((resolve,reject)=>{
            const request=new XMLHttpRequest();
            request.open("PUT",`${API_BASE}/upload/part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`);
            request.setRequestHeader("X-Admin-Key",adminKey);
            request.setRequestHeader("Content-Type","application/octet-stream");
            request.upload.onprogress=(event)=>{
              if(event.lengthComputable) {
                onProgress(i*CHUNK_SIZE+event.loaded, file.size);
              }
            };
            request.onload=()=>{
              if(request.status<200||request.status>=300) {
                reject(new Error(`${request.status}: ${request.responseText}`));
                return;
              }
              try {
                resolve(JSON.parse(request.responseText));
              } catch(err) {
                reject(new Error("Servern returnerade ett ogiltigt svar för videodelen."));
              }
            };
            request.onerror=()=>reject(new Error("Nätverksfel vid uppladdning av videodel."));
            request.onabort=()=>reject(new Error("Uppladdningen avbröts."));
            request.send(chunk);
          });
          break;
        } catch(err) {
          lastError=err;
          console.error(`Part ${partNumber} attempt ${attempt} failed`,err);
          if(attempt<3) await new Promise(r=>setTimeout(r,1000*attempt));
        }
      }

      if(!uploaded) throw new Error(`Del ${partNumber}/${totalChunks} misslyckades: ${lastError?.message||"okänt fel"}`);
      parts.push(uploaded);
      onProgress(Math.min(file.size,parts.length*CHUNK_SIZE), file.size);
    }

    onStage("Slutför videouppladdningen...", 90);
    const completeRes=await fetch(`${API_BASE}/upload/complete?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`,{
      method:"POST",
      headers:{
        "X-Admin-Key":adminKey,
        "Content-Type":"application/json"
      },
      body:JSON.stringify({parts})
    });

    if(!completeRes.ok) throw new Error(`Kunde inte slutföra videon (${completeRes.status}): ${await completeRes.text()}`);

    const data=await completeRes.json();

    return data.url;

  } catch(err) {
    try {
      await fetch(`${API_BASE}/upload/abort?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`,{
        method:"POST",
        headers:{"X-Admin-Key":adminKey}
      });
    } catch(abortErr) {
      console.error("Abort failed",abortErr);
    }

    throw err;
  }
}

// ============================================
// Add / Edit Drink
// ============================================

document.getElementById("drink-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (isSaving) return;

  const missing = validateForm();

  if (missing.length > 0) {
    showToast(`Fyll i: ${missing.join(", ")}`, "error");
    return;
  }

  const statusEl = document.getElementById("status-msg");
  const submitBtn = document.getElementById("submit-btn");
  const editSubmitBtn = document.getElementById("edit-submit-btn");

  try {
    isSaving = true;
    updateFormActions();
    const videoFile =
      document.getElementById("f-video-file").files[0];

    const photoFile =
      document.getElementById("f-photo-file").files[0];

    let videoUrl =
      document.getElementById("f-video-url").value;

    let photoUrl =
      document.getElementById("f-photo-url").value;
    const activeTotals={Video:videoFile?.size||0,Bild:photoFile?.size||0};
    const uploadedBytes={Video:0,Bild:0};
    let overallProgress=2;
    const updateOverallStatus=(message,progress)=>{
      overallProgress=Math.max(overallProgress,progress);
      setStatus(message,overallProgress);
    };
    updateOverallStatus("Förbereder uppladdningen...",2);

    const reportUploadProgress=(type,bytes,totalBytes)=>{
      if(totalBytes) activeTotals[type]=totalBytes;
      uploadedBytes[type]=Math.max(uploadedBytes[type],bytes);
      const denom=activeTotals.Video+activeTotals.Bild;
      const ratio=denom
        ? (uploadedBytes.Video+uploadedBytes.Bild)/denom
        : 1;
      const label=type==="Video"?"Laddar upp video...":"Laddar upp bild...";
      const fileProgress=activeTotals[type]
        ? Math.min(100,Math.round(bytes/activeTotals[type]*100))
        : 100;
      updateOverallStatus(`${label} ${fileProgress}%`,30+Math.round(ratio*58));
    };

    if (videoFile) {
      updateOverallStatus("Laddar upp video...",5);
      videoUrl = await uploadFile(
        videoFile,
        "Video",
        (bytes,totalBytes)=>reportUploadProgress("Video",bytes,totalBytes),
        (message,progress=88)=>updateOverallStatus(message,progress)
      );
    }

    if (photoFile) {
      updateOverallStatus(
        "Förbereder bild...",
        videoFile?75:5
      );
      photoUrl = await uploadFile(
        photoFile,
        "Bild",
        (bytes,totalBytes)=>reportUploadProgress("Bild",bytes,totalBytes),
        (message,progress=88)=>updateOverallStatus(message,progress)
      );
    }

    const payload = { ...collectDrink(), url: videoUrl, photo: photoUrl };
    const id = document.getElementById("f-id").value;
    const isEdit = !!id;

    updateOverallStatus("Sparar drinken...",95);
    const res = await fetch(
      `${API_BASE}/drinks${isEdit ? "/" + id : ""}`,
      {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Key": adminKey,
        },
        body: JSON.stringify(payload),
      }
    );

    if (!res.ok) {
      throw new Error("Sparande misslyckades");
    }

    showToast(isEdit ? "Ändrad!" : "Tillagd!", "success");

    statusTimeout=setTimeout(clearStatus,1500);

    clearForm();
    if (isEdit) {
      selectAdminMode("add");
      document.getElementById("edit-picker-group").style.display = "none";
      document.getElementById("submit-btn").style.display = "inline-block";
      document.getElementById("edit-submit-btn").style.display = "none";
      document.getElementById("delete-btn").style.display = "none";

      editSearch.value = "";
      editResults.classList.remove("open");
    }

    document.getElementById("f-video-file").value = "";
    document.getElementById("f-photo-file").value = "";

    document.getElementById("submit-btn").style.display = "inline-block";
    document.getElementById("edit-submit-btn").style.display = "none";
    document.getElementById("delete-btn").style.display = "none";

    loadDrinks();
  } catch (err) {
    console.error("Save failed:", err);

      clearStatus();

      showToast(
        "Fel: " + (err.message || "Något gick fel"),
        "error");
  }
  finally {
    isSaving = false;
    updateFormActions();
  }
});


// ============================================
// Delete Drink
// ============================================

document.getElementById("delete-btn").addEventListener("click", async () => {
  const deleteButton = document.getElementById("delete-btn");
  const id = document.getElementById("f-id").value;

  if (!id || deleteButton.disabled) return;

  if (!confirm("Flytta drinken till papperskorgen? Den kan återställas i 30 dagar innan den raderas permanent.")) {
    return;
  }

  const originalLabel = deleteButton.textContent;
  deleteButton.disabled = true;
  deleteButton.textContent = "Flyttar…";

  try {
    const res = await fetch(`${API_BASE}/drinks/${id}`, {
      method: "DELETE",
      headers: {
        "X-Admin-Key": adminKey,
      },
    });
    if (!res.ok) throw new Error(`Kunde inte flytta drinken till papperskorgen (${res.status}).`);

    showToast("Flyttad till papperskorgen.");
    clearForm();
    loadDrinks();

    editSearch.value = "";
    editResults.classList.remove("open");

    selectAdminMode("add");
    document.getElementById("edit-picker-group").style.display = "none";

    document.getElementById("submit-btn").style.display = "inline-block";
    document.getElementById("edit-submit-btn").style.display = "none";
    document.getElementById("delete-btn").style.display = "none";
  } catch (error) {
    console.error("Could not move drink to trash:", error);
    showToast(error.message || "Kunde inte flytta drinken till papperskorgen.", "error");
  } finally {
    deleteButton.disabled = false;
    deleteButton.textContent = originalLabel;
  }
});


// ============================================
// Utility Functions
// ============================================

function escapeHtml(str) {
  const d = document.createElement("div");

  d.textContent = str ?? "";

  return d.innerHTML;
}

function hashHue(str) {
  let hash = 0;

  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }

  return Math.abs(hash) % 360;
}
