export let THEMES = [];

export function setThemes(themes) {
    if (!Array.isArray(themes) || themes.some((theme) =>
        !theme || !Number.isSafeInteger(theme.id) || theme.id < 1 ||
        typeof theme.name !== "string" || !theme.name.trim() ||
        (theme.color != null && (typeof theme.color !== "string" || !/^#[0-9a-f]{6}$/i.test(theme.color))))) {
        throw new Error("Ogiltig lista med teman");
    }
    THEMES = themes.map((theme) => ({ ...theme }));
}

export async function loadThemes(apiBase) {
    const response = await fetch(`${apiBase}/themes`);
    if (!response.ok) throw new Error(`Kunde inte ladda teman (HTTP ${response.status})`);
    const catalog = await response.json();
    setThemes(catalog);
    return THEMES;
}
