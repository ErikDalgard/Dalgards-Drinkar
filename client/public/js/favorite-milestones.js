import { subscribeFavoriteMilestones, getFavoriteIds } from "./favorites.js";
import { SPIRITS, ingredientsContainSpirit } from "./spirits.js";

export const FAVORITE_MILESTONES_KEY = "urkallan_fav_milestones_v1";
const RANKS = {
    5: { icon: "🍸", rank: "Hemmabartender", title: "5 sparade drinkar!", subtitle: "Din barhylla börjar ta form." },
    10: { icon: "🥂", rank: "Cocktailkon", title: "10 sparade drinkar!", subtitle: "Du har officiellt en egen drinkmeny." },
    20: { icon: "🏆", rank: "Urkällans Mästare", title: "20 sparade drinkar!", subtitle: "Legendarisk smak och imponerande samling." },
};

export function claimFavoriteMilestone(reached, count) {
    if (!RANKS[count] || reached.has(count)) return false;
    reached.add(count);
    return true;
}

export function getFavoriteBaseSpirit(videos, favoriteIds) {
    const counts = new Map();
    const favorites = new Set([...favoriteIds].map(String));
    for (const drink of videos) {
        if (!favorites.has(String(drink.id))) continue;
        for (const spirit of SPIRITS) {
            if (ingredientsContainSpirit(drink.ingredients, spirit)) counts.set(spirit, (counts.get(spirit) || 0) + 1);
        }
    }
    let best = null;
    for (const [spirit, count] of counts) if (!best || count > best.count) best = { spirit, count };
    return best?.count >= 2 ? best : null;
}

function readReached() {
    try {
        const values = JSON.parse(localStorage.getItem(FAVORITE_MILESTONES_KEY) || "[]");
        return new Set(Array.isArray(values) ? values.map(Number) : []);
    } catch { return new Set(); }
}

export function createFavoriteMilestones({ videos, filters }) {
    let overlay;
    let previousFocus;
    const close = () => {
        if (!overlay) return;
        overlay.remove();
        overlay = null;
        previousFocus?.focus?.({ preventScroll: true });
    };
    const open = (count) => {
        if (overlay) close();
        const rank = RANKS[count];
        const stat = getFavoriteBaseSpirit(videos, getFavoriteIds());
        previousFocus = document.activeElement;
        overlay = document.createElement("div");
        overlay.className = "milestone-backdrop";
        overlay.innerHTML = `
            <div class="milestone-sparkles" aria-hidden="true"></div>
            <section
                class="milestone-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="milestone-title"
            >
                <div class="milestone-icon" aria-hidden="true">${rank.icon}</div>
                <p class="milestone-eyebrow">LEVEL UP</p>
                <p class="milestone-rank">${rank.rank}</p>
                <h2 id="milestone-title">
                    <span class="milestone-count">${count}</span>
                    <span>sparade drinkar!</span>
                </h2>
                <p class="milestone-subtitle">${rank.subtitle}</p>
                ${stat ? `
                    <p class="milestone-stat">
                        Din favoritsprit just nu: ${stat.spirit} (${stat.count} st)
                    </p>
                ` : ""}
                <div class="milestone-actions">
                    <button type="button" class="btn btn-primary milestone-primary">
                        Visa mina ${count} favoriter                    </button>
                    <button type="button" class="btn btn-secondary milestone-secondary">
                        Tillbaka
                    </button>
                </div>
            </section>
        `;
        overlay.querySelector(".milestone-secondary").addEventListener("click", close);
        overlay.querySelector(".milestone-primary").addEventListener("click", () => {
            close();
            filters.setState({ ...filters.getState(), favoritesOnly: true });
            document.getElementById("grid")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
        });
        document.body.appendChild(overlay);
        overlay.querySelector(".milestone-secondary").focus({ preventScroll: true });
    };
    const unsubscribe = subscribeFavoriteMilestones((count) => {
        const reached = readReached();
        if (!claimFavoriteMilestone(reached, count)) return;
        try { localStorage.setItem(FAVORITE_MILESTONES_KEY, JSON.stringify([...reached])); } catch {}
        open(count);
    });
    return () => { unsubscribe(); close(); };
}
