import { hashHue } from "./utils.js";
let themeColorMap = new Map();
let themeOverrideColorMap = new Map();

export function buildThemeColorMap(themes) {
    themeColorMap = new Map();
    const entries = themes.map((theme) =>
        typeof theme === "string" ? { name: theme } : theme,
    );
    const shuffled = entries.map(({ name }) => name).sort((a, b) => hashHue(a) - hashHue(b));
    const n = shuffled.length;
    shuffled.forEach((theme, i) => {
        themeColorMap.set(theme, Math.round((360 * i) / n));
    });
    if (!themes.length || themes.some((theme) => typeof theme !== "string")) {
        themeOverrideColorMap = new Map(entries
            .filter(({ color }) => isHexColor(color))
            .map(({ name, color }) => [name, color.toLowerCase()]));
    }
}

export function themeHue(theme) {
    const color = themeOverrideColorMap.get(theme);
    if (color) return hexToHue(color);
    return themeColorMap.has(theme)
        ? themeColorMap.get(theme)
        : hashHue(theme || "ovrigt");
}

export function themeOverrideColor(theme) {
    return themeOverrideColorMap.get(theme) || null;
}

export function themePickerColor(theme) {
    return themeOverrideColor(theme) || hslToHex(themeHue(theme), 65, 35);
}

export function themeTextColor(theme) {
    const color = themeOverrideColor(theme);
    if (!color) return `hsl(${themeHue(theme)}, 20%, 95%)`;
    const [red, green, blue] = hexToRgb(color).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    return luminance > 0.179 ? "#1a130d" : "#fff8ef";
}

export function applyThemeColor(element, theme) {
    const hue = themeHue(theme);
    element.style.setProperty("--theme-hue", String(hue));
    const color = themeOverrideColor(theme);
    if (!color) {
        element.style.removeProperty("--theme-color");
        element.style.removeProperty("--theme-hover-color");
        element.style.removeProperty("--theme-text-color");
        return;
    }
    element.style.setProperty("--theme-color", color);
    element.style.setProperty("--theme-hover-color", darkenHex(color));
    element.style.setProperty("--theme-text-color", themeTextColor(theme));
}

function isHexColor(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function hexToRgb(color) {
    return [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16));
}

function hexToHue(color) {
    const [redValue, greenValue, blueValue] = hexToRgb(color).map((channel) => channel / 255);
    const maximum = Math.max(redValue, greenValue, blueValue);
    const minimum = Math.min(redValue, greenValue, blueValue);
    const delta = maximum - minimum;
    if (delta === 0) return 0;
    const hue = maximum === redValue
        ? ((greenValue - blueValue) / delta) % 6
        : maximum === greenValue
            ? (blueValue - redValue) / delta + 2
            : (redValue - greenValue) / delta + 4;
    return Math.round((hue * 60 + 360) % 360);
}

function hslToHex(hue, saturation, lightness) {
    const s = saturation / 100;
    const l = lightness / 100;
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const match = l - chroma / 2;
    const rgb = hue < 60 ? [chroma, x, 0]
        : hue < 120 ? [x, chroma, 0]
            : hue < 180 ? [0, chroma, x]
                : hue < 240 ? [0, x, chroma]
                    : hue < 300 ? [x, 0, chroma]
                        : [chroma, 0, x];
    return `#${rgb.map((channel) =>
        Math.round((channel + match) * 255).toString(16).padStart(2, "0"),
    ).join("")}`;
}

function darkenHex(color) {
    return `#${hexToRgb(color).map((channel) =>
        Math.round(channel * 0.85).toString(16).padStart(2, "0"),
    ).join("")}`;
}
