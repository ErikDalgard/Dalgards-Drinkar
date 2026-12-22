import { themeHue, themeOverrideColor, themeTextColor } from "./themes.js";
import { formatDrinkDate } from "./utils.js";
import { renderRecipeGroups, renderTasteProfile, renderSpiritLinks } from "./recipes.js";
import { isFavorite, subscribeFavorites, toggleFavorite } from "./favorites.js";
import { hideFavoriteToast, showFavoriteToast } from "./favorite-toast.js";

export function setupIOSFullscreen(video, button, environment = navigator) {
    const isIOS = /iPad|iPhone|iPod/.test(environment.userAgent) ||
        (environment.platform === "MacIntel" && environment.maxTouchPoints > 1);
    button.hidden = true;
    if (!isIOS) return () => {};
    video.addEventListener("play", () => { button.hidden = false; });
    video.addEventListener("pause", () => { button.hidden = true; });
    video.addEventListener("ended", () => { button.hidden = true; });
    button.addEventListener("click", () => {
        try {
            if (video.paused) video.play().catch(() => {});
            if (typeof video.webkitEnterFullscreen === "function") video.webkitEnterFullscreen();
            else video.requestFullscreen?.();
        } catch {}
    });
    return () => { button.hidden = true; };
}
export function createDrinkDialog(onThemeSelect, onClose = () => {}, onSpiritSelect = () => {}, mediaUrl = (path) => `${R2_BASE_URL}${path}`) {
    return createDrinkView(onThemeSelect, onClose, onSpiritSelect, mediaUrl, false);
}
export function createDrinkPage(onThemeSelect, onClose = () => {}, onSpiritSelect = () => {}, mediaUrl = (path) => `${R2_BASE_URL}${path}`, drinks = [], onDrinkSelect = () => {}) {
    return createDrinkView(onThemeSelect, onClose, onSpiritSelect, mediaUrl, true, drinks, onDrinkSelect);
}
function createDrinkView(onThemeSelect, onClose, onSpiritSelect, mediaUrl, pageMode, drinks = [], onDrinkSelect = () => {}) {
    const video = document.getElementById("modal-video");
    const fullscreenButton = document.getElementById("modal-fullscreen");
    const setFullscreenVisible = setupIOSFullscreen(video, fullscreenButton);
    const CHRISTMAS_DRINK_ID = 449;
    const CHRISTMAS_AUDIO_URL = "public/assets/audio/last-christmas.mp3";
    let modalTrigger = null;
    let previousBodyOverflow = "";
    let currentDrink = null;
    let savedGridScrollY = 0;
    let viewTransitionRunning = false;
    let activeTransition = null;
    let transitionGeneration = 0;
    let transitionCard = null;
    let mediaPreview = null;
    let mediaPlayButton = null;
    let mediaReadyHandler = null;
    let christmasAudio = null;
    let christmasAudioRequest = 0;
    const christmasAudioButton = document.getElementById("christmas-audio-toggle");
    function setChristmasAudioButton(playing) {
        if (!christmasAudioButton) return;
        christmasAudioButton.classList.toggle("is-playing", playing);
        christmasAudioButton.textContent = playing ? "Stäng av" : "Spela";
        christmasAudioButton.setAttribute("aria-pressed", String(playing));
    }
    function stopChristmasAudio() {
        christmasAudioRequest += 1;
        if (christmasAudio) {
            christmasAudio.pause();
            christmasAudio.currentTime = 0;
        }
        if (christmasAudioButton) {
            christmasAudioButton.hidden = true;
            setChristmasAudioButton(false);
        }
    }
    let unlockListenerAttached = false;

    function attachFirstInteractionUnlock() {
        if (unlockListenerAttached) return;
        unlockListenerAttached = true;
        const unlock = () => {
            unlockListenerAttached = false;
            document.removeEventListener("pointerdown", unlock, true);
            document.removeEventListener("keydown", unlock, true);
            if (String(currentDrink?.id) === String(CHRISTMAS_DRINK_ID) && (!christmasAudio || christmasAudio.paused)) {
                playChristmasAudio();
            }
        };
        document.addEventListener("pointerdown", unlock, true);
        document.addEventListener("keydown", unlock, true);
    }

    async function playChristmasAudio() {
        if (!christmasAudio) {
            christmasAudio = new Audio(CHRISTMAS_AUDIO_URL);
            christmasAudio.loop = true;
            christmasAudio.volume = 0.65;
        }
        const request = ++christmasAudioRequest;
        try {
            await christmasAudio.play();
            if (request === christmasAudioRequest && String(currentDrink?.id) === String(CHRISTMAS_DRINK_ID)) {
                setChristmasAudioButton(true);
            }
        } catch {
            if (request === christmasAudioRequest && String(currentDrink?.id) === String(CHRISTMAS_DRINK_ID)) {
                setChristmasAudioButton(false);
                attachFirstInteractionUnlock();
            }
        }
    }
    christmasAudioButton?.addEventListener("click", () => {
        if (!christmasAudio) return;
        if (!christmasAudio.paused) {
            christmasAudio.pause();
            setChristmasAudioButton(false);
        } else {
            playChristmasAudio();
        }
    });
    const favoriteButton = document.getElementById("modal-favorite");
    const detailPage = pageMode ? document.getElementById("drink-page") : null;
    const originalDocumentTitle = document.title;
    function getMediaHost() {
        return pageMode
            ? detailPage?.querySelector(".detail-media")
            : document.querySelector("#modal-backdrop .detail-media, #modal-backdrop .modal-media");
    }
    function clearMediaPreview() {
        if (mediaReadyHandler) {
            video.removeEventListener("loadeddata", mediaReadyHandler);
        }
        mediaReadyHandler = null;
        mediaPreview?.remove();
        mediaPreview = null;
        if (mediaPlayButton) {
            mediaPlayButton.style.display = "none";
            mediaPlayButton.hidden = true;
        }
    }
    function resetVideoPlayback() {
        video.pause();
        video.controls = false;
        try { video.currentTime = 0; } catch {}
    }
    function showMediaPreview(photoUrl) {
        clearMediaPreview();
        const host = getMediaHost();
        if (!host) return;
        if (photoUrl) {
            mediaPreview = document.createElement("img");
            mediaPreview.className = "detail-media-preview";
            mediaPreview.alt = "";
            mediaPreview.decoding = "sync";
            mediaPreview.fetchPriority = "high";
            Object.assign(mediaPreview.style, {
                position: "absolute",
                inset: "0",
                width: "100%",
                height: "100%",
                objectFit: "cover",
                pointerEvents: "none",
            });
            mediaPreview.src = photoUrl;
        }
        const fullscreenButton = host.querySelector(".detail-fullscreen");
        if (mediaPreview) {
            if (fullscreenButton) host.insertBefore(mediaPreview, fullscreenButton);
            else host.append(mediaPreview);
        }
        if (!mediaPlayButton) {
            mediaPlayButton = document.createElement("button");
            mediaPlayButton.type = "button";
            mediaPlayButton.className = "detail-media-play";
            mediaPlayButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
            Object.assign(mediaPlayButton.style, {
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: "translate(-50%, -50%)",
                zIndex: "3",
                display: "grid",
                placeItems: "center",
                width: "64px",
                height: "64px",
                padding: "0",
                border: "1px solid rgba(255,255,255,.7)",
                borderRadius: "50%",
                background: "rgba(20,20,20,.62)",
                color: "white",
                cursor: "pointer",
            });
            mediaPlayButton.addEventListener("click", () => {
                mediaPlayButton.style.display = "none";
                mediaPlayButton.hidden = true;
                video.controls = true;
                video.hidden = false;
                video.play().catch(() => {});
            });
        }
        mediaPlayButton.setAttribute("aria-label", `Spela ${currentDrink?.drink || "drinkvideon"}`);
        mediaPlayButton.style.display = "grid";
        mediaPlayButton.hidden = false;
        if (fullscreenButton) host.insertBefore(mediaPlayButton, fullscreenButton);
        else host.append(mediaPlayButton);
    }
    function revealVideoWhenReady(drinkId) {
        const reveal = () => {
            if (String(currentDrink?.id) !== String(drinkId) || !video.hasAttribute("src")) return;
            if (mediaReadyHandler) {
                video.removeEventListener("loadeddata", mediaReadyHandler);
                mediaReadyHandler = null;
            }
            video.hidden = false;
            mediaPreview?.remove();
            mediaPreview = null;
        };
        mediaReadyHandler = reveal;
        video.addEventListener("loadeddata", reveal);
    }
    video.addEventListener("play", () => {
        video.controls = true;
        if (mediaPlayButton) {
            mediaPlayButton.style.display = "none";
            mediaPlayButton.hidden = true;
        }
    });
    function clearInlineTransitionNames() {
        document.querySelectorAll('[style*="view-transition-name"]').forEach((element) => {
            element.style.removeProperty("view-transition-name");
        });
        transitionCard = null;
    }
    function clearTransitionNames() {
        clearInlineTransitionNames();
        document.documentElement.classList.remove("vt-closing");
    }
    function findSourceCard(drinkId = currentDrink?.id) {
        return [...document.querySelectorAll("#grid .card[data-drink-id]")]
            .find((card) => drinkId != null && card.dataset.drinkId === String(drinkId));
    }

    
    function runViewTransition(updateDomFn, { closing = false, sourceCard=null, onFinished } = {}) {
        const gen = ++transitionGeneration;
        if (viewTransitionRunning) {
            activeTransition?.skipTransition?.();
            activeTransition = null;
            viewTransitionRunning = false;
            clearTransitionNames();
            updateDomFn();
            onFinished?.();
            return;
        }
        const closingDrinkId = currentDrink?.id != null ? String(currentDrink.id) : null;
        const api = document.startViewTransition;
        if (typeof api !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            updateDomFn();
            onFinished?.();
            return;
        }
        if (closing) {
            clearInlineTransitionNames();
            const hero = pageMode
                ? (detailPage?.querySelector(".detail-media-preview") || detailPage?.querySelector(".detail-media img") || detailPage?.querySelector(".detail-media"))
                : (document.querySelector("#modal-backdrop .detail-media-preview, #modal-backdrop .modal-media img") || document.querySelector("#modal-backdrop .modal-media"));
            if (hero) hero.style.viewTransitionName = "drink-card-media";
        }
        viewTransitionRunning = true;
        document.documentElement.classList.toggle("vt-closing", closing);
        if (!closing) {
            clearTransitionNames();
            const isRecommendation = Boolean(sourceCard);
            const card = sourceCard || findSourceCard();
            if (card?.isConnected && card.getClientRects().length) {
                transitionCard = card;
                if (!isRecommendation) card.style.viewTransitionName = "drink-card-shell";
                const media = card.querySelector(".card-media img") || card.querySelector(".card-media");
                if (media) media.style.viewTransitionName = "drink-card-media";
            }
        }
        let transition;
        try {
            transition = api.call(document, () => {
                if (gen !== transitionGeneration) return;
                clearInlineTransitionNames();
                updateDomFn();
                if (closing) {
                    const target = findSourceCard(closingDrinkId);
                    if (target?.isConnected && target.getClientRects().length) {
                        const media = target.querySelector(".card-media img") || target.querySelector(".card-media");
                        if (media) media.style.viewTransitionName = "drink-card-media";
                    }
                } else {
                    const shell = pageMode
                        ? (detailPage?.querySelector(".detail-panel") || detailPage)
                        : document.querySelector("#modal-backdrop .modal");
                    const hero = pageMode
                        ? (detailPage?.querySelector(".detail-media-preview") || detailPage?.querySelector(".detail-media img") || detailPage?.querySelector(".detail-media"))
                        : (document.querySelector("#modal-backdrop .detail-media-preview, #modal-backdrop .modal-media img") || document.querySelector("#modal-backdrop .modal-media"));
                    if (shell || !sourceCard) shell.style.viewTransitionName = "drink-card-shell";
                    if (hero) hero.style.viewTransitionName = "drink-card-media";
                }
            });
            activeTransition = transition;
        } catch {
            activeTransition = null;
            viewTransitionRunning = false;
            clearTransitionNames();
            updateDomFn();
            onFinished?.();
            return;
        }
        transition.ready?.catch(() => {});
        transition.updateCallbackDone?.catch(() => {});
        Promise.resolve(transition?.finished).catch(() => {}).finally(() => {
            if (activeTransition === transition) {
                clearTransitionNames();
                activeTransition = null;
                viewTransitionRunning = false;
                onFinished?.();
            }
        });
    }
    let portionCounters = [];
    function renderCurrentRecipe() {
        if (!currentDrink) return;
        const baseServings = portionCounters.map(({ baseServings }) => baseServings);
        const targetServings = portionCounters.map(({ input, baseServings }) => {
            const value = Number(input.value);
            return Number.isSafeInteger(value) && value > 0 ? value : baseServings;
        });
        renderRecipeGroups(
            currentDrink.ingredients,
            currentDrink.steps,
            currentDrink.drink,
            currentDrink.taste,
            baseServings,
            targetServings,
            portionCounters.map(({ control }) => control),
        );
        portionCounters.forEach(({ updateButtons }) => updateButtons());
    }
    function createPortionCounter(index, drinkName, baseServings) {
        const control = document.createElement("div");
        control.className = "recipe-portions";
        control.setAttribute("role", "group");
        control.setAttribute("aria-label", `Portioner för ${drinkName}`);
        const decrease = document.createElement("button");
        decrease.type = "button";
        decrease.className = "recipe-portions-button";
        decrease.textContent = "−";
        decrease.setAttribute("aria-label", "Minska portioner");
        const input = document.createElement("input");
        input.type = "number";
        input.id = index === 0 ? "modal-servings" : `modal-servings-${index + 1}`;
        input.min = "1";
        input.step = "1";
        input.value = String(baseServings);
        input.setAttribute("aria-label", "Antal portioner");
        const unit = document.createElement("span");
        unit.className = "recipe-portions-unit";
        unit.textContent = "port";
        const increase = document.createElement("button");
        increase.type = "button";
        increase.className = "recipe-portions-button";
        increase.textContent = "+";
        increase.setAttribute("aria-label", "Öka portioner");
        control.append(decrease, input, unit, increase);

        const updateButtons = () => {
            const value = Number(input.value);
            decrease.disabled = value <= 1;
            increase.disabled = value >= Number.MAX_SAFE_INTEGER;
        };
        input.addEventListener("input", () => {
            const value = Number(input.value);
            if (Number.isSafeInteger(value) && value > 0) renderCurrentRecipe();
        });
        input.addEventListener("change", () => {
            const value = Number(input.value);
            input.value = String(Number.isSafeInteger(value) && value > 0 ? value : baseServings);
            renderCurrentRecipe();
        });
        decrease.addEventListener("click", () => {
            const value = Number(input.value);
            if (value > 1) {
                input.value = String(value - 1);
                renderCurrentRecipe();
            }
        });
        increase.addEventListener("click", () => {
            const value = Number(input.value);
            if (Number.isSafeInteger(value) && value < Number.MAX_SAFE_INTEGER) {
                input.value = String(value + 1);
                renderCurrentRecipe();
            }
        });
        return { control, input, baseServings, updateButtons };
    }

    function preparePortionCounters(drink) {
        const groupCount = Math.max(
            String(drink.ingredients || "").split("||").length,
            String(drink.steps || "").split("||").length,
            String(drink.taste || "").split("||").map((group) => group.trim()).filter(Boolean).length,
            1,
        );
        const names = String(drink.drink || "").split("&").map((name) => name.trim());
        const servings = Array.isArray(drink.servings) ? drink.servings : [];
        const legacyServings = Number.isSafeInteger(drink.servings) && drink.servings > 0
            ? drink.servings : 1;
        portionCounters = Array.from({ length: groupCount }, (_, index) => {
            const name = names[index] || `Drink ${index + 1}`;
            const baseServings = Number.isSafeInteger(servings[index]) && servings[index] > 0
                ? servings[index] : Array.isArray(drink.servings) ? 1 : legacyServings;
            return createPortionCounter(index, name, baseServings);
        });
    }
    function syncFavoriteButton() {
        if (!currentDrink || !favoriteButton) return;
        const active = isFavorite(currentDrink.id);
        favoriteButton.classList.toggle("is-favorite", active);
        favoriteButton.classList.toggle("btn-primary", active);
        favoriteButton.classList.toggle("btn-secondary", !active);
        favoriteButton.setAttribute("aria-pressed", String(active));
        favoriteButton.setAttribute("aria-label", active
            ? `Ta bort ${currentDrink.drink} från favoriter`
            : `Spara ${currentDrink.drink} som favorit`);
        favoriteButton.querySelector("span").textContent = active
            ? "Sparad favorit" : "Spara som favorit";
    }
    if (favoriteButton) {
        favoriteButton.addEventListener("click", () => {
            if (currentDrink) {
                const saved = toggleFavorite(currentDrink.id, currentDrink.drink);
                showFavoriteToast(saved, true);
            }
        });
        subscribeFavorites(syncFavoriteButton);
    }

    function openModal(v, excludedRecommendationIds = [], sourceCard = null) {
        const openDom = () => {
        if (currentDrink && String(currentDrink.id) !== String(v.id)) stopChristmasAudio();
        if (favoriteButton) hideFavoriteToast(true);
        currentDrink = v;
        if (christmasAudioButton) christmasAudioButton.hidden = String(v.id) !== String(CHRISTMAS_DRINK_ID);
        if (String(v.id) === String(CHRISTMAS_DRINK_ID)) playChristmasAudio();
        syncFavoriteButton();
        const dialog = pageMode ? null : document.getElementById("modal-backdrop");
        if (pageMode) {
            if (detailPage.hidden) {
                modalTrigger = document.activeElement;
            savedGridScrollY = window.scrollY;
        }
            detailPage.hidden = false;
            document.body.classList.add("drink-page-active");
            document.title = `${v.drink} – Urkällan`;
        } else if (!dialog.open) {
            modalTrigger = document.activeElement;
            previousBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        setFullscreenVisible();
        resetVideoPlayback();
        video.removeAttribute("src");
        video.load();
        video.hidden = true;
        video.poster = v.photo ? mediaUrl(v.photo) : "";
        showMediaPreview(video.poster);
        const modalDrink = document.getElementById("modal-drink");
        modalDrink.textContent = v.drink;
        requestAnimationFrame(() => fitDrinkTitle(modalDrink));
        const modalTheme = document.getElementById("modal-theme");
        const hue = themeHue(v.theme || "");
        modalTheme.textContent = v.theme;
        modalTheme.hidden = !v.theme?.trim();
        modalTheme.style.background = themeOverrideColor(v.theme) || `hsl(${hue},65%,35%)`;
        modalTheme.style.color = themeTextColor(v.theme);
        document.getElementById("modal-date").textContent =
            formatDrinkDate(v.date);
        document.getElementById("modal-note").textContent =
            v.note;
        const hasRecipe = !!((v.ingredients && v.ingredients.trim()) ||
            (v.steps && v.steps.trim()) ||
            (v.taste && v.taste.trim()));
        document.getElementById("recipe-block").style.display = hasRecipe ? "block" : "none";
        preparePortionCounters(v);
        renderCurrentRecipe();
        renderSpiritLinks(
            v,
            drinks,
            (spirit) => {
                closeModal({ updateHistory: false });
                onClose();
                onSpiritSelect(spirit);
            },
            (recommendation, nextExcludedIds, recCard) => {
                onDrinkSelect(recommendation, nextExcludedIds, recCard);
            },
            mediaUrl,
            excludedRecommendationIds,
        );
        if (pageMode) {
            window.scrollTo(0, 0);
            document.getElementById("modal-drink").focus({ preventScroll: true });
        } else {
            document
                .getElementById("modal-backdrop")
                .classList.add("open");
            if (!dialog.open) dialog.showModal();
            document.querySelector(".modal-scroll").scrollTop = 0;
            document.getElementById("modal-close").focus();
        }
        };
        currentDrink = v;
        const openedDrinkId = String(v.id);
        runViewTransition(openDom, {
            sourceCard,
            onFinished: () => {
                if (String(currentDrink?.id) !== openedDrinkId) return;
                if (v.url) {
                    revealVideoWhenReady(openedDrinkId);
                    video.src = mediaUrl(v.url);
                }
            },
        });
    }
async function closeModal({ updateHistory = true } = {}) {
    const dialog = pageMode ? null : document.getElementById("modal-backdrop");
    if (pageMode ? detailPage.hidden : !dialog.open) return;

    const sourceImage = findSourceCard()?.querySelector(".card-media img");
    if (sourceImage) {
        sourceImage.loading = "eager";
        sourceImage.decoding = "sync";
        if (!sourceImage.hasAttribute("src") && sourceImage.dataset.src) {
            sourceImage.src = sourceImage.dataset.src;
            delete sourceImage.dataset.src;
        }
        try {
            await sourceImage.decode();
        } catch {
            // Closing should continue if this browser cannot decode the poster.
        }
    }

    if (pageMode ? detailPage.hidden : !dialog.open) return;

    const closeDom = () => {
        stopChristmasAudio();
        if (mediaPlayButton) mediaPlayButton.hidden = true;
        setFullscreenVisible(false);
        currentDrink = null;
        if (pageMode) {
            detailPage.hidden = true;
            document.body.classList.remove("drink-page-active");
            window.scrollTo({ top: savedGridScrollY, behavior: "instant" });
            document.title = originalDocumentTitle;
        } else {
            document
                .getElementById("modal-backdrop")
                .classList.remove("open");
            dialog.close();
            document.body.style.overflow = previousBodyOverflow;
        }
    };

    runViewTransition(closeDom, {
        closing: true,
        onFinished: () => {
            clearMediaPreview();
            resetVideoPlayback();
            video.removeAttribute("src");
            video.load();
            video.hidden = true;
            if (modalTrigger?.isConnected) modalTrigger.focus({ preventScroll: true });
            if (updateHistory) onClose();
        },
    });
}
    document
        .getElementById("modal-close")
        .addEventListener("click", closeModal);
    
    document.addEventListener("keydown", (e) =>{
        if (e.key === "Escape" && (pageMode ? !detailPage.hidden : document.getElementById("modal-backdrop").open))
            closeModal();
    })
    if (!pageMode) {
        document.getElementById("modal-backdrop").addEventListener("cancel", (event) => {
            event.preventDefault();
            closeModal();
        });
        document
            .getElementById("modal-backdrop")
            .addEventListener("click", (event) => {
                if (event.target.id === "modal-backdrop") closeModal();
            });
    }
    document
        .getElementById("modal-theme")
        .addEventListener("click", () => {
        const theme = document.getElementById("modal-theme").textContent.trim();
        closeModal({ updateHistory: false });
        onClose();
        onThemeSelect(theme);
    });
    return { open: openModal, close: closeModal };
}


function fitDrinkTitle(el, minRem = 1.4) {
  el.style.fontSize = "";
  const parentWidth = el.clientWidth;
  if (!parentWidth) return;

  const prevWrap = el.style.overflowWrap;
  el.style.overflowWrap = "normal";

  let sizePx = parseFloat(getComputedStyle(el).fontSize);
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const minPx = minRem * rootPx;

  while (el.scrollWidth > parentWidth && sizePx > minPx) {
    sizePx -= 1;
    el.style.fontSize = `${sizePx}px`;
  }

  el.style.overflowWrap = prevWrap;
}