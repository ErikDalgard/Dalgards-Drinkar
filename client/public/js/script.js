import { compareDrinks } from "./utils.js";
import { buildThemeColorMap, themePickerColor } from "./themes.js";
import { createFilterLinks } from "./filter-links.js";
import { createFilters } from "./filters.js";
import { openIceGame } from "./ice-game.js";
import { makeCard } from "./cards.js";
import { createDrinkPage } from "./dialogs.js";
import { createDrinkNavigation } from "./drink-links.js";
import { createSearchSuggestions } from "./search-suggestions.js";
import { loadSpirits } from "./spirits.js";
import { loadThemes } from "./theme-catalog.js";
import { initNewYearTheme, attachNewYearFilter } from "./new-year.js";
import { createFavoriteMilestones } from "./favorite-milestones.js";
import { appendFormattedText } from "./season-banner.js";

let allVideos = [];
const PAGE_SIZE = 24;
let renderedCardLimit = PAGE_SIZE;
let animateCardsFrom = null;
let filters;
let filterLinks;
let drinkPage;
let drinkNavigation;
let searchSuggestions;
let analyticsTimer = null;
let themeCatalog = [];
let initialRenderComplete = false;
let cardImageObserver = null;
let bottomEggObserver = null;
function reportPageView() {
    fetch(`${API_BASE}/analytics/event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            event: "page_view",
            page: "archive",
        }),
        keepalive: true,
    }).catch(() => {});
}
function reportArchiveFilters(state) {
    clearTimeout(analyticsTimer);
    analyticsTimer = setTimeout(() => {
        fetch(`${API_BASE}/analytics/event`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                event: "archive_filters",
                theme: state.theme,
                category: state.category,
                favoritesOnly: state.favoritesOnly,
                spirits: state.spirits,
                tastes: state.tastes,
                search: state.search,
                resultCount: state.resultCount,
            }),
            keepalive: true,
        }).catch(() => {});
    }, 500);
}
async function init() {
    reportPageView();
    let categoryCatalog = [];
    try {
        const [res, themes, categories, , seasonBanner] = await Promise.all([
            fetch(`${API_BASE}/drinks`),
            loadThemes(API_BASE),
            fetch(`${API_BASE}/categories`).then(r => r.ok ? r.json() : []),
            loadSpirits(API_BASE),
            fetch(`${API_BASE}/settings/season-banner`).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        allVideos = await res.json();
        themeCatalog = themes;
        categoryCatalog = categories;
        const bannerText = typeof seasonBanner?.text === "string" ? seasonBanner.text.trim() : "";
        const bannerExpiry = seasonBanner?.expiresAt ? Date.parse(seasonBanner.expiresAt) : null;
        if (bannerText && (bannerExpiry === null || (!Number.isNaN(bannerExpiry) && bannerExpiry >= Date.now()))) {
            const bannerTextContainer = document.getElementById("season-banner-text");
            bannerTextContainer.replaceChildren();
            appendFormattedText(bannerTextContainer, bannerText);
            document.getElementById("season-banner").hidden = false;
        }
    }
    catch (err) {
        console.error(err);
        document.documentElement.classList.remove("drink-page-loading");
        document.body.classList.add("archive-unavailable");
        document.getElementById("load-error").hidden = false;
        document.getElementById("load-error-title").focus({ preventScroll: true });
        return;
    }
    const themeNames = themeCatalog.map((theme) => theme.name);
    buildThemeColorMap(themeCatalog);
    filters = createFilters(themeNames, () => {
        resetRenderedCardLimit();
        animateCardsFrom = null;
        filterLinks?.update();
        render();
    }, allVideos, reportArchiveFilters, categoryCatalog);
    attachNewYearFilter(filters);
    drinkPage = createDrinkPage(
        (theme) => drinkNavigation.whenClosed(() => filters.filterByTheme(theme)),
        () => drinkNavigation.close(),
        (spirit) => drinkNavigation.whenClosed(() => filters.filterBySpirit(spirit)),
        undefined,
        allVideos,
        (drink, excludedRecommendationIds, sourceCard) => drinkNavigation.open(drink, excludedRecommendationIds, sourceCard),
    );
    drinkNavigation = createDrinkNavigation(allVideos, drinkPage);
    searchSuggestions = createSearchSuggestions(drinkNavigation.open);
    filterLinks = createFilterLinks(filters);
    createFavoriteMilestones({ videos: allVideos, filters });
    filterLinks.restore();
    drinkNavigation.restore();
    document.documentElement.classList.remove("drink-page-loading");
}
function resetRenderedCardLimit() {
    renderedCardLimit = PAGE_SIZE;
}
function render() {
    const filtered = filters.apply(allVideos);
    searchSuggestions?.update(filtered);
    renderedCardLimit = Math.min(renderedCardLimit, Math.max(PAGE_SIZE, filtered.length));
    const totalBatches = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const end = renderedCardLimit;
    const sortSelect = document.getElementById("sort-order");
    sortSelect.title = `Sortering: ${sortSelect.selectedOptions[0].textContent}`;
    filtered.sort((a, b) => compareDrinks(a, b, sortSelect.value));
    const pageItems = filtered.slice(0, end);
    renderThemeSpotlight();
    const grid = document.getElementById("grid");
    cardImageObserver?.disconnect();
    cardImageObserver = null;
    grid.innerHTML = "";
    grid.setAttribute("aria-busy", "false");
    grid.removeAttribute("aria-label");
    const animationStart = animateCardsFrom;
    animateCardsFrom = null;
    if ("IntersectionObserver" in window) {
        cardImageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const image = entry.target;
                image.src = image.dataset.src;
                delete image.dataset.src;
                observer.unobserve(image);
                if (image.complete) image.classList.add("loaded");
            });
        }, { rootMargin: "1000px 0px" });
    }
    pageItems.forEach((v, index) => {
        const loadImage = (image, url) => {
            if (index < 10 || !cardImageObserver) {
                image.src = url;
                return;
            }
            image.dataset.src = url;
            cardImageObserver.observe(image);
        };
        const card = makeCard(v, {
            onOpen: drinkNavigation.open,
            onThemeSelect: filters.filterByTheme,
            loadImage,
        });
        if (animationStart !== null && index >= animationStart) {
            card.classList.add("card-entering");
            card.style.setProperty("--card-entry-delay", `${Math.min(index - animationStart, 7) * 35}ms`);
        }
        grid.appendChild(card);
    });
    document.getElementById("count").textContent =
        `Visar ${filtered.length} av ${allVideos.length} drinkar`;
    const empty = document.getElementById("empty");
    empty.style.display = filtered.length ? "none" : "block";
    const gameTrigger = empty.querySelector(".empty-game-trigger");
    const searchTerm = filters.getState().search.trim().toLowerCase();
    const alcoholFreeEasterEgg = !filtered.length && checkAlcoholFreeSearch(searchTerm, {
        onPourStrong: () => {
            document.getElementById("empty-reset").click();
            const randomDrink = allVideos[Math.floor(Math.random() * allVideos.length)];
            if (randomDrink) drinkNavigation.open(randomDrink);
        },
        onReset: () => {
            document.getElementById("empty-reset").click();
        },
    });
    gameTrigger.hidden = filtered.length !== 0 || alcoholFreeEasterEgg || filters.getState().favoritesOnly;
    if (!gameTrigger.dataset.bound) {
        gameTrigger.dataset.bound = "true";
        gameTrigger.addEventListener("click", () => openIceGame());
    }
    if (!filtered.length && filters.getState().favoritesOnly) {
        const hasFavorites = filters.getFavoriteCount() > 0;
        document.getElementById("empty-title").textContent = hasFavorites
            ? "Inga favoriter matchar dina övriga filter."
            : "Du har inte sparat några favoriter än.";
        document.getElementById("empty-reset").textContent = hasFavorites
            ? "Rensa sökning och filter" : "Visa alla drinkar";
    } 
    else {
        document.getElementById("empty-title").textContent = "Inga drinkar hittades!";
        document.getElementById("empty-reset").textContent = "Rensa filter";
    }
    renderLoadMore(totalBatches);
    updateBottomScrollEgg();
    if (!initialRenderComplete) {
        initialRenderComplete = true;
        if (document.documentElement.classList.contains("is-standalone")) {
            document.dispatchEvent(new Event("app:initial-render"));
        }
    }
}
function updateBottomScrollEgg() {
    bottomEggObserver?.disconnect();
    bottomEggObserver = null;
    const footer = document.querySelector(".site-footer");
    const state = filters.getState();
    const noFilters = !state.theme && !state.category && !state.favoritesOnly && !state.spirits.length && !state.tastes.length && !state.search.trim() && !state.dateFrom && !state.dateTo;
    const renderedCount = document.querySelectorAll("#grid .card").length;
    const allRendered = allVideos.length >= PAGE_SIZE && renderedCount === allVideos.length && !document.querySelector("#pagination .load-more");
    if (!footer || !noFilters || !allRendered || sessionStorage.getItem("bottom-scroll-egg-shown")) return;
    bottomEggObserver = new IntersectionObserver((entries, observer) => {
        if (!entries.some(entry => entry.isIntersecting) || sessionStorage.getItem("bottom-scroll-egg-shown")) return;
        sessionStorage.setItem("bottom-scroll-egg-shown", "1");
        observer.disconnect();
        bottomEggObserver = null;
        showBottomScrollEgg(allVideos.length);
    }, { threshold: 0.25 });
    bottomEggObserver.observe(footer);
}
function showBottomScrollEgg(totalCount) {
    const toast = document.createElement("section");
    toast.className = "bottom-scroll-egg";
    toast.setAttribute("role", "dialog");
    toast.setAttribute("aria-labelledby", "bottom-scroll-egg-title");
    toast.innerHTML = `
        <button type="button" class="bottom-scroll-egg-close" aria-label="Stäng">×</button>
        <h2 id="bottom-scroll-egg-title">Du klarade alla ${Number(totalCount)} drinkar!</h2>
        <p>Snyggt! Men vilken drink saknade du?</p>
        <button type="button" class="btn btn-primary bottom-scroll-egg-cta">Skicka förslag</button>
    `;

    const close = () => toast.remove();
    toast.querySelector(".bottom-scroll-egg-close").addEventListener("click", close);
    toast.querySelector(".bottom-scroll-egg-cta").addEventListener("click", () => {
        close();
        const message = document.getElementById("contact-message");
        if (message && !message.value) message.placeholder = "Vilken drink saknade du?";
        document.getElementById("contact-dialog")?.showModal();
    });
    document.body.appendChild(toast);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = document.createElement("canvas");
    canvas.className = "bottom-scroll-confetti";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const colors = ["#c89a67", "#fef3c7", "#6b7654", "#8b6b4a", "#f5ebe0"];
        const bits = Array.from({ length: 140 }, () => ({
            x: Math.random() * innerWidth,
            y: -Math.random() * innerHeight * 1.1,
            vy: 1.6 + Math.random() * 2.4,
            vx: (Math.random() - .5) * 1.8,
            size: 3 + Math.random() * 4.5,
            color: colors[Math.floor(Math.random() * colors.length)],
            angle: Math.random() * 6,
            spin: (Math.random() - .5) * .12
        }));

        const started = performance.now();
        const duration = 5000; 
    function frame(now) {
        const elapsed = now - started;
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        ctx.globalAlpha = elapsed > duration - 900
            ? Math.max(0, (duration - elapsed) / 900)
            : 1;

        bits.forEach(bit => {
            bit.x += bit.vx;
            bit.y += bit.vy;
            bit.angle += bit.spin;
            ctx.save();
            ctx.translate(bit.x, bit.y);
            ctx.rotate(bit.angle);
            ctx.fillStyle = bit.color;
            ctx.fillRect(-bit.size / 2, -bit.size / 2, bit.size, bit.size * 1.5);
            ctx.restore();
        });

        if (elapsed < duration) requestAnimationFrame(frame);
        else canvas.remove();
    }
    requestAnimationFrame(frame);
}
function renderThemeSpotlight() {
    const card = document.getElementById("theme-spotlight");
    const selected = filters.getState().theme;
    const theme = themeCatalog.find((item) => item.name === selected);
    if (!theme || !theme.description?.trim()) {
        card.hidden = true;
        return;
    }
    card.hidden = false;
    card.style.setProperty("--spotlight-color", themePickerColor(theme.name));

    const title = document.getElementById("theme-spotlight-title");
    const description = document.getElementById("theme-spotlight-description");
    title.textContent = theme.name;
    description.textContent = theme.description.trim();
    const copy = document.querySelector(".theme-spotlight-copy");
    let body = copy.querySelector(".theme-spotlight-body");
    if (!body) {
        body = document.createElement("div");
        body.className = "theme-spotlight-body";
        title.after(body);
        body.append(description);
    }

    let emblem = copy.querySelector(".theme-spotlight-emblem");
    if (theme.icon_url) {
        if (!emblem) {
            emblem = document.createElement("img");
            emblem.className = "theme-spotlight-emblem";
            emblem.alt = "";
        }
        emblem.alt = theme.name;
        emblem.src = `${R2_BASE_URL.replace(/\/$/, "")}/${theme.icon_url.replace(/^\//, "")}`;
        copy.prepend(emblem);
        copy.classList.remove("no-emblem");
    } else {
        emblem?.remove();
        copy.classList.add("no-emblem");
    }
}
function renderLoadMore(totalBatches) {
    const el = document.getElementById("pagination");
    el.innerHTML = "";
    if (renderedCardLimit >= totalBatches * PAGE_SIZE)
        return;
    const loadMore = document.createElement("button");
    loadMore.className = "btn btn-primary load-more";
    loadMore.textContent = `Visa fler drinkar`;
    loadMore.addEventListener("click", () => {
        const previousCount = document.querySelectorAll("#grid .card").length;
        animateCardsFrom = previousCount;
        renderedCardLimit += PAGE_SIZE;
        render();
    });
    el.appendChild(loadMore);
}
document.getElementById("load-retry").addEventListener("click", () => {
    window.location.reload();
});
init();
initNewYearTheme();
if (new URLSearchParams(window.location.search).get("spel") === "1") openIceGame();

let lastTriggeredQuery = "";

export function triggerAlcoholFreeEasterEgg({ onPourStrong, onReset } = {}) {
    if (document.querySelector(".af-egg-backdrop")) return;

    const backdrop = document.createElement("div");
    backdrop.className = "af-egg-backdrop";
    backdrop.setAttribute("role", "presentation");
    backdrop.innerHTML = `
        <section class="af-egg-card" role="dialog" aria-modal="true" aria-labelledby="af-egg-title">
            <div class="af-egg-badge" aria-hidden="true">404: 0.0% </div>
            <h2 id="af-egg-title">Systemfel!</h2>
            <p class="af-egg-text">
                Du sökte efter <strong>"alkoholfri"</strong>.<br>
                Urkällan tappade precis balansen.
            </p>
            <div class="af-egg-actions">
                <button type="button" class="btn btn-secondary" data-sober>
                    Tillbaka
                </button>
            </div>
        </section>
    `;
    document.body.append(backdrop);

    function close(callback) {
        window.removeEventListener("keydown", onKeyDown);
        backdrop.remove();
        callback?.();
    }

    function onKeyDown(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            close(onReset);
        }
    }

    backdrop.querySelector("[data-sober]").addEventListener("click", () => close(onReset));
    backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) close(onReset);
    });
    window.addEventListener("keydown", onKeyDown);

    backdrop.querySelector("[data-sober]")?.focus();
}

export function checkAlcoholFreeSearch(searchTerm, handlers) {
    const isMatch = /\balkoholfri\b/.test(searchTerm);
    if (!isMatch) {
        lastTriggeredQuery = "";
        return false;
    }
    if (lastTriggeredQuery !== searchTerm) {
        lastTriggeredQuery = searchTerm;
        triggerAlcoholFreeEasterEgg(handlers);
    }
    return true;
}

const backToTopBtn = document.getElementById("back-to-top");

if (backToTopBtn) {
  const SCROLL_THRESHOLD = 900;

  const updateBackToTop = () => {
    const isDetailOpen = document.body.classList.contains("drink-page-active");
    const shouldShow = !isDetailOpen && window.scrollY > SCROLL_THRESHOLD;
    backToTopBtn.hidden = false;
    backToTopBtn.classList.toggle("visible", shouldShow);
  };

  window.addEventListener("scroll", updateBackToTop, { passive: true });
  backToTopBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  updateBackToTop();
}

async function loadAppVersion() {
  const el = document.getElementById("footer-version");
  if (!el) return;

  try {
    const res = await fetch("/version.json");
    if (!res.ok) return;
    const data = await res.json();
    if (!data?.version) return;

    el.textContent = data.version;
    if (el.tagName === "A" && data.version.startsWith("v")) {
      el.href = `https://github.com/ErikDalgard/Dalgards-Drinkar/releases/tag/${data.version}`;
    } else if (el.tagName === "A") {
      el.removeAttribute("href");
    }
  } catch {
    //ignore error
  }
}

loadAppVersion();
